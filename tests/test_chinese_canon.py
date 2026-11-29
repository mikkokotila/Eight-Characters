"""The Chinese canon (canon/zh/Taxonomy.md): the English canon translated at the
source, heading for heading, paragraph for paragraph and sentence for sentence, read
the way the English is read, and giving readings of the English readings' shape."""

import copy
import re
import tomllib
import unicodedata
import unittest
from collections import Counter
from fnmatch import fnmatch
from pathlib import Path

import eight_characters
from eight_characters.canon import (
    BRANCH_CHARS,
    CANON_PATHS,
    PAIRINGS,
    STEM_CHARS,
    CanonError,
    load_canon,
    parse_canon,
)
from eight_characters.interactions import detect_interactions
from eight_characters.luck_context import build_luck_context
from eight_characters.main import _load_hidden_stems_lookup, _load_ten_gods_lookup
from eight_characters.reading import (
    build_luck_reading,
    build_reading,
    check_reading_canon,
    sentences,
)
from eight_characters.ten_gods import TEN_GOD_NAMES
from tests.test_api_reading import every_selection, paragraph_texts
from tests.test_canon import parsed_texts, raw_paragraphs

REPO = Path(__file__).resolve().parents[1]
ENGLISH = REPO / 'canon' / 'Taxonomy.md'
CHINESE = REPO / 'canon' / 'zh' / 'Taxonomy.md'
LABEL = re.compile(r'^\*\*([^*]+?)：\*\*\s*(.*)$')
ENGLISH_LABEL = re.compile(r'^\*\*([^*]+?):\*\*\s*(.*)$')
TABLE_LINE = re.compile(r'^\*\*[^*]+\*\*\s*长生：')
# A reading's words, which differ by language; everything else in it is the same.
WORDS = {'text', 'label', 'title', 'name', 'relation', 'line', 'sentence'}


def outline(markdown, label):
    """The Markdown as the parser sees its shape: each heading's level, and each
    paragraph, labelled or not."""
    shape = []
    for block in re.split(r'\n\s*\n', markdown):
        for line in (line.strip() for line in block.split('\n') if line.strip()):
            if line.startswith('#'):
                shape.append(('heading', len(line) - len(line.lstrip('#'))))
        body = [
            line.strip()
            for line in block.split('\n')
            if line.strip() and not line.strip().startswith('#')
        ]
        if body and body != ['---']:
            shape.append(('labelled', bool(label.match(' '.join(body)))))
    return shape


def unlabelled(paragraph, label):
    match = label.match(paragraph)
    return match.group(2) if match else paragraph


def same_shape(test, english, chinese, where='reading'):
    """The two readings differ in their words only."""
    if isinstance(english, dict):
        test.assertIsInstance(chinese, dict, where)
        test.assertEqual(set(english), set(chinese), where)
        for key, value in english.items():
            if key in WORDS:
                test.assertEqual(value is None, chinese[key] is None, f'{where}.{key}')
                if value is not None:
                    test.assertIsInstance(chinese[key], str, f'{where}.{key}')
                    # A label whose paragraph is the label alone has no text in
                    # either language.
                    test.assertEqual(bool(value), bool(chinese[key]), f'{where}.{key}')
            elif key != 'language':
                same_shape(test, value, chinese[key], f'{where}.{key}')
    elif isinstance(english, list):
        test.assertIsInstance(chinese, list, where)
        test.assertEqual(len(english), len(chinese), where)
        for index, (one, other) in enumerate(zip(english, chinese, strict=True)):
            same_shape(test, one, other, f'{where}[{index}]')
    else:
        test.assertEqual(english, chinese, where)


def reading(canon, pillars):
    return build_reading(
        canon, pillars, _load_ten_gods_lookup(), detect_interactions(pillars)
    )


def luck_reading(canon, pillars, luck):
    luck_pillars = [
        {'sequence': n, 'stem': {'chinese': s}, 'branch': {'chinese': b}}
        for n, (s, b) in enumerate(luck, start=1)
    ]
    context = build_luck_context(
        pillars, luck_pillars, _load_hidden_stems_lookup(), _load_ten_gods_lookup()
    )
    return build_luck_reading(
        canon,
        pillars,
        _load_ten_gods_lookup(),
        detect_interactions(pillars),
        luck_pillars,
        context['decades'],
    )


class TestTheChineseText(unittest.TestCase):
    def setUp(self):
        self.english = ENGLISH.read_text(encoding='utf-8')
        self.chinese = CHINESE.read_text(encoding='utf-8')

    def test_the_package_carries_it_unchanged(self):
        self.assertEqual(
            CANON_PATHS['zh'].read_bytes(),
            CHINESE.read_bytes(),
            'Copy canon/zh/Taxonomy.md to eight_characters/resources/canon/zh/.',
        )

    def test_the_package_data_ships_it(self):
        pyproject = tomllib.loads((REPO / 'pyproject.toml').read_text(encoding='utf-8'))
        globs = pyproject['tool']['setuptools']['package-data']['eight_characters']
        package = Path(eight_characters.__file__).resolve().parent
        relative = CANON_PATHS['zh'].relative_to(package).as_posix()
        self.assertTrue(any(fnmatch(relative, glob) for glob in globs), relative)

    def test_it_has_the_english_canons_shape(self):
        # The same headings at the same levels, and the same paragraphs, labelled
        # where the English is labelled.
        self.assertEqual(
            outline(self.chinese, LABEL), outline(self.english, ENGLISH_LABEL)
        )

    def test_each_paragraph_has_the_english_ones_sentences(self):
        # Translated sentence for sentence, so a passage's first sentence, which the
        # readings show as its line, says what the English one says.
        english = [unlabelled(p, ENGLISH_LABEL) for p in raw_paragraphs(self.english)]
        chinese = [unlabelled(p, LABEL) for p in raw_paragraphs(self.chinese)]
        self.assertEqual(len(english), len(chinese))
        for one, other in zip(english, chinese, strict=True):
            self.assertEqual(
                len(sentences(one, 'en')), len(sentences(other, 'zh')), other[:40]
            )

    def test_it_is_written_in_chinese(self):
        # No English and no pinyin: a Chinese reader reads the characters. Outside them,
        # only Chinese punctuation and the English canon's marks.
        self.assertIsNone(re.search(r'[A-Za-z]', self.chinese))
        allowed = set('·×–—→“”‘’、。《》（），／：；？！…')
        found = {
            char
            for char in self.chinese
            if not char.isascii() and not unicodedata.name(char).startswith('CJK')
        }
        self.assertEqual(found - allowed, set())
        self.assertNotIn("'", self.chinese)
        self.assertNotIn('"', self.chinese)
        self.assertFalse(
            any(
                unicodedata.category(char) == 'Mn'
                for char in unicodedata.normalize('NFD', self.chinese)
            )
        )


class TestTheChineseParse(unittest.TestCase):
    def setUp(self):
        self.canon = load_canon('zh')
        self.english = load_canon('en')
        self.markdown = CHINESE.read_text(encoding='utf-8')

    def test_it_is_read_as_chinese(self):
        self.assertEqual(self.canon['language'], 'zh')
        self.assertEqual(self.english['language'], 'en')

    def test_every_paragraph_is_read_once(self):
        raw = [p for p in raw_paragraphs(self.markdown) if not TABLE_LINE.match(p)]
        self.assertEqual(
            Counter(parsed_texts(self.canon)),
            Counter(unlabelled(p, LABEL) for p in raw),
        )

    def test_every_entry_is_keyed_as_in_english(self):
        self.assertEqual(tuple(self.canon['ten_gods']), TEN_GOD_NAMES)
        self.assertEqual(''.join(self.canon['day_masters']), STEM_CHARS)
        self.assertEqual(''.join(self.canon['branches']), BRANCH_CHARS)
        self.assertEqual(''.join(self.canon['stems_on_branches']), STEM_CHARS)
        for family in (
            'six_harmonies',
            'three_harmonies',
            'directional',
            'clashes',
            'punishments',
            'harms',
            'stem_combinations',
        ):
            self.assertEqual(
                tuple(self.canon[family]['entries']),
                tuple(self.english[family]['entries']),
                family,
            )
            self.assertEqual(
                tuple(self.canon[family]['pairings']),
                tuple(self.english[family]['pairings']),
                family,
            )
        self.assertEqual(tuple(self.canon['clashes']['pairings']), PAIRINGS)
        self.assertEqual(list(self.canon['stages']), list(range(1, 13)))

    def test_the_ten_gods_are_named_classically(self):
        self.assertEqual(
            [god['name'] for god in self.canon['ten_gods'].values()],
            [
                '比肩',
                '劫财',
                '食神',
                '伤官',
                '偏财',
                '正财',
                '七杀',
                '正官',
                '偏印（枭神）',
                '正印',
            ],
        )

    def test_the_stages_and_their_table_are_the_english_ones(self):
        self.assertEqual(self.canon['cycle']['table'], self.english['cycle']['table'])
        self.assertEqual(
            [stage['chinese'] for stage in self.canon['stages'].values()],
            [stage['chinese'] for stage in self.english['stages'].values()],
        )
        self.assertEqual(
            [stage['name'] for stage in self.canon['stages'].values()],
            [stage['chinese'] for stage in self.english['stages'].values()],
        )

    def test_a_malformed_chinese_canon_is_refused(self):
        for changed in (
            self.markdown.replace('**月干：**', '**月干们：**', 1),
            self.markdown.replace('# 六害', '# 六害之说', 1),
            self.markdown.replace('### **丑未冲', '### **子午冲', 1),
            self.markdown.replace('长生：亥（猪） · 沐浴', '长生：子（猪） · 沐浴', 1),
            self.markdown.replace('你分毫不差的翻版。', '你`分毫`不差的翻版。', 1),
        ):
            self.assertNotEqual(changed, self.markdown)
            with self.assertRaises(CanonError):
                parse_canon(changed, 'zh')


class TestTheChineseReading(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.chinese = load_canon('zh')
        cls.english = load_canon('en')

    def test_the_canon_as_packaged_passes_the_readings_checks(self):
        check_reading_canon(self.chinese)

    def test_a_changed_sentence_it_relies_on_is_refused(self):
        def changed(edit):
            canon = copy.deepcopy(self.chinese)
            edit(canon)
            return canon

        def day_pillar(canon):
            grounds = canon['stems_on_branches']['壬']['branches']
            grounds['午'] = grounds['午'].replace('作为日柱', '身为日柱')

        def harm(canon):
            paragraphs = canon['harms']['entries']['寅巳']['paragraphs']
            paragraphs[1] = {
                **paragraphs[1],
                'text': paragraphs[1]['text'].replace('在实际中：', '实际上：'),
            }

        def half_frame(canon):
            paragraphs = canon['three_harmonies']['entries']['巳酉丑']['paragraphs']
            (index,) = [
                i for i, p in enumerate(paragraphs) if '酉丑而无巳' in p['text']
            ]
            paragraphs[index] = {
                **paragraphs[index],
                'text': paragraphs[index]['text'].replace('酉丑而无巳', '只有酉丑'),
            }

        def waiting(canon):
            pairing = canon['stem_combinations']['pairings']['Year–Hour']
            pairing['text'] = pairing['text'].replace('大运或流年', '流年或大运')

        for edit in (day_pillar, harm, half_frame, waiting):
            with self.assertRaises(CanonError, msg=edit.__name__):
                check_reading_canon(changed(edit))

    def test_every_chart_reads_as_in_english_in_its_own_words(self):
        # Every path a reading takes, read in both languages: the same passages
        # chosen, the same relationships, stages and roles, in other words.
        shown = set()
        for pillars in every_selection():
            english = reading(self.english, pillars)
            chinese = reading(self.chinese, pillars)
            self.assertEqual(chinese['language'], 'zh')
            same_shape(self, english, chinese, str(pillars))
            paragraph_texts(chinese, shown)
        # And every paragraph of the Chinese canon is in some chart's reading.
        self.assertEqual(set(parsed_texts(self.chinese)) - shown, set())

    def test_every_luck_pillar_reads_as_in_english_in_its_own_words(self):
        sixty = [(STEM_CHARS[n % 10], BRANCH_CHARS[n % 12]) for n in range(60)]
        natal = [
            # The luck pillar design's sample, under every Day Master.
            *(
                {
                    'year': ('乙', '卯'),
                    'month': ('甲', '申'),
                    'day': (day_master, '辰'),
                    'hour': ('甲', '辰'),
                }
                for day_master in STEM_CHARS
            ),
            # A Year–Hour stem combination; a half-frame without its Storage; a
            # Year–Hour branch harmony.
            {
                'year': ('丁', '卯'),
                'month': ('癸', '丑'),
                'day': ('己', '丑'),
                'hour': ('壬', '申'),
            },
            {
                'year': ('甲', '申'),
                'month': ('丙', '子'),
                'day': ('壬', '寅'),
                'hour': ('甲', '午'),
            },
            {
                'year': ('甲', '子'),
                'month': ('丙', '寅'),
                'day': ('壬', '寅'),
                'hour': ('甲', '丑'),
            },
        ]
        settled = set()
        for pillars in natal:
            english = luck_reading(self.english, pillars, sixty)
            chinese = luck_reading(self.chinese, pillars, sixty)
            self.assertEqual(chinese['language'], 'zh')
            same_shape(self, english, chinese, str(pillars))
            settled |= {s['source'] for d in chinese['decades'] for s in d['settles']}
        self.assertEqual(
            settled, {'year_hour_stems', 'year_hour_branches', 'half_frame', 'cradle'}
        )


if __name__ == '__main__':
    unittest.main()
