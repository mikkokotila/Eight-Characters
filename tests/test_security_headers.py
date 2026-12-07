import unittest

import httpx
from fastapi.testclient import TestClient
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import PlainTextResponse
from starlette.routing import Route

from eight_characters.main import app
from eight_characters.security_headers import SECURITY_HEADERS, SecurityHeaders
from tests.accounts_support import install_accounts

EXPECTED = {
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'SAMEORIGIN',
    'content-security-policy': "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
    'referrer-policy': 'strict-origin-when-cross-origin',
    'strict-transport-security': 'max-age=31536000',
}


class TestSecurityHeaders(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.accounts = install_accounts(cls)
        cls.client = TestClient(app)

    def assert_headers(self, response: httpx.Response) -> None:
        for name, value in EXPECTED.items():
            self.assertEqual(response.headers.get_list(name), [value], name)

    def test_the_policy_is_the_one_documented_here(self) -> None:
        self.assertEqual(
            {name.lower(): value for name, value in SECURITY_HEADERS}, EXPECTED
        )

    def test_every_kind_of_answer_carries_them_once(self) -> None:
        answers = {
            'page': self.client.get('/'),
            'api': self.client.get('/api/schools'),
            'static file': self.client.get('/static/app.js'),
            'explorer': self.client.get('/explorer/'),
            'not found': self.client.get('/no-such-page'),
            'refused input': self.client.post('/api/location_suggest', json={}),
            'needs an account': self.client.post('/api/four_pillars', json={}),
        }
        statuses = {kind: answer.status_code for kind, answer in answers.items()}
        self.assertEqual(
            statuses,
            {
                'page': 200,
                'api': 200,
                'static file': 200,
                'explorer': 200,
                'not found': 404,
                'refused input': 400,
                'needs an account': 401,
            },
        )
        for kind, answer in answers.items():
            with self.subTest(kind):
                self.assert_headers(answer)

    def test_an_answer_that_sets_one_itself_is_an_error(self) -> None:
        def framed_anywhere(_request: Request) -> PlainTextResponse:
            return PlainTextResponse('', headers={'X-Frame-Options': 'ALLOWALL'})

        own = SecurityHeaders(Starlette(routes=[Route('/', framed_anywhere)]))
        with self.assertRaisesRegex(RuntimeError, 'sets x-frame-options itself'):
            TestClient(own).get('/')


if __name__ == '__main__':
    unittest.main()
