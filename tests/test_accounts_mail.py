import email
import json
import os
import shutil
import smtplib
import ssl
import tempfile
import unittest
from email.message import EmailMessage
from email.policy import default
from pathlib import Path
from typing import get_args
from unittest.mock import MagicMock, patch

import httpx

from eight_characters.accounts.mail import (
    MARK,
    PHASES,
    TEXTS,
    WELCOME,
    DirectoryTransport,
    MailError,
    SmtpTransport,
    WelcomeWords,
    readable_code,
    render,
    render_welcome,
)
from eight_characters.accounts.person_check import (
    SITEVERIFY_URL,
    PersonCheckUnavailable,
    Turnstile,
)
from eight_characters.accounts.records import LANGUAGES
from eight_characters.accounts.signin import CodeMessage, MessageKind

SENDER = 'Eightchord <kirjaudu@nektari.fi>'
ORIGIN = 'https://bazi.nektari.fi'


class TestMessages(unittest.TestCase):
    def test_every_kind_has_every_language(self) -> None:
        expected = {
            (kind, language) for kind in get_args(MessageKind) for language in LANGUAGES
        }
        self.assertEqual(set(TEXTS), expected)

    def test_messages_carry_the_code_the_site_and_their_headers(self) -> None:
        for kind, language in TEXTS:
            code = None if kind == 'no_account' else '482913'
            with self.subTest(kind=kind, language=language):
                message = render(
                    CodeMessage(kind, 'reader@example.com', language, code),
                    SENDER,
                    ORIGIN,
                )
                body = message.get_content()
                self.assertEqual(message['From'], SENDER)
                self.assertEqual(message['To'], 'reader@example.com')
                self.assertEqual(message['Auto-Submitted'], 'auto-generated')
                self.assertTrue(message['Message-ID'].endswith('@nektari.fi>'))
                self.assertIn(ORIGIN, body)
                self.assertNotIn('{', body + message['Subject'])
                if code is None:
                    self.assertNotRegex(body, r'\d{3} \d{3}')
                else:
                    self.assertIn('482 913', message['Subject'])
                    self.assertIn('    482 913\n', body)
                    self.assertIn('10', body)

    def test_finnish_letters_survive_the_trip(self) -> None:
        message = render(
            CodeMessage('no_account', 'reader@example.com', 'fi', None), SENDER, ORIGIN
        )
        parsed = email.message_from_bytes(bytes(message), policy=default)
        self.assertEqual(parsed['Subject'], 'Tällä osoitteella ei ole Eightchord-tiliä')
        body = parsed.get_body()
        assert body is not None
        self.assertIn('yritettiin kirjautua', body.get_content())

    def test_chinese_survives_the_trip(self) -> None:
        message = render(
            CodeMessage('create_code', 'reader@example.com', 'zh', '482913'),
            SENDER,
            ORIGIN,
        )
        parsed = email.message_from_bytes(bytes(message), policy=default)
        self.assertEqual(parsed['Subject'], '创建账户的验证码：482 913')
        body = parsed.get_body()
        assert body is not None
        self.assertIn('即可创建你的账户', body.get_content())

    def test_readable_codes(self) -> None:
        self.assertEqual(readable_code('012345'), '012 345')


def _parts(message: EmailMessage) -> tuple[str, str, EmailMessage]:
    """The welcome's text, its page, and the image its page shows, as a mail client
    reads them from the sent bytes."""
    parsed = email.message_from_bytes(bytes(message), policy=default)
    assert isinstance(parsed, EmailMessage)
    text = parsed.get_body(('plain',))
    page = parsed.get_body(('html',))
    images = [part for part in parsed.walk() if part.get_content_type() == 'image/png']
    assert text is not None and page is not None and len(images) == 1
    image = images[0]
    assert isinstance(image, EmailMessage)
    return text.get_content(), page.get_content(), image


class TestWelcome(unittest.TestCase):
    def test_every_language_has_every_word(self) -> None:
        self.assertEqual(set(WELCOME), set(LANGUAGES))
        for language, words in WELCOME.items():
            with self.subTest(language=language):
                self.assertEqual(set(words), set(WelcomeWords.__annotations__))
                self.assertTrue(all(value.strip() for value in words.values()))

    def test_a_page_and_its_text_with_the_mark_inside(self) -> None:
        for language in LANGUAGES:
            with self.subTest(language=language):
                message = render_welcome('reader@example.com', language, SENDER, ORIGIN)
                self.assertEqual(message['From'], SENDER)
                self.assertEqual(message['To'], 'reader@example.com')
                self.assertEqual(message['Subject'], WELCOME[language]['subject'])
                self.assertEqual(message['Auto-Submitted'], 'auto-generated')
                self.assertTrue(message['Message-ID'].endswith('@nektari.fi>'))
                self.assertEqual(message.get_content_type(), 'multipart/alternative')
                text, page, image = _parts(message)
                # The page shows the mark it carries, by its Content-ID.
                self.assertEqual(image.get_content(), MARK)
                self.assertEqual(image.get_content_disposition(), 'inline')
                cid = str(image['Content-ID']).strip('<>')
                self.assertIn(f'src="cid:{cid}"', page)
                page_language = 'zh-Hans' if language == 'zh' else language
                self.assertIn(f'<html lang="{page_language}"', page)
                for shown in (text, page):
                    self.assertIn('reader@example.com', shown)
                    self.assertIn(f'{ORIGIN}/', shown)
                    # Where to come back to, and for how long a code works.
                    self.assertRegex(shown, r'(At|osoitteessa|在) bazi\.nektari\.fi')
                    # Chinese sets no space after its comma: ，10 分钟.
                    self.assertRegex(shown, r'(?<![\d])10 ')
                    self.assertNotRegex(shown, r'\{(email|host|minutes)\}')
                    for page_name in ('method', 'terms', 'privacy'):
                        self.assertIn(f'https://eightchord.com/{page_name}/', shown)
                for colour in PHASES:
                    self.assertIn(colour, page)

    def test_nothing_in_the_page_loads_from_the_web(self) -> None:
        _, page, _ = _parts(render_welcome('reader@example.com', 'en', SENDER, ORIGIN))
        self.assertNotRegex(page, r'src="(?!cid:)')
        self.assertNotIn('<link', page)
        self.assertNotIn('@import', page)
        self.assertNotIn('url(', page)
        self.assertNotIn('<script', page)

    def test_an_address_is_written_as_text_in_the_page(self) -> None:
        text, page, _ = _parts(
            render_welcome('a&b<i>@example.com', 'en', SENDER, ORIGIN)
        )
        self.assertIn('a&b<i>@example.com', text)
        self.assertIn('a&amp;b&lt;i&gt;@example.com', page)
        self.assertNotIn('<i>', page)

    def test_finnish_letters_survive_the_trip(self) -> None:
        message = render_welcome('reader@example.com', 'fi', SENDER, ORIGIN)
        parsed = email.message_from_bytes(bytes(message), policy=default)
        self.assertEqual(parsed['Subject'], 'Tervetuloa Eightchordiin')
        text, page, _ = _parts(message)
        self.assertIn('Päiväsi', text)
        self.assertIn('Päiväsi', page)

    def test_chinese_survives_the_trip(self) -> None:
        message = render_welcome('reader@example.com', 'zh', SENDER, ORIGIN)
        parsed = email.message_from_bytes(bytes(message), policy=default)
        self.assertEqual(parsed['Subject'], '欢迎来到 Eightchord')
        text, page, _ = _parts(message)
        for shown in (text, page):
            self.assertIn('你的日子', shown)
        # Its text stops and points as Chinese does.
        self.assertIn('你的账户已经就绪。', text)
        self.assertIn('打开 Eightchord：http', text)


class TestTransports(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.directory)
        self.message = render(
            CodeMessage('sign_in_code', 'reader@example.com', 'en', '123456'),
            SENDER,
            ORIGIN,
        )

    def test_a_folder_keeps_each_message_in_order(self) -> None:
        transport = DirectoryTransport(self.directory)
        transport.send(self.message)
        second = EmailMessage()
        second['Subject'] = 'second'
        transport.send(second)
        files = sorted(self.directory.iterdir())
        self.assertEqual([path.suffix for path in files], ['.eml', '.eml'])
        first = email.message_from_bytes(files[0].read_bytes(), policy=default)
        self.assertEqual(first['Subject'], 'Your sign-in code: 123 456')
        self.assertEqual(
            email.message_from_bytes(files[1].read_bytes(), policy=default)['Subject'],
            'second',
        )

    def test_a_folder_it_cannot_write_to_fails_as_mail(self) -> None:
        if os.geteuid() == 0:
            self.skipTest('root writes to any folder')
        folder = self.directory / 'locked'
        folder.mkdir()
        transport = DirectoryTransport(folder)
        folder.chmod(0o500)
        self.addCleanup(folder.chmod, 0o700)
        with self.assertRaises(MailError):
            transport.send(self.message)
        self.assertEqual(list(folder.iterdir()), [])

    def test_a_missing_folder_is_refused(self) -> None:
        with self.assertRaises(MailError):
            DirectoryTransport(self.directory / 'missing')

    def test_smtp_signs_in_over_tls_and_sends(self) -> None:
        with patch.object(smtplib, 'SMTP_SSL') as smtp_ssl:
            server = MagicMock()
            smtp_ssl.return_value.__enter__.return_value = server
            SmtpTransport('smtp.resend.com', 465, 'resend', 'secret').send(self.message)
        args, kwargs = smtp_ssl.call_args
        self.assertEqual(args, ('smtp.resend.com', 465))
        self.assertIsInstance(kwargs['context'], ssl.SSLContext)
        server.login.assert_called_once_with('resend', 'secret')
        server.send_message.assert_called_once_with(self.message)

    def test_smtp_failures_become_mail_errors(self) -> None:
        for failure in (
            smtplib.SMTPAuthenticationError(535, b'no'),
            smtplib.SMTPRecipientsRefused({}),
            TimeoutError(),
            ConnectionRefusedError(),
        ):
            with (
                self.subTest(type(failure).__name__),
                patch.object(smtplib, 'SMTP_SSL') as smtp_ssl,
            ):
                smtp_ssl.return_value.__enter__.return_value.send_message.side_effect = failure
                with self.assertRaises(MailError) as caught:
                    SmtpTransport('smtp.resend.com', 465, 'resend', 'secret').send(
                        self.message
                    )
                self.assertNotIn('secret', str(caught.exception))


class TestTurnstile(unittest.TestCase):
    def check(self, handler: httpx.MockTransport) -> Turnstile:
        return Turnstile('the-secret', httpx.Client(transport=handler))

    def test_asks_cloudflare_with_the_secret_the_token_and_the_client(self) -> None:
        seen: list[httpx.Request] = []

        def answer(request: httpx.Request) -> httpx.Response:
            seen.append(request)
            return httpx.Response(200, json={'success': True})

        self.assertTrue(
            self.check(httpx.MockTransport(answer)).verify('token', '192.0.2.1')
        )
        self.assertEqual(str(seen[0].url), SITEVERIFY_URL)
        form = dict(httpx.QueryParams(seen[0].content.decode()))
        self.assertEqual(
            form, {'secret': 'the-secret', 'response': 'token', 'remoteip': '192.0.2.1'}
        )

    def test_a_failed_check_is_false(self) -> None:
        check = self.check(
            httpx.MockTransport(lambda _: httpx.Response(200, json={'success': False}))
        )
        self.assertFalse(check.verify('token', None))

    def test_empty_or_oversized_tokens_fail_without_asking(self) -> None:
        def never(_: httpx.Request) -> httpx.Response:
            raise AssertionError('Cloudflare was asked.')

        check = self.check(httpx.MockTransport(never))
        self.assertFalse(check.verify('', None))
        self.assertFalse(check.verify('x' * 3000, None))

    def test_no_verdict_is_unavailable_not_a_pass(self) -> None:
        def unreachable(request: httpx.Request) -> httpx.Response:
            raise httpx.ConnectError('down', request=request)

        for handler in (
            unreachable,
            lambda _: httpx.Response(500),
            lambda _: httpx.Response(200, content=b'not json'),
            lambda _: httpx.Response(200, json=['success']),
            lambda _: httpx.Response(200, json={'error-codes': []}),
        ):
            with (
                self.subTest(handler=handler),
                self.assertRaises(PersonCheckUnavailable),
            ):
                self.check(httpx.MockTransport(handler)).verify('token', None)

    def test_a_verdict_must_be_true_itself(self) -> None:
        for verdict in ('true', 1, None):
            with self.subTest(verdict=verdict):
                body = json.dumps({'success': verdict}).encode()
                check = self.check(
                    httpx.MockTransport(
                        lambda _, body=body: httpx.Response(200, content=body)
                    )
                )
                self.assertFalse(check.verify('token', None))


if __name__ == '__main__':
    unittest.main()
