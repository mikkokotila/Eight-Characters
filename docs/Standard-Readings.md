# Readings in Standard mode

In an English or Chinese chart, the pages the chart already has read what the canon,
`canon/Taxonomy.md` (or, in Chinese, `canon/zh/Taxonomy.md`), says of this chart. The engine chooses the passages that
apply, from the Day Master, each pillar's stem and branch, the life stages and
the relationships it finds. The words are the canon's: nothing rewrites,
shortens or rephrases them, and nothing in them assesses strength or predicts.

The cards stay as they are. Nothing about a reading starts on a card.

## A reading

Each reading is one line:
- its key, which names it, such as "Who stands here · Rob Wealth";
- the passage's own first sentence;
- the chevron the branches use for their hidden stems.

A click, Enter or Space opens the rest of the passage beneath, and closes it
again. A kind of reading that is open stays open on the next page that has it,
so moving from pillar to pillar keeps the same lines open. A line in the panel
points at the cards it reads, as the panel's other lines do.

## Where readings are

- **A pillar's page**, from the pillar's name:
  - the Day Master's lens on the pillar;
  - who stands on its stem: the stem's role, or on the Day, the Day Master;
  - that stem's own stage on its branch;
  - the ground, the branch in this pillar, and the branch itself;
  - the Day Master on this ground (on the Day, its seat) and its stage here;
  - the relationships that touch the pillar, each with its line (see below);
  - what these readings are.
- **The Day Master's page**, from the Day Master line, which opens it:
  - what the Day Master is, and how it meets any ground;
  - its lens on each pillar;
  - where it is in its cycle, as one sentence (each clause opens its pillar at
    its stage) and as a ring of the twelve stages with this chart's branches on
    it (see [the ring](#the-ring));
  - the twelve stages;
  - the pattern of reconception.
- **Relationships:**
  - in the list, each relationship's line under its name, and below the list
    what each kind of relationship is. The line is the canon's sentence about that
    form of the relationship:
    - with a pillar pairing, the pairing's first sentence;
    - a half-frame or a half-punishment, the sentence on its own two branches (a
      half-frame's names the branch it lacks);
    - a whole punishment, its character;
    - a harm, what it does in practice, which runs both ways;
    - a self-punishment, its own branch's first sentence;
    - anything else, its entry's first sentence.
  - on a relationship's page:
    - its pillar pairing;
    - for a stem combination, what it is with the Day Master, or between two
      other stems, its dynamic and its mechanics;
    - the entry itself.

  Where the chart settles a condition the entry states, it says so before the
  entry: "In this chart: born in the Wu month, in summer. The entry reads …".
  Today that is the Zi–Wu clash's season.
- **Roles:** what the roles are, above the overview; on a role's page, what the
  role is, and what it means on each stem where it stands.
- **The season:** the month's branch, in the Month and in itself.
- **Roots:** the Day Master on each root's branch.
- **A decade's page**, in a chart with a gender. The canon has no passages for the
  luck position, so the luck pillar reads as its stem and its branch do, from the Day
  Master's seat:
  - its stem's role;
  - its branch itself;
  - the Day Master on its branch, and its stage there.

  Each of its relationships has its line, as in the list, and its page reads its
  entry; the canon's pillar pairings are the natal positions', so none is read. Where
  the luck pillar brings what one of the canon's sentences waits for, the page says
  so after its relationships: "This luck pillar brings what the natal Stem combination
  · 壬 Ren · Hour – 丁 Ding · Year waits for. The canon reads …". Four sentences wait for a luck
  pillar:
  - a Year–Hour stem combination's, which becomes real when one of its stems
    arrives;
  - a Year–Hour branch relationship's, which counts when the same branch arrives;
  - a half-frame's, which activates when its missing branch arrives;
  - a Birth and Storage's, which only cradle their Peak until it arrives.

A reading's links open the page they name at the line they name, open, in one
step of the history, as the commands do.

## The ring

The Day Master's twelve stages stand around a ring, from Birth at the top,
clockwise. Each point's label reads away from the ring, one line under another:
- the stage, such as "Tomb";
- the branch the Day Master meets it on, by pinyin and character: "Chen 辰";
- the pillars whose branch that is, one to a line: "YEAR".

A point a pillar stands on is drawn larger, and its stage and branch are bold. The
Day Master stands in the centre, its character over its pinyin. No character on
the ring stands without its pinyin, and the pinyin has no tone marks.

Where several pillars share a branch, each takes its own line. The labels down
each side of the ring then move apart as far as they need to, so that none meets
another, the ring or a point, and the figure grows as tall as its labels need.
The page refuses a reading whose ring lacks a branch's pinyin, or names one of the
chart's branches by another pinyin than the chart does.

## Keys

R on a focused card opens its pillar's page with the card's own line open: a
stem's who-stands-here, or a branch's ground. While a pillar's page is open, the
arrow keys turn it: the focused card's pillar opens at its line, and what is open
stays open. See [the chart by keyboard](Standard-Keyboard.md).

## Language

The canon speaks English and Chinese. `canon/zh/Taxonomy.md` is the English
taxonomy translated at the source, for the modern Chinese reader: the same
headings and paragraphs, sentence for sentence, in Simplified Chinese, with the
classical names of the system's parts (比肩, 七杀, 长生) where the English coins
its own. `canon/zh/Glossary.md` holds the terms. The app reads both and checks
both when it starts. A chart in English reads the English canon, a chart in
Chinese the Chinese, and the language switch asks for the chart again in the other.
In Chinese the readings split their sentences at 。！？, set a label's colon as ：,
and name a character without pinyin (壬坐子). Finnish is kept in the app but no
longer offered: a link or a saved choice made in it opens in English.

The canon's two books are in Chinese as well: `canon/zh/Background.md` and
`canon/zh/Companionship.md`, each translated block for block from its English
book. They quote the companion reference in the Chinese taxonomy's own words,
and the classics in their original words with a modern rendering beneath; they
write no pinyin. The app reads neither book. `tests/test_chinese_books.py`
checks each against its English: the same blocks, the same years in each, the
same stems and branches in every table row, and Simplified Chinese throughout.

The app writes pinyin without diacritics, and so does the canon: a test refuses
any. A reading names a stem or branch by its pinyin and its character, as in
"Ren 壬 on Chou 丑", never by the character alone. The canon's arrow, in the stem
combinations' titles, is drawn, as the app's other arrows are.

## On paper

A reading prints as it is open: its line, and its passage when that is open.
The chevrons and links are left out.

## What the canon holds that no chart shows yet

Every one of the canon's paragraphs reaches some chart's reading. A half-frame
reads its frame's opening, the points of its two branches and the paragraph on
half-frames; a punishment reads the paragraphs for the form the chart holds, whole
or half; a self-punishment reads its own branch. Some sentences in the passages
that are read depend on what the app does not compute: annual pillars, strength,
transformation. The sentences that wait for a Luck Pillar are read on the decade's
page that brings what they wait for. They are listed, with why, in
[issue #39](https://github.com/mikkokotila/Eight-Characters/issues/39).

## For developers

- **The canon is packaged.** The API reads the canon from the package:
  `eight_characters/resources/canon/Taxonomy.md` is a byte-for-byte copy of
  `canon/Taxonomy.md`, and `resources/canon/zh/Taxonomy.md` of
  `canon/zh/Taxonomy.md`. After any change to either, copy it again. A test
  fails while a pair differs.
- **The parser.** `eight_characters/canon.py` reads the canon into keyed
  passages, either language through its own words for the sections, labels and
  stages, into the same keys. It refuses a canon whose sections, entries or
  placements are missing or repeated, or whose passages hold Markdown other than
  emphasis and strong.
- **The translation.** A change to the English canon is made to the Chinese in
  the same commit. `tests/test_chinese_canon.py` fails when the two differ in
  shape (headings, paragraphs, labels, sentences per paragraph), when the Chinese
  holds a Latin letter, and when any chart or luck pillar reads differently in
  the two but for its words.
- **The reading.** `eight_characters/reading.py` chooses the passages for a
  chart, under the policy `canon_taxonomy_v1`. Where it relies on the canon's
  exact words, it checks them when the app starts, and refuses to start if they
  changed. These are the six sentences that hold only for a Day Pillar, the
  Zi–Wu season sentences, the stem combinations' labels, the punishments' and
  self-punishments' labels, the frames' points and half-frame paragraphs, the
  sentences that wait for a Luck Pillar, and the stage table, in each language
  (`_Anchors`). A Chinese sentence ends at 。！？ or the closing quote after it.
- **The page.** `static/readings.js` builds the lines.

See [the API](api.md#canon-readings-include_reading) and the
[browser regression tests](../tests/browser/README.md): `reading.test.mjs`.
