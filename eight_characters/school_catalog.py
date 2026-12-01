"""What GET /api/schools says of each school: the three settings and their presets, in
English, Chinese and Finnish, with their sources and their defaults (docs/Today.md).

The owner confirmed the Finnish names and summaries on 2026-10-11. The Chinese names
the schools as the tradition does (扶抑, 调候, 人元司令), and its sources quote the
classics in their own words, in simplified characters, where the English quotes them
with a translation beside them.
"""

from typing import Final, Literal

from typing_extensions import TypedDict

from eight_characters.school_presets import (
    DEFAULT_FAVOURABLE,
    DEFAULT_SEASON,
    DEFAULT_TRANSITS,
    FAVOURABLE_SCHOOLS,
    SEASON_SCHOOLS,
    TRANSIT_SCHOOLS,
)

SettingName = Literal['favourable', 'season', 'transits']


class Text(TypedDict):
    fi: str
    en: str
    zh: str


class Sources(TypedDict):
    # Finnish cites the sources as English does.
    fi: list[str]
    en: list[str]
    zh: list[str]


class Han(TypedDict):
    # Characters never stand alone: each carries its pinyin.
    chinese: str
    pinyin: str


class Preset(TypedDict):
    id: str
    name: Text
    han: Han | None
    summary: Text
    sources: Sources
    default: bool


class Setting(TypedDict):
    id: SettingName
    name: Text
    question: Text
    presets: list[Preset]


class Catalog(TypedDict):
    # Finnish wording that still awaits confirmation.
    finnish_provisional: bool
    settings: list[Setting]


def _preset(
    preset_id: str,
    default: str,
    name: Text,
    han: Han | None,
    summary: Text,
    sources: list[str],
    sources_zh: list[str],
) -> Preset:
    return {
        'id': preset_id,
        'name': name,
        'han': han,
        'summary': summary,
        'sources': {'fi': sources, 'en': sources, 'zh': sources_zh},
        'default': preset_id == default,
    }


_FAVOURABLE: Final = [
    _preset(
        'support',
        DEFAULT_FAVOURABLE,
        {'fi': 'Tue ja hillitse', 'en': 'Support and restrain', 'zh': '扶抑'},
        {'chinese': '扶抑', 'pinyin': 'Fu Yi'},
        {
            'fi': 'Mittaa Päivän mestarin voiman syntymän vuodenajassa ja etsii sen, '
            'mikä kartan tasapainoa horjuttaa: taudin. Ren Tieqiaon selitykset Di Tian '
            'Suihin nimeävät kullekin tapaukselle hyödyllisen elementin, ja muut neljä '
            'asettuvat sen ympärille: suotuisa, joutilas, vihollinen ja epäsuotuisa. '
            'Kartta, jolla ei ole lainkaan tukea, seuraa vahvinta voimaansa.',
            'en': 'Measures the Day Master’s strength in the birth season and finds '
            'what unbalances the chart, the disease. Ren Tieqiao’s notes on Di Tian Sui '
            'name the useful element for each case, and the other four stand around '
            'it: favourable, idle, enemy and unfavourable. A chart with no support at '
            'all follows its strongest force.',
            'zh': '在出生的季节里衡量日主的强弱，找出使命盘失衡之物，即“病”。任铁樵'
            '注《滴天髓》，为每一种情形指出用神，其余四者环绕其旁：喜神、闲神、仇神'
            '与忌神。全无扶持的命盘，从其最强之势。',
        },
        [
            'Di Tian Sui, 体用 Ti Yong '
            '(要在扶之抑之得其宜, '
            '“support or restrain, each where it fits”)',
            'Ren Tieqiao, Di Tian Sui Chan Wei, 体用 Ti Yong and 闲神 Xian Shen',
            'Zhang Nan, Shen Feng Tong Kao, 病药说 Bing Yao Shuo',
        ],
        [
            '《滴天髓》，体用（要在扶之抑之得其宜）',
            '任铁樵《滴天髓阐微》，体用、闲神',
            '张楠《神峰通考》，病药说',
        ],
    ),
    _preset(
        'climate',
        DEFAULT_FAVOURABLE,
        {'fi': 'Ilmasto', 'en': 'Climate', 'zh': '调候'},
        {'chinese': '调候', 'pinyin': 'Tiao Hou'},
        {
            'fi': 'Ottaa rungot, jotka Qiong Tong Bao Jian nimeää Päivän mestarille '
            'sen syntymäkuussa: lämpöä talvella syntyneelle, vettä kesällä '
            'syntyneelle.',
            'en': 'Takes the stems Qiong Tong Bao Jian names for the Day Master in its '
            'birth month: warmth for a winter birth, water for a summer one.',
            'zh': '取《穷通宝鉴》为日主在其出生之月所指的天干：冬生者取暖，夏生者取水。',
        },
        ['Qiong Tong Bao Jian (Yu Chuntai, Qing)'],
        ['《穷通宝鉴》（余春台，清）'],
    ),
]
_SEASON: Final = [
    _preset(
        'eighteen',
        DEFAULT_SEASON,
        {'fi': 'Maan 18 päivää', 'en': 'Earth’s 18 days', 'zh': '土王十八日'},
        {'chinese': '土王', 'pinyin': 'Tu Wang'},
        {
            'fi': 'Maa hallitsee auringon viimeiset 18 astetta ennen kunkin '
            'vuodenajan alkua, noin 18 päivää, joten jokainen elementti hallitsee '
            'viidenneksen vuodesta.',
            'en': 'Earth rules the sun’s last 18 degrees before each season begins, '
            'about 18 days, so every element rules a fifth of the year.',
            'zh': '每个季节开始之前，太阳行经的最后 18 度由土主宰，约 18 天，于是每种'
            '五行各主宰一年的五分之一。',
        },
        [
            'Bai Hu Tong '
            '(土王四季，各十八日, '
            '“Earth rules in each of the four seasons, eighteen days in each”)',
            'Su Wen, chapter 29',
            'Xie Ji Bian Fang Shu',
            'San Ming Tong Hui, juan 2',
        ],
        [
            '《白虎通》（土王四季，各十八日）',
            '《素问》第二十九篇',
            '《协纪辨方书》',
            '《三命通会》卷二',
        ],
    ),
    _preset(
        'months',
        DEFAULT_SEASON,
        {'fi': 'Maan kuukaudet', 'en': 'Earth months', 'zh': '四季之月'},
        None,
        {
            'fi': 'Lohikäärmeen, vuohen, koiran ja härän kuukaudet kuuluvat '
            'kokonaan maalle.',
            'en': 'The Dragon, Goat, Dog and Ox months are Earth’s, whole.',
            'zh': '辰、未、戌、丑四个月，整月属土。',
        },
        [
            'Huainanzi, Tian Wen Xun '
            '(戊己四季，土也, '
            '“Wu and Ji, the four seasons’ last months, are Earth”)'
        ],
        ['《淮南子·天文训》（戊己四季，土也）'],
    ),
    _preset(
        'late_summer',
        DEFAULT_SEASON,
        {'fi': 'Vain loppukesä', 'en': 'Late summer only', 'zh': '唯季夏'},
        None,
        {
            'fi': 'Maa hallitsee vain vuohen kuukautta.',
            'en': 'Earth rules the Goat month alone.',
            'zh': '土只主宰未月。',
        },
        [
            'Huainanzi, Shi Ze Xun',
            'Wu Xing Da Yi (六月则土王, “in the sixth month Earth rules”)',
        ],
        ['《淮南子·时则训》', '《五行大义》（六月则土王）'],
    ),
    _preset(
        'commander',
        DEFAULT_SEASON,
        {
            'fi': 'Kuukauden komentaja',
            'en': 'The month’s commander',
            'zh': '人元司令',
        },
        {'chinese': '人元司令', 'pinyin': 'Ren Yuan Si Ling'},
        {
            'fi': 'Kuukautta komentava hallitsee, päivinä kuukauden aurinkotermistä '
            'laskien, San Ming Tong Huin taulukon mukaan.',
            'en': 'What commands the month rules, by the days since its solar term, as '
            'San Ming Tong Hui’s table gives them.',
            'zh': '依《三命通会》之表，按月中自节气起的日数，由司令之干主事。',
        },
        ['San Ming Tong Hui, juan 2, 论人元司事 Lun Ren Yuan Si Shi'],
        ['《三命通会》卷二，论人元司事'],
    ),
]
_TRANSITS: Final = [
    _preset(
        'phases',
        DEFAULT_TRANSITS,
        {'fi': 'Vaiheittain', 'en': 'By phase', 'zh': '分阶段'},
        None,
        {
            'fi': 'Onnenpilarin runko lasketaan sen viitenä ensimmäisenä vuonna, haara '
            'kaikkina kymmenenä. Vuoden haara lasketaan puolella painolla.',
            'en': 'A luck pillar’s stem counts in its first five years, its branch in '
            'all ten. The year counts its branch at half.',
            'zh': '大运的天干在其前五年计入，地支在全部十年计入。流年的地支以一半计入。',
        },
        [
            'San Ming Tong Hui, juan 2, on luck '
            '(在干兼用地支之神，在支则弃天干之物, '
            '“on the stem the branch is used as well; on the branch the stem is set aside”)',
            'Di Tian Sui, original notes (太岁……故重天干, “the year… so weighs its stem”)',
        ],
        [
            '《三命通会》卷二，论大运（在干兼用地支之神，在支则弃天干之物）',
            '《滴天髓》原注（太岁……故重天干）',
        ],
    ),
    _preset(
        'whole',
        DEFAULT_TRANSITS,
        {'fi': 'Kymmenen vuotta yhtenä', 'en': 'Ten years as one', 'zh': '十年为一'},
        None,
        {
            'fi': 'Onnenpilari luetaan yhtenä kymmenen vuoden kokonaisuutena: haara '
            'täysin, runko puolella painolla.',
            'en': 'A luck pillar counts as one ten-year whole: its branch in full, its '
            'stem at half.',
            'zh': '大运作为一个十年的整体来计：地支全计，天干计一半。',
        },
        [
            'Di Tian Sui, original notes '
            '(大运……故重地支，未尝无天干, '
            '“the luck pillar… so weighs its branch, never without its stem”)'
        ],
        ['《滴天髓》原注（大运……故重地支，未尝无天干）'],
    ),
    _preset(
        'seasoned',
        DEFAULT_TRANSITS,
        {'fi': 'Kuin päivä', 'en': 'As the day', 'zh': '如日'},
        None,
        {
            'fi': 'Vuosi ja onnenpilari lasketaan kuten päivä, tämän kuun vuodenajan '
            'mukaan.',
            'en': 'The year and the luck pillar count as the day does, by this '
            'month’s season.',
            'zh': '流年与大运如同当日一样计，依本月的季节。',
        },
        [
            'Xie Ji Bian Fang Shu, juan 34 '
            '(日之衰旺全看月令, '
            '“a day’s strength rests wholly on the month’s command”)'
        ],
        ['《协纪辨方书》卷三十四（日之衰旺全看月令）'],
    ),
]


def school_catalog() -> Catalog:
    settings: list[Setting] = [
        {
            'id': 'favourable',
            'name': {
                'fi': 'Suotuisat elementit',
                'en': 'Favourable elements',
                'zh': '喜用五行',
            },
            'question': {
                'fi': 'Mitkä elementit ravitsevat sinua ja mitkä kuluttavat?',
                'en': 'Which elements feed you, and which drain you?',
                'zh': '哪些五行滋养你，哪些耗泄你？',
            },
            'presets': list(_FAVOURABLE),
        },
        {
            'id': 'season',
            'name': {'fi': 'Maan vuodenaika', 'en': 'Earth’s season', 'zh': '土之季节'},
            'question': {
                'fi': 'Mikä osa vuodesta kuuluu maalle?',
                'en': 'Which part of the year belongs to Earth?',
                'zh': '一年之中哪一部分属土？',
            },
            'presets': list(_SEASON),
        },
        {
            'id': 'transits',
            'name': {
                'fi': 'Vuosi ja onnenpilari',
                'en': 'The year and the luck pillar',
                'zh': '流年与大运',
            },
            'question': {
                'fi': 'Miten vuosi ja onnenpilari lasketaan?',
                'en': 'How do the year and your luck pillar count?',
                'zh': '流年与你的大运如何计？',
            },
            'presets': list(_TRANSITS),
        },
    ]
    listed = {
        'favourable': [preset['id'] for preset in _FAVOURABLE],
        'season': [preset['id'] for preset in _SEASON],
        'transits': [preset['id'] for preset in _TRANSITS],
    }
    if listed != {
        'favourable': list(FAVOURABLE_SCHOOLS),
        'season': list(SEASON_SCHOOLS),
        'transits': list(TRANSIT_SCHOOLS),
    }:
        raise RuntimeError('The catalogue does not list exactly the schools offered.')
    return {'finnish_provisional': False, 'settings': settings}
