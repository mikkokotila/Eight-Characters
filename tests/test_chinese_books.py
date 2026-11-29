"""The canon's books in Chinese (canon/zh): each translated at the source from its
English book, block for block — every heading, paragraph, quotation and table row —
for the modern Chinese reader, with no pinyin and no Latin word but the author's name.
The app reads neither book; these checks keep the translation whole and exact where it
can be checked: its shape, its years, the stems and branches of its tables, and its
script."""

import re
import unicodedata
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
# Each book, and the Latin it may keep: the byline's name, which has no characters.
BOOKS = {
    'Background.md': {'Xi', 'Sui'},
    'Companionship.md': set(),
}
STEMS_AND_BRANCHES = '甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥'
YEAR = re.compile(r'(?<!\d)\d{4}(?!\d)')
# Chinese punctuation and the English books' marks; the ideographic space sets a
# chapter's number apart from its title.
PUNCTUATION = set('·×–—→“”‘’、。《》（），／：；？！…°　')
# Traditional forms whose simplified forms the books use: none may appear.
TRADITIONAL = set(
    '東這們來說時個為與學國長門問題現開關書經實體點動發會對應樣種紀錄運氣歲變傳統'
)


def stems_and_branches_kept(source_row, translated_row):
    """Whether a translated table row writes its English row's stems and branches,
    in their order. Chinese may add one of them in its everyday sense, 子 for a child
    (子女, 子星), and no other."""
    wanted = [char for char in source_row if char in STEMS_AND_BRANCHES]
    found = [char for char in translated_row if char in STEMS_AND_BRANCHES]
    for char in found:
        if wanted and char == wanted[0]:
            wanted.pop(0)
        elif char != '子':
            return False
    return not wanted


def blocks(markdown):
    return [block.strip() for block in re.split(r'\n\s*\n', markdown.strip())]


def kind(block):
    """A block as its shape: a heading and its level, a table and its rows, a
    quotation, a rule, the byline, or a paragraph."""
    if block.startswith('#'):
        return ('heading', len(block) - len(block.lstrip('#')))
    if block.startswith('|'):
        return ('table', len(block.split('\n')))
    if block.startswith('>'):
        return ('quotation', len(block.split('\n')))
    if block == '---':
        return ('rule',)
    if block.startswith('**') and block.endswith('**') and '\n' not in block:
        return ('byline',)
    return ('paragraph',)


class TestTheChineseBooks(unittest.TestCase):
    def pairs(self):
        for name, latin in BOOKS.items():
            english = (REPO / 'canon' / name).read_text(encoding='utf-8')
            chinese = (REPO / 'canon' / 'zh' / name).read_text(encoding='utf-8')
            yield name, latin, blocks(english), blocks(chinese), chinese

    def test_each_has_its_english_books_shape(self):
        for name, _, english, chinese, _ in self.pairs():
            with self.subTest(book=name):
                self.assertEqual(
                    [kind(block) for block in chinese],
                    [kind(block) for block in english],
                )

    def test_each_block_names_the_english_years(self):
        for name, _, english, chinese, _ in self.pairs():
            for index, (source, translation) in enumerate(
                zip(english, chinese, strict=True)
            ):
                with self.subTest(book=name, block=index):
                    self.assertEqual(
                        set(YEAR.findall(translation)), set(YEAR.findall(source))
                    )

    def test_each_table_row_keeps_its_stems_and_branches(self):
        for name, _, english, chinese, _ in self.pairs():
            for index, (source, translation) in enumerate(
                zip(english, chinese, strict=True)
            ):
                if not source.startswith('|'):
                    continue
                for row, (source_row, translated_row) in enumerate(
                    zip(source.split('\n'), translation.split('\n'), strict=True)
                ):
                    with self.subTest(book=name, block=index, row=row):
                        self.assertTrue(
                            stems_and_branches_kept(source_row, translated_row),
                            f'{source_row}\n{translated_row}',
                        )

    def test_each_is_written_in_simplified_chinese(self):
        # No English and no pinyin: a Chinese reader reads the characters.
        for name, latin, _, _, chinese in self.pairs():
            with self.subTest(book=name):
                self.assertEqual(set(re.findall(r'[A-Za-z]+', chinese)), latin)
                found = {
                    char
                    for char in chinese
                    if not char.isascii()
                    and not unicodedata.name(char).startswith('CJK')
                }
                self.assertEqual(found - PUNCTUATION, set())
                self.assertNotIn("'", chinese)
                self.assertNotIn('"', chinese)
                self.assertEqual(set(chinese) & TRADITIONAL, set())
                self.assertFalse(
                    any(
                        unicodedata.category(char) == 'Mn'
                        for char in unicodedata.normalize('NFD', chinese)
                    )
                )


if __name__ == '__main__':
    unittest.main()
