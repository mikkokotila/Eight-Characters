"""What the canon's taxonomy says of one natal chart, passage by passage.

Every passage is the canon's own words (canon.py), chosen by the chart: the Day
Master, the Ten God of each stem, the branch in each pillar, the Day Master on each
branch, the life stages, and the relationships the engine detects. Nothing here
writes, shortens or rephrases a passage, and nothing assesses strength or predicts.

A chart with luck pillars reads each of them too (build_luck_reading). The canon has
no passages for the luck position, so a luck pillar reads as the canon's passages for
its stem and its branch from the Day Master's seat, its relationships as their entries
read, and the canon's sentences that wait for a luck pillar where it brings what they
wait for.

The canon speaks English and Chinese, and a reading is in its canon's language. The
reading finds some of its sentences and labels by their words, which differ by
language (_Anchors); each language's are checked against its canon when it loads.
"""

import re
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from itertools import combinations
from typing import Final, Literal

from typing_extensions import TypedDict

from eight_characters.canon import (
    BRANCH_CHARS,
    PAIRINGS,
    PILLARS,
    STEM_CHARS,
    Canon,
    CanonError,
    CanonLanguage,
    Entry,
    Family,
    Paragraph,
)
from eight_characters.data import BRANCHES
from eight_characters.day_master_context import SEASON_GROUPS, SeasonName
from eight_characters.interactions import (
    CANON_HALF_FRAMES,
    CANON_HARMS,
    CANON_PUNISHMENT_PAIR,
    CANON_PUNISHMENT_TRIANGLES,
    CANON_SELF_PUNISHMENTS,
    Interaction,
    InteractionKind,
    InteractionMember,
)
from eight_characters.life_stages import life_stage
from eight_characters.luck_context import DecadeContext
from eight_characters.luck_pillars import LuckPillar
from eight_characters.ten_gods import TEN_GOD_NAMES, TenGodName

POLICY = 'canon_taxonomy_v1'

# Six stem-on-branch passages end with a sentence that holds only when the pairing is
# the Day Pillar. Outside the Day Pillar the reading leaves it out. The list is
# explicit and checked against the canon, word for word, when the canon loads.
DAY_PILLAR_ONLY: dict[str, str] = {
    '甲午': 'As a Day Pillar, the self is bound to the ground that is consuming it.',
    '丁亥': 'As a Day Pillar, the self is bound to what it sits on.',
    '戊子': 'As a Day Pillar, the self is bound to what it sits on, and the spouse palace is held tightly, sometimes too tightly.',
    '辛巳': 'As a Day Pillar, the self is bound to what it sits on — the gem bound to the fire, dangerous and magnetic.',
    '壬午': 'As a Day Pillar, the self is bound to what it sits on — wealth and the spouse palace held by attraction rather than control.',
    '癸巳': 'As a Day Pillar, the self is bound to what it sits on.',
}

# The one relationship whose entry states what the season decides: the Zi-Wu clash.
# Spring and autumn are its neutral seasons. Checked against the canon when it loads.
SEASON_SENTENCES: dict[str, dict[SeasonName, str]] = {
    '子午': {
        'summer': 'The seasonal question matters enormously: in summer, the clash favors Fire (Wu overwhelms Zi).',
        'winter': 'In winter, the clash favors Water (Zi extinguishes Wu).',
        'spring': 'In neutral seasons, the clash is a genuine standoff, and the disruption affects both domains equally.',
        'autumn': 'In neutral seasons, the clash is a genuine standoff, and the disruption affects both domains equally.',
    },
}

# How each stem combination names its Day Master in the canon's labels.
_COMBINATION_NAME: dict[str, str] = {
    '甲': 'Jia',
    '乙': 'Yi',
    '丙': 'Bing',
    '丁': 'Ding',
    '戊': 'Wu',
    '己': 'Ji',
    '庚': 'Geng',
    '辛': 'Xin',
    '壬': 'Ren',
    '癸': 'Gui',
}
_PARTNER = {'甲': '己', '乙': '庚', '丙': '辛', '丁': '壬', '戊': '癸'}
_PARTNER.update({b: a for a, b in list(_PARTNER.items())})

_SEASON_BY_BRANCH: dict[str, SeasonName] = {
    char: name for chars, name, _ in SEASON_GROUPS for char in chars
}
RelationshipKind = InteractionKind
FamilyName = Literal[
    'stem_combinations',
    'six_harmonies',
    'clashes',
    'three_harmonies',
    'directional',
    'punishments',
    'harms',
]
_FAMILY_OF: dict[RelationshipKind, FamilyName] = {
    'stem_combination': 'stem_combinations',
    'branch_combination': 'six_harmonies',
    'branch_clash': 'clashes',
    'harmony_frame': 'three_harmonies',
    'half_frame': 'three_harmonies',
    'directional_combination': 'directional',
    'punishment': 'punishments',
    'half_punishment': 'punishments',
    'self_punishment': 'punishments',
    'harm': 'harms',
}
# The paragraphs that say which form of a punishment a chart holds, as the canon labels
# them; the other forms' paragraphs are left out of its reading. Checked against the
# canon when it loads.
HALF_PUNISHMENT_LABELS: dict[str, str] = {
    '寅巳申': 'When two of three are present (half-punishment)',
    '丑未戌': 'When two of three are present',
}
ACROSS_PILLARS_LABEL = 'Across pillar positions'
ACROSS_PILLARS_ENTRIES = ('寅巳申', '子卯')
SELF_PUNISHMENT_ENTRY = '自刑'
# A frame's paragraph on its half-frames opens with these words.
HALF_FRAMES_OPENING = 'The half-frames:'
# A relationship's line in the list is the canon's sentence about its own form. These
# words open a whole punishment's character and what a harm does in practice; checked
# against the canon when it loads.
PUNISHMENT_CHARACTER = 'The character of this punishment is'
HARM_IN_PRACTICE = 'In practice:'
_POINTS = ('Birth point', 'Peak point', 'Storage point')

# The luck pillar's waiting sentences, the Day-Pillar sentences and every other word
# the reading finds its passages by, as the Chinese canon writes them (canon/zh). Each
# translates its English counterpart above, and each is checked against the Chinese
# canon when it loads.
_DAY_PILLAR_ONLY_ZH: dict[str, str] = {
    '甲午': '作为日柱，自我被绑在正在吞噬它的土地上。',
    '丁亥': '作为日柱，自我被绑在它所坐之物上。',
    '戊子': '作为日柱，自我被绑在它所坐之物上，夫妻宫被握得很紧，有时太紧。',
    '辛巳': '作为日柱，自我被绑在它所坐之物上——宝石被绑在火上，危险而充满吸引力。',
    '壬午': '作为日柱，自我被绑在它所坐之物上——财富与夫妻宫靠吸引而非控制来维系。',
    '癸巳': '作为日柱，自我被绑在它所坐之物上。',
}
_SEASON_SENTENCES_ZH: dict[str, dict[SeasonName, str]] = {
    '子午': {
        'summer': '季节的问题关系重大：在夏天，此冲偏向火（午压倒子）。',
        'winter': '在冬天，此冲偏向水（子浇灭午）。',
        'spring': '在不偏不倚的季节，此冲是真正的僵持，扰乱对两个领域的影响相等。',
        'autumn': '在不偏不倚的季节，此冲是真正的僵持，扰乱对两个领域的影响相等。',
    },
}
_SETTLE_SENTENCES_ZH: dict['SettleSource', str] = {
    'year_hour_stems': (
        '祖上与私人世界相距太远，无法自行相合；只有当大运或流年把两干之一带到相邻的'
        '位置上时，这份吸引才变得真实。'
    ),
    'year_hour_branches': (
        '年–时之间隔着两柱，距离如此遥远，大多数论命者都不予理会，除非大运或流年把'
        '同一个地支带到相邻的位置上。'
    ),
    'half_frame': (
        '三个地支中只出现两个、且其中一个是帝旺之支时，便是半合——一个等待第三位成员'
        '的联盟，一份潜在的能量，在缺少的那个地支经由大运（与本命盘并行的十年周期）'
        '或流年到来时被激活。'
    ),
    'cradle': (
        '有长生与墓库而没有帝旺，不是半合：三角的两端只能拱那缺席的中间，这是一种'
        '虚的联结，弱到大多数论命者都不予理会，直到缺少的那个地支真正到来。'
    ),
}

# An English sentence ends at its stop, or just after the closing quote that follows
# it; a Chinese one at its full stop, question or exclamation mark, or the closing
# quote after it, with no space between sentences.
_ENGLISH_SENTENCE_END = re.compile(r'(?<=[.!?])\s+|(?<=[.!?]["”])\s+')
_CHINESE_SENTENCE_END = re.compile(
    r'(?<=[。！？])(?![”’」』）])\s*|(?<=[。！？][”’」』）])\s*'
)


@dataclass(frozen=True)
class _Anchors:
    """The words one language's reading finds its passages and sentences by."""

    sentence_end: re.Pattern[str]
    # How the reading puts sentences back together once it leaves one out.
    joiner: str
    day_pillar_only: dict[str, str]
    season_sentences: dict[str, dict[SeasonName, str]]
    settle_sentences: dict['SettleSource', str]
    # A stem combination's labels: its Day Master's, its dynamic, and neither's.
    with_day_master: Callable[[str, str], str]
    dynamic: str
    neither_day_master: str
    half_punishment_labels: dict[str, str]
    across_pillars_label: str
    half_frames_opening: str
    punishment_character: str
    harm_in_practice: str
    # A frame's point labels open with these, and name their branch in brackets.
    points: tuple[str, ...]
    point_brackets: tuple[str, str]
    # How the canon names a branch in a point, in a pair and in a half-frame's
    # sentence; and whether a sentence opens on a pair of a punishment's branches.
    branch_name: Callable[[str], str]
    pair_separator: str
    without: Callable[[str, str], str]
    opens_on: Callable[[str, str], bool]
    # A self-punishment's paragraph label opens with its branch twice, then this.
    self_punishment_after: str


def _pinyin(char: str) -> str:
    return BRANCHES[char]['pinyin']


def _family(canon: Canon, kind: RelationshipKind) -> Family:
    return canon[_FAMILY_OF[kind]]


def _self_punishment_label(anchors: _Anchors, entry: Entry, branch: str) -> str:
    opening = branch * 2 + anchors.self_punishment_after
    found = [
        p['label']
        for p in entry['paragraphs']
        if p['label'] is not None and p['label'].startswith(opening)
    ]
    if len(found) != 1:
        raise CanonError(f'{entry["title"]}: expected one paragraph for {branch * 2}')
    return found[0]


def _point_labels(anchors: _Anchors, entry: Entry) -> dict[str, str]:
    """A frame's member points by the canon's name for their branch: 'Peak point (Zi)'
    under 'Zi', 帝旺之位（子） under 子."""
    opening, closing = anchors.point_brackets
    points: dict[str, str] = {}
    for paragraph in entry['paragraphs']:
        label = paragraph['label']
        if label is not None and label.startswith(anchors.points):
            points[label.split(opening)[1].rstrip(closing)] = label
    return points


class StageReading(TypedDict):
    stage: int
    name: str
    chinese: str
    paragraphs: list[Paragraph]


class StemReading(TypedDict):
    kind: Literal['day_master', 'ten_god']
    ten_god: TenGodName | None
    paragraphs: list[Paragraph]


class PillarReading(TypedDict):
    stem: str
    branch: str
    # The Day Master in this pillar.
    lens: list[Paragraph]
    # Who stands on the stem, for the Day Master; on the Day, the Day Master itself.
    stem_reading: StemReading
    # How the pillar's own stem fares on its branch: its stage's core passage, which
    # speaks of "the element" from no one's seat. None on the Day.
    own_stage: StageReading | None
    # The branch in this pillar, and the branch itself.
    ground: list[Paragraph]
    ground_about: list[Paragraph]
    # The Day Master on this branch; on the Day, its seat.
    meets: list[Paragraph]
    # The Day Master's stage on this branch, in this pillar.
    stage: StageReading


class RoleReading(TypedDict):
    # The canon's heading for the role, e.g. 'The Equal (Companion)', and its relation.
    name: str
    relation: str
    core: list[Paragraph]
    # What it means on each visible stem where it stands, by pillar.
    stems: dict[str, list[Paragraph]]


class Condition(TypedDict):
    season: SeasonName
    sentence: str


class RelationshipReading(TypedDict):
    kind: RelationshipKind
    # The one sentence the list shows: the canon's sentence about this form of it.
    line: str
    # What a relationship of this kind is.
    introduction: list[Paragraph]
    # What this pillar pairing means; the label keeps the canon's words about distance.
    pairing: Paragraph | None
    entry: Entry
    # For a stem combination: with the Day Master, or between two other stems.
    with_day_master: Paragraph | None
    neither_day_master: Paragraph | None
    dynamic: Paragraph | None
    mechanics: list[Paragraph]
    # What the chart already decides in the entry's own words, e.g. the season.
    condition: Condition | None


class RingStage(TypedDict):
    stage: int
    branch: str
    # The branch's pinyin, which names its character wherever the ring shows it.
    pinyin: str
    name: str
    chinese: str


class CycleReading(TypedDict):
    # The Day Master's stage on each branch of the chart.
    stages: dict[str, int]
    # The Day Master's twelve stages in order, each with its branch, for the ring.
    ring: list[RingStage]
    introduction: list[Paragraph]
    mapping_introduction: list[Paragraph]
    narrative: list[Paragraph]
    reconception: list[Paragraph]


class DayMasterReading(TypedDict):
    stem: str
    title: str
    introduction: list[Paragraph]
    core: list[Paragraph]
    grounds_introduction: list[Paragraph]
    grounds: list[Paragraph]
    cycle: CycleReading


class Reading(TypedDict):
    policy: Literal['canon_taxonomy_v1']
    language: CanonLanguage
    day_master: DayMasterReading
    pillars: dict[str, PillarReading]
    roles_introduction: list[Paragraph]
    roles: dict[TenGodName, RoleReading]
    branches_introduction: list[Paragraph]
    relationships: dict[str, RelationshipReading]


# ── The luck pillars ──

SettleSource = Literal['year_hour_stems', 'year_hour_branches', 'half_frame', 'cradle']

# The canon's sentences that wait for a luck pillar. A luck pillar settles one when it
# brings what the sentence waits for:
# - one of a natal Year–Hour stem combination's stems, which then combines with the other;
# - the same branch as one end of a natal Year–Hour relationship, which then forms it
#   with the other end;
# - the missing branch of a natal half-frame, which its whole then takes in;
# - the Peak of a frame whose Birth and Storage the natal chart holds without it.
# Checked against the canon, word for word, when it loads (_settle_texts).
SETTLE_SENTENCES: dict[SettleSource, str] = {
    'year_hour_stems': (
        'The ancestry and the private world are too far apart to combine on their own; the attraction '
        'becomes real only when a Luck Pillar or annual pillar brings one of the two Stems into an '
        'adjacent position.'
    ),
    'year_hour_branches': (
        'Year–Hour, separated by two, is so remote that most practitioners disregard it unless a Luck '
        'Pillar or annual pillar brings the same Branch into an adjacent position.'
    ),
    'half_frame': (
        'When only two of the three Branches are present and one of them is the Peak Branch, it’s a '
        'half-frame (半合) — a coalition waiting for its third member, potential energy that activates '
        'when the missing Branch arrives via Luck Pillar (the ten-year cycles that run alongside the '
        'natal chart) or annual pillar.'
    ),
    'cradle': (
        'Birth and Storage without the Peak is not a half-frame: the two ends of the triangle can only '
        'cradle (拱) the absent middle, a virtual bond so weak that most practitioners disregard it '
        'until the missing Branch actually arrives.'
    ),
}
# A natal Year–Hour relationship's two ends.
_OTHER_END = {'year': 'hour', 'hour': 'year'}

_ANCHORS: Final[dict[CanonLanguage, _Anchors]] = {
    'en': _Anchors(
        sentence_end=_ENGLISH_SENTENCE_END,
        joiner=' ',
        day_pillar_only=DAY_PILLAR_ONLY,
        season_sentences=SEASON_SENTENCES,
        settle_sentences=SETTLE_SENTENCES,
        with_day_master=lambda day_master, other: (
            f'When {_COMBINATION_NAME[day_master]} is the Day Master combining with '
            f'{_COMBINATION_NAME[other]}'
        ),
        dynamic='The relational dynamic',
        neither_day_master='When neither Stem is the Day Master',
        half_punishment_labels=HALF_PUNISHMENT_LABELS,
        across_pillars_label=ACROSS_PILLARS_LABEL,
        half_frames_opening=HALF_FRAMES_OPENING,
        punishment_character=PUNISHMENT_CHARACTER,
        harm_in_practice=HARM_IN_PRACTICE,
        points=_POINTS,
        point_brackets=('(', ')'),
        branch_name=_pinyin,
        pair_separator='-',
        without=lambda pair, absent: f'{pair} without {absent}',
        opens_on=lambda sentence, pair: sentence.startswith(pair + ' '),
        self_punishment_after=' ',
    ),
    'zh': _Anchors(
        sentence_end=_CHINESE_SENTENCE_END,
        joiner='',
        day_pillar_only=_DAY_PILLAR_ONLY_ZH,
        season_sentences=_SEASON_SENTENCES_ZH,
        settle_sentences=_SETTLE_SENTENCES_ZH,
        with_day_master=lambda day_master, other: (
            f'{day_master}为日主、与{other}相合时'
        ),
        dynamic='关系的动态',
        neither_day_master='两干皆非日主时',
        half_punishment_labels={
            '寅巳申': '三者见其二时（半刑）',
            '丑未戌': '三者见其二时',
        },
        across_pillars_label='跨越柱位',
        half_frames_opening='半合：',
        punishment_character='此刑的性质',
        harm_in_practice='在实际中：',
        points=('长生之位', '帝旺之位', '墓库之位'),
        point_brackets=('（', '）'),
        branch_name=lambda char: char,
        pair_separator='',
        without=lambda pair, absent: f'{pair}而无{absent}',
        opens_on=lambda sentence, pair: (
            sentence.startswith(pair)
            and sentence[len(pair) : len(pair) + 1] not in BRANCH_CHARS
        ),
        self_punishment_after='（',
    ),
}


def _anchors(canon: Canon) -> _Anchors:
    return _ANCHORS[canon['language']]


class LuckStemReading(TypedDict):
    ten_god: TenGodName
    # The canon's heading for the role, e.g. 'The Equal (Companion)', and its relation.
    name: str
    relation: str
    core: list[Paragraph]


class LuckBranchReading(TypedDict):
    # The branch itself; the Day Master on it, its Day-Pillar sentence left out; and the
    # Day Master's stage on it.
    about: list[Paragraph]
    meets: list[Paragraph]
    stage: StageReading


class Settled(TypedDict):
    source: SettleSource
    # The natal relationship the luck pillar settles; None for a Birth and Storage, which
    # the chart holds as no relationship.
    natal: str | None
    # The luck pillar's relationships that settle it.
    by: list[str]
    sentence: str


class LuckDecadeReading(TypedDict):
    sequence: int
    stem: LuckStemReading
    branch: LuckBranchReading
    # Each relationship the luck pillar forms, read as its entry reads, without pairing.
    relationships: dict[str, RelationshipReading]
    settles: list[Settled]


class LuckReading(TypedDict):
    policy: Literal['canon_taxonomy_v1']
    language: CanonLanguage
    decades: list[LuckDecadeReading]


def _plain(texts: Sequence[str]) -> list[Paragraph]:
    return [{'label': None, 'text': text} for text in texts]


def sentences(text: str, language: CanonLanguage = 'en') -> list[str]:
    """A passage's sentences, as the app's Readings split them (static/readings.js).

    An English sentence ends at its stop, or just after the closing quote that follows
    it: 'hence "uncivilized." Zi (Water) feeds Mao' holds two. A Chinese one ends at
    its 。！？, or just after the closing quote or bracket that follows it.
    """
    parts = _ANCHORS[language].sentence_end.split(text)
    # A Chinese passage ends on its last stop with no space after it, so its split
    # also ends there, on nothing.
    if language == 'zh' and len(parts) > 1 and not parts[-1]:
        parts.pop()
    return parts


def _sentences(canon: Canon, text: str) -> list[str]:
    return sentences(text, canon['language'])


def check_reading_canon(canon: Canon) -> None:
    """The canon holds every sentence and label the reading relies on; else it raises."""
    anchors = _anchors(canon)
    grounds = canon['stems_on_branches']
    for pair, sentence in anchors.day_pillar_only.items():
        if sentence not in _sentences(canon, grounds[pair[0]]['branches'][pair[1]]):
            raise CanonError(
                f'the Day-Pillar sentence of {pair} is no longer in the canon'
            )
    for key, by_season in anchors.season_sentences.items():
        entry = canon['clashes']['entries'][key]
        said = [s for p in entry['paragraphs'] for s in _sentences(canon, p['text'])]
        for sentence in by_season.values():
            if sentence not in said:
                raise CanonError(
                    f'the season sentence of the {key} clash is no longer in the canon'
                )
    for pair, entry in canon['stem_combinations']['entries'].items():
        labels = [p['label'] for p in entry['paragraphs'] if p['label'] is not None]
        expected = [
            anchors.with_day_master(pair[0], pair[1]),
            anchors.with_day_master(pair[1], pair[0]),
            anchors.dynamic,
            anchors.neither_day_master,
        ]
        if labels != expected:
            raise CanonError(
                f'the {pair} combination has labels {labels!r}, expected {expected!r}'
            )
    punishments = canon['punishments']['entries']
    for key, label in anchors.half_punishment_labels.items():
        _labelled(punishments[key], label)
    for key in ACROSS_PILLARS_ENTRIES:
        _labelled(punishments[key], anchors.across_pillars_label)
    for branch in CANON_SELF_PUNISHMENTS:
        _self_punishment_label(anchors, punishments[SELF_PUNISHMENT_ENTRY], branch)
    for members, entry in canon['three_harmonies']['entries'].items():
        halves = [
            p
            for p in entry['paragraphs']
            if p['label'] is None and p['text'].startswith(anchors.half_frames_opening)
        ]
        if len(halves) != 1 or entry['paragraphs'][0]['label'] is not None:
            raise CanonError(f'{entry["title"]}: its half-frames are not where read')
        if set(_point_labels(anchors, entry)) != {
            anchors.branch_name(b) for b in members
        }:
            raise CanonError(f'{entry["title"]}: its points do not name its branches')
    _check_lines(canon)
    texts = _settle_texts(canon)
    for source, sentence in anchors.settle_sentences.items():
        if _sentences(canon, texts[source]).count(sentence) != 1:
            raise CanonError(
                f'the sentence that waits for a luck pillar ({source}) is no longer in the canon'
            )
    table = canon['cycle']['table']
    for stem in STEM_CHARS:
        for branch, stage in table[stem].items():
            if life_stage(stem, branch) != stage:
                raise CanonError(
                    f'the canon puts {stem} on {branch} at stage {stage}, the engine does not'
                )


def _settle_texts(canon: Canon) -> dict[SettleSource, str]:
    """Where the canon says each sentence that waits for a luck pillar."""
    harmonies = ' '.join(p['text'] for p in canon['three_harmonies']['introduction'])
    return {
        'year_hour_stems': canon['stem_combinations']['pairings']['Year–Hour']['text'],
        'year_hour_branches': ' '.join(
            p['text'] for p in canon['six_harmonies']['introduction']
        ),
        'half_frame': harmonies,
        'cradle': harmonies,
    }


def _labelled(entry: Entry, label: str) -> Paragraph:
    found = [p for p in entry['paragraphs'] if p['label'] == label]
    if len(found) != 1:
        raise CanonError(f'{entry["title"]}: expected one paragraph labelled {label!r}')
    return found[0]


def _stage_reading(
    canon: Canon, stage: int, paragraphs: list[Paragraph]
) -> StageReading:
    info = canon['stages'][stage]
    return {
        'stage': stage,
        'name': info['name'],
        'chinese': info['chinese'],
        'paragraphs': paragraphs,
    }


def _pairing(members: Sequence[str]) -> str:
    ordered = sorted(members, key=PILLARS.index)
    label = f'{ordered[0].title()}–{ordered[1].title()}'
    if label not in PAIRINGS:
        raise ValueError(f'No pillar pairing {label!r}')
    return label


def _entry_key(family: Family, kind: RelationshipKind, chars: Sequence[str]) -> str:
    """The family's entry for a finding: a half reads its whole's entry."""
    if kind == 'self_punishment':
        return SELF_PUNISHMENT_ENTRY
    found = set(chars)
    if kind in ('half_frame', 'half_punishment'):
        matching = [
            key for key in family['entries'] if len(key) == 3 and found < set(key)
        ]
    else:
        matching = [
            key
            for key in family['entries']
            if len(key) == len(chars) and set(key) == found
        ]
    if len(matching) != 1:
        raise CanonError(f'no single canon entry for {kind} {"".join(chars)}')
    return matching[0]


def _lead(
    canon: Canon,
    entry: Entry,
    kind: RelationshipKind,
    key: str,
    chars: Sequence[str],
) -> list[Paragraph]:
    """The entry's paragraphs for this form of the relationship, in the canon's order.

    A stem combination's labelled paragraphs are read apart. A half-frame reads the
    frame's opening, the points of its two branches and the paragraph on half-frames;
    a punishment reads what applies to the form the chart holds, whole or half; a
    self-punishment reads its own branch.
    """
    anchors = _anchors(canon)
    paragraphs = entry['paragraphs']
    if kind == 'stem_combination':
        return [p for p in paragraphs if p['label'] is None]
    if kind == 'half_frame':
        points = _point_labels(anchors, entry)
        present = {points[anchors.branch_name(char)] for char in chars}
        return [
            p
            for index, p in enumerate(paragraphs)
            if index == 0
            or p['label'] in present
            or (
                p['label'] is None and p['text'].startswith(anchors.half_frames_opening)
            )
        ]
    if kind == 'punishment':
        half = anchors.half_punishment_labels.get(key)
        return [p for p in paragraphs if half is None or p['label'] != half]
    if kind == 'half_punishment':
        return [
            p
            for p in paragraphs
            if p['label'] in (None, anchors.half_punishment_labels[key])
        ]
    if kind == 'self_punishment':
        own = _self_punishment_label(anchors, entry, chars[0])
        return [p for p in paragraphs if p['label'] in (None, own)]
    return list(paragraphs)


def _pair_name(anchors: _Anchors, key: str, chars: Sequence[str]) -> str:
    """Two of a triple's branches as the canon names them, in its order: Shen-Zi,
    Zi-Chen; 申子, 子辰."""
    return anchors.pair_separator.join(
        anchors.branch_name(char) for char in key if char in chars
    )


def _one(said: Sequence[str], matches: Callable[[str], bool], what: str) -> str:
    found = [sentence for sentence in said if matches(sentence)]
    if len(found) != 1:
        raise CanonError(f'expected one sentence {what}, found {len(found)}')
    return found[0]


def _line(
    canon: Canon,
    entry: Entry,
    kind: RelationshipKind,
    key: str,
    chars: Sequence[str],
    lead: Sequence[Paragraph],
    pairing: Paragraph | None,
) -> str:
    """The relationship's line in the list: the canon's sentence about this form of it.

    A pairing's first sentence where the family has pairings. Otherwise: for a half, the
    sentence on its own two branches (a half-frame's names the third, absent one); for a
    whole punishment, its character; for a harm, what it does in practice, which runs
    both ways; for a self-punishment, its own branch's first sentence; for anything
    else, the entry's first sentence.
    """
    anchors = _anchors(canon)
    if pairing is not None:
        return _sentences(canon, pairing['text'])[0]
    said = [sentence for p in lead for sentence in _sentences(canon, p['text'])]
    title = entry['title']
    if kind == 'half_frame':
        absent = next(anchors.branch_name(char) for char in key if char not in chars)
        phrase = anchors.without(_pair_name(anchors, key, chars), absent)
        return _one(
            said, lambda sentence: phrase in sentence, f'on {phrase} in {title}'
        )
    if kind == 'half_punishment':
        pair = _pair_name(anchors, key, chars)
        own = _labelled(entry, anchors.half_punishment_labels[key])
        return _one(
            _sentences(canon, own['text']),
            lambda sentence: anchors.opens_on(sentence, pair),
            f'on {pair} in {title}',
        )
    if kind == 'punishment':
        return _one(
            said,
            lambda sentence: sentence.startswith(anchors.punishment_character),
            f'on the character of {title}',
        )
    if kind == 'harm':
        return _one(
            said,
            lambda sentence: sentence.startswith(anchors.harm_in_practice),
            f'on {title} in practice',
        )
    if kind == 'self_punishment':
        own = _labelled(entry, _self_punishment_label(anchors, entry, chars[0]))
        return _sentences(canon, own['text'])[0]
    return said[0]


def _check_lines(canon: Canon) -> None:
    """Every form of the canon's added families has its line, exactly once."""
    frames = canon['three_harmonies']['entries']
    for key, peak in CANON_HALF_FRAMES:
        for other in key:
            if other != peak:
                chars = [char for char in key if char in (peak, other)]
                lead = _lead(canon, frames[key], 'half_frame', key, chars)
                _line(canon, frames[key], 'half_frame', key, chars, lead, None)
    punishments = canon['punishments']['entries']
    for key in (*CANON_PUNISHMENT_TRIANGLES, CANON_PUNISHMENT_PAIR):
        chars = list(key)
        _line(
            canon,
            punishments[key],
            'punishment',
            key,
            chars,
            _lead(canon, punishments[key], 'punishment', key, chars),
            None,
        )
    for key in CANON_PUNISHMENT_TRIANGLES:
        for pair in combinations(key, 2):
            lead = _lead(canon, punishments[key], 'half_punishment', key, pair)
            _line(canon, punishments[key], 'half_punishment', key, pair, lead, None)
    entry = punishments[SELF_PUNISHMENT_ENTRY]
    for branch in CANON_SELF_PUNISHMENTS:
        chars = [branch, branch]
        lead = _lead(canon, entry, 'self_punishment', SELF_PUNISHMENT_ENTRY, chars)
        _line(canon, entry, 'self_punishment', SELF_PUNISHMENT_ENTRY, chars, lead, None)
    harms = canon['harms']['entries']
    for key in CANON_HARMS:
        chars = list(key)
        _line(
            canon,
            harms[key],
            'harm',
            key,
            chars,
            _lead(canon, harms[key], 'harm', key, chars),
            None,
        )


def _relationship(
    canon: Canon,
    interaction: Interaction,
    pillars: Mapping[str, tuple[str, str]],
    season: SeasonName,
) -> RelationshipReading:
    kind = interaction['kind']
    family = _family(canon, kind)
    chars = [member['char'] for member in interaction['members']]
    key = _entry_key(family, kind, chars)
    entry = family['entries'][key]
    member_pillars = [member['pillar'] for member in interaction['members']]
    # Only the families the canon gives pairings for read one; a pair's is its pillars'.
    # The canon's pairings are the natal positions', so a luck pillar's pair, or any
    # fifth position's, reads none.
    pairing = (
        family['pairings'][_pairing(member_pillars)]
        if len(member_pillars) == 2
        and family['pairings']
        and all(pillar in PILLARS for pillar in member_pillars)
        else None
    )
    anchors = _anchors(canon)
    with_dm = neither = dynamic = None
    mechanics: list[Paragraph] = []
    if kind == 'stem_combination':
        day_master = pillars['day'][0]
        if 'day' in member_pillars:
            other = _PARTNER[day_master]
            with_dm = _labelled(entry, anchors.with_day_master(day_master, other))
        else:
            neither = _labelled(entry, anchors.neither_day_master)
        dynamic = _labelled(entry, anchors.dynamic)
        mechanics = canon['combination_mechanics']
    by_season = anchors.season_sentences.get(key) if kind == 'branch_clash' else None
    condition: Condition | None = (
        {'season': season, 'sentence': by_season[season]} if by_season else None
    )
    lead = _lead(canon, entry, kind, key, chars)
    return {
        'kind': kind,
        'line': _line(canon, entry, kind, key, chars, lead, pairing),
        'introduction': family['introduction'],
        'pairing': pairing,
        'entry': {
            'title': entry['title'],
            'paragraphs': lead,
        },
        'with_day_master': with_dm,
        'neither_day_master': neither,
        'dynamic': dynamic,
        'mechanics': mechanics,
        'condition': condition,
    }


def build_reading(
    canon: Canon,
    pillars: Mapping[str, tuple[str, str]],
    ten_gods: Mapping[tuple[str, str], TenGodName],
    interactions: Sequence[Interaction],
) -> Reading:
    """The canon's passages for this chart, by the pages that show them."""
    if set(pillars) != set(PILLARS):
        raise ValueError('A reading requires exactly year, month, day, and hour.')
    day_master = pillars['day'][0]
    if day_master not in STEM_CHARS:
        raise ValueError(f'Invalid Day Master: {day_master!r}')
    anchors = _anchors(canon)
    lens = canon['day_masters'][day_master]
    grounds = canon['stems_on_branches'][day_master]

    readings: dict[str, PillarReading] = {}
    visible: dict[TenGodName, dict[str, list[Paragraph]]] = {
        name: {} for name in TEN_GOD_NAMES
    }
    for pillar in PILLARS:
        stem, branch = pillars[pillar]
        is_day = pillar == 'day'
        if is_day:
            stem_reading: StemReading = {
                'kind': 'day_master',
                'ten_god': None,
                'paragraphs': _plain(lens['core']),
            }
            own_stage = None
        else:
            god = ten_gods[(day_master, stem)]
            placement = _plain([canon['ten_gods'][god]['stems'][pillar]])
            visible[god][pillar] = placement
            stem_reading = {'kind': 'ten_god', 'ten_god': god, 'paragraphs': placement}
            own = life_stage(stem, branch)
            own_stage = _stage_reading(canon, own, _plain(canon['stages'][own]['core']))
        text = grounds['branches'][branch]
        only = anchors.day_pillar_only.get(day_master + branch)
        if only is not None and not is_day:
            text = anchors.joiner.join(s for s in _sentences(canon, text) if s != only)
        stage = life_stage(day_master, branch)
        readings[pillar] = {
            'stem': stem,
            'branch': branch,
            'lens': _plain([lens['pillars'][pillar]]),
            'stem_reading': stem_reading,
            'own_stage': own_stage,
            'ground': _plain([canon['branches'][branch]['pillars'][pillar]]),
            'ground_about': _plain(canon['branches'][branch]['core']),
            'meets': _plain([text]),
            'stage': _stage_reading(
                canon, stage, _plain([canon['stages'][stage]['pillars'][pillar]])
            ),
        }

    table = canon['cycle']['table'][day_master]
    ring: list[RingStage] = [
        {
            'stage': stage,
            'branch': branch,
            'pinyin': BRANCHES[branch]['pinyin'],
            'name': canon['stages'][stage]['name'],
            'chinese': canon['stages'][stage]['chinese'],
        }
        for branch, stage in sorted(table.items(), key=lambda item: item[1])
    ]
    season = _SEASON_BY_BRANCH[pillars['month'][1]]
    return {
        'policy': POLICY,
        'language': canon['language'],
        'day_master': {
            'stem': day_master,
            'title': lens['title'],
            'introduction': canon['introductions']['day_master_lens'],
            'core': _plain(lens['core']),
            'grounds_introduction': canon['introductions']['stems_on_branches'],
            'grounds': _plain(grounds['introduction']),
            'cycle': {
                'stages': {
                    pillar: life_stage(day_master, pillars[pillar][1])
                    for pillar in PILLARS
                },
                'ring': ring,
                'introduction': canon['cycle']['introduction'],
                'mapping_introduction': _plain(canon['cycle']['mapping_introduction']),
                'narrative': _plain([canon['cycle']['narratives'][day_master]]),
                'reconception': _plain(canon['cycle']['reconception']),
            },
        },
        'pillars': readings,
        'roles_introduction': canon['introductions']['ten_gods'],
        'roles': {
            name: {
                'name': canon['ten_gods'][name]['name'],
                'relation': canon['ten_gods'][name]['relation'],
                'core': _plain(canon['ten_gods'][name]['core']),
                'stems': visible[name],
            }
            for name in TEN_GOD_NAMES
        },
        'branches_introduction': canon['introductions']['branches'],
        'relationships': {
            interaction['id']: _relationship(canon, interaction, pillars, season)
            for interaction in interactions
        },
    }


def _luck_char(interaction: Interaction) -> str:
    """The fifth position's character: the luck pillar's, or another pillar's read
    as a luck pillar is."""
    return next(m['char'] for m in interaction['members'] if m['pillar'] not in PILLARS)


def _natal_members(interaction: Interaction) -> list[InteractionMember]:
    return [m for m in interaction['members'] if m['pillar'] in PILLARS]


def _settles(
    anchors: _Anchors,
    pillars: Mapping[str, tuple[str, str]],
    natal: Sequence[Interaction],
    decade: DecadeContext,
) -> list[Settled]:
    """The canon's sentences that wait for a luck pillar, where this one brings what
    they wait for: each with the natal relationship it settles and the luck pillar's
    relationships that settle it (SETTLE_SENTENCES)."""
    luck = decade['interactions']
    found: list[Settled] = []
    # A natal Year–Hour relationship, of stems or of branches: the luck pillar brings the
    # same character as one end, and forms the same relationship with the other.
    for relationship in natal:
        if {m['pillar'] for m in relationship['members']} != {'year', 'hour'}:
            continue
        index = 0 if relationship['component'] == 'stem' else 1
        by = [
            other['id']
            for other in luck
            if other['kind'] == relationship['kind']
            and len(other['members']) == 2
            and _natal_members(other)[0]['pillar'] in _OTHER_END
            and _luck_char(other)
            == pillars[_OTHER_END[_natal_members(other)[0]['pillar']]][index]
        ]
        if by:
            source: SettleSource = (
                'year_hour_stems'
                if relationship['component'] == 'stem'
                else 'year_hour_branches'
            )
            found.append(
                {
                    'source': source,
                    'natal': relationship['id'],
                    'by': by,
                    'sentence': anchors.settle_sentences[source],
                }
            )
    # A natal half-frame whose missing branch the luck pillar brings: its whole takes the
    # half in for the decade.
    halves = {r['id'] for r in natal if r['kind'] == 'half_frame'}
    for absorbed in decade['absorbed']:
        if absorbed['id'] in halves:
            found.append(
                {
                    'source': 'half_frame',
                    'natal': absorbed['id'],
                    'by': list(absorbed['by']),
                    'sentence': anchors.settle_sentences['half_frame'],
                }
            )
    # A frame's Birth and Storage, which the natal chart holds without its Peak and which
    # only cradle it: the luck pillar brings the Peak.
    natal_branches = {pillars[pillar][1] for pillar in PILLARS}
    peaks = {frozenset(key): peak for key, peak in CANON_HALF_FRAMES}
    cradled = [
        other['id']
        for other in luck
        if other['kind'] == 'harmony_frame'
        and _luck_char(other) == peaks[frozenset(m['char'] for m in other['members'])]
        and _luck_char(other) not in natal_branches
    ]
    if cradled:
        found.append(
            {
                'source': 'cradle',
                'natal': None,
                'by': cradled,
                'sentence': anchors.settle_sentences['cradle'],
            }
        )
    return found


def build_luck_reading(
    canon: Canon,
    pillars: Mapping[str, tuple[str, str]],
    ten_gods: Mapping[tuple[str, str], TenGodName],
    interactions: Sequence[Interaction],
    luck_pillars: Sequence[LuckPillar],
    decades: Sequence[DecadeContext],
) -> LuckReading:
    """The canon's passages for each luck pillar of this chart, decade by decade.

    `interactions` are the natal chart's, and `decades` the luck context's
    (luck_context.build_luck_context), in the luck pillars' order.
    """
    if set(pillars) != set(PILLARS):
        raise ValueError('A reading requires exactly year, month, day, and hour.')
    if len(decades) != len(luck_pillars):
        raise ValueError('A luck reading requires one context for each luck pillar.')
    anchors = _anchors(canon)
    day_master = pillars['day'][0]
    grounds = canon['stems_on_branches'][day_master]
    season = _SEASON_BY_BRANCH[pillars['month'][1]]
    read: list[LuckDecadeReading] = []
    for pillar, decade in zip(luck_pillars, decades, strict=True):
        stem = pillar['stem']['chinese']
        branch = pillar['branch']['chinese']
        god = ten_gods[(day_master, stem)]
        stage = life_stage(day_master, branch)
        if (
            decade['sequence'] != pillar['sequence']
            or decade['occurrences'][0]['ten_god'] != god
            or decade['day_master_stage'] != stage
        ):
            raise ValueError(
                f'Luck pillar {pillar["sequence"]} and its context disagree.'
            )
        # The Day Master on the luck branch, as on any branch but the Day's own.
        text = grounds['branches'][branch]
        only = anchors.day_pillar_only.get(day_master + branch)
        if only is not None:
            text = anchors.joiner.join(s for s in _sentences(canon, text) if s != only)
        passages = canon['ten_gods'][god]
        read.append(
            {
                'sequence': pillar['sequence'],
                'stem': {
                    'ten_god': god,
                    'name': passages['name'],
                    'relation': passages['relation'],
                    'core': _plain(passages['core']),
                },
                'branch': {
                    'about': _plain(canon['branches'][branch]['core']),
                    'meets': _plain([text]),
                    'stage': _stage_reading(
                        canon, stage, _plain(canon['stages'][stage]['core'])
                    ),
                },
                'relationships': {
                    interaction['id']: _relationship(
                        canon, interaction, pillars, season
                    )
                    for interaction in decade['interactions']
                },
                'settles': _settles(anchors, pillars, interactions, decade),
            }
        )
    return {'policy': POLICY, 'language': canon['language'], 'decades': read}
