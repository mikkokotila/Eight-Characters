"""The canon's taxonomy (canon/Taxonomy.md) as keyed passages, in English and in
Chinese (canon/zh/Taxonomy.md).

Only the package is installed, so it carries a byte-identical copy of each at
resources/canon/; a test compares them. Every entry the taxonomy defines must be
present once, with each of its placements, or loading fails. Passages are the
canon's words, unchanged, split into paragraphs. They keep the canon's two inline
marks, *emphasis* and **strong**; any other Markdown in a passage fails loading, so
the app never shows a mark as text.

The Chinese taxonomy is the English one translated at the source, heading for
heading and paragraph for paragraph. Each language names its sections, labels and
stages in its own words (_Vocabulary); the parse keys both by the same keys, so
everything that reads the canon reads either.
"""

import re
from collections.abc import Callable
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Final, Literal

from typing_extensions import TypedDict

from eight_characters.ten_gods import TEN_GOD_NAMES, TenGodName

CanonLanguage = Literal['en', 'zh']
CANON_LANGUAGES: Final[tuple[CanonLanguage, ...]] = ('en', 'zh')

_RESOURCES = Path(__file__).resolve().parent / 'resources' / 'canon'
CANON_PATH = _RESOURCES / 'Taxonomy.md'
CANON_PATHS: Final[dict[CanonLanguage, Path]] = {
    'en': CANON_PATH,
    'zh': _RESOURCES / 'zh' / 'Taxonomy.md',
}

STEM_CHARS = '甲乙丙丁戊己庚辛壬癸'
BRANCH_CHARS = '子丑寅卯辰巳午未申酉戌亥'
PILLARS = ('year', 'month', 'day', 'hour')
STEM_PILLARS = ('year', 'month', 'hour')
PAIRINGS = (
    'Year–Month',
    'Year–Day',
    'Year–Hour',
    'Month–Day',
    'Month–Hour',
    'Day–Hour',
)
# The twelve stages in order, as the mapping names them.
STAGE_NAMES = (
    'Birth',
    'Bathing',
    'Capping',
    'Office',
    'Peak',
    'Decline',
    'Sickness',
    'Death',
    'Tomb',
    'Extinction',
    'Embryo',
    'Nurture',
)

PillarName = Literal['year', 'month', 'day', 'hour']
Pairing = Literal[
    'Year–Month', 'Year–Day', 'Year–Hour', 'Month–Day', 'Month–Hour', 'Day–Hour'
]

# The canon names each Ten God by its own name, with the standard name after it.
_TEN_GOD_BY_STANDARD_NAME: dict[str, TenGodName] = {
    'Companion': 'friend',
    'Rob Wealth': 'rob_wealth',
    'Eating God': 'eating_god',
    'Hurting Officer': 'hurting_officer',
    'Indirect Wealth': 'indirect_wealth',
    'Direct Wealth': 'direct_wealth',
    'Seven Killings': 'seven_killings',
    'Direct Officer': 'direct_officer',
    'Indirect Resource': 'indirect_resource',
    'Direct Resource': 'direct_resource',
}
# The Chinese canon names each Ten God by its classical name, an alias after it
# where the tradition gives one (偏印（枭神）).
_TEN_GOD_BY_CHINESE_NAME: dict[str, TenGodName] = {
    '比肩': 'friend',
    '劫财': 'rob_wealth',
    '食神': 'eating_god',
    '伤官': 'hurting_officer',
    '偏财': 'indirect_wealth',
    '正财': 'direct_wealth',
    '七杀': 'seven_killings',
    '正官': 'direct_officer',
    '偏印': 'indirect_resource',
    '正印': 'direct_resource',
}

_SIX_HARMONIES = ('子丑', '寅亥', '卯戌', '辰酉', '巳申', '午未')
_THREE_HARMONIES = ('申子辰', '亥卯未', '寅午戌', '巳酉丑')
_DIRECTIONAL = ('亥子丑', '寅卯辰', '巳午未', '申酉戌')
_CLASHES = ('子午', '丑未', '寅申', '卯酉', '辰戌', '巳亥')
_PUNISHMENTS = ('寅巳申', '丑未戌', '子卯', '自刑')
_HARMS = ('子未', '丑午', '寅巳', '卯辰', '申亥', '酉戌')
_STEM_COMBINATIONS = ('甲己', '乙庚', '丙辛', '丁壬', '戊癸')


class CanonError(RuntimeError):
    """The canon does not have the shape the app reads."""


class Paragraph(TypedDict):
    # The bold label that opens the paragraph in the canon, or None.
    label: str | None
    text: str


class TenGodPassages(TypedDict):
    # The canon's heading, e.g. 'The Equal (Companion)', and its relation line.
    name: str
    relation: str
    core: list[str]
    stems: dict[str, str]  # year, month, hour


class DayMasterPassages(TypedDict):
    title: str
    core: list[str]
    pillars: dict[str, str]


class BranchPassages(TypedDict):
    title: str
    core: list[str]
    pillars: dict[str, str]


class StemGrounds(TypedDict):
    title: str
    introduction: list[str]
    branches: dict[str, str]


class Entry(TypedDict):
    title: str
    paragraphs: list[Paragraph]


class Family(TypedDict):
    introduction: list[Paragraph]
    # The meaning of each pillar pairing, where the canon gives one, keyed by the
    # pairing; its label keeps what the canon adds, e.g. '(adjacent)'.
    pairings: dict[str, Paragraph]
    entries: dict[str, Entry]


class Stage(TypedDict):
    number: int
    title: str
    chinese: str
    name: str
    core: list[str]
    pillars: dict[str, str]


class Cycle(TypedDict):
    introduction: list[Paragraph]
    mapping_introduction: list[str]
    # stem -> branch -> stage number (1 = Birth).
    table: dict[str, dict[str, int]]
    # stem -> the paragraph that tells its cycle; Earth shares Fire's.
    narratives: dict[str, str]
    reconception: list[str]


class Canon(TypedDict):
    # The language the canon's passages are written in.
    language: CanonLanguage
    introductions: dict[str, list[Paragraph]]
    ten_gods: dict[TenGodName, TenGodPassages]
    day_masters: dict[str, DayMasterPassages]
    branches: dict[str, BranchPassages]
    stems_on_branches: dict[str, StemGrounds]
    six_harmonies: Family
    three_harmonies: Family
    directional: Family
    clashes: Family
    punishments: Family
    harms: Family
    stem_combinations: Family
    combination_mechanics: list[Paragraph]
    stages: dict[int, Stage]
    cycle: Cycle


@dataclass
class _Node:
    level: int
    title: str
    paragraphs: list[Paragraph] = field(default_factory=list[Paragraph])
    children: list['_Node'] = field(default_factory=list['_Node'])


@dataclass(frozen=True)
class _StageHeading:
    number: int
    chinese: str
    name: str


@dataclass(frozen=True)
class _Vocabulary:
    """How one language's canon names what the parse keys."""

    # Where the canon lives in the repository, for messages.
    source: str
    # A labelled paragraph: '**Year:** text'.
    label: re.Pattern[str]
    # The twelve sections by key, as the canon titles them.
    sections: dict[str, str]
    # The titles that open the mechanics, the stages' introduction, their mapping and
    # their reconception.
    mechanics: str
    stage_introduction: str
    mapping: str
    reconception: str
    # A Ten God's heading: its name and relation, and the god it names.
    ten_god: Callable[[str], tuple[str, str, TenGodName | None]]
    # A Ten God's three stem placements, a lens's and a branch's four pillars, and a
    # stage's four branches, by pillar.
    stem_labels: dict[str, str]
    pillar_labels: dict[str, str]
    stage_labels: dict[str, str]
    # A pairing's label, without what it adds, by the pairing it names.
    pairing: Callable[[str], str | None]
    # A stage's heading, or None.
    stage: Callable[[str], _StageHeading | None]
    # The mapping's stage names in order, a row of it, and its cells.
    stage_names: tuple[str, ...]
    table_line: re.Pattern[str]
    table_cell: re.Pattern[str]
    # A punishment's heading, up to its name.
    punishment_head: Callable[[str], str]


def _english_ten_god(title: str) -> tuple[str, str, TenGodName | None]:
    name, _, relation = title.partition(' — ')
    standard = re.fullmatch(r'.+ \((?P<standard>[^)]+)\)', name)
    key = (
        _TEN_GOD_BY_STANDARD_NAME.get(standard.group('standard')) if standard else None
    )
    return name, relation, key


def _chinese_ten_god(title: str) -> tuple[str, str, TenGodName | None]:
    name, _, relation = title.partition('——')
    classical = re.fullmatch(r'(?P<classical>[^（]+)(（[^）]+）)?', name)
    key = (
        _TEN_GOD_BY_CHINESE_NAME.get(classical.group('classical'))
        if classical
        else None
    )
    return name, relation, key


def _english_pairing(label: str) -> str | None:
    pairing = label.split(' (')[0]
    return pairing if pairing in PAIRINGS else None


_CHINESE_PAIRINGS: dict[str, str] = {
    '年–月': 'Year–Month',
    '年–日': 'Year–Day',
    '年–时': 'Year–Hour',
    '月–日': 'Month–Day',
    '月–时': 'Month–Hour',
    '日–时': 'Day–Hour',
}


def _chinese_pairing(label: str) -> str | None:
    return _CHINESE_PAIRINGS.get(label.split('（')[0])


_ENGLISH_STAGE = re.compile(
    r'(?P<number>\d+)\. (?P<chinese>\S+) (?P<pinyin>.+?) — (?P<name>.+?)( \((?P<alias>.+)\))?'
)
# The Chinese canon names a stage by its classical name, with the tradition's other
# name after it where it has one: 4. 临官（建禄）.
_CHINESE_STAGE = re.compile(
    r'(?P<number>\d+)\. (?P<chinese>[^\s（]+)(（(?P<alias>[^）]+)）)?'
)


def _english_stage(title: str) -> _StageHeading | None:
    match = _ENGLISH_STAGE.fullmatch(title)
    if match is None:
        return None
    return _StageHeading(
        int(match.group('number')), match.group('chinese'), match.group('name')
    )


def _chinese_stage(title: str) -> _StageHeading | None:
    match = _CHINESE_STAGE.fullmatch(title)
    if match is None:
        return None
    chinese = match.group('chinese')
    return _StageHeading(int(match.group('number')), chinese, chinese)


_VOCABULARIES: Final[dict[CanonLanguage, _Vocabulary]] = {
    'en': _Vocabulary(
        source='canon/Taxonomy.md',
        label=re.compile(r'^\*\*(?P<label>[^*]+?):\*\*\s*(?P<text>.*)$'),
        sections={
            'ten_gods': 'The Ten Gods (10×3)',
            'day_master_lens': 'The Day Master Lens (10×4)',
            'branches': 'The Earthly Branches (12×4)',
            'stems_on_branches': 'Stem on Branch (10×12)',
            'six_harmonies': 'THE SIX HARMONIES (六合)',
            'three_harmonies': 'THE THREE HARMONIES (三合)',
            'directional': 'THE DIRECTIONAL COMBINATIONS (三会 / 方合)',
            'clashes': 'THE SIX CLASHES (六冲)',
            'punishments': 'THE THREE PUNISHMENTS (三刑)',
            'harms': 'THE SIX HARMS (六害)',
            'stem_combinations': 'THE FIVE STEM COMBINATIONS (天干五合)',
            'stages': 'THE TWELVE STAGES',
        },
        mechanics='STEM COMBINATION MECHANICS',
        stage_introduction='THE TWELVE LIFE STAGES',
        mapping='THE MAPPING',
        reconception='THE PATTERN OF RECONCEPTION',
        ten_god=_english_ten_god,
        stem_labels={pillar: f'{pillar.title()} Stem' for pillar in STEM_PILLARS},
        pillar_labels={pillar: pillar.title() for pillar in PILLARS},
        stage_labels={pillar: f'On the {pillar.title()} Branch' for pillar in PILLARS},
        pairing=_english_pairing,
        stage=_english_stage,
        stage_names=STAGE_NAMES,
        table_line=re.compile(r'^\*\*(?P<head>[^*]+)\*\*\s*(?P<cells>Birth: .+)$'),
        table_cell=re.compile(r'(\w+): (\S) '),
        punishment_head=lambda title: title.split(' ')[0],
    ),
    'zh': _Vocabulary(
        source='canon/zh/Taxonomy.md',
        label=re.compile(r'^\*\*(?P<label>[^*]+?)：\*\*\s*(?P<text>.*)$'),
        sections={
            'ten_gods': '十神（10×3）',
            'day_master_lens': '日主视角（10×4）',
            'branches': '地支（12×4）',
            'stems_on_branches': '天干坐地支（10×12）',
            'six_harmonies': '六合',
            'three_harmonies': '三合',
            'directional': '三会（方合）',
            'clashes': '六冲',
            'punishments': '三刑',
            'harms': '六害',
            'stem_combinations': '天干五合',
            'stages': '十二运',
        },
        mechanics='天干五合的机制',
        stage_introduction='十二长生',
        mapping='对照',
        reconception='重新受孕的规律',
        ten_god=_chinese_ten_god,
        stem_labels={'year': '年干', 'month': '月干', 'hour': '时干'},
        pillar_labels={'year': '年柱', 'month': '月柱', 'day': '日柱', 'hour': '时柱'},
        stage_labels={
            'year': '在年支',
            'month': '在月支',
            'day': '在日支',
            'hour': '在时支',
        },
        pairing=_chinese_pairing,
        stage=_chinese_stage,
        stage_names=(
            '长生',
            '沐浴',
            '冠带',
            '临官',
            '帝旺',
            '衰',
            '病',
            '死',
            '墓',
            '绝',
            '胎',
            '养',
        ),
        table_line=re.compile(r'^\*\*(?P<head>[^*]+)\*\*\s*(?P<cells>长生：.+)$'),
        table_cell=re.compile(r'(\w+)：(\S)'),
        punishment_head=lambda title: title.split('——')[0],
    ),
}

# The only inline Markdown a passage may keep: *emphasis* and **strong**.
_ALLOWED_INLINE = re.compile(r'\*\*[^*]+\*\*|\*[^*]+\*')
_FORBIDDEN_MARKS = re.compile(r'[`_\[\]<>#\\|]')


@dataclass(frozen=True)
class _Reader:
    """The parse of one language's canon: its words, and its messages."""

    words: _Vocabulary

    def fail(self, message: str) -> CanonError:
        return CanonError(f'{self.words.source}: {message}')

    def check_inline(self, text: str, where: str) -> str:
        bare = _ALLOWED_INLINE.sub('', text)
        if '*' in bare or _FORBIDDEN_MARKS.search(bare):
            raise self.fail(f'unexpected Markdown in {where}: {text[:80]!r}')
        return text

    def tree(self, markdown: str) -> _Node:
        root = _Node(0, '')
        stack = [root]
        lines: list[str] = []

        def close_paragraph() -> None:
            if not lines:
                return
            joined = ' '.join(lines).strip()
            lines.clear()
            if joined == '---':
                return
            match = self.words.label.match(joined)
            where = stack[-1].title or 'the preamble'
            if match:
                stack[-1].paragraphs.append(
                    {
                        'label': match.group('label').strip(),
                        'text': self.check_inline(match.group('text').strip(), where),
                    }
                )
            else:
                stack[-1].paragraphs.append(
                    {'label': None, 'text': self.check_inline(joined, where)}
                )

        for raw in markdown.split('\n'):
            line = raw.strip()
            if line.startswith('#'):
                close_paragraph()
                level, title = _heading_title(line)
                node = _Node(level, title)
                while stack[-1].level >= level:
                    stack.pop()
                stack[-1].children.append(node)
                stack.append(node)
            elif not line:
                close_paragraph()
            else:
                lines.append(line)
        close_paragraph()
        if root.paragraphs:
            raise self.fail('text before the first heading')
        return root

    def only(self, node: _Node, count: int, what: str) -> list[_Node]:
        if len(node.children) != count:
            raise self.fail(
                f'{node.title}: expected {count} {what}, found {len(node.children)}'
            )
        return node.children

    def labelled(self, node: _Node) -> dict[str, str]:
        result: dict[str, str] = {}
        for paragraph in node.paragraphs:
            label = paragraph['label']
            if label is None:
                continue
            if label in result:
                raise self.fail(f'{node.title}: label {label!r} appears twice')
            result[label] = paragraph['text']
        return result

    def exact_labels(self, node: _Node, expected: tuple[str, ...]) -> dict[str, str]:
        labels = self.labelled(node)
        if tuple(labels) != expected:
            raise self.fail(
                f'{node.title}: labels {tuple(labels)!r}, expected {expected!r}'
            )
        return labels

    def one_core(self, node: _Node, at_least: int = 1) -> list[str]:
        core = _unlabelled(node)
        if len(core) < at_least:
            raise self.fail(f'{node.title}: missing its opening passage')
        return core

    def keyed(
        self, nodes: list[_Node], size: int, expected: tuple[str, ...]
    ) -> dict[str, _Node]:
        keyed: dict[str, _Node] = {}
        for node in nodes:
            key = node.title[:size]
            if key in keyed:
                raise self.fail(f'{node.title}: entry {key} appears twice')
            keyed[key] = node
        if set(keyed) != set(expected):
            raise self.fail(f'entries {sorted(keyed)}, expected {sorted(expected)}')
        return {key: keyed[key] for key in expected}

    def section(self, root: _Node, key: str) -> _Node:
        title = self.words.sections[key]
        found = [node for node in root.children if node.title == title]
        if len(found) != 1:
            raise self.fail(
                f'expected one section titled {title!r}, found {len(found)}'
            )
        return found[0]

    def ten_gods(self, node: _Node) -> dict[TenGodName, TenGodPassages]:
        result: dict[TenGodName, TenGodPassages] = {}
        stem_labels = self.words.stem_labels
        for child in self.only(node, 10, 'Ten Gods'):
            name, relation, key = self.words.ten_god(child.title)
            if key is None or not relation:
                raise self.fail(f'unrecognised Ten God heading {child.title!r}')
            if key in result:
                raise self.fail(f'Ten God {key} appears twice')
            labels = self.exact_labels(
                child, tuple(stem_labels[pillar] for pillar in STEM_PILLARS)
            )
            result[key] = {
                'name': name,
                'relation': relation,
                'core': self.one_core(child),
                'stems': {
                    pillar: labels[stem_labels[pillar]] for pillar in STEM_PILLARS
                },
            }
        if tuple(sorted(result)) != tuple(sorted(TEN_GOD_NAMES)):
            raise self.fail('the Ten Gods are not the ten the engine names')
        return {name: result[name] for name in TEN_GOD_NAMES}

    def by_first_char(
        self, nodes: list[_Node], chars: str, what: str
    ) -> dict[str, _Node]:
        keyed: dict[str, _Node] = {}
        for node in nodes:
            char = node.title[:1]
            if char not in chars or char in keyed:
                raise self.fail(f'unexpected or repeated {what} heading {node.title!r}')
            keyed[char] = node
        if len(keyed) != len(chars):
            raise self.fail(f'expected every {what}')
        return {char: keyed[char] for char in chars}

    def pillar_texts(self, node: _Node) -> dict[str, str]:
        pillar_labels = self.words.pillar_labels
        labels = self.exact_labels(
            node, tuple(pillar_labels[pillar] for pillar in PILLARS)
        )
        return {pillar: labels[pillar_labels[pillar]] for pillar in PILLARS}

    def stems_on_branches(self, node: _Node) -> dict[str, StemGrounds]:
        result: dict[str, StemGrounds] = {}
        for stem, child in self.by_first_char(
            self.only(node, 10, 'stems'), STEM_CHARS, 'stem'
        ).items():
            branches: dict[str, str] = {}
            for label, text in self.labelled(child).items():
                branch = label[:1]
                if branch not in BRANCH_CHARS or branch in branches:
                    raise self.fail(f'{child.title}: unexpected entry {label!r}')
                branches[branch] = text
            if len(branches) != len(BRANCH_CHARS):
                raise self.fail(f'{child.title}: expected every branch')
            result[stem] = {
                'title': child.title,
                'introduction': self.one_core(child),
                'branches': {branch: branches[branch] for branch in BRANCH_CHARS},
            }
        return result

    def family(
        self, node: _Node, size: int, expected: tuple[str, ...], pairings: bool
    ) -> Family:
        found: dict[str, Paragraph] = {}
        kept: list[Paragraph] = []
        for paragraph in node.paragraphs:
            label = paragraph['label']
            pairing = self.words.pairing(label) if label is not None else None
            if pairings and pairing is not None:
                if pairing in found:
                    raise self.fail(f'{node.title}: pairing {pairing} appears twice')
                found[pairing] = paragraph
            else:
                kept.append(paragraph)
        if pairings and tuple(found) != PAIRINGS:
            raise self.fail(
                f'{node.title}: pairings {tuple(found)!r}, expected {PAIRINGS!r}'
            )
        keyed = self.keyed(
            [child for child in node.children if child.level == 3], size, expected
        )
        return {
            'introduction': kept,
            'pairings': {
                pairing: found[pairing] for pairing in PAIRINGS if pairing in found
            },
            'entries': {
                key: {'title': child.title, 'paragraphs': child.paragraphs}
                for key, child in keyed.items()
            },
        }

    def punishments(self, node: _Node) -> Family:
        entries = [child for child in node.children if child.level == 3]
        keyed: dict[str, _Node] = {}
        for child in entries:
            head = self.words.punishment_head(child.title)
            key = head if head == '自刑' else head.removesuffix('刑')
            if key in keyed:
                raise self.fail(f'{child.title}: punishment appears twice')
            keyed[key] = child
        if tuple(keyed) != _PUNISHMENTS:
            raise self.fail(f'punishments {tuple(keyed)!r}, expected {_PUNISHMENTS!r}')
        return {
            'introduction': node.paragraphs,
            'pairings': {},
            'entries': {
                key: {'title': child.title, 'paragraphs': child.paragraphs}
                for key, child in keyed.items()
            },
        }

    def stages(self, node: _Node) -> tuple[dict[int, Stage], _Node, _Node]:
        stages: dict[int, Stage] = {}
        mapping: _Node | None = None
        reconception: _Node | None = None
        stage_labels = self.words.stage_labels
        for child in node.children:
            if child.title.startswith(self.words.mapping):
                mapping = child
                continue
            if child.title.startswith(self.words.reconception):
                reconception = child
                continue
            heading = self.words.stage(child.title)
            if heading is None:
                raise self.fail(f'unrecognised stage heading {child.title!r}')
            if heading.number in stages:
                raise self.fail(f'stage {heading.number} appears twice')
            labels = self.exact_labels(
                child, tuple(stage_labels[pillar] for pillar in PILLARS)
            )
            stages[heading.number] = {
                'number': heading.number,
                'title': child.title,
                'chinese': heading.chinese,
                'name': heading.name,
                'core': self.one_core(child),
                'pillars': {pillar: labels[stage_labels[pillar]] for pillar in PILLARS},
            }
        if sorted(stages) != list(range(1, 13)):
            raise self.fail('expected the twelve stages, numbered 1 to 12')
        if mapping is None or reconception is None:
            raise self.fail(
                f'{node.title}: missing the mapping or the pattern of reconception'
            )
        return {n: stages[n] for n in range(1, 13)}, mapping, reconception

    def cycle(
        self, introduction: list[Paragraph], mapping: _Node, reconception: _Node
    ) -> Cycle:
        table: dict[str, dict[str, int]] = {}
        narratives: dict[str, str] = {}
        names = self.words.stage_names
        for group in self.only(mapping, 2, 'groups of stems'):
            stems: list[str] = []
            for paragraph in group.paragraphs:
                if paragraph['label'] is not None:
                    raise self.fail(
                        f'{group.title}: unexpected label {paragraph["label"]!r}'
                    )
                line = self.words.table_line.match(paragraph['text'])
                if line:
                    stems = re.findall(r'[甲乙丙丁戊己庚辛壬癸]', line.group('head'))
                    cells = self.words.table_cell.findall(line.group('cells') + ' ')
                    row = tuple(name for name, _ in cells)
                    branches = [branch for _, branch in cells]
                    if row != names or sorted(branches) != sorted(BRANCH_CHARS):
                        raise self.fail(
                            f'{group.title}: a malformed row for {line.group("head")!r}'
                        )
                    for stem in stems:
                        if stem in table:
                            raise self.fail(f'the stage row of {stem} appears twice')
                        table[stem] = {
                            branch: names.index(name) + 1 for name, branch in cells
                        }
                else:
                    if not stems or any(stem in narratives for stem in stems):
                        raise self.fail(
                            f'{group.title}: a paragraph outside a stem row'
                        )
                    for stem in stems:
                        narratives[stem] = paragraph['text']
        if sorted(table) != sorted(STEM_CHARS) or sorted(narratives) != sorted(
            STEM_CHARS
        ):
            raise self.fail('the mapping must give every stem a row and a paragraph')
        return {
            'introduction': introduction,
            'mapping_introduction': _unlabelled(mapping),
            'table': {
                stem: dict(
                    sorted(
                        table[stem].items(),
                        key=lambda item: BRANCH_CHARS.index(item[0]),
                    )
                )
                for stem in STEM_CHARS
            },
            'narratives': {stem: narratives[stem] for stem in STEM_CHARS},
            'reconception': _unlabelled(reconception),
        }


def _heading_title(line: str) -> tuple[int, str]:
    level = len(line) - len(line.lstrip('#'))
    title = line[level:].strip().replace('\\.', '.').replace('*', '').strip()
    return level, title


def _unlabelled(node: _Node) -> list[str]:
    return [p['text'] for p in node.paragraphs if p['label'] is None]


def parse_canon(markdown: str, language: CanonLanguage = 'en') -> Canon:
    """The canon written in `language`, keyed; a malformed canon raises CanonError."""
    reader = _Reader(_VOCABULARIES[language])
    root = reader.tree(markdown)
    ten_gods = reader.section(root, 'ten_gods')
    lens = reader.section(root, 'day_master_lens')
    branches = reader.section(root, 'branches')
    grounds = reader.section(root, 'stems_on_branches')
    combinations = reader.section(root, 'stem_combinations')
    stage_section = reader.section(root, 'stages')
    if len(root.children) != 12:
        raise reader.fail(f'expected 12 sections, found {len(root.children)}')

    mechanics = [
        c for c in combinations.children if c.title.startswith(reader.words.mechanics)
    ]
    stage_intro = [
        c
        for c in combinations.children
        if c.title.startswith(reader.words.stage_introduction)
    ]
    if len(mechanics) != 1 or len(stage_intro) != 1:
        raise reader.fail(
            f'{combinations.title}: missing its mechanics or the life stages introduction'
        )
    stages, mapping, reconception = reader.stages(stage_section)

    return {
        'language': language,
        'introductions': {
            'ten_gods': ten_gods.paragraphs,
            'day_master_lens': lens.paragraphs,
            'branches': branches.paragraphs,
            'stems_on_branches': grounds.paragraphs,
        },
        'ten_gods': reader.ten_gods(ten_gods),
        'day_masters': {
            stem: {
                'title': child.title,
                'core': reader.one_core(child),
                'pillars': reader.pillar_texts(child),
            }
            for stem, child in reader.by_first_char(
                reader.only(lens, 10, 'Day Masters'), STEM_CHARS, 'Day Master'
            ).items()
        },
        'branches': {
            branch: {
                'title': child.title,
                'core': reader.one_core(child),
                'pillars': reader.pillar_texts(child),
            }
            for branch, child in reader.by_first_char(
                reader.only(branches, 12, 'branches'), BRANCH_CHARS, 'branch'
            ).items()
        },
        'stems_on_branches': reader.stems_on_branches(grounds),
        'six_harmonies': reader.family(
            reader.section(root, 'six_harmonies'), 2, _SIX_HARMONIES, pairings=True
        ),
        'three_harmonies': reader.family(
            reader.section(root, 'three_harmonies'),
            3,
            _THREE_HARMONIES,
            pairings=False,
        ),
        'directional': reader.family(
            reader.section(root, 'directional'), 3, _DIRECTIONAL, pairings=False
        ),
        'clashes': reader.family(
            reader.section(root, 'clashes'), 2, _CLASHES, pairings=True
        ),
        'punishments': reader.punishments(reader.section(root, 'punishments')),
        'harms': reader.family(
            reader.section(root, 'harms'), 2, _HARMS, pairings=False
        ),
        'stem_combinations': reader.family(
            combinations, 2, _STEM_COMBINATIONS, pairings=True
        ),
        'combination_mechanics': mechanics[0].paragraphs,
        'stages': stages,
        'cycle': reader.cycle(stage_intro[0].paragraphs, mapping, reconception),
    }


@lru_cache(maxsize=len(CANON_LANGUAGES))
def load_canon(language: CanonLanguage = 'en') -> Canon:
    """The packaged canon in `language`, parsed once; a missing or malformed canon
    raises."""
    path = CANON_PATHS[language]
    if not path.exists():
        raise CanonError(f'{_VOCABULARIES[language].source}: not found at {path}')
    return parse_canon(path.read_text(encoding='utf-8'), language)
