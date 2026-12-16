"""The emails accounts send, in English, Chinese and Finnish, and the ways to send
them.

Sign-in sends plain text only: a code, what it is for, how long it works, and what
to do if it was not asked for. A new account is welcomed with a page in the app's own
look, and the same words as plain text. The site's address comes from the configured
origin, never from the code.
"""

import os
import secrets
import smtplib
import ssl
import tempfile
import time
from email.message import EmailMessage
from email.utils import formatdate, make_msgid, parseaddr
from pathlib import Path
from typing import Final, Protocol, TypedDict
from urllib.parse import urlsplit

from jinja2 import Environment, FileSystemLoader, StrictUndefined
from markupsafe import Markup

from eight_characters.accounts.records import Language
from eight_characters.accounts.signin import CODE_LIFETIME, CodeMessage, MessageKind
from eight_characters.accounts.store import INVITATION_LIFETIME

SMTP_TIMEOUT_SECONDS: Final = 20.0
_MINUTES: Final = int(CODE_LIFETIME.total_seconds() // 60)

# (subject, body) for each kind and language. {code} and {origin} are filled in.
TEXTS: Final[dict[tuple[MessageKind, Language], tuple[str, str]]] = {
    ('sign_in_code', 'en'): (
        'Your sign-in code: {code}',
        'Your sign-in code for Eightchord is\n\n'
        '    {code}\n\n'
        f'It works once, for {_MINUTES} minutes. If you didn’t ask for it, you can '
        'ignore this email: no one can sign in without the code.\n\n'
        '{origin}\n',
    ),
    ('sign_in_code', 'fi'): (
        'Kirjautumiskoodisi: {code}',
        'Kirjautumiskoodisi Eightchord-palveluun on\n\n'
        '    {code}\n\n'
        f'Koodi toimii kerran ja {_MINUTES} minuutin ajan. Jos et pyytänyt sitä, '
        'voit jättää tämän viestin huomiotta: ilman koodia kukaan ei pääse '
        'kirjautumaan.\n\n'
        '{origin}\n',
    ),
    ('sign_in_code', 'zh'): (
        '你的登录验证码：{code}',
        '你的 Eightchord 登录验证码是\n\n'
        '    {code}\n\n'
        f'它只能使用一次，{_MINUTES} 分钟内有效。如果你没有索取它，可以忽略这封邮件：'
        '没有验证码，谁都无法登录。\n\n'
        '{origin}\n',
    ),
    ('create_code', 'en'): (
        'Your code to create your account: {code}',
        'Enter this code on Eightchord to create your account:\n\n'
        '    {code}\n\n'
        f'It works once, for {_MINUTES} minutes. If you didn’t ask for an account, '
        'you can ignore this email: nothing is created without the code.\n\n'
        '{origin}\n',
    ),
    ('create_code', 'fi'): (
        'Koodi tilisi luomiseen: {code}',
        'Luo tilisi Eightchord-palveluun syöttämällä tämä koodi:\n\n'
        '    {code}\n\n'
        f'Koodi toimii kerran ja {_MINUTES} minuutin ajan. Jos et pyytänyt tiliä, '
        'voit jättää tämän viestin huomiotta: ilman koodia tiliä ei luoda.\n\n'
        '{origin}\n',
    ),
    ('create_code', 'zh'): (
        '创建账户的验证码：{code}',
        '在 Eightchord 输入这个验证码，即可创建你的账户：\n\n'
        '    {code}\n\n'
        f'它只能使用一次，{_MINUTES} 分钟内有效。如果你没有申请账户，可以忽略这封邮件：'
        '没有验证码，什么都不会创建。\n\n'
        '{origin}\n',
    ),
    ('existing_account', 'en'): (
        'You already have an account. Your sign-in code: {code}',
        'Someone asked to create an Eightchord account with this address, but it '
        'already has one. To sign in, enter this code:\n\n'
        '    {code}\n\n'
        f'It works once, for {_MINUTES} minutes. If you didn’t ask for it, you can '
        'ignore this email.\n\n'
        '{origin}\n',
    ),
    ('existing_account', 'fi'): (
        'Sinulla on jo tili. Kirjautumiskoodisi: {code}',
        'Tällä osoitteella pyydettiin uutta Eightchord-tiliä, mutta osoitteella on jo '
        'tili. Kirjaudu syöttämällä tämä koodi:\n\n'
        '    {code}\n\n'
        f'Koodi toimii kerran ja {_MINUTES} minuutin ajan. Jos et pyytänyt sitä, '
        'voit jättää tämän viestin huomiotta.\n\n'
        '{origin}\n',
    ),
    ('existing_account', 'zh'): (
        '你已经有账户。你的登录验证码：{code}',
        '有人想用这个地址创建 Eightchord 账户，但它已经有一个账户。要登录，请输入'
        '这个验证码：\n\n'
        '    {code}\n\n'
        f'它只能使用一次，{_MINUTES} 分钟内有效。如果你没有索取它，可以忽略这封邮件。\n\n'
        '{origin}\n',
    ),
    ('no_account', 'en'): (
        'No Eightchord account for this address',
        'Someone asked to sign in to Eightchord with this address, but there is no '
        'account for it. To create one, go to {origin} and choose Create account.\n\n'
        'If you didn’t ask, you can ignore this email.\n',
    ),
    ('no_account', 'fi'): (
        'Tällä osoitteella ei ole Eightchord-tiliä',
        'Tällä osoitteella yritettiin kirjautua Eightchord-palveluun, mutta osoitteella ei ole '
        'tiliä. Luo tili osoitteessa {origin} valitsemalla Luo tili.\n\n'
        'Jos et yrittänyt kirjautua, voit jättää tämän viestin huomiotta.\n',
    ),
    ('no_account', 'zh'): (
        '这个地址没有 Eightchord 账户',
        '有人想用这个地址登录 Eightchord，但它没有账户。要创建一个，请前往 {origin}，'
        '选择“创建账户”。\n\n'
        '如果不是你，可以忽略这封邮件。\n',
    ),
}


class MailError(Exception):
    """The email could not be handed on for delivery."""


class Mailer(Protocol):
    def send(self, message: EmailMessage) -> None: ...


def readable_code(code: str) -> str:
    """Six digits as two groups of three, easier to read and type."""
    return f'{code[:3]} {code[3:]}'


def _sender_domain(sender: str) -> str | None:
    return parseaddr(sender)[1].rpartition('@')[2] or None


def _addressed(sender: str, to: str, subject: str) -> EmailMessage:
    """A new email with its headers: from the site, to `to`, sent now."""
    email = EmailMessage()
    email['From'] = sender
    email['To'] = to
    email['Subject'] = subject
    email['Date'] = formatdate(usegmt=True)
    email['Message-ID'] = make_msgid(domain=_sender_domain(sender))
    # An automated message: out-of-office replies should not answer it.
    email['Auto-Submitted'] = 'auto-generated'
    return email


def render(message: CodeMessage, sender: str, origin: str) -> EmailMessage:
    subject, body = TEXTS[(message.kind, message.language)]
    shown = '' if message.code is None else readable_code(message.code)
    email = _addressed(sender, message.email, subject.format(code=shown))
    email.set_content(body.format(code=shown, origin=origin))
    return email


_INVITATION: Final[dict[Language, tuple[str, str]]] = {
    'en': (
        'An invitation to pair your charts on Eightchord',
        '{inviter} invited you to pair your charts on Eightchord.\n\n'
        'Create a free account or sign in with this email address. In Saved charts, '
        'choose Accept invitation to save both charts with yours marked as your own '
        'and the other as your partner’s. The two accounts stay independent.\n\n'
        '{link}\n\nThis invitation expires in {days} days. If you weren’t expecting it, '
        'you can ignore this email.\n',
    ),
    'zh': (
        '在 Eightchord 上配对命盘的邀请',
        '{inviter} 邀请你在 Eightchord 上配对命盘。\n\n'
        '请用此邮箱免费创建账户或登录。在“已保存的命盘”中选择“接受邀请”，'
        '即可保存两张命盘，自动标记你的命盘，并与对方的命盘配对。两个账户保持独立。\n\n'
        '{link}\n\n邀请在 {days} 天内有效。如果你没有预期收到这封邮件，可以忽略它。\n',
    ),
    'fi': (
        'Kutsu yhdistää karttanne Eightchordissa',
        '{inviter} kutsuu sinut yhdistämään karttanne Eightchordissa.\n\n'
        'Luo ilmainen tili tai kirjaudu tällä sähköpostiosoitteella. Valitse '
        'tallennetuista kartoista Hyväksy kutsu. Molemmat kartat tallennetaan '
        'parina ja omasi merkitään omaksi kartaksesi. Tilit pysyvät erillisinä.\n\n'
        '{link}\n\nKutsu on voimassa {days} päivää. Jos et odottanut kutsua, '
        'voit jättää viestin huomiotta.\n',
    ),
}


def render_invitation(
    sender: str, origin: str, inviter: str, recipient: str, language: Language
) -> EmailMessage:
    subject, body = _INVITATION[language]
    message = _addressed(sender, recipient, subject)
    message.set_content(
        body.format(
            inviter=inviter, link=f'{origin}/#charts', days=INVITATION_LIFETIME.days
        )
    )
    return message


# ── The welcome email ──


class WelcomeWords(TypedDict):
    """The welcome email's words in one language. `back_note` is filled in with the
    site's {host} and the code's {minutes}, `footer` with the account's {email}."""

    subject: str
    preheader: str
    eyebrow: str
    title: str
    lead: str
    button: str
    yours: str
    chart: str
    chart_note: str
    day: str
    day_note: str
    people: str
    people_note: str
    back: str
    back_note: str
    footer: str
    method: str
    terms: str
    privacy: str


WELCOME: Final[dict[Language, WelcomeWords]] = {
    'en': {
        'subject': 'Welcome to Eightchord',
        'preheader': 'Your account is ready. Here’s how to come back to it.',
        'eyebrow': 'Your account is ready',
        'title': 'Welcome to Eightchord',
        'lead': 'Eightchord reads the eight characters of a birth, the four pillars '
        'of its year, month, day and hour, and shows how each day meets them.',
        'button': 'Open Eightchord',
        'yours': 'What’s yours',
        'chart': 'Your chart',
        'chart_note': 'The four pillars of your birth, their relationships and roles, '
        'and the luck pillars of each decade of your life.',
        'day': 'Your day',
        'day_note': 'How each day meets your chart, wherever you are.',
        'people': 'The people in your life',
        'people_note': 'Save their charts, pair them as couples, and compare any two '
        'side by side.',
        'back': 'Coming back',
        'back_note': 'There is no password. At {host}, choose Sign in and type this '
        'address: we email you a code that works once, for {minutes} minutes.',
        'footer': 'This email went to {email} because an Eightchord account was made '
        'with it. Didn’t expect it? Sign in, open Account and choose Delete account.',
        'method': 'Method',
        'terms': 'Terms',
        'privacy': 'Privacy Policy',
    },
    'fi': {
        'subject': 'Tervetuloa Eightchordiin',
        'preheader': 'Tilisi on valmis. Näin palaat siihen.',
        'eyebrow': 'Tilisi on valmis',
        'title': 'Tervetuloa Eightchordiin',
        'lead': 'Eightchord lukee syntymän kahdeksan merkkiä, sen vuoden, kuukauden, '
        'päivän ja tunnin neljä pilaria, ja näyttää, miten kukin päivä kohtaa ne.',
        'button': 'Avaa Eightchord',
        'yours': 'Mitä löydät',
        'chart': 'Karttasi',
        'chart_note': 'Syntymäsi neljä pilaria, niiden yhteydet ja roolit sekä elämäsi '
        'jokaisen vuosikymmenen onnenpilarit.',
        'day': 'Päiväsi',
        'day_note': 'Miten kukin päivä kohtaa karttasi, missä ikinä oletkin.',
        'people': 'Elämäsi ihmiset',
        'people_note': 'Tallenna heidän karttansa, muodosta niistä pareja ja vertaa '
        'mitä tahansa kahta rinnakkain.',
        'back': 'Kun palaat',
        'back_note': 'Salasanaa ei ole. Valitse osoitteessa {host} Kirjaudu ja kirjoita '
        'tämä sähköpostiosoite: lähetämme koodin, joka toimii kerran, {minutes} '
        'minuutin ajan.',
        'footer': 'Tämä viesti lähetettiin osoitteeseen {email}, koska sillä luotiin '
        'Eightchord-tili. Etkö odottanut viestiä? Kirjaudu, avaa Tili ja valitse '
        'Poista tili.',
        'method': 'Menetelmä',
        'terms': 'Käyttöehdot',
        'privacy': 'Tietosuojaseloste',
    },
    'zh': {
        'subject': '欢迎来到 Eightchord',
        'preheader': '你的账户已经就绪。下面告诉你如何回来。',
        'eyebrow': '你的账户已经就绪',
        'title': '欢迎来到 Eightchord',
        'lead': 'Eightchord 读出生时刻的八个字——它的年、月、日、时四柱——'
        '并告诉你每一天如何与它们相遇。',
        'button': '打开 Eightchord',
        'yours': '属于你的',
        'chart': '你的命盘',
        'chart_note': '你出生的四柱，它们的关系与角色，以及你一生每十年的大运。',
        'day': '你的日子',
        'day_note': '无论你身在何处，每一天如何与你的命盘相遇。',
        'people': '你生命中的人',
        'people_note': '保存他们的命盘，把他们配成一对，任意两张都可以并排对照。',
        'back': '回来的时候',
        'back_note': '没有密码。在 {host} 选择“登录”，输入这个地址：我们会给你发一个'
        '验证码，只能使用一次，{minutes} 分钟内有效。',
        'footer': '这封邮件发往 {email}，因为有人用它创建了 Eightchord 账户。没有想到'
        '会收到它？请登录，打开“账户”，选择“删除账户”。',
        'method': '方法',
        'terms': '条款',
        'privacy': '隐私政策',
    },
}

# The website, whose pages cover the app as well; the app links them too.
SITE: Final = 'https://eightchord.com'
_PACKAGE: Final = Path(__file__).resolve().parent.parent
_EMAILS: Final = Environment(
    loader=FileSystemLoader(_PACKAGE / 'templates'),
    autoescape=True,
    undefined=StrictUndefined,
)
# Read as the app starts: a missing template or mark stops it, not a sign-up.
_WELCOME_PAGE: Final = _EMAILS.get_template('email_welcome.html')
# The app's mark, 八 ("eight") as favicon.svg draws it, at three times the 56 pixels
# it is shown at. It travels with each email, so nothing loads from the web.
MARK: Final = (_PACKAGE / 'static' / 'email-mark.png').read_bytes()
# The five phases, in the order each gives rise to the next: wood, fire, earth, metal
# and water, in the app's colours (style.css, --wood-bg and the rest).
PHASES: Final = ('#7A9E72', '#C4857A', '#BBA862', '#C8C2B8', '#7A8FA0')
# The app's faces where the reader has them, then the nearest that mail clients do,
# and for Chinese the systems' own Simplified Chinese faces after them.
_SERIF: Final = Markup(
    "'Cormorant Garamond', 'Hoefler Text', Garamond, Baskerville, Georgia, "
    "'Songti SC', 'Noto Serif SC', SimSun, serif"
)
_SANS: Final = Markup(
    "Manrope, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, "
    "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif"
)
# Each language's full stop and colon, and its code for the page's lang.
_STOP: Final[dict[Language, str]] = {'en': '.', 'fi': '.', 'zh': '。'}
_COLON: Final[dict[Language, str]] = {'en': ': ', 'fi': ': ', 'zh': '：'}
_PAGE_LANG: Final[dict[Language, str]] = {'en': 'en', 'fi': 'fi', 'zh': 'zh-Hans'}


def _welcome_text(
    language: Language, words: WelcomeWords, origin: str, back: str, footer: str
) -> str:
    colon = _COLON[language]
    return (
        f'{words["title"]}\n'
        f'{words["eyebrow"]}{_STOP[language]}\n\n'
        f'{words["lead"]}\n\n'
        f'{words["button"]}{colon}{origin}/\n\n\n'
        f'{words["yours"]}\n\n'
        f'{words["chart"]}\n{words["chart_note"]}\n\n'
        f'{words["day"]}\n{words["day_note"]}\n\n'
        f'{words["people"]}\n{words["people_note"]}\n\n\n'
        f'{words["back"]}\n{back}\n\n'
        '—\n'
        f'{footer}\n\n'
        f'{words["method"]}{colon}{SITE}/method/\n'
        f'{words["terms"]}{colon}{SITE}/terms/\n'
        f'{words["privacy"]}{colon}{SITE}/privacy/\n'
    )


def render_welcome(
    email: str, language: Language, sender: str, origin: str
) -> EmailMessage:
    """The email that welcomes a new account, however it was made: in the account's
    language, as plain text and as a page, with the app's mark inside it."""
    words = WELCOME[language]
    back = words['back_note'].format(host=urlsplit(origin).netloc, minutes=_MINUTES)
    footer = words['footer'].format(email=email)
    message = _addressed(sender, email, words['subject'])
    message.set_content(_welcome_text(language, words, origin, back, footer))
    mark = make_msgid(domain=_sender_domain(sender))
    page = _WELCOME_PAGE.render(
        lang=_PAGE_LANG[language],
        words=words,
        origin=origin,
        back_note=back,
        footer=footer,
        mark=mark[1:-1],
        phases=PHASES,
        serif=_SERIF,
        sans=_SANS,
        yours=(
            {'colour': PHASES[0], 'name': words['chart'], 'note': words['chart_note']},
            {'colour': PHASES[1], 'name': words['day'], 'note': words['day_note']},
            {
                'colour': PHASES[4],
                'name': words['people'],
                'note': words['people_note'],
            },
        ),
        links=(
            {'name': words['method'], 'href': f'{SITE}/method/'},
            {'name': words['terms'], 'href': f'{SITE}/terms/'},
            {'name': words['privacy'], 'href': f'{SITE}/privacy/'},
        ),
    )
    message.add_alternative(page, subtype='html')
    pages = [
        part for part in message.iter_parts() if part.get_content_type() == 'text/html'
    ]
    if len(pages) != 1 or not isinstance(pages[0], EmailMessage):
        raise TypeError('The welcome email has no page to put its mark in.')
    pages[0].add_related(MARK, 'image', 'png', cid=mark, disposition='inline')
    return message


class SmtpTransport:
    """Sends over SMTP with TLS from the first byte (port 465), as Resend offers."""

    def __init__(self, host: str, port: int, username: str, password: str) -> None:
        self._host = host
        self._port = port
        self._username = username
        self._password = password

    def send(self, message: EmailMessage) -> None:
        try:
            with smtplib.SMTP_SSL(
                self._host,
                self._port,
                timeout=SMTP_TIMEOUT_SECONDS,
                context=ssl.create_default_context(),
            ) as smtp:
                smtp.login(self._username, self._password)
                smtp.send_message(message)
        except (smtplib.SMTPException, OSError) as exc:
            raise MailError(
                f'The email server refused or failed ({type(exc).__name__}).'
            ) from exc


class DirectoryTransport:
    """Writes each message as a .eml file into a folder: for running the app on a
    computer of one's own, and for its tests. Nothing is delivered."""

    def __init__(self, directory: Path) -> None:
        if not directory.is_dir():
            raise MailError(f'The mail folder {directory} does not exist.')
        self._directory = directory

    def send(self, message: EmailMessage) -> None:
        # Named by when it was sent, so the folder lists messages in order.
        final = self._directory / f'{time.time_ns():020d}-{secrets.token_hex(4)}.eml'
        try:
            descriptor, name = tempfile.mkstemp(
                dir=self._directory, prefix='.', suffix='.tmp'
            )
        except OSError as exc:
            # A full or unwritable folder is a message not sent, like a refused one.
            raise MailError(f'Writing to {self._directory} failed: {exc}') from exc
        try:
            with os.fdopen(descriptor, 'wb') as handle:
                handle.write(bytes(message))
            os.replace(name, final)
        except OSError as exc:
            Path(name).unlink(missing_ok=True)
            raise MailError(f'Writing to {self._directory} failed: {exc}') from exc
        except BaseException:
            Path(name).unlink(missing_ok=True)
            raise
