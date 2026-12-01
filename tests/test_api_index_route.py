import hashlib
import re
import tomllib
import unittest
from glob import glob
from pathlib import Path

from fastapi.staticfiles import StaticFiles
from fastapi.testclient import TestClient
from starlette.routing import Mount

from eight_characters import __version__
from eight_characters.canon import load_canon
from eight_characters.data import BRANCHES, STEMS
from eight_characters.day_master_context import SEASON_GROUPS
from eight_characters.engine import TERM_LABEL_BY_TARGET
from eight_characters.main import BASE_DIR, app, templates
from eight_characters.policy import MAX_SUPPORTED_YEAR, MIN_SUPPORTED_YEAR
from tests.accounts_support import install_accounts

EXPLORER_ASSETS = (
    'styles.css',
    'vendor/d3.v7.min.js',
    'data.js',
    'app.js',
    'parameters.js',
)


SPACING_PROPERTIES = re.compile(
    r'^(margin|padding)(-(top|right|bottom|left|block|inline)(-(start|end))?)?$|^(row-|column-)?gap$'
)
RADIUS_PROPERTIES = re.compile(
    r'^border(-(top|bottom|start|end)-(left|right|start|end))?-radius$'
)
# A leading token, a token of a row's own height, or 1: a character alone, in a line of its
# own height.
LINE_HEIGHT = re.compile(r'var\(--[a-z0-9-]+\)|1')
RAW_LENGTH = re.compile(r'(?<![\w.-])-?\d*\.?\d+(px|em|rem)\b')
# A size from the type scale; or one held against a scale, as Today's days recede by
# theirs while their words keep the smallest size for content (the token times the
# inverse of the scale, `--held`), at least the token itself.
FONT_SIZE = re.compile(
    r'var\(--text-\d\)'
    r'|calc\(var\(--text-\d\) \* var\(--held\)\)'
    r'|max\(var\(--text-\d\), calc\(var\(--text-\d\) \* var\(--held\)\)\)'
)


def _css_declarations(css: str) -> list[tuple[str, str, str]]:
    """(selector, property, value) of every declaration, with its innermost selector."""
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    selectors: list[str] = []
    found: list[tuple[str, str, str]] = []
    buffer = ''
    for char in css:
        if char in '{};':
            text = buffer.strip()
            buffer = ''
            if char == '{':
                selectors.append(text)
                continue
            if ':' in text:
                name, value = (part.strip() for part in text.split(':', 1))
                found.append((selectors[-1] if selectors else '', name, value))
            if char == '}':
                selectors.pop()
        else:
            buffer += char
    return found


class TestApiIndexRoute(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.accounts = install_accounts(cls)
        cls.client = TestClient(app)

    def test_index_renders_single_page_application(self) -> None:
        response = self.client.get('/')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.headers['content-type'].startswith('text/html'))
        self.assertIn('id="chart-form"', response.text)
        self.assertIn('id="pillars"', response.text)
        self.assertIn('data-billing-enabled="false"', response.text)
        self.assertLess(
            response.text.index('/static/account-billing.js'),
            response.text.index('/static/account.js'),
        )

    def test_a_shared_link_previews_the_app_at_its_own_address(self) -> None:
        response = self.client.get('/')
        self.assertEqual(response.status_code, 200)
        properties = dict(
            re.findall(
                r'<meta property="(og:[a-z_]+)" content="([^"]*)">', response.text
            )
        )
        self.assertEqual(
            properties,
            {
                'og:type': 'website',
                'og:site_name': 'Eightchord',
                'og:title': 'Eightchord',
                'og:url': self.accounts.config.origin + '/',
            },
        )

    def test_the_browsers_bar_takes_the_page_tone_by_day_and_by_night(self) -> None:
        css = (BASE_DIR / 'static' / 'style.css').read_text(encoding='utf-8')
        tones = [value for _, name, value in _css_declarations(css) if name == '--bg']
        self.assertEqual(len(tones), 2, tones)
        pages = (
            self.client.get('/').text,
            self.client.get('/no-such-page', headers={'Accept': 'text/html'}).text,
        )
        for page in pages:
            self.assertEqual(
                re.findall(
                    r'<meta name="theme-color" content="([^"]+)" '
                    r'media="\(prefers-color-scheme: (light|dark)\)">',
                    page,
                ),
                [(tones[0], 'light'), (tones[1], 'dark')],
            )

    def test_an_address_the_app_does_not_have_is_a_page_for_a_browser(self) -> None:
        browser = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        for method in ('GET', 'HEAD'):
            page = self.client.request(
                method, '/no-such-page', headers={'Accept': browser}
            )
            self.assertEqual(page.status_code, 404, method)
            self.assertTrue(
                page.headers['content-type'].startswith('text/html'), method
            )
        page = self.client.get('/explorer/no-such-page', headers={'Accept': browser})
        self.assertEqual(page.status_code, 404)
        self.assertIn('<title>Not found · Eightchord</title>', page.text)
        self.assertIn('<meta name="robots" content="noindex">', page.text)
        self.assertIn('<h1 class="title">This page is not here.</h1>', page.text)
        self.assertIn('<a href="/">Go to the home page</a>', page.text)
        self.assertIn(f'/static/style.css?v={__version__}', page.text)
        self.assertIn('<html lang="en">', page.text)
        self.assertEqual(page.headers['vary'], 'Accept-Language')
        # A browser that asks for Chinese first reads it in Chinese.
        for asked, lang in (
            ('zh-CN,zh;q=0.9,en;q=0.8', 'zh-Hans'),
            ('zh', 'zh-Hans'),
            ('en-US,en;q=0.9,zh;q=0.8', 'en'),
            ('fi;q=0.5,zh-TW;q=0.8', 'zh-Hans'),
            ('fi-FI,fi;q=0.9', 'en'),
            ('', 'en'),
            # A weight of 0 refuses its language; one out of range, or malformed, is
            # left out.
            ('zh;q=0', 'en'),
            ('zh;q=0,en;q=0.5', 'en'),
            ('zh;q=1.5,en;q=0.2', 'en'),
            ('zh;q=high,en;q=0.2', 'en'),
            ('en;q=0,zh;q=0.1', 'zh-Hans'),
            # Space around the semicolon, and a Q in capitals, are the header's own.
            ('zh ;q=1, en;q=0.5', 'zh-Hans'),
            ('zh; q=0.9, en;q=0.5', 'zh-Hans'),
            ('en;Q=0.1, zh;q=0.9', 'zh-Hans'),
            ('zh;Q=0, en', 'en'),
            # A parameter the header does not have leaves its language out.
            ('zh;level=1, en;q=0.5', 'en'),
        ):
            with self.subTest(asked=asked):
                page = self.client.get(
                    '/no-such-page',
                    headers={'Accept': browser, 'Accept-Language': asked},
                )
                self.assertEqual(page.status_code, 404)
                self.assertIn(f'<html lang="{lang}">', page.text)
        chinese = self.client.get(
            '/no-such-page', headers={'Accept': browser, 'Accept-Language': 'zh-CN'}
        ).text
        self.assertIn('<title>页面不存在 · Eightchord</title>', chinese)
        self.assertIn('<h1 class="title">这个页面不在这里。</h1>', chinese)
        self.assertIn(
            '<p class="not-found-line">它也许已经移走，也许从来就没有过。</p>', chinese
        )
        self.assertIn('<a href="/">回到首页</a>', chinese)
        # Both languages' words travel with the page, for the language chosen in the app
        # (its script, run in a browser by tests/browser/foundations.test.mjs).
        self.assertIn('<script type="application/json" id="not-found-texts">', chinese)
        self.assertIn("localStorage.getItem('eight_characters_lang')", chinese)
        # Code asking, the API and other refusals keep FastAPI's own answers.
        for method, path, accept, status, detail in (
            ('GET', '/no-such-page', '*/*', 404, 'Not Found'),
            ('GET', '/static/no-such-file.js', '*/*', 404, 'Not Found'),
            ('GET', '/api/no-such-route', browser, 404, 'Not Found'),
            ('POST', '/no-such-page', browser, 404, 'Not Found'),
            ('POST', '/', browser, 405, 'Method Not Allowed'),
        ):
            answer = self.client.request(method, path, headers={'Accept': accept})
            self.assertEqual(answer.status_code, status, path)
            self.assertEqual(answer.json(), {'detail': detail}, path)

    def test_pages_link_the_websites_own_pages(self) -> None:
        # The website's Privacy Policy and Terms cover the app too (my.eightchord.com):
        # the start page and Settings link them with the Method, and the account window
        # links the two before a code is asked for.
        response = self.client.get('/')
        self.assertEqual(response.status_code, 200)
        for page in ('method', 'terms', 'privacy'):
            self.assertEqual(
                response.text.count(f'href="https://eightchord.com/{page}/"'),
                2 if page == 'method' else 3,
                page,
            )

    def test_no_email_address_is_written_into_the_page(self) -> None:
        # Cloudflare's email obfuscation rewrites a page that writes an address and
        # adds a script of its own; the release check then finds an asset the release
        # does not have, and keeps the old release. 0.71.0 wrote hello@eightchord.com
        # into its footers, and every deploy of it was rolled back.
        for path, accept in (('/', '*/*'), ('/no-such-page', 'text/html')):
            page = self.client.get(path, headers={'Accept': accept}).text
            self.assertEqual(
                re.findall(r'[\w.+-]+@[\w-]+(?:\.[\w-]+)+', page), [], path
            )
            self.assertNotIn('mailto:', page, path)

    def test_relationship_view_has_accessible_controls(self) -> None:
        response = self.client.get('/')
        for element_id in (
            'relationships-topic',
            'relationships-heading',
            'relationship-list',
            'relationship-detail',
            'relationship-status',
        ):
            self.assertIn(f'id="{element_id}"', response.text)
        self.assertIn('aria-live="polite"', response.text)
        self.assertLess(
            response.text.index('/static/relationships.js'),
            response.text.index('/static/app.js'),
        )
        self.assertEqual(self.client.get('/static/relationships.js').status_code, 200)

    def test_chart_view_has_its_bar_and_panel(self) -> None:
        response = self.client.get('/')
        for element_id in (
            'display-switch',
            'chart-language',
            'copy-link-btn',
            'copy-text-btn',
            'back-btn',
            'new-chart-btn',
            'compare-btn',
            'chart-panel',
            'compare-view',
            'compare-charts',
        ):
            self.assertIn(f'id="{element_id}"', response.text)
        # No control leads to the Evolution explorer, before a chart or on one: it opens
        # at its address only.
        self.assertNotIn('data-mode=', response.text)
        self.assertNotIn('id="view-switch"', response.text)
        self.assertNotIn('data-view=', response.text)
        self.assertNotIn('/explorer/?', response.text)

    def test_day_master_context_has_accessible_controls_and_versioned_module(
        self,
    ) -> None:
        response = self.client.get('/')
        for element_id in (
            'day-master-context',
            'day-master-heading',
            'context-controls',
            'context-detail',
            'context-status',
        ):
            self.assertIn(f'id="{element_id}"', response.text)
        self.assertLess(
            response.text.index('/static/day-master-context.js'),
            response.text.index('/static/app.js'),
        )
        self.assertEqual(
            self.client.get('/static/day-master-context.js').status_code, 200
        )

    def test_roles_module_loads_before_context_and_is_served(self) -> None:
        response = self.client.get('/')
        self.assertLess(
            response.text.index('/static/roles.js'),
            response.text.index('/static/day-master-context.js'),
        )
        self.assertEqual(self.client.get('/static/roles.js').status_code, 200)

    def test_life_grid_loads_before_luck_and_is_served(self) -> None:
        # luck.js draws the life grid, so life.js must be loaded first.
        response = self.client.get('/')
        for element_id in ('life', 'life-title', 'life-meta', 'life-head', 'life-body'):
            self.assertIn(f'id="{element_id}"', response.text)
        self.assertLess(
            response.text.index('/static/life.js'),
            response.text.index('/static/luck.js'),
        )
        self.assertEqual(self.client.get('/static/life.js').status_code, 200)

    def test_index_versions_static_assets(self) -> None:
        response = self.client.get('/')
        self.assertEqual(response.status_code, 200)
        for asset in (
            'style.css',
            'localization.js',
            'toolbar.js',
            'icons.js',
            'controls.js',
            'relationships.js',
            'day-master-context.js',
            'roles.js',
            'life.js',
            'luck.js',
            'palette.js',
            'spotlight.js',
            'compare.js',
            'account.js',
            'place-search.js',
            'app.js',
        ):
            self.assertIn(f'/static/{asset}?v={__version__}', response.text)

    def test_every_text_the_page_translates_has_finnish_and_english(self) -> None:
        # The page's own words, and the account dialog's, which it sets by key.
        page = self.client.get('/').text
        keys = set(re.findall(r'data-i18n(?:-placeholder)?="([a-z0-9_]+)"', page))
        account = (BASE_DIR / 'static' / 'account.js').read_text(encoding='utf-8')
        keys |= set(re.findall(r"'((?:account|plan)_[a-z0-9_]+)'", account))
        keys |= {f'plan_{plan}' for plan in ('free', 'basic', 'pro', 'max')}
        self.assertIn('account_sign_in', keys)
        source = (BASE_DIR / 'static' / 'localization.js').read_text(encoding='utf-8')
        fi_block, en_block = source.split('\n    en: {\n', 1)
        for lang, block in (('fi', fi_block), ('en', en_block)):
            defined = set(re.findall(r'\n\s+([a-z0-9_]+): ', block))
            with self.subTest(lang):
                self.assertEqual(sorted(keys - defined), [])

    def test_birth_date_field_takes_the_engine_scope(self) -> None:
        response = self.client.get('/')
        self.assertIn(f'min="{MIN_SUPPORTED_YEAR:04d}-01-01"', response.text)
        self.assertIn(f'max="{MAX_SUPPORTED_YEAR:04d}-12-31"', response.text)
        # The page validates itself, so its messages follow the chosen language.
        self.assertIn('<form id="chart-form" novalidate>', response.text)

    def test_index_serves_its_own_fonts(self) -> None:
        response = self.client.get('/')
        for font in ('Manrope-normal-400.woff2', 'CormorantGaramond-normal-400.woff2'):
            path = f'/explorer/vendor/fonts/{font}'
            self.assertIn(f'href="{path}"', response.text)
            self.assertIn(path, self.client.get('/static/style.css').text)
            self.assertEqual(self.client.get(path).status_code, 200, path)
        self.assertNotIn(
            'fonts.googleapis.com', self.client.get('/static/style.css').text
        )

    def test_chart_characters_have_their_own_font_and_licence(self) -> None:
        # The stems and branches are drawn from a subset of Noto Serif TC; its source
        # and SHA-256 are recorded in static/fonts/README.md.
        path = '/static/fonts/NotoSerifTC-stems-branches.woff2'
        self.assertIn(path, self.client.get('/static/style.css').text)
        font = self.client.get(path)
        self.assertEqual(font.status_code, 200)
        self.assertEqual(
            hashlib.sha256(font.content).hexdigest(),
            'd1e4af3d46b33eaa85125a01d008a6f0faec9c3ac4e839f7b170b8a4d772869f',
        )
        licence = self.client.get('/static/fonts/NotoSerifTC-OFL.txt')
        self.assertEqual(licence.status_code, 200)
        self.assertIn('SIL OPEN FONT LICENSE Version 1.1', licence.text)

    def test_pillar_change_view_names_what_the_engine_names(self) -> None:
        # The view names a change's far-side pillar and its solar term from its own
        # tables; both must match the engine's.
        script = self.client.get('/static/pillar-changes.js').text
        pinyin_block = re.search(r'const PINYIN = \{(.*?)\};', script, re.S)
        terms_block = re.search(r'const TERMS = \{(.*?)\};', script, re.S)
        if pinyin_block is None or terms_block is None:
            self.fail('pillar-changes.js has no PINYIN or TERMS table')
        pinyin = dict(re.findall(r"(\S): '([A-Za-z]+)'", pinyin_block.group(1)))
        self.assertEqual(
            pinyin,
            {
                char: info['pinyin']
                for char, info in (*STEMS.items(), *BRANCHES.items())
            },
        )
        terms = dict(re.findall(r"(\w+): '([A-Za-z]+)'", terms_block.group(1)))
        self.assertEqual(
            terms,
            {
                label: label.split('_')[0].capitalize()
                for label in TERM_LABEL_BY_TARGET.values()
            },
        )

    def test_luck_view_names_what_the_engine_and_the_canon_name(self) -> None:
        # The ribbon names each decade and groups the decades by their branch's
        # direction from its own tables; the decade's page names the Day Master's stage
        # from the page's dictionary. All must match the engine's and the canon's.
        script = self.client.get('/static/luck.js').text
        pinyin_block = re.search(r'const PINYIN = \{(.*?)\};', script, re.S)
        direction_block = re.search(r'const DIRECTION = \{(.*?)\};', script, re.S)
        if pinyin_block is None or direction_block is None:
            self.fail('luck.js has no PINYIN or DIRECTION table')
        pinyin = dict(re.findall(r"(\S): '([A-Za-z]+)'", pinyin_block.group(1)))
        self.assertEqual(
            pinyin,
            {
                char: info['pinyin']
                for char, info in (*STEMS.items(), *BRANCHES.items())
            },
        )
        directions = {
            char: (direction, season)
            for char, direction, season in re.findall(
                r"(\S): \['(\w+)', '(\w+)'\]", direction_block.group(1)
            )
        }
        # Wood's season travels east, fire's south, metal's west and water's north.
        towards = {'wood': 'east', 'fire': 'south', 'metal': 'west', 'water': 'north'}
        self.assertEqual(
            directions,
            {
                char: (towards[element], season)
                for chars, season, element in SEASON_GROUPS
                for char in chars
            },
        )
        source = self.client.get('/static/localization.js').text
        fi_block, en_block = source.split('\n    en: {\n', 1)
        for number, stage in load_canon()['stages'].items():
            for lang, block in (('fi', fi_block), ('en', en_block)):
                with self.subTest(lang=lang, stage=number):
                    found = re.search(
                        rf'\n\s+luck_stage_{number}: ([\'"])(.+?)\1,\n', block
                    )
                    if found is None:
                        self.fail(f'no {lang} name for stage {number}')
                    if lang == 'en':
                        self.assertEqual(found.group(2), stage['name'])

    def test_stylesheet_takes_its_values_from_its_tokens(self) -> None:
        # Values are defined once, as tokens on :root; everything else refers to them:
        # spacing, type, leading, tracking, ink and corner radii.
        problems: list[str] = []
        css = self.client.get('/static/style.css').text
        for selector, name, value in _css_declarations(css):
            if selector == ':root' or selector.startswith('@font-face'):
                continue
            where = f'{selector} {{ {name}: {value} }}'
            if 'rgba(42,37,32' in re.sub(r'\s+', '', value):
                problems.append(f'raw ink: {where}')
            tokens_removed = re.sub(r'var\(--[a-z0-9-]+\)', '', value)
            if name == 'font-size' and not re.fullmatch(FONT_SIZE, value):
                problems.append(f'font size off the scale: {where}')
            elif name == 'letter-spacing' and not re.fullmatch(
                r'var\(--tracking-\d\)|0|normal', value
            ):
                problems.append(f'tracking off the scale: {where}')
            elif name == 'line-height' and not LINE_HEIGHT.fullmatch(value):
                problems.append(f'leading off the scale: {where}')
            elif SPACING_PROPERTIES.match(name) and RAW_LENGTH.search(tokens_removed):
                problems.append(f'raw spacing: {where}')
            # A radius is a token, or a share of the box (the arcs' half-ellipses).
            elif RADIUS_PROPERTIES.match(name) and RAW_LENGTH.search(tokens_removed):
                problems.append(f'raw radius: {where}')
        self.assertEqual(problems, [])

    def test_tab_icon_is_linked_and_served(self) -> None:
        response = self.client.get('/')
        self.assertIn('<link rel="icon" href="/favicon.ico"', response.text)
        svg_path = f'/static/favicon.svg?v={__version__}'
        self.assertIn(f'href="{svg_path}" type="image/svg+xml"', response.text)
        icon = self.client.get('/favicon.ico')
        self.assertEqual(icon.status_code, 200)
        self.assertEqual(icon.headers['content-type'], 'image/vnd.microsoft.icon')
        self.assertTrue(icon.content.startswith(b'\x00\x00\x01\x00'))
        svg = self.client.get(svg_path)
        self.assertEqual(svg.status_code, 200)
        self.assertTrue(svg.headers['content-type'].startswith('image/svg+xml'))

    def test_explorer_page_versions_its_assets(self) -> None:
        for path in ('/explorer/', '/explorer'):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200)
            self.assertTrue(response.headers['content-type'].startswith('text/html'))
            self.assertIn('id="statusBar"', response.text)
            for asset in EXPLORER_ASSETS:
                self.assertIn(f'/explorer/{asset}?v={__version__}', response.text)

    def test_explorer_assets_are_served(self) -> None:
        for asset in EXPLORER_ASSETS:
            response = self.client.get(f'/explorer/{asset}?v={__version__}')
            self.assertEqual(response.status_code, 200, asset)

    def test_served_files_ship_in_the_package(self) -> None:
        # The tests above serve the source tree, which has every file. Installed
        # from its wheel, up to 0.28.0 the app answered 404 for the explorer's
        # files and the start page's fonts: package-data did not list them.
        pyproject = tomllib.loads(
            (BASE_DIR.parent / 'pyproject.toml').read_text(encoding='utf-8')
        )
        patterns = pyproject['tool']['setuptools']['package-data']['eight_characters']
        # setuptools expands each pattern this way, from the package directory.
        packaged = {
            Path(match)
            for pattern in patterns
            for match in glob(str(BASE_DIR / pattern), recursive=True)
        }
        directories = [
            Path(route.app.directory)
            for route in app.routes
            if isinstance(route, Mount) and isinstance(route.app, StaticFiles)
        ]
        self.assertTrue(directories, 'found no StaticFiles mount')
        directories.extend(Path(path) for path in templates.env.loader.searchpath)
        unpackaged = [
            str(path.relative_to(BASE_DIR))
            for directory in directories
            for path in sorted(directory.rglob('*'))
            # Modules ship as code, bytecode is compiled on install, and the
            # patterns' wildcards never match dot files such as .DS_Store.
            if path.is_file()
            and path.suffix not in ('.py', '.pyc')
            and not path.name.startswith('.')
            and path not in packaged
        ]
        self.assertEqual(unpackaged, [], f'not in package-data: {unpackaged}')


if __name__ == '__main__':
    unittest.main()


def _dictionaries() -> dict[str, dict[str, str]]:
    """The page's dictionaries (static/localization.js), each key's words as written."""
    source = (BASE_DIR / 'static' / 'localization.js').read_text(encoding='utf-8')
    body = source[source.index('const dictionaries = {') : source.index('\n  };\n')]
    found: dict[str, dict[str, str]] = {}
    for language, block in re.findall(r'\n    (\w+): \{\n(.*?)\n    \},', body, re.S):
        found[language] = dict(
            re.findall(
                r"^\s{6}(\w+): (\"(?:[^\"\\]|\\.)*\"|'(?:[^'\\]|\\.)*'),?$", block, re.M
            )
        )
    return found


class TestDictionaries(unittest.TestCase):
    def test_every_language_has_every_word_with_its_placeholders(self) -> None:
        # Finnish is kept complete although no longer offered, so it can be again.
        dictionaries = _dictionaries()
        self.assertEqual(list(dictionaries), ['fi', 'en', 'zh'])
        english = dictionaries['en']
        self.assertGreater(len(english), 800)
        for language in ('fi', 'zh'):
            words = dictionaries[language]
            self.assertEqual(set(words), set(english), language)
            for key, text in english.items():
                with self.subTest(language=language, key=key):
                    self.assertEqual(
                        sorted(re.findall(r'\{(\w+)\}', words[key])),
                        sorted(re.findall(r'\{(\w+)\}', text)),
                    )

    def test_the_chinese_writes_no_pinyin_and_no_finnish(self) -> None:
        # Chinese words name things in Chinese: Latin letters only in the app's name,
        # the keys' names, units the page shows as they are, and the switches' labels.
        allowed = re.compile(
            r'Eightchord|eightchord-account\.json|EN|FI|UTC|IP|Enter|R|T|'
            r'challenges\.cloudflare\.com|\{\w+\}'
        )
        for key, text in _dictionaries()['zh'].items():
            with self.subTest(key=key):
                self.assertIsNone(re.search(r'[A-Za-z]', allowed.sub('', text)), text)
                self.assertNotRegex(text, '[äöÄÖ]')
