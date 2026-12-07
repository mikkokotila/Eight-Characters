"""Headers every answer of the app carries, whatever made it: a page, the API, a static
file or a refusal.

- A file is read as the type it declares, never guessed from its content (`nosniff`).
- A page of the app is framed only by the app's own pages, as a comparison frames its
  charts: never by another site (`X-Frame-Options` for older browsers, and the policy's
  `frame-ancestors` for the rest). The policy also keeps the page's links on its own
  address (`base-uri`) and lets no plugin run (`object-src`).
- Another site a link leads to is told the app's origin, never the address that was open
  (which can hold a birth).
- A browser that has reached the app over HTTPS keeps to HTTPS for a year. Browsers take
  this only from an answer over HTTPS, so it changes nothing on a local server.
"""

from starlette.types import ASGIApp, Message, Receive, Scope, Send

SECURITY_HEADERS: tuple[tuple[str, str], ...] = (
    ('X-Content-Type-Options', 'nosniff'),
    ('X-Frame-Options', 'SAMEORIGIN'),
    (
        'Content-Security-Policy',
        "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
    ),
    ('Referrer-Policy', 'strict-origin-when-cross-origin'),
    ('Strict-Transport-Security', 'max-age=31536000'),
)
_RAW = tuple(
    (name.lower().encode('latin-1'), value.encode('latin-1'))
    for name, value in SECURITY_HEADERS
)
_NAMES = frozenset(name for name, _ in _RAW)


class SecurityHeaders:
    """ASGI middleware that adds `SECURITY_HEADERS` to every HTTP answer. An answer that
    sets one of them itself is an error: the app has one policy, set here."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope['type'] != 'http':
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message: Message) -> None:
            if message['type'] == 'http.response.start':
                headers = list(message.get('headers', []))
                own = sorted(
                    {
                        name.decode('latin-1')
                        for name, _ in headers
                        if name.lower() in _NAMES
                    }
                )
                if own:
                    raise RuntimeError(
                        f'{scope["path"]} sets {", ".join(own)} itself; the app sets them in security_headers.py.'
                    )
                message = {**message, 'headers': [*headers, *_RAW]}
            await send(message)

        await self.app(scope, receive, send_with_headers)
