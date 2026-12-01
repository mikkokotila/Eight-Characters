import hashlib
import json
import shutil
import sqlite3
import tempfile
import unittest
from datetime import timedelta
from email.message import EmailMessage
from http.cookies import SimpleCookie
from pathlib import Path
from typing import Any
from unittest.mock import patch

from fastapi.testclient import TestClient

from eight_characters.accounts.mail import WELCOME, DirectoryTransport, MailError
from eight_characters.accounts.person_check import PersonCheckUnavailable
from eight_characters.accounts.store import AccountStore, StoreError, UnknownUser
from eight_characters.accounts.web import (
    Accounts,
    ConfigError,
    account_key,
    get_accounts,
    load_config,
)
from eight_characters.main import app
from tests.accounts_support import (
    ADMIN_EMAIL,
    TEST_ORIGIN,
    Clock,
    FakePersonCheck,
    account_environment,
    code_in,
    mails_to,
)

ELSEWHERE = {'Origin': 'https://elsewhere.example'}
PROXY_SECRET = 'a proxy secret that is at least 32 bytes long'
CODE_REQUEST: dict[str, Any] = {
    'email': 'reader@example.com',
    'purpose': 'create',
    'language': 'zh',
    'page_language': 'en',
    'turnstile': 'token',
}


class TestConfig(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.directory)

    def test_a_complete_setup(self) -> None:
        config = load_config(account_environment(self.directory))
        self.assertEqual(config.origin, TEST_ORIGIN)
        self.assertTrue(config.secure)
        self.assertEqual(config.cookie_name, '__Host-ec_session')
        limits = (config.limits.per_address, config.limits.per_client)
        self.assertEqual(limits, (5, 20))
        self.assertEqual(config.chart_requests_per_client, 30)
        self.assertIsNone(config.client_ip_header)
        self.assertIsNone(config.proxy_secret)
        self.assertEqual(config.admins, frozenset({ADMIN_EMAIL}))

    def test_admins_are_addresses_as_accounts_are_keyed(self) -> None:
        env = account_environment(
            self.directory, EC_ADMIN_EMAILS=' Owner@Example.com,helper@example.com '
        )
        self.assertEqual(
            load_config(env).admins,
            frozenset({'owner@example.com', 'helper@example.com'}),
        )

    def test_a_trusted_proxy(self) -> None:
        env = account_environment(self.directory, EC_PROXY_SECRET=PROXY_SECRET)
        self.assertEqual(load_config(env).proxy_secret, PROXY_SECRET.encode())

    def test_smtp(self) -> None:
        env = account_environment(
            self.directory,
            EC_MAIL_TRANSPORT='smtp',
            EC_SMTP_HOST='smtp.resend.com',
            EC_SMTP_PORT='465',
            EC_SMTP_USERNAME='resend',
            EC_SMTP_PASSWORD='key',
        )
        smtp = ('smtp.resend.com', 465, 'resend', 'key')
        self.assertEqual(load_config(env).smtp, smtp)

    def test_local_http(self) -> None:
        for origin in (
            'http://localhost:8000',
            'http://127.0.0.1:8123',
            'http://[::1]:8000',
        ):
            with self.subTest(origin):
                env = account_environment(self.directory, EC_APP_ORIGIN=origin)
                config = load_config(env)
                self.assertFalse(config.secure)
                self.assertEqual(config.cookie_name, 'ec_session')

    def test_missing_settings_are_named_together(self) -> None:
        env = account_environment(self.directory)
        del env['EC_SECRET_KEY'], env['EC_TURNSTILE_SECRET']
        del env['EC_CHART_REQUESTS_PER_HOUR_PER_CLIENT'], env['EC_ADMIN_EMAILS']
        with self.assertRaises(ConfigError) as caught:
            load_config(env)
        self.assertIn('EC_ADMIN_EMAILS', str(caught.exception))
        self.assertIn('EC_SECRET_KEY', str(caught.exception))
        self.assertIn('EC_TURNSTILE_SECRET', str(caught.exception))
        self.assertIn('EC_CHART_REQUESTS_PER_HOUR_PER_CLIENT', str(caught.exception))
        smtp = account_environment(self.directory, EC_MAIL_TRANSPORT='smtp')
        with self.assertRaises(ConfigError) as caught:
            load_config(smtp)
        self.assertIn('EC_SMTP_HOST', str(caught.exception))

    def test_malformed_settings_are_refused(self) -> None:
        for name, value in (
            ('EC_APP_ORIGIN', 'http://bazi.nektari.fi'),
            ('EC_APP_ORIGIN', 'https://bazi.nektari.fi/'),
            ('EC_APP_ORIGIN', 'https://bazi.nektari.fi/app'),
            ('EC_APP_ORIGIN', 'bazi.nektari.fi'),
            ('EC_SECRET_KEY', 'too short'),
            ('EC_MAIL_FROM', 'Eightchord'),
            ('EC_MAIL_TRANSPORT', 'pigeon'),
            ('EC_MAIL_DIRECTORY', str(self.directory / 'missing')),
            ('EC_CLIENT_IP_HEADER', 'X Real IP'),
            ('EC_CODE_REQUESTS_PER_HOUR_PER_ADDRESS', '0'),
            ('EC_CODE_REQUESTS_PER_HOUR_PER_CLIENT', 'many'),
            ('EC_CHART_REQUESTS_PER_HOUR_PER_CLIENT', '0'),
            ('EC_PROXY_SECRET', 'too short'),
            ('EC_PROXY_SECRET', ''),
            ('EC_ADMIN_EMAILS', 'owner'),
            ('EC_ADMIN_EMAILS', 'owner@example.com,'),
            ('EC_ADMIN_EMAILS', 'owner@example.com helper@example.com'),
        ):
            with self.subTest(name=name, value=value), self.assertRaises(ConfigError):
                load_config(account_environment(self.directory, **{name: value}))

    def test_the_database_must_exist(self) -> None:
        config = load_config(account_environment(self.directory))
        with self.assertRaises(StoreError):
            Accounts.open(config, person_check=FakePersonCheck())


class AccountApiTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.directory)
        self.clock = Clock()
        self.person = FakePersonCheck()
        self.open_accounts()
        self.client = self.new_client()

    def open_accounts(self, **env: str) -> None:
        config = load_config(account_environment(self.directory, **env))
        if not config.database.exists():
            AccountStore.create(config.database)
        self.accounts = Accounts.open(
            config, person_check=self.person, clock=self.clock
        )
        app.dependency_overrides[get_accounts] = lambda: self.accounts
        self.addCleanup(app.dependency_overrides.pop, get_accounts, None)

    def new_client(self) -> TestClient:
        return TestClient(app, base_url=TEST_ORIGIN, headers={'Origin': TEST_ORIGIN})

    def ask(self, client: TestClient | None = None, **fields: Any) -> Any:
        payload = {**CODE_REQUEST, **fields}
        return (client or self.client).post('/api/account/code', json=payload)

    def sign_in(
        self,
        client: TestClient | None = None,
        email: str = 'reader@example.com',
        purpose: str = 'create',
    ) -> Any:
        reply = self.ask(client, email=email, purpose=purpose)
        self.assertEqual(reply.status_code, 202)
        code = code_in(mails_to(self.directory, email)[-1])
        body = {'email': email, 'code': code}
        return (client or self.client).post('/api/account/session', json=body)


class TestAskingForACode(AccountApiTestCase):
    def test_only_the_offered_languages_are_asked_for(self) -> None:
        # Finnish is kept but no longer offered, for an account or for a page.
        for fields in ({'language': 'fi'}, {'page_language': 'fi'}):
            with self.subTest(fields=fields):
                self.assertEqual(self.ask(**fields).status_code, 400)
        self.assertEqual(self.ask(page_language='zh').status_code, 202)

    def test_the_same_reply_whoever_asks(self) -> None:
        self.accounts.store.create_user('member@example.com', 'en')
        replies = [
            self.ask(email='new@example.com'),
            self.ask(email='member@example.com', purpose='sign_in', language=None),
            self.ask(email='member@example.com'),
            self.ask(email='nobody@example.com', purpose='sign_in', language=None),
        ]
        answers = {(reply.status_code, reply.text) for reply in replies}
        self.assertEqual(answers, {(202, '{"sent":true}')})
        subjects = {
            address: mails_to(self.directory, address)[-1]['Subject']
            for address in ('new@example.com', 'nobody@example.com')
        }
        created = subjects['new@example.com']
        self.assertTrue(created.startswith('创建账户的验证码：'))
        no_account = subjects['nobody@example.com']
        self.assertEqual(no_account, 'No Eightchord account for this address')
        sent = mails_to(self.directory, 'member@example.com')
        member = [message['Subject'] for message in sent]
        self.assertTrue(member[0].startswith('Your sign-in code: '))
        existing = 'You already have an account. Your sign-in code: '
        self.assertTrue(member[1].startswith(existing))

    def test_the_person_check_comes_first(self) -> None:
        self.person.answer = False
        reply = self.ask()
        self.assertEqual(reply.status_code, 403)
        self.assertEqual(mails_to(self.directory, 'reader@example.com'), [])
        self.assertEqual(self.person.asked, [('token', 'testclient')])
        self.person.answer = PersonCheckUnavailable('down')
        self.assertEqual(self.ask().status_code, 503)

    def test_only_the_site_itself_may_ask(self) -> None:
        for headers in (ELSEWHERE, {'Origin': ''}):
            with self.subTest(headers=headers):
                reply = self.client.post(
                    '/api/account/code', json=CODE_REQUEST, headers=headers
                )
                self.assertEqual(reply.status_code, 403)
        self.assertEqual(self.person.asked, [])

    def test_malformed_requests(self) -> None:
        for fields in (
            {'email': 'not an address'},
            {'language': None},
            {'language': 'sv'},
            {'purpose': 'reset'},
            {'extra': True},
        ):
            with self.subTest(fields=fields):
                self.assertEqual(self.ask(**fields).status_code, 400)

    def test_the_hourly_limit(self) -> None:
        for _ in range(5):
            self.assertEqual(self.ask().status_code, 202)
        reply = self.ask()
        self.assertEqual(reply.status_code, 429)
        self.assertEqual(reply.headers['Retry-After'], '3600')

    def test_an_email_that_cannot_be_sent_says_so(self) -> None:
        class Broken:
            def send(self, message: object) -> None:
                raise MailError('down')

        self.accounts = Accounts.open(
            self.accounts.config,
            mailer=Broken(),
            person_check=self.person,
            clock=self.clock,
        )
        self.assertEqual(self.ask().status_code, 502)

    def test_the_client_address_comes_from_the_configured_header(self) -> None:
        self.open_accounts(EC_CLIENT_IP_HEADER='X-Real-IP')
        visitor = {'X-Real-IP': '198.51.100.7'}
        reply = self.client.post(
            '/api/account/code', json=CODE_REQUEST, headers=visitor
        )
        self.assertEqual(reply.status_code, 202)
        self.assertEqual(self.person.asked[-1], ('token', '198.51.100.7'))
        with self.assertRaises(RuntimeError):
            self.ask()

    def test_a_trusted_proxy_names_the_client(self) -> None:
        self.open_accounts(
            EC_CLIENT_IP_HEADER='X-Real-IP', EC_PROXY_SECRET=PROXY_SECRET
        )
        # The proxy's own address is the same for everyone it serves.
        through = {
            'X-Real-IP': '192.0.2.1',
            'X-EC-Proxy-Secret': PROXY_SECRET,
            'X-EC-Client': '198.51.100.7',
        }
        reply = self.client.post(
            '/api/account/code', json=CODE_REQUEST, headers=through
        )
        self.assertEqual(reply.status_code, 202)
        self.assertEqual(self.person.asked[-1], ('token', '198.51.100.7'))

    def test_only_a_trusted_proxy_may_name_the_client(self) -> None:
        self.open_accounts(EC_PROXY_SECRET=PROXY_SECRET)
        for headers, status in (
            ({'X-EC-Client': '198.51.100.7'}, 403),
            ({'X-EC-Proxy-Secret': 'not the secret', 'X-EC-Client': '1.2.3.4'}, 403),
            ({'X-EC-Proxy-Secret': PROXY_SECRET}, 400),
            ({'X-EC-Proxy-Secret': PROXY_SECRET, 'X-EC-Client': ' '}, 400),
        ):
            with self.subTest(headers=headers):
                reply = self.client.post(
                    '/api/account/code', json=CODE_REQUEST, headers=headers
                )
                self.assertEqual(reply.status_code, status)
        self.assertEqual(self.person.asked, [])

    def test_without_a_proxy_secret_no_proxy_is_trusted(self) -> None:
        through = {'X-EC-Proxy-Secret': PROXY_SECRET, 'X-EC-Client': '198.51.100.7'}
        reply = self.client.post(
            '/api/account/code', json=CODE_REQUEST, headers=through
        )
        self.assertEqual(reply.status_code, 403)
        self.assertEqual(self.person.asked, [])


class TestSigningIn(AccountApiTestCase):
    def test_a_code_creates_the_account_and_sets_a_private_cookie(self) -> None:
        reply = self.sign_in()
        self.assertEqual(reply.status_code, 200)
        expected = {
            'email': 'reader@example.com',
            'language': 'zh',
            'plan': 'free',
            'created_at': '2026-10-07T12:00:00Z',
            'updated_at': '2026-10-07T12:00:00Z',
        }
        user = self.accounts.store.user_by_email('reader@example.com')
        assert user is not None
        expected['key'] = hashlib.sha256(user.id.encode()).hexdigest()
        expected['admin'] = False
        self.assertEqual(reply.json(), expected)
        cookie = SimpleCookie(reply.headers['set-cookie'])['__Host-ec_session']
        self.assertEqual(cookie['path'], '/')
        # The longest browsers keep a cookie: the session ends on the server.
        lifetime = str(int(timedelta(days=400).total_seconds()))
        self.assertEqual(cookie['max-age'], lifetime)
        self.assertTrue(cookie['secure'])
        self.assertTrue(cookie['httponly'])
        self.assertEqual(cookie['samesite'].lower(), 'lax')
        account = self.client.get('/api/account').json()
        self.assertEqual(account['email'], 'reader@example.com')

    def test_a_new_account_is_welcomed_once(self) -> None:
        self.assertEqual(self.sign_in().status_code, 200)
        subjects = [
            mail['Subject'] for mail in mails_to(self.directory, 'reader@example.com')
        ]
        # The code, then the welcome, in the account's language.
        self.assertEqual(len(subjects), 2)
        self.assertEqual(subjects[1], '欢迎来到 Eightchord')
        # Signing in again, here or elsewhere, welcomes no one.
        self.client.delete('/api/account/session')
        self.assertEqual(self.sign_in(purpose='sign_in').status_code, 200)
        self.assertEqual(self.sign_in(self.new_client()).status_code, 200)
        welcomes = [
            mail
            for mail in mails_to(self.directory, 'reader@example.com')
            if mail['Subject'] == '欢迎来到 Eightchord'
        ]
        self.assertEqual(len(welcomes), 1)

    def test_a_welcome_that_cannot_be_sent_leaves_the_sign_in_standing(self) -> None:
        folder = DirectoryTransport(self.directory / 'mail')

        class NoWelcome:
            def send(self, message: EmailMessage) -> None:
                if message['Subject'] == '欢迎来到 Eightchord':
                    raise MailError('down')
                folder.send(message)

        self.accounts = Accounts.open(
            self.accounts.config,
            mailer=NoWelcome(),
            person_check=self.person,
            clock=self.clock,
        )
        with self.assertLogs('eight_characters.accounts.web', 'ERROR') as logged:
            reply = self.sign_in()
        self.assertEqual(reply.status_code, 200)
        self.assertIn('welcome email could not be sent: down', logged.output[0])
        self.assertNotIn('reader@example.com', logged.output[0])
        self.assertEqual(self.client.get('/api/account').status_code, 200)

    def test_a_wrong_code_is_refused(self) -> None:
        self.ask()
        code = code_in(mails_to(self.directory, 'reader@example.com')[-1])
        wrong = f'{(int(code) + 1) % 1_000_000:06d}'
        body = {'email': 'reader@example.com', 'code': wrong}
        reply = self.client.post('/api/account/session', json=body)
        refused = {'detail': 'That code is wrong or no longer works.'}
        self.assertEqual((reply.status_code, reply.json()), (400, refused))
        self.assertNotIn('set-cookie', reply.headers)

    def test_without_a_session(self) -> None:
        reply = self.client.get('/api/account')
        expected = (401, {'detail': 'Sign in to continue.'})
        self.assertEqual((reply.status_code, reply.json()), expected)
        self.client.cookies.set('__Host-ec_session', 'forged', domain='testserver')
        self.assertEqual(self.client.get('/api/account').status_code, 401)

    def test_a_session_in_use_is_extended_without_a_cookie(self) -> None:
        self.sign_in()
        self.clock.advance(timedelta(days=16).total_seconds())
        reply = self.client.get('/api/account')
        self.assertEqual(reply.status_code, 200)
        self.assertNotIn('set-cookie', reply.headers)
        # Extended on the server: it holds past the first 30 days, until 30 days
        # without use.
        self.clock.advance(timedelta(days=20).total_seconds())
        self.assertEqual(self.client.get('/api/account').status_code, 200)
        self.clock.advance(timedelta(days=30).total_seconds())
        self.assertEqual(self.client.get('/api/account').status_code, 401)

    def test_plain_http_on_a_laptop(self) -> None:
        laptop = 'http://localhost:8000'
        self.open_accounts(EC_APP_ORIGIN=laptop)
        client = TestClient(app, base_url=laptop, headers={'Origin': laptop})
        reply = self.sign_in(client)
        self.assertIn('ec_session=', reply.headers['set-cookie'])
        self.assertNotIn('Secure', reply.headers['set-cookie'])
        self.assertEqual(client.get('/api/account').status_code, 200)


class TestTheAccount(AccountApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.assertEqual(self.sign_in().status_code, 200)

    def this(self) -> dict[str, str]:
        """The account the page names in its requests, by its key: the one signed in."""
        user = self.accounts.store.user_by_email('reader@example.com')
        assert user is not None
        return {'key': account_key(user)}

    def test_its_language_changes(self) -> None:
        reply = self.client.patch(
            '/api/account', json={**self.this(), 'language': 'en'}
        )
        self.assertEqual((reply.status_code, reply.json()['language']), (200, 'en'))
        unknown = self.client.patch(
            '/api/account', json={**self.this(), 'language': 'sv'}
        )
        self.assertEqual(unknown.status_code, 400)
        # Finnish is kept in the app but no longer offered: no one chooses it.
        hidden = self.client.patch(
            '/api/account', json={**self.this(), 'language': 'fi'}
        )
        self.assertEqual(hidden.status_code, 400)
        chinese = self.client.patch(
            '/api/account', json={**self.this(), 'language': 'zh'}
        )
        self.assertEqual((chinese.status_code, chinese.json()['language']), (200, 'zh'))
        forged = self.client.patch(
            '/api/account', json={**self.this(), 'language': 'zh'}, headers=ELSEWHERE
        )
        self.assertEqual(forged.status_code, 403)

    def test_an_action_for_another_account_does_nothing(self) -> None:
        # Another tab signed in to another account since the page learned this one:
        # the session cookie, which tabs share, is the other account's now.
        other = {'key': '0' * 64}
        changed = {'detail': 'This browser is signed in to another account now.'}
        requests = (
            ('PATCH', '/api/account', {**other, 'language': 'en'}),
            ('POST', '/api/account/export', other),
            ('DELETE', '/api/account/sessions', other),
        )
        for verb, path, body in requests:
            with self.subTest(path):
                reply = self.client.request(verb, path, json=body)
                self.assertEqual((reply.status_code, reply.json()), (409, changed))
        account = self.client.get('/api/account')
        self.assertEqual((account.status_code, account.json()['language']), (200, 'zh'))
        malformed = self.client.request(
            'POST', '/api/account/export', json={'key': 'not a key'}
        )
        self.assertEqual(malformed.status_code, 400)

    def test_an_action_for_an_account_made_again_does_nothing(self) -> None:
        # Another tab deleted the account and made it again with its address: the
        # session is the new account's, and an action for the one the page names
        # (by its key) changes nothing.
        named = self.this()
        user = self.accounts.store.user_by_email('reader@example.com')
        assert user is not None
        self.accounts.store.delete_user(user.id)
        self.assertEqual(self.sign_in().status_code, 200)
        self.assertNotEqual(self.this(), named)
        changed = {'detail': 'This browser is signed in to another account now.'}
        requests = (
            ('PATCH', '/api/account', {**named, 'language': 'en'}),
            ('POST', '/api/account/export', named),
            ('DELETE', '/api/account/sessions', named),
            ('DELETE', '/api/account', {**named, 'email': 'reader@example.com'}),
        )
        for verb, path, body in requests:
            with self.subTest(f'{verb} {path}'):
                reply = self.client.request(verb, path, json=body)
                self.assertEqual((reply.status_code, reply.json()), (409, changed))
        self.assertEqual(self.client.get('/api/account').status_code, 200)

    def test_signing_out(self) -> None:
        reply = self.client.delete('/api/account/session')
        self.assertEqual(reply.status_code, 204)
        self.assertIn('Max-Age=0', reply.headers['set-cookie'])
        self.assertEqual(self.client.get('/api/account').status_code, 401)

    def test_signing_out_everywhere(self) -> None:
        other = self.new_client()
        self.assertEqual(self.sign_in(other, purpose='sign_in').status_code, 200)
        everywhere = self.client.request(
            'DELETE', '/api/account/sessions', json=self.this()
        )
        self.assertEqual(everywhere.status_code, 204)
        self.assertEqual(other.get('/api/account').status_code, 401)
        self.assertEqual(self.client.get('/api/account').status_code, 401)

    def test_its_data_downloads(self) -> None:
        reply = self.client.post('/api/account/export', json=self.this())
        self.assertEqual(reply.status_code, 200)
        disposition = reply.headers['content-disposition']
        self.assertEqual(disposition, 'attachment; filename="eightchord-account.json"')
        exported = json.loads(reply.content)
        user = self.accounts.store.user_by_email('reader@example.com')
        assert user is not None
        account = {
            'created_at': '2026-10-07T12:00:00Z',
            'email': 'reader@example.com',
            'id': user.id,
            'language': 'zh',
            'plan': 'free',
            'updated_at': '2026-10-07T12:00:00Z',
        }
        self.assertEqual(exported['account'], account)
        self.assertEqual(exported['exported_at'], '2026-10-07T12:00:00Z')
        month_later = '2026-11-06T12:00:00Z'
        session = {'created_at': '2026-10-07T12:00:00Z', 'expires_at': month_later}
        self.assertEqual(exported['sessions'], [session])
        request = {'client': 'testclient', 'requested_at': '2026-10-07T12:00:00Z'}
        self.assertEqual(exported['code_requests'], [request])
        self.assertIsNone(exported['sign_in_code'])

    def test_an_export_holds_no_request_older_than_the_hour(self) -> None:
        self.clock.advance(timedelta(hours=1, seconds=1).total_seconds())
        reply = self.client.post('/api/account/export', json=self.this())
        self.assertEqual(json.loads(reply.content)['code_requests'], [])
        # Dropped, not only left out of the file.
        connection = sqlite3.connect(self.accounts.store.path)
        try:
            count = connection.execute('SELECT COUNT(*) FROM code_requests').fetchone()
        finally:
            connection.close()
        self.assertEqual(count, (0,))

    def test_an_export_in_a_sessions_second_half_sets_no_cookie(self) -> None:
        self.clock.advance(timedelta(days=16).total_seconds())
        reply = self.client.post('/api/account/export', json=self.this())
        self.assertEqual(reply.status_code, 200)
        self.assertNotIn('set-cookie', reply.headers)
        disposition = reply.headers['content-disposition']
        self.assertEqual(disposition, 'attachment; filename="eightchord-account.json"')

    def test_an_account_deleted_meanwhile_answers_as_signed_out(self) -> None:
        gone = UnknownUser('gone')
        this = self.this()
        confirm = {**this, 'email': 'reader@example.com'}
        requests: dict[str, tuple[str, str, dict[str, str] | None]] = {
            'set_language': ('PATCH', '/api/account', {**this, 'language': 'en'}),
            'account_data': ('POST', '/api/account/export', this),
            'delete_user': ('DELETE', '/api/account', confirm),
        }
        for method, (verb, path, body) in requests.items():
            with (
                self.subTest(method),
                patch.object(self.accounts.store, method, side_effect=gone),
            ):
                reply = self.client.request(verb, path, json=body)
                self.assertEqual(reply.status_code, 401)

    def test_signing_out_everywhere_after_the_account_went_answers_as_signed_out(
        self,
    ) -> None:
        # Deleted in another tab between finding the session and ending them all: not
        # even this session is left to end.
        with patch.object(self.accounts.store, 'delete_sessions', return_value=0):
            reply = self.client.request(
                'DELETE', '/api/account/sessions', json=self.this()
            )
        self.assertEqual(reply.status_code, 401)
        self.assertNotIn('set-cookie', reply.headers)

    def test_deleting_needs_the_address_typed_again(self) -> None:
        this = self.this()
        for typed in ('other@example.com', 'not an address'):
            with self.subTest(typed):
                body = {**this, 'email': typed}
                reply = self.client.request('DELETE', '/api/account', json=body)
                self.assertEqual(reply.status_code, 400)
        self.assertIsNotNone(self.accounts.store.user_by_email('reader@example.com'))
        confirm = {**this, 'email': ' Reader@Example.com '}
        reply = self.client.request('DELETE', '/api/account', json=confirm)
        self.assertEqual(reply.status_code, 204)
        self.assertIsNone(self.accounts.store.user_by_email('reader@example.com'))
        self.assertEqual(self.client.get('/api/account').status_code, 401)

    def test_charts_need_an_account(self) -> None:
        pillars = {
            'year_pillar': '甲子',
            'month_pillar': '乙丑',
            'day_pillar': '丙寅',
            'hour_pillar': '丁卯',
        }
        anonymous = TestClient(app).post('/api/hidden_stems', json=pillars)
        self.assertEqual(anonymous.status_code, 401)
        signed_in = self.client.post('/api/hidden_stems', json=pillars)
        self.assertEqual(signed_in.status_code, 200)


class TestAdmin(AccountApiTestCase):
    """The Admin page's requests: the site's admins list, add and remove accounts."""

    def setUp(self) -> None:
        super().setUp()
        self.admin = self.new_client()
        self.assertEqual(self.sign_in(self.admin, ADMIN_EMAIL).status_code, 200)
        self.admin_key = self.key_of(ADMIN_EMAIL)

    def key_of(self, email: str) -> str:
        user = self.accounts.store.user_by_email(email)
        assert user is not None
        return account_key(user)

    def add(
        self,
        email: str = 'friend@example.com',
        language: str = 'en',
        client: TestClient | None = None,
    ) -> Any:
        body = {'key': self.admin_key, 'email': email, 'language': language}
        return (client or self.admin).post('/api/admin/accounts', json=body)

    def act(
        self,
        method: str,
        path: str,
        account: str,
        client: TestClient | None = None,
        **headers: str,
    ) -> Any:
        body = {'key': self.admin_key, 'account': account}
        return (client or self.admin).request(method, path, json=body, headers=headers)

    def listed(self) -> list[dict[str, Any]]:
        reply = self.admin.get('/api/admin/accounts')
        self.assertEqual(reply.status_code, 200)
        self.assertEqual(reply.headers['cache-control'], 'no-store')
        self.assertEqual(reply.json()['key'], self.admin_key)
        accounts: list[dict[str, Any]] = reply.json()['accounts']
        return accounts

    def welcomes_to(self, email: str) -> list[EmailMessage]:
        subjects = {words['subject'] for words in WELCOME.values()}
        return [
            mail
            for mail in mails_to(self.directory, email)
            if mail['Subject'] in subjects
        ]

    def test_an_account_says_whether_it_is_an_admin(self) -> None:
        self.assertIs(self.admin.get('/api/account').json()['admin'], True)
        self.assertEqual(self.sign_in().status_code, 200)
        self.assertIs(self.client.get('/api/account').json()['admin'], False)

    def test_the_setting_names_the_admins(self) -> None:
        self.assertEqual(self.sign_in().status_code, 200)
        self.open_accounts(EC_ADMIN_EMAILS=' Reader@Example.com , other@example.com')
        self.assertIs(self.client.get('/api/account').json()['admin'], True)
        self.assertIs(self.admin.get('/api/account').json()['admin'], False)
        self.assertEqual(self.client.get('/api/admin/accounts').status_code, 200)
        self.assertEqual(self.admin.get('/api/admin/accounts').status_code, 403)

    def test_every_account_is_listed_the_newest_first(self) -> None:
        self.clock.advance(60)
        self.assertEqual(self.sign_in().status_code, 200)
        self.clock.advance(60)
        self.assertEqual(self.add(language='zh').status_code, 201)
        # Made in the same second: by address.
        self.assertEqual(self.add('bee@example.com').status_code, 201)
        self.assertEqual(self.add('zed@example.com').status_code, 201)
        same_second = ('bee@example.com', 'zed@example.com')
        listed = [entry for entry in self.listed() if entry['email'] not in same_second]
        self.assertEqual(
            [entry['email'] for entry in self.listed()],
            [
                'bee@example.com',
                'friend@example.com',
                'zed@example.com',
                'reader@example.com',
                ADMIN_EMAIL,
            ],
        )
        self.assertEqual(
            listed[0],
            {
                'key': self.key_of('friend@example.com'),
                'email': 'friend@example.com',
                'language': 'zh',
                'plan': 'free',
                'created_at': '2026-10-07T12:02:00Z',
                'admin': False,
            },
        )
        self.assertEqual([entry['admin'] for entry in listed], [False, False, True])

    def test_an_added_account_is_welcomed_and_can_sign_in(self) -> None:
        reply = self.add(' Friend@Example.com ', 'zh')
        self.assertEqual(reply.status_code, 201)
        self.assertEqual(reply.json()['welcomed'], True)
        self.assertEqual(reply.json()['account']['email'], 'friend@example.com')
        user = self.accounts.store.user_by_email('friend@example.com')
        assert user is not None
        self.assertEqual((user.language, user.plan), ('zh', 'free'))
        mails = mails_to(self.directory, 'friend@example.com')
        self.assertEqual([mail['Subject'] for mail in mails], ['欢迎来到 Eightchord'])
        # Its person signs in as anyone does, and is welcomed no more.
        friend = self.new_client()
        signed = self.sign_in(friend, 'friend@example.com', purpose='sign_in')
        self.assertEqual(signed.status_code, 200)
        self.assertEqual(signed.json()['language'], 'zh')
        self.assertEqual(len(self.welcomes_to('friend@example.com')), 1)

    def test_what_cannot_be_added_is_refused(self) -> None:
        self.assertEqual(self.sign_in().status_code, 200)
        before = len(mails_to(self.directory, 'reader@example.com'))
        taken = self.add('reader@example.com')
        self.assertEqual(
            (taken.status_code, taken.json()),
            # Each with its kind, which the page says in its own words.
            (
                400,
                {
                    'detail': 'That address has an account already.',
                    'refusal': 'account_exists',
                },
            ),
        )
        malformed = self.add('not an address')
        self.assertEqual(
            (malformed.status_code, malformed.json()),
            (400, {'detail': 'That is not an email address.', 'refusal': 'bad_email'}),
        )
        self.assertEqual(self.add(language='sv').status_code, 400)
        self.assertIsNone(self.accounts.store.user_by_email('friend@example.com'))
        self.assertEqual(len(mails_to(self.directory, 'reader@example.com')), before)

    def test_a_welcome_that_cannot_be_sent_is_said_and_sent_again(self) -> None:
        folder = DirectoryTransport(self.directory / 'mail')

        class NoWelcome:
            def send(self, message: EmailMessage) -> None:
                if message['Subject'] == 'Welcome to Eightchord':
                    raise MailError('down')
                folder.send(message)

        config = self.accounts.config
        self.accounts = Accounts.open(
            config, mailer=NoWelcome(), person_check=self.person, clock=self.clock
        )
        with self.assertLogs('eight_characters.accounts.web', 'ERROR') as logged:
            reply = self.add()
        self.assertEqual((reply.status_code, reply.json()['welcomed']), (201, False))
        self.assertIn('welcome email could not be sent: down', logged.output[0])
        self.assertIsNotNone(self.accounts.store.user_by_email('friend@example.com'))
        friend = self.key_of('friend@example.com')
        with self.assertLogs('eight_characters.accounts.web', 'ERROR'):
            again = self.act('POST', '/api/admin/accounts/welcome', friend)
        self.assertEqual(again.status_code, 502)
        # The mail goes again.
        self.accounts = Accounts.open(
            config, person_check=self.person, clock=self.clock
        )
        again = self.act('POST', '/api/admin/accounts/welcome', friend)
        self.assertEqual((again.status_code, again.json()), (200, {'sent': True}))
        self.assertEqual(len(self.welcomes_to('friend@example.com')), 1)

    def test_any_account_is_welcomed_again(self) -> None:
        self.assertEqual(self.sign_in().status_code, 200)
        reader = self.key_of('reader@example.com')
        reply = self.act('POST', '/api/admin/accounts/welcome', reader)
        self.assertEqual((reply.status_code, reply.json()), (200, {'sent': True}))
        self.assertEqual(len(self.welcomes_to('reader@example.com')), 2)

    def test_a_removed_account_ends_everywhere(self) -> None:
        self.assertEqual(self.sign_in().status_code, 200)
        reader = self.key_of('reader@example.com')
        reply = self.act('DELETE', '/api/admin/accounts', reader)
        self.assertEqual(reply.status_code, 204)
        self.assertIsNone(self.accounts.store.user_by_email('reader@example.com'))
        # Its sessions went with it; the admin's stays.
        self.assertEqual(self.client.get('/api/account').status_code, 401)
        self.assertEqual(self.admin.get('/api/account').status_code, 200)
        self.assertNotIn('reader@example.com', [a['email'] for a in self.listed()])
        again = self.act('DELETE', '/api/admin/accounts', reader)
        self.assertEqual(again.status_code, 404)

    def test_an_admins_account_is_not_removed_here(self) -> None:
        reply = self.act('DELETE', '/api/admin/accounts', self.admin_key)
        self.assertEqual(
            (reply.status_code, reply.json()),
            (400, {'detail': 'An admin’s account is not removed here.'}),
        )
        self.assertIsNotNone(self.accounts.store.user_by_email(ADMIN_EMAIL))

    def test_an_account_is_named_by_its_key(self) -> None:
        for path, method in (
            ('/api/admin/accounts/welcome', 'POST'),
            ('/api/admin/accounts', 'DELETE'),
        ):
            with self.subTest(path=path, method=method):
                unknown = self.act(method, path, '0' * 64)
                self.assertEqual(unknown.status_code, 404)
                malformed = self.act(method, path, 'friend@example.com')
                self.assertEqual(malformed.status_code, 400)

    def test_only_an_admin_from_the_site_itself_acts(self) -> None:
        self.assertEqual(self.sign_in().status_code, 200)
        reader = self.key_of('reader@example.com')
        admin_only = {'detail': 'Only the site’s admins can do this.'}
        anonymous = self.new_client()
        requests: tuple[tuple[str, str, dict[str, str]], ...] = (
            ('GET', '/api/admin/accounts', {}),
            ('POST', '/api/admin/accounts', {}),
            ('POST', '/api/admin/accounts/welcome', {}),
            ('DELETE', '/api/admin/accounts', {}),
        )
        for method, path, body in requests:
            with self.subTest(method=method, path=path):
                # Refused before the request is read.
                denied = self.client.request(method, path, json=body or None)
                self.assertEqual((denied.status_code, denied.json()), (403, admin_only))
                unsigned = anonymous.request(method, path, json=body or None)
                self.assertEqual(unsigned.status_code, 401)
        # The admin's own page, from another site, or naming another account.
        forged = self.act('DELETE', '/api/admin/accounts', reader, **ELSEWHERE)
        self.assertEqual(forged.status_code, 403)
        moved = self.admin.post(
            '/api/admin/accounts',
            json={'key': reader, 'email': 'friend@example.com', 'language': 'en'},
        )
        self.assertEqual(moved.status_code, 409)
        self.assertIsNotNone(self.accounts.store.user_by_email('reader@example.com'))
        self.assertIsNone(self.accounts.store.user_by_email('friend@example.com'))


if __name__ == '__main__':
    unittest.main()
