"""The account database: one SQLite file.

Every change to a record the backup keeps (so far, a user and its settings, which
share its record) is logged in the `changes` table in the same transaction as the
change itself, and the backup copies exactly the records logged there. The database is never created by accident: opening
one that is missing fails, and a new or restored one is built aside and moved into
place only when complete.
"""

import hmac
import os
import secrets
import sqlite3
from collections.abc import Callable, Generator, Mapping, Sequence
from contextlib import contextmanager
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Final, cast

from eight_characters.accounts.billing_access import (
    Access,
    BillingConfig,
    BillingHold,
    check_scope,
    effective_access,
)
from eight_characters.accounts.billing_records import (
    AccountBillingRecord,
    BillingDocument,
    ScopeRecord,
    billing_path,
    validate_billing_graph,
)
from eight_characters.accounts.billing_schema import (
    BILLING_SCHEMA_5,
    BILLING_SCHEMA_VERSION,
)
from eight_characters.accounts.billing_storage import (
    LayoutUpgrade,
    read_billing,
    require_billing_layout,
    restore_billing,
)
from eight_characters.accounts.plans import LIMITS, PlanLimits, check_limits
from eight_characters.accounts.records import (
    Birth,
    ChosenSchools,
    Couple,
    Language,
    Place,
    Plan,
    RecordError,
    RecordKind,
    SavedChart,
    Settings,
    User,
    decode_settings,
    encode_settings,
    is_id,
    is_language,
    is_plan,
    new_id,
    no_settings,
    normalize_email,
    parse_timestamp,
    settings_value,
    timestamp,
    user_path,
)
from eight_characters.school_presets import (
    FavourableSchool,
    SeasonSchool,
    TransitSchool,
)

# Numbered migrations: the database's `user_version` is how many have run. Each runs
# in its own transaction, so a database is always at one version or the next.
LEGACY_MIGRATIONS: Final[tuple[tuple[str, ...], ...]] = (
    (
        """
        CREATE TABLE users (
            id TEXT PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            language TEXT NOT NULL CHECK (language IN ('fi', 'en')),
            plan TEXT NOT NULL CHECK (plan IN ('free', 'basic', 'pro', 'max')),
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        ) STRICT
        """,
        """
        CREATE TABLE changes (
            seq INTEGER PRIMARY KEY AUTOINCREMENT,
            kind TEXT NOT NULL CHECK (kind IN ('user')),
            record_id TEXT NOT NULL,
            path TEXT NOT NULL
        ) STRICT
        """,
        """
        CREATE TABLE backup_progress (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            backed_up_seq INTEGER NOT NULL,
            head TEXT,
            pending_head TEXT,
            squash_of TEXT,
            CHECK (squash_of IS NULL OR pending_head IS NOT NULL)
        ) STRICT
        """,
        'INSERT INTO backup_progress (id, backed_up_seq) VALUES (1, 0)',
    ),
    # 2: sessions, sign-in codes and the requests for them. None is backed up: after a
    # restore, people sign in again.
    (
        """
        CREATE TABLE sessions (
            token_hash TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL
        ) STRICT
        """,
        'CREATE INDEX sessions_by_user ON sessions (user_id)',
        """
        CREATE TABLE sign_in_codes (
            email TEXT PRIMARY KEY,
            code_hash TEXT NOT NULL,
            new_language TEXT CHECK (new_language IN ('fi', 'en')),
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            attempts INTEGER NOT NULL CHECK (attempts >= 0)
        ) STRICT
        """,
        """
        CREATE TABLE code_requests (
            id INTEGER PRIMARY KEY,
            email TEXT NOT NULL,
            client TEXT NOT NULL,
            requested_at TEXT NOT NULL
        ) STRICT
        """,
        'CREATE INDEX code_requests_by_email ON code_requests (email, requested_at)',
        'CREATE INDEX code_requests_by_client ON code_requests (client, requested_at)',
    ),
    # 3: the requests for a first chart, made without an account, kept for the hourly
    # limit per client. Not backed up, like the requests for codes.
    (
        """
        CREATE TABLE chart_requests (
            id INTEGER PRIMARY KEY,
            client TEXT NOT NULL,
            requested_at TEXT NOT NULL
        ) STRICT
        """,
        'CREATE INDEX chart_requests_by_client ON chart_requests (client, requested_at)',
    ),
    # 4: each account's settings for Today, as the canonical JSON its record holds
    # (records.encode_settings). Backed up with the account: a change is logged as the
    # user's.
    (
        """
        CREATE TABLE settings (
            user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
            record BLOB NOT NULL
        ) STRICT
        """,
    ),
)
# 6: Chinese, with Finnish kept but no longer offered (records.OFFERED_LANGUAGES). Its
# statements are code (_accept_chinese, _move_finnish_accounts), as schema 5's checks
# are: none is a statement on its own.
LANGUAGE_SCHEMA_VERSION: Final = 6
INVITATION_SCHEMA_VERSION: Final = 7
INVITATION_LIFETIME: Final = timedelta(days=7)
_INVITATIONS: Final = (
    """
    CREATE TABLE partner_invitations (
        id TEXT PRIMARY KEY,
        inviter TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        couple TEXT NOT NULL,
        email TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        sent INTEGER NOT NULL CHECK (sent IN (0, 1)),
        UNIQUE (inviter, couple)
    ) STRICT
    """,
    'CREATE INDEX invitations_by_email ON partner_invitations (email)',
    """
    CREATE TABLE invitation_requests (
        address_hash TEXT NOT NULL,
        client_hash TEXT NOT NULL,
        requested_at TEXT NOT NULL
    ) STRICT
    """,
)
MIGRATIONS: Final[tuple[tuple[str, ...], ...]] = (
    *LEGACY_MIGRATIONS,
    BILLING_SCHEMA_5,
    (),
    _INVITATIONS,
)
SCHEMA_VERSION: Final = len(MIGRATIONS)
# The language checks schema 6 widens, as the schema keeps them, and what each becomes.
_LANGUAGE_CHECKS: Final = (
    (
        'users',
        "CHECK (language IN ('fi', 'en'))",
        "CHECK (language IN ('fi', 'en', 'zh'))",
    ),
    (
        'sign_in_codes',
        "CHECK (new_language IN ('fi', 'en'))",
        "CHECK (new_language IN ('fi', 'en', 'zh'))",
    ),
)
# SQLite's own field for telling an application's files from others ('E8CH').
APPLICATION_ID: Final = 0x45384348
BUSY_TIMEOUT_SECONDS: Final = 5.0
_USER_COLUMNS: Final = 'id, email, language, plan, created_at, updated_at'


class StoreError(Exception):
    """The account database cannot do what was asked."""


class BillingReadOnly(StoreError):
    """This reader preserves financial state but cannot run its business writers."""


class EmailTaken(StoreError):
    """An account with that email address exists already."""


class UnknownUser(StoreError):
    """No account has that id."""


class SettingsChanged(StoreError):
    """The account's settings changed after the version a change was made from."""


class UnknownChart(StoreError):
    """The account keeps no chart with that id."""


class UnknownCouple(StoreError):
    """The account has no couple with that id."""


class ChartLimit(StoreError):
    """The account's library is full."""


class CoupleLimit(StoreError):
    """A chart is in as many couples as the account's plan allows."""


class DuplicateCouple(StoreError):
    """The two charts are a couple already."""


class DuplicateChart(StoreError):
    """The birth is saved already, as another of the account's charts."""


class InvitationRefused(StoreError):
    """The invitation cannot be sent or accepted."""


class InvitationLimit(StoreError):
    """The hourly limit on invitations was reached."""


def _partners(settings: Settings | None, couple_id: str) -> tuple[Birth, Birth] | None:
    """The invited person's birth and the inviter's, in that order."""
    if settings is None or settings.my_chart is None:
        return None
    mine = settings.my_chart
    for couple in settings.couples_of(mine):
        if couple.id == couple_id:
            partner = next(chart for chart in couple.charts if chart != mine)
            return _saved(settings, partner).birth, _saved(settings, mine).birth
    return None


def _joined(settings: Settings, couple_id: str) -> Settings:
    """The settings with a couple marked as joined: the partner's own account keeps
    it too."""
    return replace(
        settings,
        couples=tuple(
            replace(couple, joined=True) if couple.id == couple_id else couple
            for couple in settings.couples
        ),
    )


def _next_version(current: Settings, now: str) -> str:
    """The updated_at of a change to `current`: as for the account itself, each change
    moves it past the last, even within one second or with the clock gone back."""
    return max(
        now, timestamp(parse_timestamp(current.updated_at) + timedelta(seconds=1))
    )


@dataclass(frozen=True)
class PartnerInvite:
    """A couple of the person's own chart whose partner they may invite, and the
    invitation sent for it and still waiting, if there is one."""

    couple: str
    partner: str
    sent_to: str | None
    expires_at: str | None


def _with_chart(settings: Settings, chart: SavedChart, limits: PlanLimits) -> Settings:
    cap = limits.charts_per_account
    if cap is not None and len(settings.charts) >= cap:
        raise ChartLimit(f'An account keeps at most {cap} charts.')
    _not_saved_elsewhere(settings, chart.birth, None)
    return replace(settings, charts=(*settings.charts, chart))


def _saved(settings: Settings, chart_id: str) -> SavedChart:
    chart = settings.chart(chart_id)
    if chart is None:
        raise UnknownChart('The account keeps no chart with that id.')
    return chart


def _not_saved_elsewhere(
    settings: Settings, birth: Birth, chart_id: str | None
) -> None:
    """DuplicateChart if a saved chart other than `chart_id` is drawn from the birth: a
    birth is saved once, so the chart on screen names one saved chart at most."""
    same = settings.chart_of(birth)
    if same is not None and same.id != chart_id:
        name = 'an unnamed chart' if same.birth.name is None else same.birth.name
        raise DuplicateChart(f'This birth is saved already, as {name}.')


def _at_cap(settings: Settings, chart_id: str, limits: PlanLimits) -> bool:
    """Whether a saved chart is in as many couples as the plan allows."""
    cap = limits.couples_per_chart
    return cap is not None and len(settings.couples_of(chart_id)) >= cap


def _paired(
    settings: Settings, charts: tuple[str, str], limits: PlanLimits
) -> Settings:
    """The settings with two saved charts paired. UnknownChart if either is not kept,
    DuplicateCouple if the two are a couple already, and CoupleLimit if either is in as
    many couples as the plan allows (plans.py). A partner kept from before accounts kept
    charts waits no longer once paired."""
    # Both charts first, so an unknown one on either side is said before anything else.
    kept = [_saved(settings, chart_id) for chart_id in charts]
    if settings.couple_between(*charts) is not None:
        raise DuplicateCouple('These two charts are a couple already.')
    for chart in kept:
        if _at_cap(settings, chart.id, limits):
            name = 'An unnamed chart' if chart.birth.name is None else chart.birth.name
            raise CoupleLimit(
                f'{name} is in as many couples as the plan allows '
                f'({limits.couples_per_chart}).'
            )
    waiting = settings.pending_partner
    return replace(
        settings,
        couples=(*settings.couples, Couple(new_id(), charts)),
        pending_partner=None if waiting in charts else waiting,
    )


def _marked(settings: Settings, chart_id: str, limits: PlanLimits) -> Settings:
    """The settings with a saved chart marked as the person's own. A partner kept from
    before accounts kept charts pairs with it now, unless the two are a couple already
    or either is in as many couples as the plan allows, and waits no longer either way.
    UnknownChart if there is no such chart."""
    _saved(settings, chart_id)
    couples = settings.couples
    waiting = settings.pending_partner
    if (
        waiting is not None
        and waiting != chart_id
        and settings.couple_between(chart_id, waiting) is None
        and not _at_cap(settings, chart_id, limits)
        and not _at_cap(settings, waiting, limits)
    ):
        couples = (*couples, Couple(new_id(), (chart_id, waiting)))
    return replace(settings, my_chart=chart_id, couples=couples, pending_partner=None)


@dataclass(frozen=True)
class RecordChange:
    """A record changed since the last backup: its path, and it now (None if gone),
    with the account's settings (None if it has none)."""

    path: str
    user: User | None
    settings: Settings | None
    billing: BillingDocument | None = None


@dataclass(frozen=True)
class Session:
    """A signed-in browser. Only a keyed hash of its token is kept."""

    token_hash: str
    user_id: str
    created_at: str
    expires_at: str


@dataclass(frozen=True)
class SignInCode:
    """The code last sent to an address. `new_language` is set when redeeming it
    creates the account, in that language."""

    email: str
    code_hash: str
    new_language: Language | None
    created_at: str
    expires_at: str
    attempts: int


@dataclass(frozen=True)
class BackupSnapshot:
    """What the backup has to copy, read in one transaction.

    Changes up to `after_seq` are in the backup already; this snapshot covers those up
    to `through_seq`, one entry per record however often it changed.
    """

    after_seq: int
    through_seq: int
    changes: tuple[RecordChange, ...]
    user_count: int
    # The backup's last commit, or the one a restore read; None before the first.
    head: str | None
    # A commit made and about to become the checkout's: if the run stopped after
    # moving the checkout to it but before recording it, the next run finds it there.
    pending_head: str | None
    # While a squash of the history is under way, the commit it replaces; the squash
    # is then `pending_head`.
    squash_of: str | None
    billing_count: int | None = None
    sequence: int | None = None


@dataclass(frozen=True)
class _BillingBasis:
    epoch: str
    owner_revision: int | None
    clock_id: str | None
    frozen_time: int | None


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _uri(path: Path, mode: str) -> str:
    # `mode=rw` refuses a missing file instead of creating an empty database.
    return f'{path.resolve().as_uri()}?mode={mode}'


@contextmanager
def account_connection(
    path: Path, mode: str = 'rw'
) -> Generator[sqlite3.Connection, None, None]:
    connection = sqlite3.connect(
        _uri(path, mode), uri=True, isolation_level=None, timeout=BUSY_TIMEOUT_SECONDS
    )
    try:
        connection.execute('PRAGMA foreign_keys = ON')
        # With the write-ahead log, FULL makes every commit durable on its own.
        connection.execute('PRAGMA synchronous = FULL')
        yield connection
    finally:
        connection.close()


def _user_version(connection: sqlite3.Connection) -> int:
    row = connection.execute('PRAGMA user_version').fetchone()
    version = row[0]
    if not isinstance(version, int):
        raise StoreError('The database reports no schema version.')
    return version


def _application_id(connection: sqlite3.Connection) -> int:
    row = connection.execute('PRAGMA application_id').fetchone()
    value = row[0]
    if not isinstance(value, int):
        raise StoreError('The database reports no application id.')
    return value


def _accept_chinese(connection: sqlite3.Connection) -> None:
    """Widens the account and sign-in code language checks to take 'zh'.

    SQLite keeps a table's CHECK only in the table's schema text, and a check that
    allows more changes nothing stored. So the text is edited in place, by SQLite's
    procedure for schema changes that leave a table's content as it is
    (https://sqlite.org/lang_altertable.html#otheralter), instead of rebuilding
    `users`, which sessions, settings and billing rows refer to. Runs inside the
    migration's transaction; anything unexpected raises, and the transaction is
    rolled back.
    """
    (version,) = connection.execute('PRAGMA schema_version').fetchone()
    if not isinstance(version, int):
        raise StoreError('The database reports no schema counter.')
    connection.execute('PRAGMA writable_schema = ON')
    try:
        for table, old, new in _LANGUAGE_CHECKS:
            edited = connection.execute(
                'UPDATE sqlite_schema SET sql = replace(sql, ?, ?) '
                "WHERE type = 'table' AND name = ? AND instr(sql, ?) > 0",
                (old, new, table, old),
            )
            if edited.rowcount != 1:
                raise StoreError(f'The {table} table has no language check to widen.')
        # Every connection reads the schema again.
        connection.execute(f'PRAGMA schema_version = {version + 1}')
    finally:
        connection.execute('PRAGMA writable_schema = OFF')
    if connection.execute('PRAGMA integrity_check').fetchall() != [('ok',)]:
        raise StoreError('The database fails its integrity check after schema 6.')


def _move_finnish_accounts(connection: sqlite3.Connection, now: datetime) -> None:
    """Moves every Finnish account to English, each change logged for the backup as
    any change to an account is; a code that would create a Finnish account creates
    an English one."""
    rows = connection.execute(
        "SELECT id, updated_at FROM users WHERE language = 'fi' ORDER BY id"
    ).fetchall()
    for user_id, updated_at in rows:
        if not isinstance(user_id, str) or not isinstance(updated_at, str):
            raise StoreError('A Finnish account row is not an account.')
        # As every change does, it moves updated_at past the last (_update_user).
        after = timestamp(parse_timestamp(updated_at) + timedelta(seconds=1))
        connection.execute(
            "UPDATE users SET language = 'en', updated_at = ? WHERE id = ?",
            (max(timestamp(now), after), user_id),
        )
        log_record_change(connection, 'user', user_id, user_path(user_id))
    connection.execute(
        "UPDATE sign_in_codes SET new_language = 'en' WHERE new_language = 'fi'"
    )


def _add_invitations(connection: sqlite3.Connection) -> None:
    for statement in _INVITATIONS:
        connection.execute(statement)


def _layout_upgrades(version: int) -> tuple[LayoutUpgrade, ...]:
    """The schema changes a database at `version` has had since schema 5."""
    if version >= INVITATION_SCHEMA_VERSION:
        return _accept_chinese, _add_invitations
    return (_accept_chinese,) if version >= LANGUAGE_SCHEMA_VERSION else ()


def _migrate(
    connection: sqlite3.Connection, clock: Callable[[], datetime] = _utc_now
) -> None:
    """Runs the migrations the database lacks, each in its own transaction.

    The version is read under the write lock, so a second process opening the same
    database at the same moment finds each migration done instead of running it twice.
    """
    while True:
        connection.execute('BEGIN IMMEDIATE')
        try:
            version = _user_version(connection)
            if version > SCHEMA_VERSION:
                check_database_version(connection)
            current = version >= SCHEMA_VERSION
            if not current:
                for statement in MIGRATIONS[version]:
                    connection.execute(statement)
                if version + 1 == BILLING_SCHEMA_VERSION:
                    require_billing_layout(connection, LEGACY_MIGRATIONS)
                    connection.execute(
                        "INSERT INTO billing_runtime(id,epoch,ready,reason,checked_at) VALUES(1,?,0,'unverified',NULL)",
                        (secrets.token_hex(32),),
                    )
                if version + 1 == LANGUAGE_SCHEMA_VERSION:
                    _accept_chinese(connection)
                    _move_finnish_accounts(connection, clock())
                if version + 1 in (LANGUAGE_SCHEMA_VERSION, INVITATION_SCHEMA_VERSION):
                    require_billing_layout(
                        connection, LEGACY_MIGRATIONS, _layout_upgrades(version + 1)
                    )
                connection.execute(f'PRAGMA user_version = {version + 1}')
        except BaseException:
            connection.execute('ROLLBACK')
            raise
        connection.execute('COMMIT')
        if current:
            return


def check_database_version(connection: sqlite3.Connection) -> int:
    version = _user_version(connection)
    if version > SCHEMA_VERSION:
        if version != BILLING_SCHEMA_VERSION:
            raise StoreError(f'The database has unknown schema {version}.')
    if version >= BILLING_SCHEMA_VERSION:
        try:
            require_billing_layout(
                connection, LEGACY_MIGRATIONS, _layout_upgrades(version)
            )
        except RecordError as exc:
            raise StoreError(str(exc)) from exc
    return version


def _fsync_directory(directory: Path) -> None:
    descriptor = os.open(directory, os.O_RDONLY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def _prepare_journal(path: Path) -> None:
    # Construction cursors, including TEMP-schema statements, must be finalized
    # before checkpointing. Reopen the still-private file after that connection closes.
    with account_connection(path) as connection:
        cursor = connection.execute('PRAGMA journal_mode = WAL')
        modes = cursor.fetchall()
        cursor.close()
        if modes != [('wal',)]:
            raise StoreError('The partial database cannot use a write-ahead log.')
        cursor = connection.execute('PRAGMA wal_checkpoint(TRUNCATE)')
        checkpoint = cursor.fetchall()
        cursor.close()
        if len(checkpoint) != 1 or checkpoint[0][0] != 0:
            raise StoreError('The partial database could not complete its checkpoint.')


def _user_from_row(row: tuple[Any, ...]) -> User:
    fields = [str(value) if isinstance(value, str) else None for value in row]
    identifier, email, language, plan, created_at, updated_at = fields
    if (
        identifier is None
        or email is None
        or language is None
        or plan is None
        or created_at is None
        or updated_at is None
    ):
        raise StoreError('A user row holds a value that is not text.')
    if not is_language(language) or not is_plan(plan):
        raise StoreError('A user row holds an unknown language or plan.')
    return User(
        id=identifier,
        email=email,
        language=language,
        plan=plan,
        created_at=created_at,
        updated_at=updated_at,
    )


def user_in(connection: sqlite3.Connection, where: str, value: str) -> User | None:
    row = connection.execute(
        f'SELECT {_USER_COLUMNS} FROM users WHERE {where} = ?', (value,)
    ).fetchone()
    return None if row is None else _user_from_row(row)


def _select_settings(connection: sqlite3.Connection, user_id: str) -> Settings | None:
    row = connection.execute(
        'SELECT record FROM settings WHERE user_id = ?', (user_id,)
    ).fetchone()
    if row is None:
        return None
    record: object = row[0]
    if not isinstance(record, bytes):
        raise StoreError('A settings row holds a record that is not bytes.')
    try:
        return decode_settings(record)
    except RecordError as exc:
        raise StoreError(f'A settings row is not a valid record: {exc}') from exc


def _expire_invitations(
    connection: sqlite3.Connection, now: str, window_start: str
) -> None:
    connection.execute('DELETE FROM partner_invitations WHERE expires_at <= ?', (now,))
    connection.execute(
        'DELETE FROM invitation_requests WHERE requested_at < ?', (window_start,)
    )


def _invitations(
    connection: sqlite3.Connection, user: User, now: str
) -> list[dict[str, str]]:
    rows = connection.execute(
        'SELECT i.id, u.email, i.expires_at FROM partner_invitations i '
        'JOIN users u ON u.id = i.inviter '
        'WHERE i.email = ? AND i.sent = 1 AND i.expires_at > ? ORDER BY i.rowid',
        (user.email, now),
    )
    return [
        dict(zip(('id', 'from', 'expires_at'), _texts(row), strict=True))
        for row in rows
    ]


def _put_settings(
    connection: sqlite3.Connection, user_id: str, settings: Settings
) -> None:
    connection.execute(
        'INSERT INTO settings (user_id, record) VALUES (?, ?) '
        'ON CONFLICT (user_id) DO UPDATE SET record = excluded.record',
        (user_id, encode_settings(settings)),
    )


def log_record_change(
    connection: sqlite3.Connection, kind: RecordKind, record_id: str, path: str
) -> None:
    connection.execute(
        'INSERT INTO changes (kind, record_id, path) VALUES (?, ?, ?)',
        (kind, record_id, path),
    )


def _insert_user(connection: sqlite3.Connection, user: User) -> None:
    connection.execute(
        f'INSERT INTO users ({_USER_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?)',
        (
            user.id,
            user.email,
            user.language,
            user.plan,
            user.created_at,
            user.updated_at,
        ),
    )


def _commit_or_none(value: object) -> str | None:
    if value is None or isinstance(value, str):
        return value
    raise StoreError('The backup progress holds a commit that is not text.')


def _scalar(connection: sqlite3.Connection, query: str, *params: object) -> int:
    row = connection.execute(query, params).fetchone()
    value = None if row is None else row[0]
    if not isinstance(value, int):
        raise StoreError(f'Expected a number from: {query}')
    return value


def _texts(row: tuple[Any, ...]) -> tuple[str, ...]:
    if not all(isinstance(value, str) for value in row):
        raise StoreError('A row holds a value that is not text.')
    return tuple(str(value) for value in row)


def users_in(connection: sqlite3.Connection) -> list[User]:
    """Validated personal records in the caller's existing transaction."""
    return [
        _user_from_row(row)
        for row in connection.execute(f'SELECT {_USER_COLUMNS} FROM users')
    ]


def billing_records_in(connection: sqlite3.Connection) -> tuple[BillingDocument, ...]:
    users = users_in(connection)
    try:
        return read_billing(connection, users)
    except RecordError as exc:
        raise StoreError(str(exc)) from exc


def _code_from_row(row: tuple[Any, ...]) -> SignInCode:
    address, code_hash, new_language, created_at, expires_at, attempts = row
    if new_language is not None and not (
        isinstance(new_language, str) and is_language(new_language)
    ):
        raise StoreError('A sign-in code holds an unknown language.')
    if not isinstance(attempts, int):
        raise StoreError('A sign-in code holds a count that is not a number.')
    texts = _texts((address, code_hash, created_at, expires_at))
    return SignInCode(
        email=texts[0],
        code_hash=texts[1],
        new_language=new_language,
        created_at=texts[2],
        expires_at=texts[3],
        attempts=attempts,
    )


class AccountStore:
    """The account database at one path. Each call opens its own connection."""

    def __init__(
        self,
        path: Path,
        *,
        clock: Callable[[], datetime] = _utc_now,
        limits: Mapping[Plan, PlanLimits] = LIMITS,
        billing_config: BillingConfig | None = None,
        billing_clock: Callable[[str], int] | None = None,
    ) -> None:
        self.path = path
        self._clock = clock
        # What each plan lets an account keep (plans.py).
        self._limits = check_limits(limits)
        self._billing_config = billing_config
        self._billing_clock = billing_clock

    @classmethod
    def open(
        cls,
        path: Path,
        *,
        clock: Callable[[], datetime] = _utc_now,
        limits: Mapping[Plan, PlanLimits] = LIMITS,
        billing_config: BillingConfig | None = None,
        billing_clock: Callable[[str], int] | None = None,
    ) -> 'AccountStore':
        """The database at `path`, brought to this app's schema.

        Refuses a missing file, a file that is no account database, a database from
        a newer version of the app, and a table of limits that misses a plan.
        """
        check_limits(limits)
        if not path.is_file():
            raise StoreError(f'No account database at {path}.')
        with account_connection(path) as connection:
            version = _user_version(connection)
            if version == 0 or _application_id(connection) != APPLICATION_ID:
                raise StoreError(f'{path} is not an account database.')
            check_database_version(connection)
            _migrate(connection, clock)
        opened = cls(
            path,
            clock=clock,
            limits=limits,
            billing_config=billing_config,
            billing_clock=billing_clock,
        )
        if billing_config is not None:
            with opened.read_transaction() as connection:
                opened._check_billing_context(connection)
        return opened

    @classmethod
    def create(
        cls,
        path: Path,
        *,
        clock: Callable[[], datetime] = _utc_now,
        limits: Mapping[Plan, PlanLimits] = LIMITS,
    ) -> 'AccountStore':
        """A new, empty database at `path`, which must not exist."""
        return cls._build(path, (), None, clock, limits)

    @classmethod
    def restore(
        cls,
        path: Path,
        accounts: Sequence[tuple[User, Settings | None]],
        *,
        head: str,
        clock: Callable[[], datetime] = _utc_now,
        limits: Mapping[Plan, PlanLimits] = LIMITS,
        billing: Sequence[BillingDocument] | None = None,
        backup_seq: int = 0,
        sequence: int = 0,
    ) -> 'AccountStore':
        """A new database at `path` holding exactly these accounts, each with its
        settings, as backed up in the Git commit `head`.

        Nothing is logged for the backup: the records came from it.
        """
        if (
            type(backup_seq) is not int
            or type(sequence) is not int
            or not 0 <= backup_seq <= sequence < 2**63 - 1
        ):
            raise StoreError('Restored backup sequence bounds are invalid.')
        if billing is None and (backup_seq or sequence):
            raise StoreError('Legacy backups contain no historical sequence bounds.')
        if billing is not None:
            try:
                validate_billing_graph(billing, [user for user, _ in accounts])
            except RecordError as exc:
                raise StoreError(str(exc)) from exc
        return cls._build(
            path, accounts, head, clock, limits, billing, backup_seq, sequence
        )

    @classmethod
    def _build(
        cls,
        path: Path,
        accounts: Sequence[tuple[User, Settings | None]],
        head: str | None,
        clock: Callable[[], datetime],
        limits: Mapping[Plan, PlanLimits],
        billing: Sequence[BillingDocument] | None = None,
        backup_seq: int = 0,
        sequence: int = 0,
    ) -> 'AccountStore':
        # Nothing is built with a table of limits that misses a plan.
        check_limits(limits)
        if path.exists():
            raise StoreError(f'{path} exists already; refusing to build over it.')
        partial = path.with_name(f'{path.name}.partial')
        # Made here and nowhere else at the same time: a second build fails at once
        # instead of sharing, or later removing, this one's file.
        try:
            descriptor = os.open(partial, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        except FileExistsError as exc:
            raise StoreError(
                f'{partial} exists: another build is under way, or one was '
                'interrupted. Remove it if none is running.'
            ) from exc
        os.close(descriptor)
        try:
            with account_connection(partial) as connection:
                connection.execute(f'PRAGMA application_id = {APPLICATION_ID}')
                _migrate(connection, clock)
                connection.execute('BEGIN IMMEDIATE')
                try:
                    if (
                        billing is not None
                        and _user_version(connection) < BILLING_SCHEMA_VERSION
                    ):
                        for statement in BILLING_SCHEMA_5:
                            connection.execute(statement)
                        connection.execute(
                            f'PRAGMA user_version = {BILLING_SCHEMA_VERSION}'
                        )
                    for user, settings in accounts:
                        _insert_user(connection, user)
                        if settings is not None:
                            _put_settings(connection, user.id, settings)
                    connection.execute(
                        'UPDATE backup_progress SET head = ?, backed_up_seq = ? WHERE id = 1',
                        (head, backup_seq),
                    )
                    if billing is not None:
                        connection.execute('DELETE FROM billing_runtime')
                        restore_billing(connection, billing)
                        connection.execute(
                            "DELETE FROM sqlite_sequence WHERE name = 'changes'"
                        )
                        connection.execute(
                            "INSERT INTO sqlite_sequence (name,seq) VALUES ('changes',?)",
                            (sequence,),
                        )
                        require_billing_layout(
                            connection,
                            LEGACY_MIGRATIONS,
                            _layout_upgrades(_user_version(connection)),
                        )
                        read_billing(connection, [user for user, _ in accounts])
                except BaseException:
                    connection.execute('ROLLBACK')
                    raise
                connection.execute('COMMIT')
            _prepare_journal(partial)
            # A hard link moves it into place only if nothing is there yet.
            os.link(partial, path)
        except sqlite3.IntegrityError as exc:
            partial.unlink(missing_ok=True)
            raise StoreError(f'The records cannot form one database: {exc}') from exc
        except BaseException:
            partial.unlink(missing_ok=True)
            raise
        partial.unlink()
        _fsync_directory(path.parent)
        return cls(path, clock=clock, limits=limits)

    def schema_version(self) -> int:
        with self.read_transaction() as connection:
            return _user_version(connection)

    def billing_records(self) -> tuple[BillingDocument, ...]:
        with self.read_transaction() as connection:
            if _user_version(connection) < BILLING_SCHEMA_VERSION:
                return ()
            return billing_records_in(connection)

    def financially_managed(self) -> bool:
        with self.read_transaction() as connection:
            return self._financially_managed_in(connection)

    @staticmethod
    def _financially_managed_in(connection: sqlite3.Connection) -> bool:
        if _user_version(connection) < BILLING_SCHEMA_VERSION:
            return False
        return any(
            connection.execute(f'SELECT 1 FROM {table} LIMIT 1').fetchone() is not None
            for table in (
                'billing_records',
                'billing_resources',
                'billing_jobs',
                'billing_leases',
            )
        )

    def limits(self, plan: Plan) -> PlanLimits:
        """What the plan lets an account keep (plans.py)."""
        return self._limits[plan]

    def _check_billing_context(self, connection: sqlite3.Connection) -> None:
        if self._billing_config is None:
            return
        if (
            connection.execute(
                "SELECT 1 FROM users WHERE plan != 'free' LIMIT 1"
            ).fetchone()
            is not None
        ):
            raise BillingHold('legacy_identity_ambiguous')
        records = billing_records_in(connection)
        scope = next(
            (record for record in records if isinstance(record, ScopeRecord)), None
        )
        if scope is not None:
            check_scope(self._billing_config, scope)

    def _billing_state(
        self, connection: sqlite3.Connection, user_id: str
    ) -> tuple[ScopeRecord, AccountBillingRecord | None, str, bool]:
        config = self._billing_config
        if config is None:
            raise BillingReadOnly('The financial context is not configured.')
        self._check_billing_context(connection)
        records = billing_records_in(connection)
        scope = next(
            (record for record in records if isinstance(record, ScopeRecord)), None
        )
        if scope is None:
            raise BillingHold('unverified')
        check_scope(config, scope)
        owner = next(
            (
                record
                for record in records
                if isinstance(record, AccountBillingRecord) and record.id == user_id
            ),
            None,
        )
        runtime = connection.execute(
            'SELECT epoch,ready FROM billing_runtime WHERE id=1'
        ).fetchone()
        if runtime is None:
            raise BillingHold('unverified')
        return scope, owner, runtime[0], runtime[1] == 1

    def _billing_basis(self, user_id: str) -> _BillingBasis | None:
        if self._billing_config is None:
            return None
        with self.read_transaction() as connection:
            _, owner, epoch, ready = self._billing_state(connection, user_id)
            if not ready:
                raise BillingHold('unverified')
            clock_id = None if owner is None else owner.test_clock_id
            revision = None if owner is None else owner.revision
        frozen = None
        if clock_id is not None:
            if self._billing_clock is None:
                raise BillingHold('clock_unavailable')
            # The only provider call in this path occurs outside every SQL lock.
            frozen = self._billing_clock(clock_id)
            if type(frozen) is not int or frozen < 0:
                raise BillingHold('clock_unavailable')
        return _BillingBasis(epoch, revision, clock_id, frozen)

    def _capacity_in(
        self, connection: sqlite3.Connection, user: User, basis: _BillingBasis | None
    ) -> tuple[Access | None, PlanLimits]:
        if self._billing_config is None:
            if self._financially_managed_in(connection):
                raise BillingReadOnly('The financial context is not configured.')
            return None, self._limits[user.plan]
        scope, owner, epoch, ready = self._billing_state(connection, user.id)
        revision = None if owner is None else owner.revision
        clock_id = None if owner is None else owner.test_clock_id
        if basis is None or (basis.epoch, basis.owner_revision, basis.clock_id) != (
            epoch,
            revision,
            clock_id,
        ):
            raise BillingHold('uncertain_operation')
        now = int(self._clock().timestamp()) if clock_id is None else basis.frozen_time
        if now is None:
            raise BillingHold('clock_unavailable')
        access = effective_access(scope, owner, now=now, ready=ready)
        return access, PlanLimits(
            self._limits[user.plan].couples_per_chart, access.chart_limit
        )

    def capacity(self, user_id: str) -> tuple[Access | None, PlanLimits]:
        """Display uses the same predicate and a newly observed native clock."""
        basis = self._billing_basis(user_id)
        with self.read_transaction() as connection:
            user = user_in(connection, 'id', user_id)
            if user is None:
                raise UnknownUser('No account has that id.')
            return self._capacity_in(connection, user, basis)

    @contextmanager
    def _write(
        self, *, backup_progress: bool = False
    ) -> Generator[sqlite3.Connection, None, None]:
        with account_connection(self.path) as connection:
            connection.execute('BEGIN IMMEDIATE')
            try:
                version = check_database_version(connection)
                if (
                    version > SCHEMA_VERSION
                    or (
                        self._financially_managed_in(connection)
                        and self._billing_config is None
                    )
                ) and not backup_progress:
                    raise BillingReadOnly(
                        'This release can read, export and back up billing records; '
                        'business changes require the billing writer.'
                    )
                if self._billing_config is not None and not backup_progress:
                    self._check_billing_context(connection)
                yield connection
            except BaseException:
                connection.execute('ROLLBACK')
                raise
            connection.execute('COMMIT')

    @contextmanager
    def read_transaction(self) -> Generator[sqlite3.Connection, None, None]:
        # One transaction, so every query sees the same moment.
        with account_connection(self.path) as connection:
            connection.execute('BEGIN')
            try:
                check_database_version(connection)
                yield connection
            finally:
                connection.execute('ROLLBACK')

    def _now(self) -> str:
        return timestamp(self._clock())

    # ── Users ──

    def create_user(self, email: str, language: str) -> User:
        """A new free account. Raises EmailTaken if the address has one already."""
        if not is_language(language):
            raise RecordError(f'Unknown language: {language!r}.')
        now = self._now()
        user = User(
            id=new_id(),
            email=normalize_email(email),
            language=language,
            plan='free',
            created_at=now,
            updated_at=now,
        )
        with self._write() as connection:
            if user_in(connection, 'email', user.email) is not None:
                raise EmailTaken('An account with that email address exists.')
            _insert_user(connection, user)
            log_record_change(connection, 'user', user.id, user_path(user.id))
        return user

    def user_by_email(self, email: str) -> User | None:
        with self.read_transaction() as connection:
            return user_in(connection, 'email', normalize_email(email))

    def user_by_id(self, user_id: str) -> User | None:
        if not is_id(user_id):
            return None
        with self.read_transaction() as connection:
            return user_in(connection, 'id', user_id)

    def users(self) -> list[User]:
        """Every account, in id order."""
        with self.read_transaction() as connection:
            rows = connection.execute(
                f'SELECT {_USER_COLUMNS} FROM users ORDER BY id'
            ).fetchall()
        return [_user_from_row(row) for row in rows]

    def set_language(self, user_id: str, language: str) -> User:
        if not is_language(language):
            raise RecordError(f'Unknown language: {language!r}.')
        return self._update_user(user_id, language=language)

    def set_plan(self, user_id: str, plan: str) -> User:
        if not is_plan(plan):
            raise RecordError(f'Unknown plan: {plan!r}.')
        return self._update_user(user_id, plan=plan)

    def _update_user(
        self,
        user_id: str,
        *,
        language: Language | None = None,
        plan: Plan | None = None,
    ) -> User:
        if self._billing_config is not None and plan is not None and plan != 'free':
            raise BillingHold('legacy_identity_ambiguous')
        with self._write() as connection:
            current = user_in(connection, 'id', user_id)
            if current is None:
                raise UnknownUser('No account has that id.')
            changed = replace(
                current,
                language=current.language if language is None else language,
                plan=current.plan if plan is None else plan,
            )
            if changed == current:
                return current
            # Each change moves updated_at past the last, even within one second or with
            # the clock gone back: of two answers about the account, a page keeps the
            # later change's.
            after = timestamp(
                parse_timestamp(current.updated_at) + timedelta(seconds=1)
            )
            changed = replace(changed, updated_at=max(self._now(), after))
            connection.execute(
                'UPDATE users SET language = ?, plan = ?, updated_at = ? WHERE id = ?',
                (changed.language, changed.plan, changed.updated_at, changed.id),
            )
            log_record_change(connection, 'user', changed.id, user_path(changed.id))
        return changed

    def delete_user(self, user_id: str) -> None:
        """Deletes the account, its sessions and its address's sign-in code.

        The record of codes asked for stays until it is an hour old, as for any
        address: deleting the account must not reset the hourly limits, or deleting
        and creating it again would send emails without end."""
        with self._write() as connection:
            if self._billing_config is not None:
                _, owner, _, ready = self._billing_state(connection, user_id)
                if not ready:
                    raise BillingHold('unverified')
                if owner is not None:
                    raise BillingHold('deleted_owner')
            user = user_in(connection, 'id', user_id)
            if user is None:
                raise UnknownUser('No account has that id.')
            # Sessions go with the user (ON DELETE CASCADE).
            connection.execute('DELETE FROM users WHERE id = ?', (user.id,))
            connection.execute(
                'DELETE FROM sign_in_codes WHERE email = ?', (user.email,)
            )
            if _user_version(connection) >= INVITATION_SCHEMA_VERSION:
                connection.execute(
                    'DELETE FROM partner_invitations WHERE email = ?', (user.email,)
                )
            log_record_change(connection, 'user', user.id, user_path(user.id))

    # ── Settings ──

    def settings(self, user_id: str) -> Settings | None:
        """The account's settings for Today; None if it has set nothing."""
        with self.read_transaction() as connection:
            return _select_settings(connection, user_id)

    # Each change names the settings it was made from by their `updated_at`, None for
    # an account that had none: a change made from settings that have changed since
    # raises SettingsChanged and changes nothing, so one tab never undoes another's.

    def save_chart(
        self,
        user_id: str,
        birth: Birth,
        read: str | None,
        *,
        mine: bool = False,
        couple_with: str | None = None,
    ) -> tuple[Settings | None, str]:
        """Keeps a birth in the account's library, after the last, under a new id; in
        the same write, marks it as the person's own (`mine`) or pairs it with a saved
        chart (`couple_with`). The settings after, and the id. ChartLimit if the library
        is full, DuplicateChart if the birth is saved already, and UnknownChart or
        CoupleLimit for a chart it cannot pair with: each changes nothing."""
        chart_id = new_id()

        def save(
            settings: Settings, limits: PlanLimits, _: sqlite3.Connection
        ) -> Settings:
            saved = _with_chart(settings, SavedChart(chart_id, birth), limits)
            if couple_with is not None:
                saved = _paired(saved, (couple_with, chart_id), limits)
            return _marked(saved, chart_id, limits) if mine else saved

        return self._update_settings_in_plan(
            user_id, read, save, adds_chart=True
        ), chart_id

    def update_chart(
        self, user_id: str, chart_id: str, birth: Birth, read: str | None
    ) -> Settings | None:
        """Corrects a saved chart's birth; it keeps its id, and its place as the
        person's own chart and in a couple. UnknownChart if the account keeps none with
        that id, DuplicateChart if another saved chart has that birth."""

        def update(settings: Settings) -> Settings:
            _saved(settings, chart_id)
            _not_saved_elsewhere(settings, birth, chart_id)
            return replace(
                settings,
                charts=tuple(
                    SavedChart(chart.id, birth) if chart.id == chart_id else chart
                    for chart in settings.charts
                ),
            )

        return self._update_settings(user_id, read, update)

    def rename_chart(
        self, user_id: str, chart_id: str, name: str | None, read: str | None
    ) -> Settings | None:
        """Renames a saved chart, or leaves it unnamed; its birth is not charted again, so
        a chart the engine no longer charts can still be renamed. UnknownChart if there
        is no such chart."""

        def rename(settings: Settings) -> Settings:
            chart = _saved(settings, chart_id)
            return replace(
                settings,
                charts=tuple(
                    SavedChart(chart_id, replace(chart.birth, name=name))
                    if each.id == chart_id
                    else each
                    for each in settings.charts
                ),
            )

        return self._update_settings(user_id, read, rename)

    def delete_chart(
        self, user_id: str, chart_id: str, read: str | None
    ) -> Settings | None:
        """Removes a saved chart: it leaves each of its couples, and stops being the
        person's own or a partner waiting for a couple. UnknownChart if there is none."""

        def delete(settings: Settings) -> Settings:
            _saved(settings, chart_id)
            return replace(
                settings,
                charts=tuple(
                    chart for chart in settings.charts if chart.id != chart_id
                ),
                couples=tuple(
                    couple
                    for couple in settings.couples
                    if chart_id not in couple.charts
                ),
                my_chart=None if settings.my_chart == chart_id else settings.my_chart,
                pending_partner=None
                if settings.pending_partner == chart_id
                else settings.pending_partner,
            )

        return self._update_settings(user_id, read, delete)

    def set_my_chart(
        self, user_id: str, chart_id: str, read: str | None
    ) -> Settings | None:
        """Marks a saved chart as the person's own. A partner kept from before accounts
        kept charts pairs with it now, unless the two are a couple already or the plan
        allows neither another couple. UnknownChart if there is no such chart."""
        return self._update_settings_in_plan(
            user_id, read, lambda s, limits, _: _marked(s, chart_id, limits)
        )

    def clear_my_chart(self, user_id: str, read: str | None) -> Settings | None:
        """No saved chart is the person's own any more."""
        return self._update_settings(user_id, read, lambda s: replace(s, my_chart=None))

    def add_couple(
        self, user_id: str, charts: tuple[str, str], read: str | None
    ) -> Settings | None:
        """Pairs two saved charts. UnknownChart if either is not kept, DuplicateCouple if
        they are a couple already, and CoupleLimit if either is in as many couples as
        the account's plan allows."""
        return self._update_settings_in_plan(
            user_id, read, lambda s, limits, _: _paired(s, charts, limits)
        )

    def delete_couple(
        self, user_id: str, couple_id: str, read: str | None
    ) -> Settings | None:
        """Parts a couple; both charts stay in the library. UnknownCouple if the
        account has no couple with that id."""

        def part(settings: Settings) -> Settings:
            if all(couple.id != couple_id for couple in settings.couples):
                raise UnknownCouple('The account has no couple with that id.')
            return replace(
                settings,
                couples=tuple(c for c in settings.couples if c.id != couple_id),
            )

        return self._update_settings(user_id, read, part)

    def put_place(
        self, user_id: str, place: Place, read: str | None
    ) -> Settings | None:
        """Keeps where the person is."""
        return self._update_settings(user_id, read, lambda s: replace(s, place=place))

    def delete_place(self, user_id: str, read: str | None) -> Settings | None:
        """Forgets where the person is, if the account keeps it."""
        return self._update_settings(user_id, read, lambda s: replace(s, place=None))

    def set_schools(
        self, user_id: str, chosen: Mapping[str, str | None], read: str | None
    ) -> Settings | None:
        """Chooses the school for any of the three settings, by name: a preset, or
        None to follow the default again. The settings not named stay."""
        unknown = set(chosen) - {'favourable', 'season', 'transits'}
        if unknown:
            raise RecordError(f'Unknown settings: {sorted(unknown)}.')

        def choose(settings: Settings) -> Settings:
            now = settings.schools
            return replace(
                settings,
                schools=ChosenSchools(
                    favourable=cast(
                        FavourableSchool | None,
                        chosen.get('favourable', now.favourable),
                    ),
                    season=cast(SeasonSchool | None, chosen.get('season', now.season)),
                    transits=cast(
                        TransitSchool | None, chosen.get('transits', now.transits)
                    ),
                ),
            )

        return self._update_settings(user_id, read, choose)

    def _update_settings(
        self, user_id: str, read: str | None, change: Callable[[Settings], Settings]
    ) -> Settings | None:
        """Applies a change to the account's settings, or to the defaults for an
        account that has set nothing, and logs it for the backup, in one write; the
        settings after it. A change that changes nothing writes nothing, and an
        account left with the defaults it had keeps no settings (None). SettingsChanged
        if the settings are no longer the ones `read` names."""
        return self._update_settings_in_plan(
            user_id, read, lambda settings, _limits, _: change(settings)
        )

    def _update_settings_in_plan(
        self,
        user_id: str,
        read: str | None,
        change: Callable[[Settings, PlanLimits, sqlite3.Connection], Settings],
        *,
        adds_chart: bool = False,
    ) -> Settings | None:
        """As _update_settings, for a change bound by the account's plan: it is given
        what the plan lets the account keep, read in the same write as the settings."""
        basis = self._billing_basis(user_id) if adds_chart else None
        with self._write() as connection:
            user = user_in(connection, 'id', user_id)
            if user is None:
                raise UnknownUser('No account has that id.')
            current = _select_settings(connection, user.id)
            if (None if current is None else current.updated_at) != read:
                raise SettingsChanged('The settings changed since they were read.')
            now = self._now()
            base = current or no_settings(now)
            limits = self._limits[user.plan]
            if adds_chart:
                access, limits = self._capacity_in(connection, user, basis)
                if access is not None and access.status in ('deleting', 'deleted'):
                    raise BillingHold('deleted_owner')
            changed = change(base, limits, connection)
            if changed == base:
                return current
            if current is not None:
                changed = replace(changed, updated_at=_next_version(current, now))
            # A pending invitation may share only the two births as invited.
            if base.couples and _user_version(connection) >= INVITATION_SCHEMA_VERSION:
                for (couple,) in connection.execute(
                    'SELECT couple FROM partner_invitations WHERE inviter = ?',
                    (user.id,),
                ).fetchall():
                    if _partners(base, couple) != _partners(changed, couple):
                        connection.execute(
                            'DELETE FROM partner_invitations WHERE inviter = ? AND couple = ?',
                            (user.id, couple),
                        )
            _put_settings(connection, user.id, changed)
            log_record_change(connection, 'user', user.id, user_path(user.id))
        return changed

    # ── Partner invitations ──

    def invite_partner(
        self,
        user: User,
        couple_id: str,
        email: str,
        read: str | None,
        *,
        address_hash: str,
        client_hash: str,
        window_start: str,
        per_address: int,
        per_client: int,
    ) -> str:
        """Replace this couple's invitation. It becomes visible only after delivery."""
        address = normalize_email(email)
        if address == user.email:
            raise InvitationRefused('Enter your partner’s email address, not your own.')
        with self._write() as connection:
            if user_in(connection, 'id', user.id) is None:
                raise UnknownUser('No account has that id.')
            settings = _select_settings(connection, user.id)
            if (None if settings is None else settings.updated_at) != read:
                raise SettingsChanged('The settings changed since they were read.')
            if settings is None or _partners(settings, couple_id) is None:
                raise UnknownCouple('Choose a couple that includes your own chart.')
            if any(c.id == couple_id and c.joined for c in settings.couples):
                raise InvitationRefused(
                    'Your partner has joined already: both accounts keep this couple.'
                )
            now = self._clock()
            _expire_invitations(connection, timestamp(now), window_start)
            if (
                _scalar(
                    connection,
                    'SELECT COUNT(*) FROM invitation_requests WHERE address_hash = ?',
                    address_hash,
                )
                >= per_address
                or _scalar(
                    connection,
                    'SELECT COUNT(*) FROM invitation_requests WHERE client_hash = ?',
                    client_hash,
                )
                >= per_client
            ):
                raise InvitationLimit('Too many invitations. Try again within an hour.')
            connection.execute(
                'INSERT INTO invitation_requests VALUES (?, ?, ?)',
                (address_hash, client_hash, timestamp(now)),
            )
            invitation = new_id()
            connection.execute(
                'INSERT OR REPLACE INTO partner_invitations '
                '(id, inviter, couple, email, expires_at, sent) VALUES (?, ?, ?, ?, ?, 0)',
                (
                    invitation,
                    user.id,
                    couple_id,
                    address,
                    timestamp(now + INVITATION_LIFETIME),
                ),
            )
        return invitation

    def finish_invitation(self, invitation: str, *, sent: bool) -> None:
        """Mail runs outside the write lock. Never touch a newer invitation."""
        with self._write() as connection:
            if not sent:
                connection.execute(
                    'DELETE FROM partner_invitations WHERE id = ?', (invitation,)
                )
            elif not connection.execute(
                'UPDATE partner_invitations SET sent = 1 WHERE id = ?', (invitation,)
            ).rowcount:
                raise SettingsChanged('The invitation changed while sending.')

    def invitations(self, user: User) -> list[dict[str, str]]:
        with self.read_transaction() as connection:
            return _invitations(connection, user, self._now())

    def answer_invitation(
        self, user_id: str, invitation: str, read: str | None, *, accept: bool
    ) -> Settings | None:
        """Consume once, in the same write as both charts and the reciprocal couple."""

        def answer(
            settings: Settings, limits: PlanLimits, connection: sqlite3.Connection
        ) -> Settings:
            row = connection.execute(
                'DELETE FROM partner_invitations WHERE id = ? '
                'AND email = (SELECT email FROM users WHERE id = ?) '
                'AND sent = 1 AND expires_at > ? RETURNING inviter, couple',
                (invitation, user_id, self._now()),
            ).fetchone()
            if row is None:
                raise SettingsChanged('This invitation is no longer available.')
            if not accept:
                return settings
            inviter, couple = _texts(row)
            theirs = _select_settings(connection, inviter)
            births = _partners(theirs, couple)
            if theirs is None or births is None:
                raise StoreError('The invited couple is missing.')
            mine, partner = births
            own = settings.chart_of(mine)
            if settings.my_chart is not None and (
                own is None or settings.my_chart != own.id
            ):
                raise InvitationRefused('The invitation does not match your own chart.')
            if settings.pending_partner is not None:
                raise InvitationRefused(
                    'Mark your own chart before accepting this invitation.'
                )
            if own is None:
                own = SavedChart(new_id(), mine)
                settings = _with_chart(settings, own, limits)
            other = settings.chart_of(partner)
            if other is None:
                other = SavedChart(new_id(), partner)
                settings = _with_chart(settings, other, limits)
            settings = _marked(settings, own.id, limits)
            if settings.couple_between(own.id, other.id) is None:
                settings = _paired(settings, (own.id, other.id), limits)
            ours = settings.couple_between(own.id, other.id)
            if ours is None:
                raise StoreError('The accepted couple is missing.')
            # Both accounts keep the couple now: it is joined on both, so neither is
            # offered to invite the other again, and an invitation this person sent
            # the inviter for it is withdrawn.
            connection.execute(
                'DELETE FROM partner_invitations WHERE inviter = ? AND couple = ?',
                (user_id, ours.id),
            )
            joined = _joined(theirs, couple)
            if joined != theirs:
                _put_settings(
                    connection,
                    inviter,
                    replace(joined, updated_at=_next_version(theirs, self._now())),
                )
                log_record_change(connection, 'user', inviter, user_path(inviter))
            return _joined(settings, ours.id)

        return self._update_settings_in_plan(user_id, read, answer, adds_chart=accept)

    def partner_invites(
        self, user: User, settings: Settings | None
    ) -> list[PartnerInvite]:
        """The couples of the person's own chart whose partner they may invite, in the
        order formed: none joined, and none whose partner has invited them, unless they
        invited the partner first. Each with the invitation sent for it and still
        waiting, if there is one."""
        if settings is None or settings.my_chart is None:
            return []
        mine = settings.my_chart
        own = _saved(settings, mine).birth.chart_key()
        with self.read_transaction() as connection:
            now = self._now()
            sent = {
                couple: (email, expires_at)
                for couple, email, expires_at in (
                    _texts(row)
                    for row in connection.execute(
                        'SELECT couple, email, expires_at FROM partner_invitations '
                        'WHERE inviter = ? AND sent = 1 AND expires_at > ?',
                        (user.id, now),
                    )
                )
            }
            # The partner invited this person to this couple: their invitation is the
            # one to answer, in Saved charts.
            invited: set[str] = set()
            for inviter, couple in (
                _texts(row)
                for row in connection.execute(
                    'SELECT inviter, couple FROM partner_invitations '
                    'WHERE email = ? AND sent = 1 AND expires_at > ?',
                    (user.email, now),
                )
            ):
                births = _partners(_select_settings(connection, inviter), couple)
                if births is None or births[0].chart_key() != own:
                    continue
                partner = settings.chart_of(births[1])
                pair = (
                    None
                    if partner is None
                    else settings.couple_between(mine, partner.id)
                )
                if pair is not None:
                    invited.add(pair.id)
        return [
            PartnerInvite(
                couple=couple.id,
                partner=next(chart for chart in couple.charts if chart != mine),
                sent_to=sent[couple.id][0] if couple.id in sent else None,
                expires_at=sent[couple.id][1] if couple.id in sent else None,
            )
            for couple in settings.couples_of(mine)
            if not couple.joined and (couple.id in sent or couple.id not in invited)
        ]

    # ── Sessions ──

    def create_session(self, session: Session) -> bool:
        """Keeps a session for its account, in the same statement that finds the
        account: False, and no session, if the account is gone."""
        with self._write() as connection:
            created = connection.execute(
                'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) '
                'SELECT ?, id, ?, ? FROM users WHERE id = ?',
                (
                    session.token_hash,
                    session.created_at,
                    session.expires_at,
                    session.user_id,
                ),
            ).rowcount
        return created == 1

    def session(self, token_hash: str) -> Session | None:
        with self.read_transaction() as connection:
            row = connection.execute(
                'SELECT token_hash, user_id, created_at, expires_at FROM sessions '
                'WHERE token_hash = ?',
                (token_hash,),
            ).fetchone()
        if row is None:
            return None
        texts = _texts(row)
        return Session(
            token_hash=texts[0],
            user_id=texts[1],
            created_at=texts[2],
            expires_at=texts[3],
        )

    def session_and_user(self, token_hash: str) -> tuple[Session, User] | None:
        """A session and its account, read in one query, or None if either is gone:
        an account deleted meanwhile takes its sessions with it."""
        with self.read_transaction() as connection:
            row = connection.execute(
                'SELECT s.token_hash, s.user_id, s.created_at, s.expires_at, '
                'u.id, u.email, u.language, u.plan, u.created_at, u.updated_at '
                'FROM sessions AS s JOIN users AS u ON u.id = s.user_id '
                'WHERE s.token_hash = ?',
                (token_hash,),
            ).fetchone()
        if row is None:
            return None
        texts = _texts(row[:4])
        session = Session(
            token_hash=texts[0],
            user_id=texts[1],
            created_at=texts[2],
            expires_at=texts[3],
        )
        return session, _user_from_row(row[4:])

    def extend_session(self, token_hash: str, expires_at: str, now: str) -> bool:
        """Extends a session that is still live at `now`; False if it is gone or has
        ended meanwhile."""
        with self._write() as connection:
            extended = connection.execute(
                'UPDATE sessions SET expires_at = ? '
                'WHERE token_hash = ? AND expires_at > ?',
                (expires_at, token_hash, now),
            ).rowcount
        return extended == 1

    def end_expired_session(self, token_hash: str, now: str) -> bool:
        """Deletes a session if it has ended by `now`; False if it is gone, or a
        request renewed it meanwhile and it is kept."""
        with self._write() as connection:
            ended = connection.execute(
                'DELETE FROM sessions WHERE token_hash = ? AND expires_at <= ?',
                (token_hash, now),
            ).rowcount
        return ended == 1

    def delete_session(self, token_hash: str) -> None:
        with self._write() as connection:
            connection.execute(
                'DELETE FROM sessions WHERE token_hash = ?', (token_hash,)
            )

    def delete_sessions(self, user_id: str) -> int:
        """Signs the account out everywhere; returns how many sessions ended."""
        with self._write() as connection:
            return connection.execute(
                'DELETE FROM sessions WHERE user_id = ?', (user_id,)
            ).rowcount

    def delete_expired(self, now: str, requests_before: str) -> None:
        """Drops sessions and codes past their time, and the record of codes and
        charts asked for before `requests_before`, the start of the hourly limits'
        window."""
        with self._write() as connection:
            connection.execute('DELETE FROM sessions WHERE expires_at <= ?', (now,))
            connection.execute(
                'DELETE FROM sign_in_codes WHERE expires_at <= ?', (now,)
            )
            connection.execute(
                'DELETE FROM code_requests WHERE requested_at < ?', (requests_before,)
            )
            connection.execute(
                'DELETE FROM chart_requests WHERE requested_at < ?', (requests_before,)
            )
            if _user_version(connection) >= INVITATION_SCHEMA_VERSION:
                _expire_invitations(connection, now, requests_before)

    def account_data(self, user_id: str) -> dict[str, Any]:
        """Everything kept for an account, read at one moment: its record and its
        settings, its sessions and its address's sign-in code (without their hashes),
        and the record of codes asked for, with the client addresses they came from."""
        with self.read_transaction() as connection:
            user = user_in(connection, 'id', user_id)
            if user is None:
                raise UnknownUser('No account has that id.')
            settings = _select_settings(connection, user.id)
            sessions = connection.execute(
                'SELECT created_at, expires_at FROM sessions WHERE user_id = ? '
                'ORDER BY created_at, expires_at',
                (user.id,),
            ).fetchall()
            code = connection.execute(
                'SELECT created_at, expires_at, attempts FROM sign_in_codes '
                'WHERE email = ?',
                (user.email,),
            ).fetchone()
            requests = connection.execute(
                'SELECT requested_at, client FROM code_requests WHERE email = ? '
                'ORDER BY requested_at, id',
                (user.email,),
            ).fetchall()
            invitations: dict[str, Any] = {}
            if _user_version(connection) >= INVITATION_SCHEMA_VERSION:
                now = self._now()
                received = _invitations(connection, user, now)
                sent = connection.execute(
                    'SELECT couple, email, expires_at FROM partner_invitations '
                    'WHERE inviter = ? AND sent = 1 AND expires_at > ? ORDER BY couple',
                    (user.id, now),
                ).fetchall()
                if received or sent:
                    invitations['partner_invitations'] = {
                        'received': received,
                        'sent': [
                            dict(
                                zip(
                                    ('couple', 'email', 'expires_at'),
                                    _texts(row),
                                    strict=True,
                                )
                            )
                            for row in sent
                        ],
                    }
        sign_in_code: dict[str, Any] | None = None
        if code is not None:
            created_at, expires_at = _texts(code[:2])
            sign_in_code = {
                'attempts': code[2],
                'created_at': created_at,
                'expires_at': expires_at,
            }
        return {
            **invitations,
            'account': {
                'created_at': user.created_at,
                'email': user.email,
                'id': user.id,
                'language': user.language,
                'plan': user.plan,
                'updated_at': user.updated_at,
            },
            'code_requests': [
                dict(zip(('requested_at', 'client'), _texts(row), strict=True))
                for row in requests
            ],
            'sessions': [
                dict(zip(('created_at', 'expires_at'), _texts(row), strict=True))
                for row in sessions
            ],
            'settings': None if settings is None else settings_value(settings),
            'sign_in_code': sign_in_code,
        }

    # ── Sign-in codes ──

    def put_code(self, code: SignInCode) -> None:
        """Keeps this code for its address, replacing any earlier one."""
        with self._write() as connection:
            connection.execute(
                'INSERT OR REPLACE INTO sign_in_codes '
                '(email, code_hash, new_language, created_at, expires_at, attempts) '
                'VALUES (?, ?, ?, ?, ?, ?)',
                (
                    code.email,
                    code.code_hash,
                    code.new_language,
                    code.created_at,
                    code.expires_at,
                    code.attempts,
                ),
            )

    def code(self, email: str) -> SignInCode | None:
        with self.read_transaction() as connection:
            row = connection.execute(
                'SELECT email, code_hash, new_language, created_at, expires_at, '
                'attempts FROM sign_in_codes WHERE email = ?',
                (email,),
            ).fetchone()
        return None if row is None else _code_from_row(row)

    def take_code(
        self, email: str, code_hash: str, now: str, tries: int
    ) -> SignInCode | None:
        """The address's code if `code_hash` is its hash and it is still good, used
        up by being taken. A wrong try is counted, and the code is dropped at
        `tries` wrong ones. All in one write, so two tries never race."""
        with self._write() as connection:
            row = connection.execute(
                'SELECT email, code_hash, new_language, created_at, expires_at, '
                'attempts FROM sign_in_codes WHERE email = ?',
                (email,),
            ).fetchone()
            if row is None:
                return None
            code = _code_from_row(row)
            if code.expires_at <= now:
                connection.execute(
                    'DELETE FROM sign_in_codes WHERE email = ?', (email,)
                )
                return None
            if not hmac.compare_digest(code.code_hash, code_hash):
                if code.attempts + 1 >= tries:
                    connection.execute(
                        'DELETE FROM sign_in_codes WHERE email = ?', (email,)
                    )
                else:
                    connection.execute(
                        'UPDATE sign_in_codes SET attempts = attempts + 1 '
                        'WHERE email = ?',
                        (email,),
                    )
                return None
            connection.execute('DELETE FROM sign_in_codes WHERE email = ?', (email,))
        return code

    def delete_code(self, email: str) -> None:
        with self._write() as connection:
            connection.execute('DELETE FROM sign_in_codes WHERE email = ?', (email,))

    def allow_code_request(
        self,
        email: str,
        client: str,
        now: str,
        window_start: str,
        per_address: int,
        per_client: int,
    ) -> bool:
        """Records a request for a code unless the address or the client has made
        its limit of requests since `window_start`. Refused requests are not
        counted, so asking again cannot lengthen a wait."""
        with self._write() as connection:
            connection.execute(
                'DELETE FROM code_requests WHERE requested_at < ?', (window_start,)
            )
            by_address = _scalar(
                connection,
                'SELECT COUNT(*) FROM code_requests WHERE email = ?',
                email,
            )
            by_client = _scalar(
                connection,
                'SELECT COUNT(*) FROM code_requests WHERE client = ?',
                client,
            )
            if by_address >= per_address or by_client >= per_client:
                return False
            connection.execute(
                'INSERT INTO code_requests (email, client, requested_at) '
                'VALUES (?, ?, ?)',
                (email, client, now),
            )
        return True

    def allow_chart_request(
        self, client: str, now: str, window_start: str, per_client: int
    ) -> bool:
        """Records a request for a first chart unless the client has made its limit
        of requests since `window_start`. Refused requests are not counted, so asking
        again cannot lengthen a wait."""
        with self._write() as connection:
            connection.execute(
                'DELETE FROM chart_requests WHERE requested_at < ?', (window_start,)
            )
            made = _scalar(
                connection,
                'SELECT COUNT(*) FROM chart_requests WHERE client = ?',
                client,
            )
            if made >= per_client:
                return False
            connection.execute(
                'INSERT INTO chart_requests (client, requested_at) VALUES (?, ?)',
                (client, now),
            )
        return True

    # ── Backup ──

    def backup_snapshot(self) -> BackupSnapshot:
        """Every record changed since the last backup, as it is now."""
        with self.read_transaction() as connection:
            after = _scalar(
                connection, 'SELECT backed_up_seq FROM backup_progress WHERE id = 1'
            )
            # Backed-up changes are pruned, so the log alone may be empty.
            through = max(
                after,
                _scalar(connection, 'SELECT COALESCE(MAX(seq), 0) FROM changes'),
            )
            sequence = _scalar(
                connection,
                "SELECT COALESCE((SELECT seq FROM sqlite_sequence WHERE name='changes'),0)",
            )
            if sequence < through:
                raise StoreError(
                    'The change-log sequence is below its backup high-water.'
                )
            future = _user_version(connection) >= BILLING_SCHEMA_VERSION
            financial = (
                {r.id: r for r in billing_records_in(connection)} if future else {}
            )
            rows = connection.execute(
                'SELECT kind, record_id, path FROM changes '
                'WHERE seq > ? AND seq <= ? ORDER BY seq',
                (after, through),
            ).fetchall()
            latest: dict[str, tuple[str, str]] = {}
            for kind, record_id, path in rows:
                if kind not in (
                    ('user', 'billing') if future else ('user',)
                ) or not isinstance(record_id, str):
                    raise StoreError(
                        f'The change log holds an unknown record: {kind!r}.'
                    )
                expected = (
                    user_path(record_id) if kind == 'user' else billing_path(record_id)
                )
                if not isinstance(path, str) or path != expected:
                    raise StoreError(
                        "The change log holds a path that is not the record's."
                    )
                latest[path] = (kind, record_id)
            changes = tuple(
                RecordChange(
                    path=path,
                    user=user_in(connection, 'id', record_id)
                    if kind == 'user'
                    else None,
                    settings=_select_settings(connection, record_id)
                    if kind == 'user'
                    else None,
                    billing=financial.get(record_id) if kind == 'billing' else None,
                )
                for path, (kind, record_id) in sorted(latest.items())
            )
            user_count = _scalar(connection, 'SELECT COUNT(*) FROM users')
            row = connection.execute(
                'SELECT head, pending_head, squash_of FROM backup_progress WHERE id = 1'
            ).fetchone()
        if row is None:
            raise StoreError('The database keeps no backup progress.')
        return BackupSnapshot(
            after_seq=after,
            through_seq=through,
            changes=changes,
            user_count=user_count,
            head=_commit_or_none(row[0]),
            pending_head=_commit_or_none(row[1]),
            squash_of=_commit_or_none(row[2]),
            billing_count=len(financial) if future else None,
            sequence=sequence if future else None,
        )

    def record_pending_head(self, commit: str) -> None:
        """Remembers a commit the backup made and is about to move the checkout to."""
        with self._write(backup_progress=True) as connection:
            connection.execute(
                'UPDATE backup_progress SET pending_head = ?, squash_of = NULL '
                'WHERE id = 1',
                (commit,),
            )

    def record_pending_squash(self, commit: str, replaces: str) -> None:
        """Remembers a squash under way: its commit, and the one it replaces."""
        with self._write(backup_progress=True) as connection:
            connection.execute(
                'UPDATE backup_progress SET pending_head = ?, squash_of = ? '
                'WHERE id = 1',
                (commit, replaces),
            )

    def record_backup_head(self, commit: str | None) -> None:
        """Remembers the commit the backup made last, and that nothing is pending."""
        with self._write(backup_progress=True) as connection:
            connection.execute(
                'UPDATE backup_progress '
                'SET head = ?, pending_head = NULL, squash_of = NULL WHERE id = 1',
                (commit,),
            )

    def mark_backed_up(self, through_seq: int) -> None:
        """Records changes up to `through_seq` as safely in the backup."""
        with self._write(backup_progress=True) as connection:
            current = _scalar(
                connection, 'SELECT backed_up_seq FROM backup_progress WHERE id = 1'
            )
            if through_seq < current:
                raise StoreError(
                    f'The backup reached change {current}; it cannot go back to {through_seq}.'
                )
            connection.execute(
                'UPDATE backup_progress SET backed_up_seq = ? WHERE id = 1',
                (through_seq,),
            )
            connection.execute('DELETE FROM changes WHERE seq <= ?', (through_seq,))
