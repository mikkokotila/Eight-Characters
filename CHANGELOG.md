# Changelog

## 0.93.0

### Changed
- **Invite your partner is in Settings.** Settings now begins with **Invite your
  partner** while your own chart has a partner: one email field for each, and once
  sent, to whom and until when it can be accepted, with **Send again**. Saved charts no
  longer has **Invite by email** on the couple's line; accepting an invitation stays
  there.
- **Accepted, the invitation never comes back.** When your partner accepts, the couple
  is marked joined in both accounts, in the same write: neither of you is offered to
  invite the other again, and an invitation sent the other way is withdrawn. While your
  partner's invitation to you waits, you are not offered to invite them either. A
  joined couple is refused a new invitation (`400`), and every settings answer lists
  `partner_invites`. Roll back to 0.92.1 at most once a couple is joined.

## 0.92.1

### Changed
- **An account's record can say a couple is joined.** A couple joined through a partner
  invitation will carry `joined: true`. This release reads it and keeps it in the
  database, the backup, the restore and the export, and writes it nowhere yet: every
  couple kept so far keeps its bytes. The next release marks the couple on both accounts
  when an invitation is accepted, so neither is offered to invite the other again. Once
  it has, roll back to 0.92.1 at most.

## 0.92.0

### Added
- **Invite a partner by email** from your own chart in Saved charts. Your partner
  can create a free account or sign in and accept. Both charts appear as a couple
  in their account with their own chart marked. The accounts keep independent copies.
- Account database schema 7 keeps pending invitations for seven days. The backup
  format is unchanged.

## 0.91.1

### Fixed
- **The account's window stays open over Back and Forward again.** 0.91.0 closed it
  when the reader went Back, Forward or to a typed address. That raced with what the
  window was still doing: in Safari, a sign-out everywhere or a language change
  answered after the move left the window closed, so its answer was never shown (the
  full browser suite's WebKit runs). Checkout's return keeps its 0.91.0 fix: it still
  opens over the page the bare address shows.
- **Every answer carries security headers.** No answer said how it may be used: any site
  could frame the app, a browser could guess a file's type, and nothing kept a browser on
  HTTPS. Every answer, page, API, static file or refusal, now carries `nosniff`, framing
  by the app's own pages only (`X-Frame-Options: SAMEORIGIN` and the policy's
  `frame-ancestors 'self'`, which the comparison's frames need), `base-uri 'self'` and
  `object-src 'none'`, a referrer of the origin only, and a year of HTTPS
  (`eight_characters/security_headers.py`). A route that sets one itself is an error.
  Scripts and styles are not restricted yet: Turnstile, Stripe and the edge's own scripts
  need a list of their own first.
- **A Chinese note puts no space between its sentences.** The chart panel's notes
  (Relationships, roles, the Day Master, a luck pillar, a pillar's changes) joined their
  sentences with a space in Chinese too, "便加以标记。 解读…", where a full stop ends a
  Chinese sentence without one.
- **The EN/中文 switch keeps its height where no Chinese face of the page's list is
  installed.** There, 中文's fallback face set a taller line, and the switch on the start
  page and in the account's window stood 37px, not 36px (the nightly run's Chromium
  failure, #193). Its words are now set close, as a chip's are.

### Build
- **Every runtime dependency is pinned.** Each production build installed that day's
  versions of FastAPI, Starlette, pydantic and the rest, a combination no test had run.
  `requirements.lock` pins every package the app runs with, as resolved on Python 3.11
  today, which the 0.89.1 image and CI ran. The Dockerfile and every gate install the
  lock and then the app without resolving anything (`--no-deps`), and `pip check` stops
  the build if the lock misses anything. Ruff and pyright are pinned in their gates.

### CI
- The gates run on every push to main too, not only on pull requests.
- Each version that reaches main is tagged `vX.Y.Z` on its commit, with a GitHub release
  whose notes are its section here (`tests/release_notes.py`).

### Removed
- `render.yaml`, for a Render service that is suspended, and `docker-compose.yml`, which
  started the image without its settings or a data volume. Production runs on s0, from
  s0-control-plane's own compose file.

### Documentation
- The README and pyproject name the app Eightchord, and the README's dead "Open
  discussions" link is gone.
- Seven pages described FI and EN switches, or readings "in an English chart": the
  switches are EN and 中文, and a Chinese chart reads from the Chinese canon.
- `docs/Developer/Accounts.md` documents the five billing endpoints, gives
  `my.eightchord.com` as the production origin and `eightchord-account.json` as the
  export's name; `docs/README.md` no longer calls the app a "Ba Zi backend".

### Tests
- Security headers on every kind of answer, once each; the lock against pyproject.toml
  and against the versions the tests run with; a version's release notes.
- The panel's measure test reads a line of Chinese in ems, the width its rule is
  written in, so a digit or a Latin letter, narrower than an em, is no longer counted as a
  full character (the nightly run's other Chromium failure, #193).
- The birth fields' shared height is read once the form is at rest: read as its view slid
  into place, one field measured 47.99994px (the full browser suite's Chromium phone run).
- The first chart's test of a saved birth waits for Saved charts, where Cancel goes, to
  finish reading before it loads the bare address: loaded with those reads on their way, it
  cut them off, which WebKit reports as page errors (the full browser suite's WebKit run).
- The account test that Back, Forward or a typed address closes the account's window
  goes with that behavior; the session tests that go Back and Forward with the window
  open pass in WebKit again.
- Version bumped to `0.91.1`; the regression fixture changes only in `engine.version`.
## 0.91.0

### Added
- **A first chart's pillar change says whether its clock time comes twice that day.**
  `/api/first_chart` gives each change with a place `repeated`: `true` when the clocks
  show its time twice that day (the hour they repeat), so that only its UTC offset tells
  the two apart; `false` otherwise.

### Fixed
- **The first chart gives a change's offset only where it is needed.** Each pillar change
  was written with its UTC offset, "at 22:42:49 (UTC+08:00)", though the offset only
  tells apart a time the clocks show twice. The page now gives the offset only for such a
  time, and a change at the same moment as the one before it says "at the same moment"
  instead of repeating the time: a chart without its birth time read Day, Year, Month,
  with Year and Month at one moment written twice. The Day Master's note follows the same
  rule.
- **The Five Stem Combinations open with their reading.** Their section of the canon, in
  English and in Chinese, began with an authoring note ("Five Stem Combinations with
  transformation mechanics."), which Relationships showed as the first line of the
  family's introduction.
- **Saved charts says how a chart is added, and what Pair with… still pairs.** With no
  saved chart, Settings told the reader to save one "from the saved charts in its
  heading": it now names both ways, adding a chart or one's own birth here, or saving an
  open chart. Where no two saved charts are left to pair but a chart still offers Pair
  with…, the note no longer says that no pair is left: it says that Pair with… pairs a
  chart with a new birth.
- **Admin says why it cannot show the list when its recovery fails.** Opening Admin
  handled a refusal without the catch a change has, so when the list could not be read
  again after it (or the sign-in it asked for was closed), the page said nothing and the
  failure went unhandled. It is now said on the page (#186).
- **Checkout's return opens the account over a page.** `/#plan` opened the account's
  window over an empty page, and the window stayed open over any page the reader went to
  next. It now opens at Plan over what the bare address shows, the start page or your
  chart's day, and the address becomes the bare one. Signed out, it asks for the
  account's sign-in, not for an account to be made. Back, Forward or a typed address now
  closes the account's window with the page it was over.

### Tests
- The API's `repeated`: false for Chicago and New York, true for Detroit's fall back,
  and absent without a place. The first chart's lines: the offset only where the time
  repeats, "at the same moment" for a change with the one before.
- Browser: Saved charts' notes; Admin, a refused first read and a second that cannot
  reach the server; `#plan`, signed in and signed out; and the account's window closing
  on Forward and on a typed address.
- Version bumped to `0.91.0`; the regression fixture changes only in `engine.version`.
## 0.90.0

### Fixed
- **`hour_boundary_proximity_seconds` measures to the double hours' boundaries.** The flag
  measured the distance to the nearest clock hour, but the hour's branch changes only at
  the odd hours, 23:00, 01:00, 03:00 … 21:00: at true solar 16:09 it said 555 seconds,
  the distance to 16:00, where nothing changes, when 17:00 was 3,045 seconds away. It is
  now the distance, on the clock `hour_basis` reads, to the nearest odd hour: 0 at an odd
  hour, 3,600 at an even one, and the same under either Zi convention and either day
  clock. The flags are now defined one by one in `docs/conventions-and-output.md`, this
  one as a distance on a clock, apart from the hour pillar's `changes`, which give the
  elapsed time to each actual change. The unused `IntegrityFlags` dataclass, a second
  description of the flags that nothing built, is gone (#89).
- **The chart and place endpoints refuse what is not a real birth at a real place.**
  `/api/four_pillars`, `/api/chart`, `/api/evolution_explorer`, `/api/location_search`
  and `/api/location_suggest` now answer `400`, naming the field, for a latitude or
  longitude that is not a finite number in range (a NaN latitude gave a chart; a NaN
  longitude failed deep in the computation); a field they do not know, at any level (a
  misspelt `include_` flag gave a chart without it); a `lang` other than `fi`, `en` or
  `zh` (it gave a Finnish chart); a clock time other than `HH:MM` or `HH:MM:SS` (`7:5`
  was read as 07:05); a `fold` other than 0 or 1; and a place name of more than 200
  characters, which was sent on to the geocoder. A date that does not exist,
  `1990-02-30`, is named as such, as the first chart names it, not as a wrong format.
  The place search refuses a `limit` outside 1 to 20 instead of quietly clamping it, and
  the pages' place fields take at most 200 characters. The API's title is Eightchord
  (#60).
- **A chart asked for without `lang` is in English.** `/api/four_pillars` and
  `/api/chart` answered such a request in Finnish, which the app no longer offers; the
  default is now `en`, as the app's own first language.

### Documentation
- `docs/api.md`: the request rules above; `lang` takes `zh` too, for the chart and
  Today, and a Chinese chart's readings come from the Chinese canon; `lang` is `en` by
  default; and `finnish_provisional` is `false`, the Finnish wording being confirmed.

### Tests
- The hour flag: every clock hour, the middle and late parts of a double hour, the Zi
  hour across midnight, microseconds either side of an odd hour, agreement with the odd
  hours themselves over 14,000 readings, both hour clocks, and no change from the Zi
  convention or the day clock. The Helsinki chart's flag is 3,044.8 seconds, not 555.
- Each refusal above, through the API, and a NaN coordinate in the engine's own
  input check; a chart asked for without `lang` is the English one.
- Version bumped to `0.90.0`; the regression fixture changes only in `engine.version`.
## 0.89.1

### Fixed
- **Three corrections to the canon, as their reviews settled them.** The Day Master cycle's
  note on yin stems names the commentator of 滴天髓阐微 (Di Tian Sui Chan Wei) Ren Tieqiao
  (任铁樵); it said "Ren Tiezhao" (#90), in `canon/Taxonomy.md` and the packaged copy the
  readings serve. The first book's map of the Ten Gods counts Wealth in two places, the
  Windfall on the surface and the Earned Fortune hidden, as its own sentence and every
  census in the book do; it said three, in English and in Chinese (#91). And its Useful God
  no longer lets 穷通宝鉴 (Qiong Tong Bao Jian) seem to agree with its own order: the
  handbook's opening prescription for Yang Water in the Horse month, 取癸为用，取庚为佐,
  takes Yin Water (癸) to use, to check the Yin Fire (丁) of the month, and Yang Metal (庚)
  to assist, to generate the Water; the book's Metal first comes from its own assessment of
  strength, and now says so, in both languages (#92). The app's Climate preset already
  took the handbook's order.

### Tests
- The Climate table's cell for 壬 Ren in the 午 Wu month is pinned: 癸 Gui then 庚 Geng in
  both halves of the month, Water useful and Metal favourable.
- Version bumped to `0.89.1`; the regression fixture changes only in `engine.version`.
## 0.89.0

### Added
- **The bare address takes a language: `#start?lang=en` or `#start?lang=zh`.** The app took
  a language only inside a chart link, so a visitor who chose Chinese on eightchord.com
  opened it in the browser's language. A start link opens it in the link's language
  whatever the browser speaks, and keeps it, as a chart link's is kept; the address becomes
  the bare one, so Back never comes to the link again. The page is then what the bare
  address shows: the start page, or, signed in, your chart's day, in that language. The
  account's own language stays as it was. Its one part is checked as a chart link's are:
  missing, not valid, given twice or beside a part it does not take, the form says why in
  the page's language, and nothing changes. It takes the languages the app offers; no link
  was made in Finnish while it was offered.

### Docs
- `docs/Standard-Links.md` describes the start link, and says a chart link's `lang` is `en`
  or `zh` (it still said `fi` or `en`); `docs/Standard-Settings.md` says it opens your
  chart's day as the bare address does.

### Tests
- From another site, an English browser opens a Chinese start link in Chinese and a Chinese
  browser an English one in English: kept over a reload, changed again by the page's
  switch, and, followed within the page, its entry replaced by the bare address. Wrong
  start links say why in English and Chinese and keep nothing. Signed in, a start link
  opens my chart's day in its language, the account keeping its own.
- Version bumped to `0.89.0`; the regression fixture changes only in `engine.version`.
## 0.88.0

### Changed
- **Every refusal a reader can meet is said in the page's language.** These reached a
  Chinese page in the API's English: in Admin, an address that has an account already or
  that the API does not take (now named in `refusal`: `account_exists`, `bad_email`), not
  being an admin, an account removed meanwhile, another account signed in, and a welcome
  that could not be sent; in Settings, another account signed in meanwhile; a visitor past
  the hourly limit of first charts; and a saved chart the engine no longer charts, whose
  clock time's kind the settings now name in `problem_clock`: its line says what happened
  and to correct the birth, in two sentences rather than two colons.
- **A coherence pass over the English and the Chinese.**
  - The day's health table headed its column "Today" (今天) on whichever day was shown: it
    is "The day" (这一天).
  - A visitor's first chart needs no account, yet the sign-up said "Charts need an
    account": it is the whole chart that needs one.
  - English said one thing two ways: birthplace (not "birth place"), the birth time (not
    "the time of birth"), the four pillars, the sun.
  - Chinese named the twelve stages both 十二长生 and 十二运: 十二长生, the canon's name.
    The day's place question reads 这一天以你所在之处来读.
  - Settings in English quoted the classics in traditional characters (體用, 閒神, 病藥說,
    論人元司事 …), where the app writes simplified everywhere; a test now holds the
    English sources to the Chinese ones.
- **The Chinese Taxonomy, read line by line against the English.** The Water frame called
  申 Metal's 长生 (申 is Water's Birth point); "Combination as neutralization" read as 合作
  (cooperation), and a harm's partner as 合伙伴 (a business partner); the Resource a stem
  is fed by is 印 in the passages that name it so, not generic 资源 (13 places); and
  calques and awkward passives read as Chinese (版本 for "version", 被从下面温暖, 被沐浴,
  绝对最大力量, 身体欠安).
- **The review's deferred findings on 0.86.0** (#195, #196). The page for an address the
  app does not have read `zh ;q=1` (a space before the semicolon) and `en;Q=0.1` (a Q in
  capitals) wrongly, as the header allows both, and so answered in English a browser that
  prefers Chinese; a parameter the header does not have now leaves its language out. The
  Chinese line on what a luck pillar settles put the natal relationship after a colon, as if
  it were what the luck pillar brings: 本命盘中的{natal}所等待之物，由这步大运带来. And the
  Today check of a Chinese pull asks for the whole line, 这一天：扶助（+0.72）.
- Version bumped to `0.88.0`; the regression fixture changes only in `engine.version`.

## 0.87.1

### Fixed
- **A late refusal never answers a birth edited meanwhile** (#198). A date or time changed
  while a chart or a save was on its way left the form with a new birth, yet the old
  birth's refusal still offered its two answers, and choosing one applied its time to the
  edited birth: a chart or a saved birth at a moment nobody was asked about. The question
  and its answers now come only while the form holds the moment asked for.
- **Today asks which time it was**, for a day's link that names no time of a birth time the
  clocks repeated (one made by hand: the app's own carry `fold`). It showed the question
  with only Try again, which asked the same again; it now offers the two answers, and the
  day is read at the one chosen, its link naming it.
- `clock_repeated` states the fact again, without "cannot be made here yet", and
  `clock_repeated_ask` asks which time it was, said only where the two answers are
  offered: no page asks a question it cannot answer.

### Tests
- Today asks and reads the day at the time chosen, in English and Chinese; a chart's link
  without `fold` asks from the form, in both; a refusal held back until the time is
  changed asks nothing, on a chart and on a save; the edit check changes the time to
  another one.
- Version bumped to `0.87.1`; the regression fixture changes only in `engine.version`.

## 0.87.0

### Added
- **A birth at a clock time the clocks repeated is charted from the form.** The night the
  clocks go back, an hour of clock times comes twice, and the form could only say such a
  chart could not be made yet. It now asks which of the two times it was, under the
  question: "The first time, before the clocks went back" or "The second time, after"
  (第一次（时钟回拨之前）or 第二次（回拨之后）). The time chosen makes the same birth's
  chart at it: a chart, a visitor's first chart, a comparison's second chart (in its own
  frame) and a birth saved or corrected from Settings. The chart's address names it in
  `fold`, as a saved birth's link already did, and a language chosen meanwhile says the
  question and its answers in it.

### Changed
- A refusal reaches the form with its kind: errors from the chart, the first chart and
  Settings' writes carry `clock` (`skipped`, `repeated` or null), from `request.js`'s
  `refusal()` and `clockOf()`. A Settings write refused for its clock time rejects, for
  the form to answer, and no longer reads the settings again.
- Pressing Time unknown clears the last attempt's message, as any edit does.

### Tests
- The form's question and its two answers, in English and Chinese, on each path: a
  chart (with the question said again in another language, and gone after an edit or
  Time unknown), a visitor's first chart, a comparison's second chart, and a birth saved
  and then corrected from Settings. Each checks the pillars against the API's at the
  time chosen, and the address's or the saved birth's `fold`.
- Version bumped to `0.87.0`; the regression fixture changes only in `engine.version`.

## 0.86.0

### Added
- **The canon's two books in Simplified Chinese** (#189): `canon/zh/Background.md` and
  `canon/zh/Companionship.md`, translated block for block from the English books for the
  modern reader, with the Chinese taxonomy's terms and the classics in their own words.
  `tests/test_chinese_books.py` checks each against its English: its blocks, the years in
  each, the stems and branches of every table row, and Simplified Chinese throughout.
- **A Chinese page finds a place by its Chinese name.** 北京 or 大连 found nothing, and
  every place was named in English: `POST /api/location_suggest` takes `language` (`en` or
  `zh`), which the form, Settings and Today send. A Chinese name is looked up with 市 and
  without it, since the geocoder knows a city by one of the two (大连 alone found only
  villages), the largest place first; a suggestion reads 大连市，辽宁，中国.
- **The page for an address the app does not have speaks Chinese**: in the language the
  reader chose in the app where the browser keeps it, and otherwise in the browser's first
  language (a weight of 0 refuses a language).

### Changed
- **A birth time the clocks skipped or repeated is said in the page's language.** Such a
  time was refused in the API's English, a developer's at that ("give fold 0 for its first
  pass"); the API now names it in `clock` (`skipped` or `repeated`) beside its English
  `detail`, on `/api/four_pillars`, `/api/first_chart`, `/api/today`, `/api/today/days` and
  a saved chart's writes, and the pages say it in their own words. A repeated time still
  cannot be charted from the form, and the message says so.
- **A review of every Chinese page.** Words that said something else: the luck phase arrows
  (向前/向后), "Pair X with", a pillar's change (now 转为), the luck pillar in force (not
  当令), a decade taking in a relationship (纳入, not 收入), the latitude notice (either
  pole), the days as 日子 (as their page is named) where four lines said 流日, and the
  Zi-hour choice (午夜换日, 23:00 换日). The keys dialog described R in English. Chinese
  typography: no italic and no capitals in a Chinese line, ：and no space before a
  quotation, the Day Master as 己——阴土, a pull as 扶助（+0.72）, coordinates as
  北纬 39.91°，东经 116.40° (each language names its hemispheres), and no space at a
  Chinese bracket.
- **The Chinese canon reads as Chinese.** The third book called the Magistrate 判官, a judge,
  for 正官; the Taxonomy used 经验 as a verb ("子女经验到的父母"), now 眼中, 感受到, 体验;
  and one person is never 他们.
- The welcome email's lead and one school's summary read naturally in Chinese.

### Tests
- The place search in Chinese (the API, and the form and Settings in a browser); the clock
  refusals by the API, the accounts and the form, in English and Chinese; the 404 page by
  the browser's languages; the keys dialog with no Latin in Chinese; a pull in Chinese
  brackets.
- Version bumped to `0.86.0`; the regression fixture changes only in `engine.version`.

## 0.85.0

### Added
- **Chinese is one of the app's languages**, beside English, in Simplified Chinese for the
  modern reader: every page, Today, Settings, the account window, Admin, the emails, the
  charts' names, months, animals and elements, and the schools. A chart in Chinese reads
  the Chinese canon (0.84.0): its readings, the luck pillars' and the day's, with the same
  passages, lines and settled sentences as in English. Chinese writes no pinyin: a
  character stands as itself (壬坐子), a pillar as 时 壬申. It takes its own punctuation
  (：、。), its dates and numbers (1988年2月4日, 12.3%), ages with their unit (8 岁,
  2 个月), and Simplified Chinese faces beside the page's own stems and branches.
- `POST /api/first_chart` takes `language` (`en` or `zh`), and `/api/today` takes `zh`.

### Changed
- **Finnish is kept but no longer offered.** The switches offer English and 中文. A link, a
  saved choice or a browser in Finnish opens in English. The accounts' schema 6 accepts
  Chinese and moves each Finnish account to English, logging each change; the API refuses
  `fi` for a new account or a change of language.
- The page's own words before the app sets them are English, as its language says.
- A language change never animates: the main action and the language buttons transition
  only what their states change.
- On a phone the language's choices take the icons' compact padding, so the bar keeps its
  two lines with 中文 in it.

### Tests
- Every browser check that ran in Finnish runs in Chinese, with the Chinese the app writes;
  the glyph audit counts the text DevTools counts and exempts Chinese punctuation with the
  Han characters; the mail helper decodes a Chinese subject.
- The API's Chinese charts, days, first charts and schools; the accounts' schema 6; the
  dictionaries complete, the Chinese one with no Latin word.
- Version bumped to `0.85.0`; the regression fixture changes only in `engine.version`.

## 0.84.0

### Added
- **The canon's Taxonomy in Simplified Chinese** (`canon/zh/Taxonomy.md`), translated at
  the source for the modern Chinese reader: every heading, paragraph and label of
  `canon/Taxonomy.md`, sentence for sentence, in modern prose, with the classical names of
  the system's parts where the English coins its own (比肩 for The Equal, 七杀 for The
  Merciless, 偏印（枭神） for Owl Spirit, 长生 to 养 for the twelve stages, 临官（建禄）,
  墓（库）, 绝（胞）), and no pinyin.
- **The Chinese glossary** (`canon/zh/Glossary.md`): the term used for each of the English
  canon's, so the other two books and the app's Chinese say each thing one way.
- **The app reads the Chinese canon as it reads the English.** `canon.py` parses either
  language into the same keys; `reading.py` finds its sentences and labels by each
  language's words, and a reading carries its canon's language. The app checks both
  canons when it starts. Its pages still show English readings only: Chinese becomes one
  of the app's languages next.

### Tests
- `tests/test_chinese_canon.py`: the Chinese canon has the English one's shape (headings,
  labelled paragraphs, sentences per paragraph), holds no Latin letter, parses every
  paragraph once, keys every entry as the English does, and passes the readings' checks;
  every chart path and every luck pillar reads in both languages with the same passages,
  relationships and stages, and every Chinese paragraph is read by some chart. It runs in
  the API integration gate.
- Ruff accepts the Chinese canon's punctuation in the code that matches it.
- Version bumped to `0.84.0`; the regression fixture changes only in `engine.version`.

## 0.83.0

### Changed
- **A final polish pass for cohesion, coherence and completeness**, after two reviews of
  every view but Evolution and Finnish at every width from 320 to 1920px, in light and
  dark, in Chromium and Safari, by keyboard, in print, and with slow and failing requests:
  - **In your chart, on Today, by the pillar of the day it comes from.** The day's
    relationships stand open under "Day · 6"; the month's, the year's and the luck
    pillar's, which change seldom, are folded, each a line with its count; each stays as
    left while the page is open, and prints open. The page is much shorter to read daily.
  - **The partner's day is the partner's**: its birth heads the page, the library's button
    names the partner and Chart opens the partner's chart; the notice repeating it is gone.
  - **One name for each thing.** The Day Master by its character (Day Master · 己 Ji — Yin
    Earth); hidden stems by character and pinyin, then element (庚 Geng · Yang Metal); a
    relationship kind first, then its members by character, pinyin and place, on the
    chart's list, the luck page and the life grid as on Today; a place as name ·
    coordinates · time zone; "in Helsinki" throughout.
  - **The comparison names its charts**: each saved chart's name over it and on its switch.
  - **The form opened from a chart has Close**, back to that chart; Account and Sign in on
    the start page wear their icon, as on every bar.
  - **Saved charts**: each chart is one card, its couples and buttons inside it.
  - **The life grid** carries a key to its kinds' lines (the phone's only key to them), its
    marks name their characters (申寅 Shen-Yin), a new role is a tag on its phase's name
    line, and each phase's words stand beside its tile.
  - **Marriage and the day's page** draw each pull with its band's mark; a canon line that
    relationships share is said once in every list.
  - **The day's pillars at noon** show their hover and, while their page is open, the
    outline a chart's pillar shows; the couple's section no longer draws the day's pillar a
    third time.
  - **A card stands as tall turned as not**: Ten Gods no longer moves the page.
  - **Rows step or open by their chevron at their end**: a role's and a relationship's
    point on, after their words.
  - The month's tooltip names it as its page does; the relationships' count reads as part
    of their name (Relationships · 1); running text leaves no word alone on its last line;
    a tooltip shows for focus a key moved, not for a window's opening.

### Fixed
- **The Zi-hour choice** (births 23:00–01:00) was the browser's plain grey buttons, the
  chosen one looking as the other: it is a switch as every other, its words in words, its
  clock and hour in icons.
- **At 768px the luck view scrolled sideways**: the life grid's Luck column now gives each
  phase its name and start year where the role has no room, as a phone does.
- **The day's page** no longer scrolls sideways: its parts' table fits the panel, each
  part's element under its name, its numbers to the right.
- **Hours on a phone or tablet**: a call's mark no longer parts from its word, nor a time
  from itself.
- **A failed request speaks in the page's words**: never "Failed to fetch" or "Internal
  Server Error"; a refusal keeps the API's reason. Settings offers Try again as the day
  does, both in the framed notice, in the error's ink.
- **Waiting**: the first chart waits on the form ("Creating chart…"), as the whole chart
  does, never on an empty page; the day says it is still being read.
- **A side day's mark** touched its word ("—Mixed"): it is sized as its words are, never
  scaled.
- **On a tablet** the bar left the menu and the account alone at the start of a line; on a
  phone the form's fields stood at three widths, and the clock offset could part ("1 h /
  17 min"); a chosen pillar's chevron sat on its outline; Safari drew an empty date's
  slashes darker than its digits.

### API
- Each hidden stem in `/api/four_pillars` carries its `pinyin`.

### Tests
- Browser suites read the new names, groups and words; the standard suite holds them.
- The ten gods' hidden stems in the API test carry their pinyin.
- Version bumped to `0.83.0`; the regression fixture changes only in `engine.version`.

## 0.82.0

### Added
- **A welcome email for every new account.** The code that makes an account now
  also welcomes it, once, in the account's language: what the account holds (your
  chart, your day, the people in your life), how to come back to it (Sign in, and a
  code to the address, no password), and the website's Method, Terms and Privacy
  Policy. It is a page in the app's own look, its paper, ink, serif and five phases,
  following the reader's dark theme where the mail client does, with the same words as
  plain text; the 八 (ba, "eight") mark travels inside the message, so nothing loads
  from the web. A welcome that cannot be sent is logged, and the sign-in stands.
- **Admin, for the site's admins.** The addresses `EC_ADMIN_EMAILS` names have Admin
  in the account window: every account, the newest first, with its language, plan and
  when it joined. Add an account makes one for an address, in the language chosen for
  it, and sends its welcome email, saying whether it went; Send the welcome again sends
  it to any account; Remove, pressed twice, takes an account as Delete account does,
  its sessions included. An admin's account is not removed there. The page's requests,
  `/api/admin`, answer an admin's session alone, checked before a request is read.

### Changed
- **`EC_ADMIN_EMAILS` is a new required setting**: the site's admins' addresses,
  separated by commas. The app does not start without it, so the server's settings
  need it before this release is deployed.
- Every account answer says whether the account is an admin (`admin`), and the page
  requires it.

### Tests
- Python: the welcome's page and text in both languages, its mark by its Content-ID,
  nothing loaded from the web, an address written as text; a new account welcomed
  once, a welcome that cannot be sent leaving the sign-in standing; the admin setting;
  every admin request refused without an admin's session before it is read; listing,
  adding (and an address with an account), welcoming again and removing, by key, from
  the site itself.
- Browser: a new admin suite (Admin from the account window, refused to other accounts,
  Add and its welcome, Send the welcome again, Remove asked twice and ending the
  account's sessions), in both engines; the sign-up test checks the welcome arrives in
  the account's language. The runner gives its servers and suites an admin.
- Version bumped to `0.82.0`; the regression fixture changes only in `engine.version`.

## 0.81.1

### Fixed
- **Settings' groups wear their names inside their box in Safari too.** 0.81.0 lifted
  each group's name (Favourable elements, Earth's season, The year and the luck pillar)
  off its box's border by floating the fieldset's legend, which Chromium honours in a
  flex fieldset and Safari does not: there the name still sat in the border, notching
  it. The box is now the group's own wrapper and the fieldset inside it has no border, so
  in every browser the name is the group's first line, above its choices.

### Tests
- Browser: the standard suite checks where a group's name stands (inside its box, under
  its edge), not how it is placed; its WebKit run found the fault.
- Version bumped to `0.81.1`; the regression fixture changes only in `engine.version`.

## 0.81.0

### Changed
- **One standard for every control, label and line.** A pass over every view but
  Evolution and Finnish, so that the same kind of thing looks and works one way wherever
  it stands (Design-Tokens.md names the standard):
  - the main action (Create chart, Save, Send code) is filled with the ink, the
    strongest thing on its page; unavailable, it keeps a control's quiet surface;
  - every pill speaks in one size (13px at 500): the topics, Time unknown and the chart's
    name as the bar's switches and actions;
  - every field a person types in takes one focus (an edge in the secondary ink and the
    field's shadow), where windows and the commands had a heavy ring; an empty date or
    time shows its format in the placeholder's ink, in every browser;
  - radio buttons and the checkbox are drawn by the page, in its ink;
  - the one label also heads Today's tables, the luck ribbon's directions, the life
    grid's periods and Settings' groups, which wear it above their choices;
  - titles and headings in the serif are set alike (400, tracked);
  - a character comes before its pinyin in every panel, reading and line (己 Ji, 丑 Chou),
    as the chart and Today write it;
  - Close on a comparison's bar is an icon, as on every page and window; one framed
    notice; one outline for what is chosen outside a pill;
  - the month's topic opens a page named as the topic is (Chou month), and in icons
    shows its icon and its branch.
- **Settings keeps a place as it is picked**, as Today does: no Save the place.
- **Saved charts offers Add a chart**; Add your own birth shows only while no chart is
  yours. The library writes a chart's couples as a line, as the saved charts' page does.
- **Today's couple** names its day, and each person wears a triangle of their own on the
  scale, never a pull's mark.

### Fixed
- Today: a small day's date no longer splits ("November / 27"); a pillar's name keeps
  its space and never parts ("己亥Ji / Hai"); the relationships' pillars stand in the
  same columns, their cards one width; a canon line shared by relationships in a row is
  said once; an hour with nothing to say no longer shows Mixed's dash.
- The life grid no longer splits a role's name ("Direct / Officer").
- A line of parts (a birth's date · time · place) never begins with a dot.
- The first chart's cards no longer repeat the pinyin their column names, and its
  reading's chevrons sit at the end of its lines.
- The schools' sources give each Chinese quotation its English beside it.

### Tests
- Browser: a new suite, `standard.test.mjs`, holds these rules; the suites that read the
  old order, Save the place, Seasonal context, Close comparison and the hours' dash read
  the new ones. Python: every quoted source carries its translation.
- Version bumped to `0.81.0`; the regression fixture changes only in `engine.version`.

## 0.80.5

### Fixed
- **A motion reversed between two frames keeps its momentum.** The natural flow timed a
  motion's start by the clock and moved it on each frame's time, which is when that frame
  began and can come before. A motion aimed anew in that moment (a comparison's second swap
  in quick succession, say) then sat out a frame where it stood, holding still for a frame
  before it carried on. It now moves from the next frame on; a delayed start (the pillars'
  staggered entrance) still counts its delay from when it was set.

### Tests
- Browser: unchanged. The comparison's rapid second swap found it: the chart held still
  for a frame in about half of its runs.
- Version bumped to `0.80.5`; the regression fixture changes only in `engine.version`.

## 0.80.4

### Fixed
- **A pillar's mark never leaves a word alone on a line.** A pillar near a change is
  marked over its cards ("changed 12 min 24 s ago"). Wherever the mark had to wrap (a
  narrow phone, or a browser that draws its text a little wider), its first word stood
  alone on the first line. A mark now wraps only between its words in twos, so each
  line keeps two words or more. The luck pillar's mark wraps the same way.

### Tests
- Browser: the mark on a 320px screen, where it wraps on every platform.
- Version bumped to `0.80.4`; the regression fixture changes only in `engine.version`.

## 0.80.3

### Fixed
- **The explorer's graph and strip fit their places after the parameter pane opens or
  closes.** The pane moves the column the graph and the pillar strip stand in, and both
  were measured while that column was still on its way: the graph stayed drawn for a
  size it had only passed through (a wider canvas than the one it sits in), and the
  strip's bands for the pillars a relationship joins stood off those pillars. Both are
  now measured as laid out.

### Tests
- Browser: the strip's bands stand over their pillars as the pane opens and closes.
- Version bumped to `0.80.3`; the regression fixture changes only in `engine.version`.

## 0.80.2

### Fixed
- **R on a card reads its line from a closed panel too.** With no topic open, R on a
  card's stem or branch threw an error: the pillar's page opened, but the card's line
  had no mark, its reading was not kept open, and the next pillar's page showed it
  closed. The panel now opens first, and R opens the card's line on its pillar's page,
  as it does over another topic.

### Tests
- Browser: R from a closed panel and over another topic, on a stem and on a branch, with
  motion and without, on both profiles. An uncaught page error is now reported with the
  failure it caused, not hidden behind it.
- Version bumped to `0.80.2`; the regression fixture changes only in `engine.version`.

## 0.80.1

### Fixed
- **A chart's Pair with… choices close once it can pair no more.** With a chart's
  choices open, pairing it in another tab up to its plan's limit left the choices
  open here, offering pairings the plan no longer allows. When the page reads the
  settings again, the choices now close and the focus goes to the chart.

### Docs
- Standard-Settings and tests/browser/README (the saved charts' page).

## 0.80.0

The saved charts, one list like every other.

### Changed
- **The saved charts' page is one list.** It had three parts (your chart, the couples,
  the charts), with drop-down lists to choose a chart to mark or two charts to pair,
  where every other list of charts is a list you press. It is now one list, as the
  library's, your chart first, with **Add your own birth** above it. Under each chart
  are its couples, each on a line of its own with End the couple, then its buttons:
  Mark as yours (or Unmark), Pair with…, Rename, Correct the birth and Remove. Pair
  with… opens, under the chart, the charts it can pair with and A new birth; Cancel
  closes them.

### Docs
- Standard-Settings (the saved charts' page).

## 0.79.1

### Fixed
- **Signed up on a phone, the chart is in sight.** eightchord.com's free account link
  names the Day Master's page, and on a screen narrower than 1200px a topic opens as a
  sheet over the foot of the page: right after signing up, the reading covered half the
  chart that had just been signed up for. Where a topic opens as a sheet, the chart now
  opens whole, and the Day Master's line opens its page with a press. A wide screen
  keeps the page beside the chart.

## 0.79.0

The same kind of thing alike everywhere: the last of five changes from the 2026-11-27
review of the app's repeated use.

### Changed
- **A comparison's bar is a chart's.** Its bar put Swap sides, Copy link and Close in a
  row of their own, where the chart puts Copy link under Actions; on a phone it took
  three lines. Its Actions menu now holds Swap sides and Copy link, as the chart's holds
  its actions, and Account and Close follow it, as on every page: two lines on a phone.
  Its second chart is chosen from the saved charts' list since 0.77.0.
- **The save window is every window.** It had a bold sans title, no Close and two equal
  buttons, where every other window has its title in a serif, with Close beside it. It
  now has the same bar, and Save is its one action; Close saves nothing.
- **An error said about a page leaves with it.** A toast stayed its time over the next
  page, where it read as that page's. An error now leaves, in its exit, when another
  page opens; a confirmation still stays its time, as one said just before a page
  opens does.

### Docs
- Standard-Compare, Standard-Toolbar, Standard-Settings (the save window), Natural-Flow.

## 0.78.0

Settings apart from your people, and one way to each place: the fourth of five changes
from the 2026-11-27 review of the app's repeated use.

### Changed
- **The saved charts have a page of their own.** Settings was one page of everything the
  account keeps: about 3,400px on a phone, the people a visit is about (your chart, the
  couples, the saved charts) among choices made once (where you are, the schools, the
  toolbar). They are now two pages of one view: **Saved charts** at `#charts` and
  **Settings** at `#settings`, each titled by its name. Saved charts opens from the
  account's window and from the library, whose Settings is now **Manage saved charts**;
  a birth added or corrected goes back to it. The day's notice for a chart in no couple
  points at it.
- **The account has its own button at the end of every bar.** The chart's and the day's
  Actions held the page's actions with the app's places, Settings and Account. Actions
  now holds the page's actions alone, and **Account** stands after it, as tall as
  Actions (its icon on a phone); its window holds Saved charts and Settings, as at the
  top of the start page and in their own bar. Settings is also among the commands.

### Docs
- Standard-Settings (two pages), Standard-Toolbar, Standard-Today, Account.

## 0.77.0

Your people in one list: the third of five changes from the 2026-11-27 review of the
app's repeated use.

### Added
- **The day's library.** The day had no way to another person's day: whose day it showed
  followed the chart that had been on screen, so another's was Day, Chart, the library,
  Open, Day. The day's heading now has the library's button, as the chart's has: it
  names the chart, and a chart chosen there opens its day, on the date shown. The
  chart's saved name moves from the line under the date to the button, as on the
  chart's page; copied as text, the day still names it.

### Changed
- **A comparison's second chart is chosen from the same list.** "Or a saved chart" was a
  drop-down of names and births, beside the library's list of cards. The saved charts
  are now listed over the form as the start page and the library list them (name,
  marks, birth and pillars), and one chosen opens the pair.

### Docs
- Standard-Today (the bar), Standard-Compare, Standard-Settings (the library).

## 0.76.0

Keeping your own chart: the second of five changes from the 2026-11-27 review of the
app's repeated use.

### Changed
- **Save asks for the gender.** A chart without a gender (as eightchord.com's links
  give it) could not be saved: the library said so in a toast. The save window now asks
  for it (Female or Male, none chosen for you), and the chart saved and the chart on
  screen both take it: its link names it, and its luck pillars are drawn.

### Added
- **My own chart**, in the save window, saves the chart as yours, so each visit opens its
  day; once chosen it says so, and which chart it takes the place of.
- **Signing up from a first chart keeps it as yours.** The whole chart a visitor signed
  up for was shown, and then forgotten: unsaved, without a gender, not marked. The save
  window now opens over it with My own chart chosen and the gender asked for; an account
  with a chart of its own is offered nothing.

### Docs
- Standard-Settings: the save window's gender and My own chart. Standard-First-Chart: the
  whole chart offered as yours after signing up.

## 0.75.0

Coming back: the first of five changes from the 2026-11-27 review of the app as it is
used again and again.

### Changed
- **The bare address opens your chart's day.** Signed in, each visit opened your chart,
  which never changes, while what changes from one visit to the next is its day. Each
  visit now opens your chart's day, today where you are, replacing the address.

### Added
- **The start page begins with your saved charts.** Signed in without a chart marked as
  yours, coming back opened the empty form a first visitor sees, and only Settings could
  mark a chart as yours. The start page now lists the saved charts as the library does,
  each opening its chart, with **Mark as yours** under each: marked, its day opens, as
  each visit then does. The form follows under **New chart**. New chart, from a chart,
  still opens the form alone.

### Docs
- Standard-Settings: Coming back (was Signing in to your chart). Standard-Today: the bare
  address opens your chart's day.

## 0.74.0

The first chart: what a birth settles without its time, or without an account, from
`POST /api/first_chart`.

### Added
- **Time unknown.** A choice under the time field (a pill that stays pressed) sets the
  field aside and opens what the date and the place settle, at the chart's address with
  `time=unknown`:
  - the day, month and year pillars in the day's cards, and the hour left open;
  - each pillar that changes during the day, with both its sides, when (on the place's
    clock, with its UTC offset) and the one the cards show;
  - the Day Master and its core passage, in full; when the day changes, the other side's
    Day Master is named too.
  The day, a comparison and a save need the time: their links say so and keep the birth
  in the form, and their forms do not offer the choice.
- **A visitor's first chart.** Without an account, a birth or a chart's link opened only
  the sign-up dialog. It now opens all four pillars and the Day Master, with the offer of
  the whole chart ("Create my free account"). Signed up, the address opens the whole
  chart in the account's language; closed, the dialog leaves the first chart as it was.
  No whole chart is asked for without an account. A visitor's link without the time
  opens the first chart of its date and place, and its offer says the whole chart needs
  the time too: eightchord.com will link a visitor who gave no time so
  (mikkokotila/eightchord-com#47).

- **`POST /api/first_chart` takes the Zi-hour convention**,
  `{"conventions": {"zi_convention": "whole_zi_23"}}`, so a link that names the whole Zi
  hour shows the day the whole chart shows (in Chengdu on 4 February 1988 at 00:30,
  己丑, not 戊子); without a time, the day's change comes an hour earlier. Any other
  convention is refused.

### Changed
- Going back to a chart's address after signing out shows its first chart, whose offer
  asks for the sign-in, where it asked for the sign-in at once.
- Made again from the form (Edit, then Create chart), a first chart keeps its link's
  Zi-hour convention, with its time or without it, and its pass of an hour the clocks
  repeat: the form held neither, so a `whole_zi_23` link came back as `split_midnight`,
  and a repeated hour lost its pass, which the API refuses.
- A chart made from the form opens at its top. On a phone the form runs past the screen,
  and the chart opened as far down as the form had been scrolled.

### Docs
- The first chart (new), Links (`time=unknown`), Account, the browser tests' README.

### Tests
- Browser: a new suite (`first.test.mjs`) checks every pillar, change and Day Master
  against the API, the link's Zi-hour convention, the visitor's sign-up to the whole
  chart, the links and forms that need the time, and a chart from a scrolled form
  opening at its top. The account suites go through the first chart's offer. Python:
  the convention on the endpoint, with and without a time, and its refusals.
- Version bumped to `0.74.0`; the regression fixture changes only in `engine.version`.

## 0.73.0

Links keep what they get right, and a comparison can take a saved chart.

### Changed
- **A bad link keeps its good parts.** One wrong part (`display=glyphs`, say) emptied the
  form. Each part is now read on its own: the form keeps the date, the time, the whole
  place and the gender the link gives right, and with the whole moment its Zi-hour
  convention, beside the error that names the wrong part, in the reader's language. A part it gets wrong
  leaves its field empty. A refused day link keeps the chart's birth too.
- **A day link without its day opens today** where you are, as Chart · Day does, and its
  address then names the day. It was refused.

### Added
- **Compare with a saved chart.** Compare asked for the second birth to be typed again.
  Under the note, "Or a saved chart" lists the account's saved charts by name and birth,
  the first chart left out, and its Compare opens the pair.

### Docs
- Links, Today (the address), Compare.

### Tests
- Browser: each refused link's kept fields, and the chart its kept birth opens; the day
  link without a day; a refused day link's form; choosing a saved chart to compare with,
  and no list without one.
- Version bumped to `0.73.0`; the regression fixture changes only in `engine.version`.

## 0.72.0

The chart on a phone: more of it on the first screen.

### Changed
- **A compact bar on phones.** At 390px the chart's controls took about 650px, so the
  first screen showed only the tops of two cards. Up to 640px wide the bar is two lines:
  the page and Actions; then the display and the luck pillar's switches as their icons
  (their names are their tips' and a screen reader's) with the language, which takes a
  line of its own below 390px until it goes. In icons the bar is three lines, not four.
  A comparison's frames keep their full-width display switch.
- **The topics in one row on phones**, under the Day Master's line, scrolled sideways; a
  topic that takes the focus comes into sight. At 390px the first card now starts at
  541px, not 655px.
- **The luck pillar follows the chart on phones**, as it stands right of the Year on a
  wider screen; it stood above the two-by-two chart.

### Docs
- Toolbar, Luck pillars.

### Tests
- Browser: the phone bar's two lines and its icons, the topics' row (one line, within
  the page, scrolled, a focused topic in sight, the page no wider than the screen), the
  luck pillar after the chart.
- Version bumped to `0.72.0`; the regression fixture changes only in `engine.version`.

## 0.71.1

### Fixed
- **0.71.0 never went live.** Its footers wrote hello@eightchord.com into the page.
  Cloudflare's email obfuscation rewrote the page and added a script of its own
  (`/cdn-cgi/.../email-decode.min.js`). s0's release check then found an asset the
  release does not have, and kept 0.70.0 on both tries. The footers now link the
  website's Method, Terms and Privacy Policy, as the website's own footer does. The
  Terms and the Privacy Policy give the address to write to. A test checks that no
  address is written into the page.

### Tests
- Python: no email address in the start page or the 404 page. Browser: the links on the
  start page and in Settings.
- Version bumped to `0.71.1`; the regression fixture changes only in `engine.version`.

## 0.71.0

The app takes the name and the pages of eightchord.com, the website in front of it.

### Changed
- **The app is Eightchord**, as the website, its Privacy Policy and its Terms call it:
  the tab and the start page, the chart's, day's, comparison's and Settings' titles,
  the explorer, the account's emails ("an Eightchord account") and its export file,
  `eightchord-account.json`. The repository and the engine keep the name Eight
  Characters.

### Added
- **The website's pages beside the app.** The start page and Settings end with the
  website's Method, Terms and Privacy Policy, which cover my.eightchord.com too, and the
  address to write to, hello@eightchord.com; the account window links the Terms and the
  Privacy Policy before a code is asked for.
- **A page for an address the app does not have.** A browser got FastAPI's JSON; it gets
  the website's own words for its 404 in the start page's header, and the way home. The
  API, code asking for files and every other refusal answer as before.
- **Link previews.** A shared link previews the app as the website previews itself:
  `og:type`, `og:site_name` and `og:title` name Eightchord, and `og:url` gives the app's
  address from `EC_APP_ORIGIN`. The browser's bar takes the page tone by day and by
  night.
- **More of the chart on paper.** The relationships the arcs draw are named under the
  pillars, as their list names them; a saved chart's name prints as text, and a chart not
  saved says nothing of it.

### Docs
- Account (the website's pages; the export file), Copy and Print.

### Tests
- Python: the 404 page against the API's answers, the previews' address, the bar's tones
  against the `--bg` tokens, the website's links. Browser: the links on the start page,
  in the account window and in Settings; the relationships and the saved name on paper.
- Version bumped to `0.71.0`; the regression fixture changes only in `engine.version`.

## 0.70.0

The coherence part of the 2026-11-27 review (Evolution aside): one set of actions, one
meaning for Edit, the chart's own name on its day, and one word for each thing.

### Changed
- **Settings and the account from every view.** The chart's and the day's Actions share
  their first and last parts: Copy link, Copy as text and Print; then Settings and
  Account (the chart keeps Edit, New chart and Compare between). Settings' bar opens the
  account too. The account had opened only from the start page or the commands.
- **Edit corrects a saved chart.** On a saved chart, Edit opens its correction
  (`#save?as=correct&chart=<id>&back=chart`), as Settings' Correct the birth does, and
  the corrected chart comes back on screen; Cancel brings it back as it was. Edit on a
  chart not saved goes back to the form, as before.
- **Today goes by the chart's name.** The bar, the couple's sides and the chart's own
  section name a saved chart ("Aino · …", "In the chart: Aino"); "In your chart" and "the
  day pulls you apart" are said only when the chart on screen or its partner is yours,
  otherwise "In this chart" and "the day pulls the couple apart".
- **A chart without a gender is asked for one on its day**, as a missing place is, and
  the day opens once one is chosen (the chart's link takes it). The start page's hint
  says the day needs it too.
- **The page switch says Day** (Päivä): the page shows any day; its Today step stays.
  In the words toolbar that step says Today beside its icon. Where you are reads
  "where you are: Helsinki".
- **Saved charts read hour to year**, as the chart and every name of its pillars do (the
  library's and Settings' strips read year to hour).
- **Health in one measure.** `POST /api/today` gives each element's share of what the day
  brings (`today_share`); the page sets it beside the chart's share, both written as the
  language writes a percentage (65.8%, 65,8 %).
- **A Finnish day's heading names the day**, capitalised ("Sunnuntai 11. lokakuuta
  2026"), as its cards do, not the essive.
- **One word for each thing.** Tooltips say relationships, hidden stems, the Day Master
  and the Ten Gods as the page does; the plan says Basic in Finnish as the billing tiers
  do; the sandbox's billing lines say what to do; English errors read "Could not …";
  "favourability". Finnish: the Companion role group is Vertaiset, so that Kumppani is
  only the partner (to be confirmed).
- **Han characters in one Ming serif.** Beyond the 22 stems and branches, the canon's and
  the sources' characters take the device's own Ming serif after Noto Serif TC.

### Docs
- Account, Links, Settings, Today (the page and the API) and the toolbar; Account's export
  file is `eight-chord-account.json`.

### Tests
- Browser: the shared menus and tab stops, Settings' account, Edit's correction, Today's
  names, its gender question, Day, Health's shares and the Finnish heading; the strips'
  order; the changed words. Python: `today_share` beside `chart_share`.
- Version bumped to `0.70.0`; the regression fixture changes only in `engine.version`.

## 0.69.2

### Fixed
- **A chart asks for an account to be made after Sign in.** Review of #143: once the
  start page's Sign in turned the account window to signing in, a chart asked for next
  opened there too, not on "Create a free account". A chart's request now opens on its
  own side: making an account, until the page has known one (signed out, or its session
  ended), then signing in. A window already open is left as it is.

### Tests
- Browser: Sign in, closed, then a chart: "Create a free account".
- Version bumped to `0.69.2`; the regression fixture changes only in `engine.version`.

## 0.69.1

Defects found by the 2026-11-27 review of the whole app (Evolution aside).

### Fixed
- **Today names its schools.** The day's page and its copied text gave the API's school
  ids ("Water rules the season (eighteen)", "Schools: support, eighteen, phases"); they
  now give the names Settings gives (`GET /api/schools`), in the day's language. An id
  the catalogue lacks fails loudly.
- **Copy as text pairs every character.** The chart's first line was bare characters,
  year to hour; each pillar now goes in the chart's order with its name and its
  characters' pinyin ("Hour 甲辰 Jia Chen · Day …"). Today's copied run gives each
  day's pinyin too.
- **Sign in signs in.** The start page's Sign in opened "Create a free account"; it now
  opens signing in, with creating an account a press away. A chart that needs an account
  still asks for one to be made.
- **A saved birth's gender is a real choice.** The form for a birth added from Settings
  ("Gender (needed)") left "Not given" offered and chosen; it now leaves it out and
  chooses none. The plain form offers it again.
- **Today reads the canon in the chart's lines.** The day's readings were browser
  disclosures with whole canon sentences set as capitals labels and the stem keyed by the
  canon's persona. They now use the decade page's lines (`EC_READINGS.reader`, shared):
  keys in the app's words, the first sentence beside the key, the chevron, each
  relationship's entry and what its kind is. Each pillar's lines open apart.

### Tests
- Browser: Today's school names in English and Finnish, its copied schools, its reading
  lines and keys; the copied chart's labelled pillars in both languages and the Zi hour;
  Sign in opening signing in; the gender-needed form without "Not given".
- Version bumped to `0.69.1`; the regression fixture changes only in `engine.version`.

## 0.69.0

### Added
- Add authenticated private sandbox Plan controls for verified status, the six existing test offers and cancellation on the product origin. Bind billing replies to their account and discard stale responses.
- Keep Plan controls unavailable when billing is disabled; make the limited sandbox fulfillment scope explicit.

## 0.68.0

### Changed
- Append the exact reader-reviewed billing migration as schema 5, retaining legacy
  personal data, authentication rows and backup sequence continuity. New and
  restored databases contain a closed financial runtime gate.
- Preserve the refusal of business writes and account service for bound financial
  records until the writer service owns their context; unbound disabled accounts
  retain their existing allowances.
- Add strict sandbox authority configuration, captured-card funding verification,
  raw delivery signatures, durable jobs and fenced financial transactions.


## 0.67.1

### Changed
- Read strict account billing schema 2 so deletion decisions survive an unknown
  Customer-create outcome. The pending native target and marker are null together
  until resolved; completed no-Customer tombstones can be preserved.
- Retain schema-2 held/deleting financial owners when a personal restore lacks the
  user. Active owners require their user; deleted owners forbid one.
- Keep schema-1 deletion semantics and bytes unchanged, Scope/Event versions at 1,
  the shared future SQL layout at 5 and normal databases at schema 4.


## 0.67.0

### Changed
- Recovery readers validate the reviewed future billing schema and separately encrypted
  authority without migrating normal databases beyond schema 4 (#135).
- Manifest 2 preserves financial ownership, delivery jobs, deletion tombstones and
  backup sequence bounds. Restore publishes a held recovery epoch atomically.
- Older running readers fence business mutations after a schema change; schema-5
  account service refuses startup rather than selecting legacy allowances.
- Legacy record/plan and manifest-1 behavior is preserved. No checkout, native write
  or paid grant is introduced.

### Tests
- Exact future layout, old-handle fences, strict canonical types/ownership, private
  encrypted round trips, pruned high-water, tombstone-only squash/recovery, failed
  reconstruction and mixed-record interruption.

## 0.66.0

### Changed
- The account store enforces `PlanLimits.charts_per_account` in the same transaction
  that adds a chart. Positive finite allowances and explicit unlimited are supported;
  every settings response reports the same policy as `chart_limit` (#132).
- Retained libraries stay readable, editable, exportable and recoverable after a
  lower allowance. A refused addition changes no data or backup log. Current defaults
  remain 50 on all legacy plans; no sold tier or paid access is enabled.

### Tests
- Actual store/API additions with 1/5/25/unlimited allowances; concurrent attempts at
  the final place; refused browser allowance overrides; above-50 writes followed by
  downgrade, edits, export and real encrypted backup/restore.

## 0.65.0

### Changed
- Account readers preserve saved chart libraries above the current write allowance
  through reading, export, encrypted backup and restore. Existing charts remain
  editable; additions still stop at 50. This prepares safe plan downgrades (#128).
- Settings and library controls understand a future unlimited chart allowance
  (`null`), while rejecting malformed limits. No paid allowance or checkout opens.
- Deploy these readers before any writer exceeds 50 charts; after that, rolling
  back before 0.65.0 requires an earlier backup (see Developer/Accounts).

### Tests
- Retained 51-chart records, references, edits, exports and encrypted recovery;
  unlimited and malformed browser allowances, alongside existing finite-limit tests.

## 0.64.0

### Added
- `python -m eight_characters.accounts billing-preflight` independently verifies the
  configured sandbox Stripe account and all six approved USD recurring prices before
  purchases are implemented (#130). It uses GET only, pins the API version and emits
  nonsecret catalogue facts. Wrong account, live mode, missing configuration, price
  mismatches and provider failures stop verification explicitly.
- Billing remains disabled without configuration. A verified catalogue grants no
  checkout, payment, paid access or calculated-tax readiness.

### Tests
- All six native price/product checks, bad/missing catalogue fields, sanitized
  provider failures, refused redirects, configuration isolation and CLI outcomes.

## 0.62.0

The last details of the look-and-feel review: one name, numbers and quotes set as a
typesetter sets them, labels that say what they mean, a day that asks where you are
instead of sending you away, and the toolbar in words or in icons.

### Changed
- **One name**: the app is Eight Chord everywhere: the tab, the start page, the
  explorer, the account's emails and its export file (`eight-chord-account.json`).
- **Typesetting**: Today's negative numbers take the minus sign (−0.79), never a
  hyphen. The canon and the app's own words use typographic quotes and apostrophes
  (“ ” ’); a canon test keeps it so.
- **The years before the first luck pillar** end at the age it starts at, in whole
  years from the first year on and within it in its largest unit that is not zero
  (0–2 mo, 0–6 d, 0–6 h), never 0–0. Their page gives the exact onset as its parts
  that are not zero (8 y 4 mo 4 d), and a span within one year is that year (1988,
  never 1988–1988).
- **Links that open nothing** say which part is missing, not valid, given more than
  once or unknown, each named in words as the page names it ("the birth date is not
  valid"), never as the address spells it ("date").
- **Today without a place** asks "Where are you today?" in the room the day will take,
  with the place search Settings has. A place chosen there is kept for the account and
  the day opens at it. Before, the page said so in one boxed sentence and sent you to
  Settings.
- Settings' place search is now `place-search.js`, shared with Today.
- **The toolbar in two ways** (#123). In words, the default, every switch in the bar
  says what it does (Chart, Today; Characters, Ten Gods, Hidden stems; Natal, With luck),
  the chart's topics say their names with their counts, and the chart's and the day's
  actions gather in one menu, Actions, which takes a menu's keys. Icons, chosen in
  Settings for this browser, is the bar as it was, pixel for pixel. On a phone the
  chart's bar is three lines where it was four.

### Fixed
- A redraw below a resting mouse pointer no longer takes the description from the
  control the keyboard has in focus: until the pointer moves, it is not hover.

### Tests
- New checks for the minus sign, the years before a first decade within the year (in
  the luck ribbon, column, page and life grid, in both languages), every kind of bad
  link in both languages, and Today's question for a place, kept and refused.

## 0.61.0

### Added
- Configure Open-Meteo's customer geocoding endpoint and server-only API key through
  the environment. Reject mismatched credentials or unsupported destinations at
  startup, and never retry customer failures through the public endpoint.
- Preserve public evaluation lookups when customer configuration is absent.
  A commercial licence and its native acceptance remain separate deployment steps.

## 0.60.2

### Fixed
- Keep backup Git garbage collection and maintenance in the foreground of their
  owned operation, including when repository settings request detachment. Preserve
  the stored Git settings and the existing timeout and failure handling.

## 0.60.1

Stage 2's follow-ups, found by the full browser suites and the WebKit pixel diff on main.

### Fixed
- The life grid keeps each phase's years line whole. Under a role on two lines, at
  stage 2's leading, a phase squeezed its years below their line height and clipped
  them (15.4 to 16.2px of a 17.55px line, in both engines).

### Tests
- The contrast audits measure a control's tooltip once it has faded in. A tooltip
  shows half a second after the pointer rests on a control, so the audit could read
  it part of the way in (1.3 to 1.7:1) wherever stage 2 left the pointer over one.
- `life.test.mjs` checks that no phase squeezes its years line.

## 0.60.0

Stage 2 of the look-and-feel review, part two: one card and one label. The stem and
branch cards were three designs, and labels were set four ways; each is now one thing,
set once in `style.css` and drawn the same in every view.

### Changed
- **One card**: the chart's cards, Today's, a saved chart's pillars and the life grid's
  tiles share one palette rule per element, one face (the sheen over the element's
  colour, now under the ink rather than over it), one shape (a stem rounds over its
  branch and meets it at 4px; tiles at 12px, Today's relationships at 8px) and one set
  of words: the character at weight 500 (the tiles' were 400), the pinyin in Manrope
  600 (Today's was 400), and the names in Cormorant 600.
- A branch names its element as a stem does, in the serif name under its animal: the
  chart's branch read "Yang Earth" in small sans before. Today's day cards draw their
  lines at the chart's width and their names as the chart's cards do, a branch's
  animal now over its element; the days are taller for it (472px, 432px on a phone).
  A card too narrow for an animal's capitals (Today's days) sets it in the name's case.
- On a phone, the life grid's head stacks each pillar's tiles as a stem over its
  branch.
- **One label**: Cormorant 500 at the smallest size, in tracked capitals and the
  secondary ink. Today's pillar names were sans capitals, the life grid's sans title
  case, the field labels weight 400; Today's "Days" and "At noon", its relationships'
  places and Settings' list labels were sans. A life-grid column too narrow for
  capitals (a phone's five) keeps the name's case.
- Settings' lists wear their labels above them, as the start page's fields do, with
  their actions level beside them.

### Fixed
- In Safari, Settings' lists and Today's partner choice were drawn as the system's own
  pop-up lists, 21px tall with their own corners, whatever their tokens said. Each
  list now draws its own chevron (`--chevron`, in the secondary ink, by day and at
  night), so it takes the controls' height and corners in every browser.

### Tests
- `components.test.mjs`: every card in the views is the one card at its size, and
  every label is set one way, on a desktop and a phone.
- `today.test.mjs` reads a day card's lines as the chart draws them.

## 0.59.0

Stage 2 of the look-and-feel review, part one: the token set finished. Corner radii,
control heights and line heights now come from tokens, as colour, space, type and
tracking already did, and the stylesheet's guard fails on a raw radius or line height.

### Changed
- **Corners**: six radii (`--radius-1` to `--radius-6`: 2, 4, 8, 12, 16 and 24px), a
  pill and a circle replace fifteen. Fields, buttons, chips and notices share 12px
  (fields were 10px); cards and dialogs 16px (14px); groups of choices and the lanes
  around the luck pillar 24px (20px), the cards' radius plus the lane's inset. Pill
  controls stay pills at a phone's touch height. The luck ribbon's Today keeps its
  steps' corners instead of a pill.
- **Controls**: three heights (`--control-1` to `--control-3`: 28, 36 and 48px) and a
  touch height (44px). Every pill button, choice, topic and list row is 36px (32 or
  40px before); fields and the Create button 48px (the button was 53px); Settings'
  and Today's selects 36px. A group of choices is 46px wherever it stands (54px on a
  phone), and the start page's language switch stands level with the account's
  button. On a phone the gender choices, the start page's language switch and the
  selects grow to the touch height too.
- **Leading**: four line heights (`--leading-1` to `--leading-4`: 1.15, 1.35, 1.5 and
  1.7) replace sixteen; a character alone keeps a line of its own height.

### Tests
- `tokens.test.mjs`: every corner and line height the views draw is on its scale, and
  every control and group of controls stands at its height, on the start page, a
  chart with its luck pillar and a topic open, the life grid, Today, Settings and the
  dialogs, on a desktop and a phone.

## 0.58.0

The finish (#108): the defects the look-and-feel review of 2026-10-17 found on screen,
those #99–#107 brought, and no way into the Evolution explorer from the classic view.

### Changed
- **The Evolution explorer** is reached at its address only: the chart bar's
  Standard/Evolution switch and the command palette's Evolution entry are gone, with
  the words and the icon only they used. `/explorer/` is unchanged.
- **Today's days**: a day is as wide as its card whatever its verdict, so a long one
  wraps (its mark with its first word) instead of widening the day into the next; the
  days recede by their scale while their words keep the smallest size for content
  (`--held`). Today's canon lines are set in Cormorant's italic.

### Fixed
- A number and its unit no longer part across lines (a no-break space joins them);
  the pillar marks and the solar-time line wrap balanced, leaving no word alone.
- A list floating over the page (the place suggestions) is opaque: `--surface-3` is
  white at 80% on the page tone, mixed opaque, by day and at night.
- Radio buttons (Settings' schools) and scrollbars take the page's ink instead of the
  system's blue and grey.
- Italics are drawn in Cormorant's own italic face, now declared, never slanted by
  the browser.
- The place pin follows the theme (`--pin`); it was invisible at night.
- The account dialog's language switch hugs its two options; Delete account stands
  apart, in the error's ink.
- The life grid's role lines wrap whole instead of losing their end.
- Settings' place label and status read from the field's edge, with room for one
  status line; the start page's fields row no longer doubles its status room.
- Saved charts closes from its title bar, as Keys and Account do.
- The Create button keeps its width while it works.
- Settings keeps each label with its list in the pair form (#104).
- Text that sets no size of its own takes the running size, not the browser's 16px
  (Settings' schools, Today's relationships and couple, #99).

### Tests
- `finish.test.mjs`: one test per defect, each failing on 0.57.0, in both profiles.
- The controls, foundations, keyboard, location and settings suites follow the
  switch's removal; engine-truth reads durations with their no-break spaces.
- `test_api_index_route.py`: the stylesheet guard accepts a size held against a scale.

## 0.57.0

Today, part b (#97): the carousel goes past the run of the day drawn, fetching days as
you near either end (POST /api/today/days, #105).

### Changed
- **The days known**: the run of every answer for the reading shown (the one drawn,
  and earlier ones arriving late) and the days fetched beyond them, kept as one span of
  dates. Steps go through them, so a date the clocks skipped is passed over; past them
  a step is a calendar day onto a pending card (its date, "…" for the pillar and the
  pull, "loading" to a screen reader), up to the engine's end.
- **Fetching ahead**: when fewer than four days known lie beyond the day shown and it
  is within three weeks of them, after every move and every arrival, one request a way
  at a time; a day further off is not chased. A failure is said and
  asked again on the next move that way; a 401 goes through the sign-in with the day's
  own; a day fetched that disagrees with one shown is said, and no more are fetched
  that way. Nothing else of a request for days is drawn.
- **The reading**: the days known go when another chart, language, person, partner,
  place or schools is read, when Today is left, the account changes or a day is
  refused; a day drawn that touches none of them (Today, a link) starts them anew.
- **Home and End** go to the strip's ends (the run drawn last), never against their
  way. Days arriving during a drag are laid out once it ends.

### Tests
- `today.test.mjs`: past the run with the day's own answers held; the trigger at four
  and three days, one request a way, both ways apart, a pending card; Apia's skipped
  day both ways, never asked for as the day; the engine's ends; disjoint runs both
  ways; days for a reading left never merged; days before the day's own answer
  (Copy and Print wait); a failure and an answer extending nothing said and asked
  again; a disagreeing day said and the day's own drawn; Home and End past the strip;
  days arriving mid-drag. `recordToday` pauses the day's own answers; `recordDays`
  records the requests for days.

## 0.56.0

Today, part a (#105): the request Today's carousel will use to go past a day's own run
(#97). The page does not use it yet.

### Added
- **`POST /api/today/days`**: the days of the 21 dates after a date, or before it, each
  as a day's run has it (without `offset`), for the chart read at a place by the
  schools chosen. `through` is the last date read and `end` says the engine's first or
  last date is reached; a date the place's clocks skipped is left out inside the
  dates covered, so a missing date is never one not read.

### Changed
- The run is built from the same day card, so a day read either way is the same day.

### Tests
- `test_api_today.py`: each day the run's own, for both charts and two sets of schools;
  three weeks either way; Apia's skipped day covered and left out; the engine's first
  and last dates, and the empty answer at the end itself; every refusal; an account
  needed, and the answer kept private. `test_accounts_app.py` lists the route among
  those that need an account.

## 0.55.0

Couples, step 2b (#96): Settings' Pair joins any two charts that can take another
couple, so a chart can be in any number of couples from the page too.

### Changed
- **Pair** offers each chart that can take another couple and is not yet paired with
  every chart it could be, starting at yours; its second list follows the first,
  never offering the chart itself or one of its partners. With no pair left to form,
  the page says so. A pair formed already is refused before the API is asked.
- **Add the partner as a new birth** is offered for any chart that can take another
  couple, even one paired with every other.
- **Under a plan's cap** (none caps couples for now), a chart at it is in neither list,
  and the page says why. A settings answer without a valid `couples_per_chart` is
  refused, never drawn.
- **Marking your chart** says when a partner kept from before charts did not pair with
  it, because it is at its plan's cap, and that the partner waits no longer. What a
  change did is read from the settings it was made from, not those drawn when it was
  asked for, so a mark made while another change is on its way says what it did.

### Tests
- `settings.test.mjs`: the second list following the first, focus kept; pairing a
  chart in a couple; no pair left; a new birth as the partner of a chart paired with
  every other; a capped answer's lists and note; the waiting partner past the cap, and
  two marks in turn on an unrestricted plan; ten
  partners named as three and seven more, inside the page; a pair formed already
  refused without asking; a missing or malformed cap refused. `tests/browser/README.md`
  describes the Settings suite.

## 0.54.0

Couples, step 2a (#102): the store and the API pair a chart that is in a couple
already, within the account's plan. Settings' Pair follows (#96); until then the page
pairs charts in no couple, as before.

### Added
- **Plans** (`accounts/plans.py`): what each plan lets an account keep. No plan caps
  couples for now; `couples_per_chart` in every settings answer says the cap (`null`).

### Changed
- **A chart pairs with any number of charts.** The same two charts are refused as a
  couple already; a chart at its plan's cap is refused by name. A cap is never checked
  when settings are read, so an account moved to a smaller plan keeps every couple.
- **The waiting partner** pairs with the chart marked as yours unless that chart is at
  its cap; it waits no longer either way. `mine` with `couple_with` may pair twice.

### Tests
- `test_accounts_settings.py`: the plans table; four couples for a chart, one ended
  alone, the chart removed; the same pair twice; caps of 1 and 2 by name, in both
  orders, after unknown charts and duplicates, changing nothing; an account over its
  new cap; the waiting partner on both plans and with `mine` and `couple_with`;
  `couples_per_chart` in every settings answer; the export and deletion with every
  couple.
- `chart-helpers.mjs`: a page's routes stop before it closes, so a request still on its
  way when a test ends no longer fails the file as an unhandled rejection.

## 0.53.1

### Fixed
- **The date on the clock is read from its parts** (#100). Today's date where you are
  (Chart · Today, the bar's Today and N, today's mark) came from
  `Intl.DateTimeFormat('en-CA')`'s written pattern, which some runtimes write as
  `10/11/2026`, so Today could not open there. One helper now builds `YYYY-MM-DD`
  from the date's named parts, and throws if a part is missing.

### Tests
- `today.test.mjs`: with `en-CA` writing dates as `M/D/YYYY`, Chart · Today opens on
  today's date, the day knows it is today, and Today goes back to it.

## 0.53.0

Couples, step 1 (#98): everything that reads couples now reads a chart in any number of
them. Pairing a chart that is in a couple already waits for #96, which can then roll
back to this release safely.

### Changed
- **The record reads a chart in several couples**, as do the export, the backup and
  its restore. The store still pairs a chart in one couple at most.
- **Settings and the library name every partner of a chart**, in the order paired,
  an unnamed one by its birth date (in parentheses, so its comma never reads as the
  list's), and past three say how many more. Removing a chart
  names each couple it ends. A settings answer naming one chart twice in a couple, or
  the same pair twice, is refused, never drawn.
- **Today has a partner in view.** The address names it (`partner`, a saved chart's
  id in your account); without one, the first couple's partner is written in. With
  chooses among several. A chart named that is not one of this chart's partners in
  your account is never swapped for another: this chart's own day is read without a
  couple and the page says why. A late answer for another partner is never drawn.
  Another account taken drops the partner written in for the one before.

### Tests
- `test_accounts_settings.py`: several couples per chart in the record, in a stored row,
  in the export, and through an encrypted backup and its restore; a second couple is
  still refused.
- `settings.test.mjs`: every partner named, past three as so many more, an unnamed one
  told apart; removal naming each couple; a malformed couples answer refused.
  `today.test.mjs`: With and the address, a late answer for another partner never drawn,
  a chart that is not a partner never swapped, on this chart's own day and the
  partner's; a partner that no longer charts shown but never chosen; the partner kept
  through a choice, the commands, steps, the language, reload and history, and left out
  of the chart's own link; a malformed or repeated `partner` refused by name; With
  emptied by a sign-out and by another account taken, and the partner written in for
  the account before dropped; the partner's side of a chart in no couple, with no
  partner named, asks for nothing.
- `today.test.mjs`: the palette's close is waited for, since dialogs fade out (0.52.0);
  checked at once, it failed on main in engines that keep a closing dialog drawn.

## 0.52.0

### Changed

- Apply the selected Tactile version of natural flow across the application: one
  shared spring, continuous reversals, coordinated spatial changes, native dialog
  motion, coherent information updates and complete reduced-motion support.
- Day-topic changes use the current Today answer; card, disclosure and day movement
  preserve their displayed state through interruptions. Toast text remains during exit.
- Document the motion contract in `docs/Natural-Flow.md` and add browser regressions
  for reversals, responsive disclosures, panel continuity and reduced motion.

## 0.51.1

### Fixed
- Location confirmation reserves its wrapped text's space before selection, keeping
  the landing page's input row still when a place is selected or cleared.
- Location details use the same quiet grey in the landing page, Settings and every
  place search, in light and dark themes. Errors keep their distinct colour.

## 0.51.0

The new Today (#80): the day in the chart's own cards and colours (#77, slice 3).

### Added
- **The days**: the chosen day in the middle as the chart's cards (each character in
  its own element's colours, with its pinyin, its trigram or hexagram and its name),
  two days of the run on either side, smaller, one on a phone. Left and Right step
  while they have focus, Home and End go to the run's ends, a press picks a neighbour,
  and a swipe or drag steps by the days it went, asking once when let go; let go within
  40px of its start it moves nothing, and another pointer pressed with it (a touch
  during a mouse's drag too) cancels it, its tap included. A press that went more than
  10px opens nothing, whether or not it could drag. The days move at
  once only through the run drawn for the chart, language and person shown. Reduced
  motion moves nothing.
- **The pull as a scale**, from −3.5 to +3.5 for every day and layer, its ends named in
  words by the chart's useful and unfavourable elements, with the five gods.
- **The couple**: both pulls of the day on one neutral scale, and whether the day pulls
  them apart.
- **In your chart** draws the pillars each relationship joins, the chart's own among
  them, three where there are three.
- **The hours as a dial**, in true solar order and their elements' colours, with each
  call's mark and the hour now on today, beside the table, which names the hour now
  too. The hour now, today's dot in the run and the bar's Today follow the clock.
- **The API**: Today's answer gives `natal`, the chart's own four pillars (the
  partner's with `chart: partner`), and `lines` on every stem and branch, as Standard
  mode's card draws them. Both are additive; `today_v1` keeps its meaning.

### Changed
- **The run** is a strip of 22 bars around a zero line; each day's text stays in its
  button, for the reader and for print.
- **The four pillars** are drawn as small cards, at noon where you are.
- **Every step goes through the run's own days**, `[` and `]` included, so a date the
  place's clocks skipped is passed over; past the run's end, a step counts the run's
  days to that end, then calendar days.
- **Copy as text** gives the five gods after the pull line and, in a couple, the other
  side's pull. **Print** gives the chosen day alone, the hours' table without the
  dial, and while a day is on its way says so rather than the day before. An answer
  the page cannot draw is neither copied nor printed.

### Fixed
- An answer with a pull past the scale, or a pillar without its lines, is refused as
  malformed instead of drawn.

### Tests
- `today.test.mjs`: the days (press, keys, a held key, drag, cancel, a drag brought
  back, a touch during a mouse's drag, a press moved up and down or off the days and
  back, a lost capture, a
  drag whose run is discarded or whose day a key changes under way, a
  mouse let go off the days, reduced motion, Apia's skipped day, a drag past the run's
  end, a drag while the day shown is past the run drawn, another person's day on its
  way), the scale, In your chart's
  pillars, the dial and the table's hour now, the clock moving on, the couple, the
  five gods in Copy as text, print while a day is on its way, an answer that cannot be
  drawn.
- `test_api_today.py`: `natal` and `lines`. `test_schools.py`: no pull passes the
  scale's ends.

## 0.50.1

What the reviews of #79 found in the pages of 0.50.0.

### Fixed
- **Another account, signed in to in another tab, leaves nothing of the one before.**
  Settings, the library, the chart's name and Today were drawn from what was read for
  the account before, and a read answered late for it was still taken. Now the library
  and the save dialog close, a birth being added or corrected is let go, Settings,
  Today, the chart's name and a landing on your chart are read again for the account
  taken, and a late answer for the one before is not taken.
- **Rename starts from the name, quotes and all.** A name with a quote was cut short in
  the rename field, and saving it cut the name.
- **A change pressed again while it is on its way is asked for once**: Save the chart on
  screen, Pair, End the couple, Remove, and marking or unmarking your chart. A second
  press asked the API again, and a second Save, Pair or Remove was refused, and said so.
- **A full library says so before anything is asked**, in the page's language: the
  library's Save and Settings' Add a new birth. The settings answer `chart_limit`.
- **Remove says what else ends**: the chart's being yours, its couple (naming the other
  chart), or its wait to pair with your chart.
- **Marking your chart says the couple it forms** with a partner kept from before
  charts, by name, and so does saving a new birth as yours.
- **The birth form says a birth is saved already**, by the chart's name and in the
  page's language, instead of the API's English refusal.
- **Edit, then Create chart, makes the same chart.** The form dropped the chart's
  Zi-hour convention, which can change the day pillar, and the pass of a repeated hour,
  which the API then refused. The convention is kept whatever is edited, and the pass
  while the day, time and zone are unchanged; New chart starts with neither. A
  correction keeps its pass only in the same zone too.

### Tests
- `settings.test.mjs`: a name with quotes renamed; Pair and Save pressed twice; a full
  library; what Remove says; a birth saved already; the couple a marking forms; Edit
  keeping the convention and the pass; another account taken with a read held on its
  way, with Settings open, and while a birth is corrected.
- `today.test.mjs`: another account taken while the day is read.
- `test_accounts_settings.py`: the settings answer `chart_limit`.

## 0.50.0

Saved charts, my chart and couples, kept in the account, and the pages that use them
(#77: #78, the API, and #79, the pages).

### Added
- **Saved charts, in the account** (`docs/Developer/Accounts.md`): `charts`, `my_chart`
  and `couples` in the account's settings record, which the backup encrypts. A saved
  chart is a birth under an id, with an optional name; a birth is saved once, and an
  account keeps at most 50. A chart is in one couple at most.
- **The routes**: `POST /api/account/charts` (201, with `saved`, the new id; `mine` and
  `couple_with` mark or pair it in the same write), `PUT /api/account/charts/{id}`,
  `PUT /api/account/charts/{id}/name`, `DELETE /api/account/charts/{id}`, `PUT` and
  `DELETE /api/account/my-chart`, `POST /api/account/couples` (201) and
  `DELETE /api/account/couples/{id}`.
- **The library**, from a chart's heading (`docs/Standard-Settings.md`): the saved
  charts with their pillars in their elements' colours, your chart marked, each chart's
  partner named; choosing one opens it, and **Save the chart on screen** saves it. The
  heading names the chart on screen if it is saved.
- **Settings: your chart, couples and saved charts**: mark your chart, pair two charts,
  add a new birth as yours or as a partner (saved and paired at once), end a couple,
  and rename, correct or remove a saved chart. A new or corrected birth is entered in
  the birth form, at `#save?…`.
- **Signing in to your chart**: signed in, the site's bare address opens your chart.

### Changed
- **Today reads the couple of the chart on screen**: its partner's day and Marriage come
  with a saved chart in a couple, read from that chart's side, and the partner's chart
  reads the same couple from the other. A chart that is not saved, or not in a couple,
  has no partner side.
- **The record is schema 3.** Settings kept with a partner read it as a saved chart,
  under an id derived from its birth, waiting to pair with the first chart you mark as
  yours; nothing is rewritten until the account's next change, and schema 1 and 2
  backups still restore. Rolling back after that needs a restore from the backup.
- **Library refusals answer 400**, and ids that are not 32 lowercase hex digits too;
  every `/api/account` answer says `Cache-Control: no-store`.
- **What is kept** (`docs/Account.md`, the account dialog): the charts you save, your
  own included, with their couples; save someone else's chart only with their consent.

### Removed
- **Save as partner**, and `PUT` and `DELETE /api/account/partner`. A tab opened before
  the update shows Settings' and Today's answer error until reloaded.

## 0.49.1

### Fixed
- **A touch hold is its finger's alone.** Holding a control opens its help after half
  a second unless that finger moves, lifts or is cancelled first; another pointer's
  events no longer end the hold. After a scroll, WebKit moves its mouse pointer back to
  where the last tap was, and that move cancelled the hold: on phones, holding a luck
  arrow just after tapping the other one opened no help.

### Changed
- **The Finnish names are confirmed**: the schools' names and summaries, and Today's
  and Settings' labels. `GET /api/schools` answers `finnish_provisional: false`, and
  Settings no longer says the Finnish is provisional.

### Tests
- `controls.test.mjs`: a control held while another pointer moves, lifts and cancels far
  away opens its help, and the finger's own move still closes it.

## 0.49.0

Today and Settings, the pages: the day of the chart on screen, and what the account
keeps for it, drawn from the API of 0.48.0 (#67).

### Added
- **Today**, Chart · Today in a chart's bar (`docs/Standard-Today.md`): the day of the
  chart on screen at `#today?<the chart's link parts>&day=…`, with whose day and the
  open topic. The pull line, the run of 22 days, the day's four pillars with their Ten
  Gods and pulls, the relationships with the chart, the hours on the clock with their
  calls, and Marriage, Work, Health and the day's page, with each pull's parts and the
  canon's readings in English. Steps, Today and the partner's day replace the address;
  topics add to it. Bands and calls are marked by shape and by word. Keys `[` `]` N and
  its own commands. Copy as text and print.
- **Settings** at `#settings` (`docs/Standard-Settings.md`), from the account menu, Today
  and the commands: your partner's chart (open or remove), where you are (a place search
  of its own) and the three schools from `GET /api/schools`.
- **Save as partner**, in a chart's bar: keeps the chart on screen as your partner's,
  with an optional name, saying what it replaces.
- **API:** a settings change carries the `updated_at` it was made from; one made from
  settings changed since is refused with `412`, and writes nothing.
- Icons from Lucide 1.53.0: settings, sun and user-plus.

### Changed
- The privacy notice says what Settings keep: a partner's chart if you save one, where
  you are and the schools.
- Chart links name `fold`, `0` or `1`, for a time the place's clocks repeat, as a saved
  birth does (`docs/Standard-Links.md`); Save as partner keeps it, and the Evolution
  explorer's link passes it on (`docs/api.md`). The form still makes no such link.
- `?` on Today lists the day's keys, not the chart's.

### Fixed
- A branch card lifted by a pointer resting at its foot no longer drops and lifts without
  end: lifted, it still covers the 2px it rose from. Phones' taller bar put WebKit's
  pointer there in the life grid's keyboard test.

### Tests
- `tests/browser/today.test.mjs` and `tests/browser/settings.test.mjs`, in Chromium and
  WebKit, desktop and touch: every number on Today against its field in the API's
  answer, the address and its history, late answers, the keys, the partner's day, the
  states without a place, a gender or a partner, refused link parts, Finnish, print,
  pinyin beside every character; Settings' schools, place, stale writes, Save as
  partner, names as text, and the sign-in they need.
- `tests/test_accounts_settings.py`: the version check, in the store and the API.
- `links.test.mjs` refuses a wrong `fold`; `location.test.mjs` checks the explorer's.
- `foundations.test.mjs`: Today, with each of its topics, and Settings are set in the
  page fonts and meet AA contrast, in both languages, light and dark.
- A browser run filtered by name (`tests/run_checks.py browser --name …`) ends: Node
  calls a file's root `after` while its `before` is still under way when none of its
  tests match, and the `after` hooks now wait for `before` to settle.
- Version bumped to `0.49.0`. The regression fixture changes only in `engine.version`.

## 0.48.0

Today's API: what a day, its month, its year and the luck pillar in force bring to the
chart the page is on and to a partner's, by the schools a person chooses, and the
settings an account keeps for it (#66). The page comes next (#67).

### Added
- **API: `POST /api/today`**: everything Today shows for a date: the day's, month's and
  year's pillars and the luck pillar, each with its pull on the chart, its
  relationships with it and the canon's readings; the 22-day run; the twelve double
  hours with their calls; and marriage, work and health. `docs/Today.md` is its rule
  book.
- **API: `GET /api/schools`**: the three settings Today follows (favourable elements,
  Earth's season, the year and the luck pillar), each preset with its names and
  summary in Finnish and English, its characters with their pinyin, its sources and
  the default. The Finnish is provisional.
- **API: Today's settings in the account**: `GET /api/account/settings`, `PUT` and
  `DELETE /api/account/partner`, `PUT` and `DELETE /api/account/place`, and
  `PATCH /api/account/schools`. They are part of the account's record (schema 2):
  in Download my data, gone with the account, and in the encrypted backup. Schema 1
  records still restore, as accounts without settings.
- **Support and restrain** (the default) weighs the elements as Ren Tieqiao's five gods
  in his notes on Di Tian Sui: the useful element he names for each case, and the
  favourable, idle, enemy and unfavourable ones around it, at +1.2, +1.0, 0, -1.0 and
  -1.2.
- **Climate**: the stems Qiong Tong Bao Jian names for each Day Master in each month,
  120 cells from Wikisource's revision 2294674, each with the passage it is read
  from.
- **The month's commander** for Earth's season, from San Ming Tong Hui's table.

### Changed
- `engine.pillars_at` gives a moment's pillars, which the engine's payload and Today
  share; `jie_before` finds the month's term.
- The hidden stems and Ten Gods tables load from `eight_characters/mappings.py`.
- The relationships with a fifth pillar and the luck context take its position, so a
  day, month or year pillar is read as the decade page reads a luck pillar.

### Tests
- `tests/test_schools.py`: each school's rules, every case of support and restrain,
  the commander's table against San Ming Tong Hui's text, and every climate entry
  found in the vendored revision.
- `tests/test_api_today.py`: the answer for all 24 combinations of schools, Samoa's
  skipped day, and a year of days against the daily briefing's formula.
- `tests/test_accounts_settings.py`: the settings' record, store, backup, restore and
  API.
- Version bumped to `0.48.0`. The regression fixture changes only in
  `engine.version`.

## 0.47.0

The first chart's Day Master, part by part: for a front end that shows a visitor the
Day Master's reading as the app's Readings show it, before she has an account (#69).

### Added
- **API: `day_master.parts` in `POST /api/first_chart`**, with a place: the parts of the
  Day Master's reading in the order of the app's Day Master page, what the element is,
  how it meets any ground, the Day Master in each pillar the chart has from the hour to
  the year, and where it is in its cycle. Each with `first`, the line the app shows for
  it: its passage's first sentence, or for the cycle, the names of its stages on the
  chart's branches. The first part also with `rest`, the rest of its passage word for
  word. `day_master.passage` is unchanged.

### Changed
- The reading's sentence rule is public as `sentences` in `eight_characters/reading.py`,
  so that the first chart splits a passage as the reading does.

### Tests
- `tests/test_api_first_chart_endpoint.py`: the parts of the Day Master of Chicago, 14
  March 1990, with and without a time, against the lines the app reads from
  `build_reading` for the same chart; the core's line and rest, word for word, as its
  passage; and every one of the ten Day Masters, ten days in a row, read as the app reads
  it.
- Version bumped to `0.47.0`; the static assets' cache keys follow it. The regression
  fixture changes only in `engine.version`.

## 0.46.0

The first chart, for someone without an account: what a birth settles, from its date
alone, with its place, or with its place and time. For a front end that shows a visitor
her chart before she signs up, and for births whose time is not known (#61).

### Added
- **API: `POST /api/first_chart`**, without an account. A date alone gives the year and
  month pillars when they are the same wherever on Earth the birth was that date; a
  date and a place give the year, month and day pillars at noon that date, local time;
  with the time, all four and the engine's flags. Without a time, each pillar that
  changes during the date is named in `changes`, in order, with when (with a place,
  the clock time and its UTC offset, which places a change in an hour the clocks
  repeat on its pass; without one, the instant in UTC) and the pillar before and
  after, so that a front end can say for whom a pillar holds rather than show one that
  may be wrong.
  With a place, the Day Master and the canon's passage for it, word for word. Each
  pillar carries its English name and its branch's sign.
- **Its input is checked**, before it is counted against the limit: a date that exists,
  from 1949 to 2100, named as such when it does not; a time exactly `HH:MM` or
  `HH:MM:SS`, in ASCII digits, and only with a place; coordinates finite and in range; a zone the engine
  knows; `fold` 0 or 1. An unknown field, or a string or a boolean where a number
  belongs, is refused. A time the clocks skipped, or repeated without a `fold`, is
  refused too, with a message that says which; that one is found while charting, so it
  counts.
- **A limit per client**: `EC_CHART_REQUESTS_PER_HOUR_PER_CLIENT` first charts an hour,
  then `429` with `Retry-After`. The requests are kept in the account database for the
  hour (schema 3, `chart_requests`), outside the backup, as the requests for codes are.
  The setting is required: set it on the server before deploying.
- **A trusted proxy names the client.** A server that passes requests on for many
  visitors shows `EC_PROXY_SECRET` in `X-EC-Proxy-Secret` and names each visitor in
  `X-EC-Client`, and the limits per client, for codes and first charts, count that
  visitor. A request with either header that does not show the secret is refused
  (`403`), and one that shows it without a client (`400`). Without `EC_PROXY_SECRET`,
  optional, no proxy is trusted.

### Tests
- `tests/test_api_first_chart_endpoint.py`: a chart with its place and time, without an
  account, its pillars' names and signs, and its Day Master's passage against the
  canon; without a time, the day's change at true solar midnight in Chicago and in
  Detroit under summer time, and the month's at Lidong in New York; a change in the
  hour Detroit's clocks repeat, placed on its pass; a date alone, and the dates either
  side of Lichun 2027 on which the year is not the same everywhere; a time the clocks
  skip or repeat; every refused input, digits of another script among them; the hourly
  limit, and a request
  refused for what it holds left uncounted; a trusted proxy's visitors, each with a
  limit of their own, and a proxy without the secret refused.
- `tests/test_accounts_store.py`: the chart requests limited per client, dropped after
  the hour, and a database of schema 2 gaining them while keeping its users.
- `tests/test_accounts_web.py`: the two settings, and a proxy naming the client for a
  code, or refused.
- `tests/test_accounts_app.py`: the first chart is on the list of open requests.
- The API integration gate runs the new suite.
- Version bumped to `0.46.0`; the static assets' cache keys follow it. The regression
  fixture changes only in `engine.version`.

## 0.45.0

The luck pillar's readings: what the canon says of each decade, and the canon's sentences it settles. This is the luck pillar design's sixth and last slice.

### Added
- **API: `luck_reading`**, with `include_reading` and `include_luck_context`, in English. The canon has no passages for the luck position, so each luck pillar reads as the canon's passages for its stem and its branch from the Day Master's seat:
  - its stem's role (the Ten God's core passage);
  - its branch itself, the Day Master on it (its Day-Pillar sentence left out), and the Day Master's stage there;
  - its relationships, read as the natal ones are, without pairing: the canon's pairings are the natal positions';
  - `settles`: the canon's sentences that wait for a luck pillar, where this one brings what they wait for. A natal Year–Hour stem combination becomes real when the luck stem is one of its stems; a natal Year–Hour branch relationship counts when the luck branch is one of its ends; a natal half-frame activates when the luck branch is its missing branch; and a Birth and Storage held without their Peak are no longer only a cradle when the luck branch is the Peak. The sentences are checked against the canon, word for word, when the API starts.
- **A decade's page reads the canon**, in an English chart: its stem's role, its branch, and the Day Master there and its stage, a line each under the phases. Each of its relationships has the canon's line about its form, there and in the relationships list, and its page reads its entry. Where the decade brings what the canon waits for, the page quotes the sentence after its relationships.

### Fixed
- Readings name a stem or branch by its pinyin and its character, never by the character alone: "Your Water on this ground · Ren 壬 on Mao 卯", "Your seat · Ren 壬 on Zi 子", and the Day Master page's lens keys such as "Hour · Ren Shen 壬申". The readings' note names its source as San Ming Tong Hui 三命通会.

### Tests
- `tests/test_api_luck_reading.py`:
  - when the luck reading comes;
  - a luck pillar's stem, branch and stage, and the Day-Pillar sentences left out;
  - its relationships without pairing, and with the Day Master;
  - each of the four sentences a luck pillar settles, and when it does not;
  - every one of the sixty pillars as the luck pillar of every Day Master;
  - a canon without a sentence it waits on, refused.
- `tests/browser/luck.test.mjs`: an English decade's page reads its stem and branch, its relationships' lines and the cradle 戊子 Wu Zi completes; a luck relationship's page reads its entry; a Finnish chart has none.
- `tests/browser/reading.test.mjs` follows the readings' keys, which now pair the pinyin with the characters.
- Version bumped to `0.45.0`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`.

## 0.44.0

The life grid: while the luck pillar shows, the chart's five columns run on under it through the whole life, or, with Pillars only, the decades alone as a list. This is the luck pillar design's fifth slice. The luck pillar's readings come next.

### Added
- **The life grid.** Under the chart, while its luck pillar shows, a row for each five years: the years before the first decade, then each decade's stem phase over its branch phase, grouped by the direction their branch travels, as on the ribbon. Its columns are the chart's.
  - The Luck column holds the decades, each a small pillar: its stem's tile over its branch's. Each phase's row names its character, the role it brings (a branch's by its main qi), "new" when no natal stem has that role, and its years. Today's row is marked.
  - Under each natal character a mark shows each relationship the luck pillar forms with it, in its kind's line: a stem's under the stem, for the stem phase; a branch's under the branch, for the decade. The first natal member's mark names the characters, and a line joins the natal members.
  - Today is a line across the natal columns, where it falls in its phase.
  - A compact copy of the chart heads the grid, each pillar's stem beside its branch, and stays at the top while the grid scrolls by. Its Luck column holds the period chosen, and each natal character the chosen phase's relationships touch is ringed.
- **Choosing in the grid.** A phase's row chooses it as a chip does: it stands in the chart and its page opens; pressed again, the page closes. The chosen row is shaded, and in its decade's branch phase the stem is set aside and the marks of what rests grow quiet. Natal, there is no grid, as there is no ribbon: L or With luck brings it with the luck pillar, and focus on it goes to the chart's cards when it goes.
- **Keys.** The rows take one tab stop; Up and Down move between them, Home and End go to either end, and the chart's keys act from them. A page opened from the grid gives focus back to its row on Escape and Close. ? lists the arrows.
- **Pillars only.** A switch beside the grid's title folds the natal columns away, and the Luck column becomes the life path: each phase a line with the role it brings, its years and age, and a stem's element or a branch's Day Master stage and roots. The view stays from chart to chart, and the link names it, `life=pillars`, which needs `gender`.
- **Phones** keep the grid's five narrow columns: the head stands each stem over its branch, and the marks are drawn as their lines only, each relationship's in its kind's line (a frame's double, a clash's or punishment's dashes, a harm's dots), side by side on one character. Pillars only gives each phase its tile, name and role.
- **Paper.** The grid prints after the chart.
- **Finnish, provisional until confirmed:** Elämä (the grid's title), Onni (its Luck column), Ei onnenpilaria, uusi, Elämän vaiheesta toiseen (the keys), Kartan kanssa and Vain pilarit (the switch), ikä, Päivän mestari, Juuret, Ei juuria, and the grid's description.

### Changed
- The gap between the chart's columns is a token, `--pillar-gap`, which the chart and the grid share.

### Tests
- `tests/browser/life.test.mjs`, desktop and mobile: the rows and their groups; the columns and the marks under what they touch, at widths from 1440px to 700px; choosing from the grid, and focus coming back to a row; the rows' keys; today; none natal, and L bringing it and taking it away; the sticky head and Finnish; Pillars only and its link; paper.
- `tests/browser/luck-helpers.mjs` holds the sample chart, its link and its clock, for the luck pillars and life grid suites.
- `tests/test_api_index_route.py`: life.js is served, versioned, and loaded before luck.js.
- Version bumped to `0.44.0`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`.

## 0.43.0

The luck pillar's relationships stand on the chart as arcs, and the topics take what it adds. This is the luck pillar design's fourth slice, in its second part. The life grid comes next.

### Added
- **The luck pillar's arcs.** While it shows, each relationship it forms with the natal pillars is drawn as the natal ones are: a stem's above the stems, a branch's below the branches, each in its kind's line.
  - They ride an outer band beyond the natal arcs' four levels, the narrower lower.
  - A triple's middle member stands under its arc.
  - On a natal card their feet stand beyond the natal arcs' feet, so no natal arc's foot moves on its card.
  - In the branch phase a stem's relationship rests, and its arc recedes. While the luck pillar shows, the natal arcs recede for its own.
  - A relationship on the decade's page rings its arc. One chosen in the list, natal or the luck pillar's, stands in the ink, and every other arc recedes.
- **The topics with luck.** While the luck pillar shows, its period adds to the topics, for its phase:
  - Roots reads "+ luck" when the luck branch roots the Day Master, and its page adds the luck branch with its roots. With no natal root, the topic and its page read "Root in the luck pillar's branch".
  - Roles reads "+ 2 new" for the roles new to the chart that act in the phase, and its page adds what the luck pillar brings, each marked when new.
  - Relationships reads "(3 + 2)", and its list adds the luck pillar's that act in the phase, under their own heading. They open as the natal ones do; the canon has no readings for them yet.

  Their icons' badges (0.42.0) say the same: Relationships 3+2, Roots 3+1 (the luck branch one more root), Roles +2. The words are in their names, as screen readers read them. Natal, there are none of these: the topics read as a chart's without luck pillars. A luck relationship chosen that stops acting, as a stem's does in the branch phase, closes. A link opens one in the period it names: `luck=4/branch&topic=relationships/punishment:34:year-luck`.
- **Finnish, provisional until confirmed:** + onni (Roots), Juuri onnenpilarin haarassa (Roots, with no natal root), + {count} uutta (Roles), Onnenpilarin tuomat (the Roles page), Onnenpilarin kanssa (the relationships list).

### Changed
- While the luck pillar shows, the arcs' rows are 74px instead of 40px, to hold its arcs beyond the natal ones; natal, they stay 40px.

### Tests
- `tests/browser/luck.test.mjs`:
  - the arcs: their levels, middle members and feet, the natal arcs keeping their depth and their cards, resting in the branch phase, pointing, and none while hidden;
  - the topics: none of their words natal, the topics' row drawn as a chart's without a gender, the Roots, Roles and Relationships pages with luck, each arc's ink as relationships are chosen, a luck relationship opened and closed, and a link to one.
- `tests/test_api_interactions.py`: the luck arcs' layout over every combination, four natal branches with a luck branch (248,832) and four natal stems with a luck stem (100,000). Every one fits four levels and four strands, and both limits are reached: in Zi Hai Hai Hai (子亥亥亥) with a luck Chou (丑), a branch combination and three directional combinations span the same columns.
- Version bumped to `0.43.0`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`.

## 0.42.1

A chart with a gender opens natal exactly as a chart without one. The luck pillars stay out of sight until they are shown.

### Fixed
- **A natal chart showed the luck pillars it was not showing.** Since 0.39.0 a chart with a gender kept the ribbon of decades under its topics, and since 0.40.0 an empty fifth column beside the Year with its note, "L shows the luck pillar", while the switch said Natal. Natal, the chart is now drawn as the same birth without a gender: its four pillars where they were, the same room between the topics and the pillars, no ribbon and no fifth column, in every display and at every width.
  - **L**, or **With luck**, shows the luck pillar at the period chosen, first today's phase, with the ribbon under the topics. L or **Natal** takes them both away again. Choosing a period with the keys ([ ] { } N) or the commands shows it, as before.
  - Showing the luck pillar now moves the chart: the ribbon comes in above the pillars, and the fifth column beside the Year. While it shows, choosing another period still moves nothing.
  - Hidden and shown again, the luck pillar's column is drawn anew in the chart's display; a card turned or a branch opened by hand there no longer stays so.
  - Hiding it from the ribbon, the page or the column gives focus to the chart's cards, where the keys go on: the card that had the tab stop.
  - The hint over a card, the keys' or the pointer's, stays over its card as the chart makes room for the luck pillar or gives it back, and as the panel opens or closes beside the chart (from 1200px wide it moves the chart over). It followed only the page's scroll, and stayed where the card had been. A card taken away, the luck pillar's, takes its hint with it.
  - The notice of a nominal luck timeline (a birth within the luck pillars' 3 s of a jie) shows only while the luck pillar does. The chart's own notices stay.
  - On paper, a natal chart prints its four pillars, as before.

### Removed
- The empty column's note, "L shows the luck pillar" (Finnish "L näyttää onnenpilarin").

### Tests
- `tests/browser/luck.test.mjs`: the sample chart natal is drawn as the same birth without a gender: every pillar, card, panel and arc in the same place from the pillars' corner, the pillars' size, the room between the topics and the pillars, and what stands there, in all three displays, at 1440, 1024, 900 and 700px and on phones (390 and 320px). L and the switch show the luck pillar and its ribbon and take them away, the chart drawn as it was; focus goes to the chart's cards. A birth 0.48 s from Jingzhe keeps its natal notice when natal, and the luck notice goes. The keys' hint stays over its card through L, L again and N (which opens the page beside the chart), and the pointer's hint never stands where no card is once the luck pillar's card is taken away. The other tests show the luck pillar before they use the ribbon; natal, [ and ] show it from the ends of the timeline.
- `tests/browser/foundations.test.mjs`: the audits visit the chart natal with a gender, then with its luck pillar shown.
- Version bumped to `0.42.1`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`. (0.41.3 was held for this change; main reached 0.42.0 in the meantime.)

## 0.41.3

The Day Master's ring names every character with its pinyin, and every pillar on it in full. Nothing else on the page changes.

### Fixed
- **Characters alone on the ring.** The twelve branches inside the ring and the Day Master in its centre showed their characters alone, such as 子 and 壬. Each point of the ring now reads away from the ring, one line under another: its stage, its branch by pinyin and character ("Zi 子"), and the pillars on it. The Day Master stands in the centre, its character over its pinyin. The pinyin has no tone marks.
- **Pillar names cut off at the ring's sides.** Where pillars shared a branch, their names stood on one line, such as "YEAR · MONTH · HOUR", and at the sides of the ring that line ran out of the figure. Drawn for every Day Master with the four pillars on every set of stages they can stand on together, 5,010 of the 13,650 rings cut a name off.
  - Each pillar now takes its own line.
  - The labels down each side of the ring move apart as far as they need to. In none of the 13,650 rings, in Chromium or WebKit, does a line's ink meet another line, the ring, a point or the figure's edge.
  - The figure is as tall as its labels need: 292 to 360 units, where it was 280. It keeps its width, so the type keeps its size, on phones and on paper too.

### Added
- **API:** each entry of `reading.day_master.cycle.ring` carries its branch's `pinyin`.
- The page refuses a reading whose ring lacks a branch's pinyin, or names one of the chart's branches by another pinyin than the chart does: "The chart's reading is incomplete: the ring."

### Tests
- `tests/browser/reading.test.mjs`:
  - the ring of the canon's example, point by point, and of a chart with all four pillars on the Rat;
  - for each of the ten Day Masters, the ring with the four pillars on each of the 1,365 sets of stages they can stand on together: every character with its own pinyin, and no line's ink meeting another line, the ring, a point or the figure's edge;
  - the refusal of a ring without a branch's pinyin, or with another pinyin than the chart's.

  On 0.40.0, these fail.
- `tests/test_api_reading.py`: every Day Master's ring names its twelve branches by their pinyin, without diacritics, and the canon's example's ring runs from the Birth on the Monkey.
- Version bumped to `0.41.3`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`.

## 0.41.2

Fixes to accounts (0.41.0), from a read of the whole change: the page's language reaches every chart, signing out forgets the chart, and a comparison asks for the sign-in its frames cannot.

### Fixed
- **A chart on screen kept its language when the account's was set in its menu.** The page's words changed, and so did the chart's language switch, which then could not ask for the language it showed; the chart's own words stayed in the other. The chart is now asked for again in the language.
- **A chart on its way kept the language it was asked for** when the page's changed meanwhile (in the account's menu, or on the start page), and was drawn in it, under the page's words in the other. It is now asked for again in the page's language before it is drawn, as often as the language changes meanwhile.
- **Going back to a chart's address after signing out showed the chart again**, from the page's memory, with no session. Signing out now forgets the chart: going back asks for it, and for a sign-in.
- **The page's title** named no chart once the page's language changed with a chart on screen; it names the chart again.
- **A comparison whose session ended elsewhere** asked for no sign-in when its sides were swapped or its language changed: its frames, which cannot ask, each said that charts need an account. The page now makes sure of the session first, as when a comparison opens, and asks for the sign-in itself; a check that fails says so. Meanwhile the comparison's language and sides take no clicks, so one change is made at a time.
- **A comparison's language** reached a frame still asking for its first chart, or showing none, as a script error, whose message the frame showed instead of its chart; and a frame asking for its chart again lost a newer language, so the comparison named a language its chart was not in. A frame now takes the comparison's language as the page takes the account's: a chart on screen is asked for again in it, and one on its way before it is drawn. The comparison's address names its language at once, and a swap draws both charts in it, though a frame has not yet told its new link (one that shows no chart never does).
- **A comparison's toasts did not show**: Copy link's (Comparison link copied) was part of the chart's view, which a comparison hides. The toast is now the page's, over any view.
- **A deletion begun in the account's menu**, its address typed, stayed open when the page took another account (signed in to in another tab); it is now closed, and the address cleared.
- **Signing out on every device after the account was deleted in another tab** answered `204` and removed the session cookie, as if it had signed out. It now answers `401`, as the account's other actions do then.
- **[Your account](docs/Account.md)** says that accounts are also kept in an encrypted backup, which only the site's owner can read, and how long a deleted account stays in it.

### Changed
- Version bumped to `0.41.2`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`.

## 0.41.0

Charts need an account; the start page does not. Creating a chart while signed out asks for an account first, made or signed in with a code sent by email, free and without a password.

### Added
- **The account dialog**, on the start page (Sign in) and when a chart needs it.
  - A new account needs its language, Finnish or English, chosen and never preset. Its emails come in it, and signing in sets the page to it; the chart asked for is then drawn in it.
  - An existing account signs in from the same dialog, without a language. Every answer reads the same whether the address has an account or not.
  - Cloudflare Turnstile checks for a person; its script loads only when the dialog first opens, so the start page loads nothing from another site. A script that does not load is said, and tried again.
  - Closing the dialog leaves the form, saying that charts need an account, with the birth kept.
- **The account**, signed in, in the same dialog (and among the chart's commands): its address and plan, its language (the page follows it), Download my data (`bazi-account.json`), Sign out, Sign out on every device, and Delete account, which needs the address typed again. Signing out starts the page again, empty. As it opens (or, opened again while an action or this question is under way, once that one ends), it asks who the session belongs to, and its actions wait for the answer, so it never acts for an account another tab has left, and shows a language another tab set. An action's answer counts as the newest of its moment: if the page has learned nothing since, it is the session's, and a language set there signs the page in to its account, even after an older check found the session ended; if the page has learned since, it keeps that, and the action does nothing more, and says so. A language set is saved, and shown, unless a later change of the account (another tab's) stands.
- **The newest answer decides who is signed in.** Tabs share the session cookie, and answers come in any order. Each tells of the cookie at a moment: a request that carries it, as it was sent; an answer that sets or removes it (signing in or out, deleting the account), from when it comes. The page takes the newest, and an older answer changes nothing, however late it comes; of one account, it keeps the language and plan of the later change. A sign-in whose answer sets its cookie after a check took another tab's account signs the page in; one overtaken by a newer answer closes signed in to that answer's account, or, if the session ended since, asks for a sign-in again. A code answered after the page took another tab's session changes nothing, and the account's menu stays.
- **A session that ended** (signed out elsewhere, deleted, or past its 30 days) asks for a sign-in once more, and the chart is asked for again. A refusal is checked once more first: if the browser holds a session after all (another tab signed in), the page takes it and asks for the chart again; a chart left meanwhile asks for nothing. A refusal that arrives for a chart no longer wanted asks nothing, so a sign-in made since for a newer chart stays.
- **A comparison** opened signed out, or after the session ended elsewhere, asks on its own page (which checks the session with the server first), before its frames ask for their charts. One signed in to in another tab is taken as a sign-in here, and both charts take its language, as when signing in here; a check asked for before a language set in the dialog meanwhile is older, so the language stays. The answer to a check for a comparison no longer wanted, or older than what the page has learned since, changes nothing, and signing out abandons a comparison on its way. **The explorer**, given a birth, links a visitor to the start page to sign in.
- **[Your account](docs/Account.md)**, a guide for readers.

### Changed
- **The account's actions name the account they are for**: setting its language (`PATCH /api/account`), signing out everywhere (`DELETE /api/account/sessions`) and Download my data, which is now `POST /api/account/export`, carry `{"key": …}`, the account's key from its answers, and Delete account carries it beside the address typed again. Tabs share the session cookie, so another tab may have signed in to another account since, or deleted this one and made it again with its address: the server then answers `409` and changes nothing, and the menu says so and asks who the session is.
- **Charts need an account.** `POST /api/four_pillars`, `/api/chart`, `/api/hidden_stems` and `/api/evolution_explorer` answer `401` without one, before the request is validated. The place search and `GET /api/evolution_controls` stay open. A test holds both lists, so a new request must join one.
- **An account's answers say when it last changed** (`updated_at`), and each change moves that on, by a second within one second or with the clock gone back: of two answers about the account (the newest or not, and one for a chart or comparison no longer wanted too), the page keeps the later change's, of any account it has seen, so a change saved while it held another account is kept when that account comes back. They name the account by a `key`, a hash of its id (which no account answer carries), so that an account made again with an address is told apart.
- **The start page names the signed-in account** (or `null`) for its script, and is sent `Cache-Control: private, no-cache`. It extends a session in its second half, on the server.
- **The app reads its account settings, and opens its database, as it starts**: a missing or malformed setting stops it with the reason. Running it on a laptop needs the settings in [Accounts, on a laptop](docs/Developer/Accounts.md#on-a-laptop).

### Fixed
- **Signing in when another tab made the account and it was deleted meanwhile** refused nothing and answered 500; it now refuses the code, as when an account goes before its session is made.
- **A late answer that renewed a session set its cookie again**: after a sign-out and a new sign-in, it put back the session signed out, and the browser lost the new one. Only signing in now sets the cookie, for 400 days, the longest browsers keep one; the server alone extends a session used in its second half, and ends one 30 days after it was made or last extended.
- **An answer for a session that ended removed the session cookie**, though by then it could be a newer session's: the browser may have signed in meanwhile, and a cookie is removed by its name. The cookie of a session that ended is now left to expire; signing out and deleting the account still remove it.
- **A session renewed by one request while another found it ended** was deleted by the second, or turned away by it, and its answer removed the browser's fresh cookie. A session is now deleted only while it is still ended, and renewed only while it is still live; a request that found it ended after another renewed it takes it as renewed.
- **The account export listed requests for codes older than the hour**, kept until the next code was asked for. Exporting now drops what has passed its time first: ended sessions and codes, and requests older than the hourly window.
- **A full or unwritable mail folder** (on a laptop) answered 500; it is now a mail error, answered 502 like any message that could not be sent.

### Tests
- `tests/test_accounts_app.py`: which requests need an account, the `401`s (also for a session that ended), the start page's account state (escaped, without the session or the account's id), extending the session there without a cookie (also when another request renews it as the page's crosses its old end), leaving the cookie of a session that ended, and starting the app with missing settings, a missing database, and complete ones.
- The API tests sign in as the page does.
- The browser suites sign in to accounts of their own through the API, reading codes from the app's mail folder (`EC_MAIL_DIRECTORY`). The new account suite and the foundations audit of the dialog run in both engines, on desktop and mobile; Cloudflare's widget is stubbed.
- Version bumped to `0.41.0`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`.

## 0.40.0

The luck pillar stands in the chart. This is the fourth slice of the luck pillar design, in its first part: the fifth pillar, its keys and its link. The luck pillar's arcs, and the topics with luck, come next.

### Added
- **The fifth pillar.** A chart with a gender keeps a fifth column beside the Year. It opens natal: the column is kept, empty but for its note. L, or the Natal / With luck switch among the chart's controls, shows the chosen period there and hides it again. Choosing a period, on the ribbon or with the keys, shows it.
  - Showing it moves nothing. Hidden, its cards keep their room unseen, in every display and at every width.
  - It reads as the natal pillars do: its name, the decade's place and years, its characters, and its stem and branch cards. Its mark says the phase and when it ends.
  - In the stem phase the stem leads, ringed, and the branch acts too. In the branch phase the branch leads, and the stem is set aside in its element's tint.
  - Before the first decade, the column says when the first starts.
  - Its cards take the chart's display. A long press turns one, and a click opens the branch's hidden stems. Its name opens the decade's page.
  - On a phone it stands above the two-by-two chart, its stem beside its branch.
- **One choice.** The ribbon, the fifth pillar, the decade's page and the keys show and move the same period.
- **Keys**, while the chart has focus:
  - L shows and hides the luck pillar;
  - [ and ] step a phase, and { and } a decade;
  - N chooses today's phase and opens its page.

  The luck pillar's cards follow the Year's in the cards' arrows. Enter, Space and T work on them, and R opens the decade's page. ? lists the keys.
- **Its link.** `luck=before` or `luck=<decade>/<stem|branch>` names the period standing in the chart. A change of language keeps it.
- **API: `luck_chart`.** With `include_chart` and `include_luck_pillars`, each luck pillar's cards come drawn as `chart` draws the natal pillars', in the request's language.
- **Finnish, provisional until confirmed:** Onnenpilari, Syntymäkartta, Onnen kanssa (the switch); Rungon vaihe vuoteen {year}, Haaran vaihe vuoteen {year}, Ei onnenpilaria ennen ikää {age}, L näyttää onnenpilarin, Sivussa (the fifth pillar); Näyttää ja piilottaa onnenpilarin, Vaihe taakse tai eteen, Vuosikymmen taakse tai eteen, Onnenpilari nyt (the keys).

### Changed
- ‹ and › no longer open the decade's page. They move the luck pillar; an open page follows them, and a closed one stays closed.
- A chip pressed again closes its page and leaves the decade in the chart.
- A relationship on the decade's page rings the luck pillar's card as well as the natal ones.

### Fixed
- Opened hidden stems keep their content's height at any width. Opening them set a fixed height that a later change of width left in place, so the panel clipped its rows or left a gap. The listener meant to free the height took the opacity's end for the height's.

### Tests
- `tests/browser/luck.test.mjs`:
  - the fifth pillar's invariance: every card, panel and arc stays in place as L shows and hides it, in all three displays, at 1440, 1024, 900 and 700px and on phones;
  - its phases and states, the keys and the focus they need, and the cards' keys;
  - the luck part of links, and bad ones;
  - a phone's layout, and a change of language.

  The earlier tests follow the steps and chips as they now behave.
- `tests/test_api_luck_pillars.py`: `luck_chart` in both languages, checked against the natal chart's own drawing of a character the two share; absent without the chart or the luck pillars.
- Version bumped to `0.40.0`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`. (0.38.0 was skipped: it was held for PR #48, released as 0.41.0.)

## 0.39.0

Luck pillars on the chart. This is the third slice of the luck pillar design: the form takes an optional gender, the chart shows its decades on a ribbon, and a decade opens a page of its own.

### Added
- **The gender, optional.** The form asks for it: Not given, Female or Male. Only luck pillars need it. A chart with one asks the API for its luck pillars and their context, and its link names it (`gender`). Edit keeps it; New chart starts without one.
- **The ribbon**, under the chart's topics: the years before the first decade, then each decade by its characters, names and starting age. The decades are grouped by the direction their branch travels: East · Spring, South · Summer, West · Autumn, North · Winter. Today's decade and phase are marked.
  - A chip opens its decade at today's phase, or else at its stem phase. Pressed again, it closes.
  - ‹ and › step one phase at a time, from the years before the decades to the last decade's branch phase.
  - Today opens today's phase.
  - The chips take one tab stop; the arrows, Home and End move between them.
  - The commands offer the years before the decades and each decade.
  - Where the decades do not fit, the ribbon scrolls within itself and keeps the open decade, or today's, in sight. On a phone its name and Today stand above it.
- **A decade's page**, in the panel:
  - its two phases with their dates: the stem phase, when the stem leads and the branch acts too, and the branch phase, when the branch acts alone;
  - what it brings: the luck stem and the branch's hidden stems, with their Ten Gods, each marked when new to the chart. In the branch phase the stem says "not now";
  - the Day Master's stage on the luck branch, named as the canon names it, and its roots there;
  - its relationships with the natal chart and when each acts; a whole names the natal half it takes in, and each points at its natal cards;
  - the elements counted with the luck pillar: ten characters in the stem phase, nine in the branch phase.
- **The years before the first decade**, with a page of their own.
- **Today, where there is one.** A birth still to come, or a life past its last decade, has no today on the ribbon; ‹ and › then start from just beyond that end.
- **A nominal timeline says so.** The luck pillars' allowance around a jie is 3 s, wider than the natal chart's 0.5 s. A birth within it gets a notice under the chart's name, and each decade's page says that its dates are nominal: on the jie's other side the decades and their starting age change, and at Lichun so does their direction.
- **Links** to a phase: `topic=luck/before` and `topic=luck/<decade>/<stem|branch>`.
- **Strict reading.** The page checks the luck pillars as it reads them: decades in sequence and meeting end to end, two phases each that meet, relationships that name the luck pillar, counts that add up. Otherwise no chart is drawn, and the form says why.
- **Finnish, provisional until confirmed:** Sukupuoli (valinnainen), Ei annettu, Nainen, Mies; Onnenpilarit, Onnenpilari; Ennen, Tänään, Edellinen vaihe, Seuraava vaihe; Itä, Etelä, Länsi, Pohjoinen; eteenpäin, taaksepäin; Rungon vaihe, Haaran vaihe; Mitä se tuo, uusi tälle kartalle; Päivän mestarin juuret, Syntymäkartan kanssa. The twelve stages: Syntymä, Kylpy, Kruunaus, Virkaan astuminen, Keisarin huippu, Heikkeneminen, Sairaus, Kuolema, Hauta, Sammuminen, Alkio, Hoiva.

### Tests
- `tests/browser/luck.test.mjs`, desktop and mobile, on the design's sample with the clock at 7 October 2026:
  - the optional gender, the ribbon, Today and both phases, word for word;
  - steps, chips, focus, the tab stop and arrows;
  - the years before the decades, and a child's chart, an old one and a birth to come;
  - births seconds from Jingzhe and from Lichun, with their notices;
  - links, an absorbed natal half, refused data, Finnish, the language switch and the commands.
- The foundations audits (fonts, glyphs, contrast and element dots) visit a chart with luck pillars.
- `luck.js`'s pinyin and direction tables match the engine's, and the English stage names match the canon's twelve.
- Version bumped to `0.39.0`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`. (0.38.0 was skipped: it was held for PR #48, released as 0.41.0.)

## 0.37.0

The engine says what each luck pillar brings to a chart, phase by phase. This is the second slice of the luck pillar design; the API comes first, and the screens follow.

### Added
- **Phases.** Each luck pillar is a stem phase, its first five years, and a branch phase, its last five. San Ming Tong Hui's passage on major cycles: while a cycle is on its stem, the branch is used as well; while it is on its branch, the stem is set aside. Each pillar's `phases` gives both intervals with their ages and UTC instants. The boundary between them is the fifth anniversary of the cycle's start, counted from the first onset like the cycles' own boundaries. `luck_pillars.phase_rule` is `stem_then_branch_v1`.
- **The luck context**, with `include_luck_context` (which needs `include_luck_pillars`). For each decade:
  - the luck stem and the hidden stems of the luck branch, each with its Ten God, whether the chart has that Ten God at all, and the phases it acts in;
  - the Day Master's stage on the luck branch, and its roots there;
  - each relationship the luck pillar forms with the natal pillars, under the natal rules, with the phases it acts in: a stem's in the stem phase, a branch's in both. The luck pillar counts as adjacent to every natal pillar;
  - the natal halves that a frame or triangle completed by the luck pillar absorbs for the decade;
  - element and Ten God counts, natal and with the luck pillar in each phase: eight characters natal, ten in the stem phase, nine in the branch phase.

  Counts are tallies, not weights; nothing weighs strength, transforms or predicts.

### Changed
- `luck_pillars`: each pillar gains `phases`, and the payload `phase_rule`. Everything else in it is unchanged, the decades' boundaries included.
- Relationship detection gathers each combination's characters once for all the rules, about three times faster, with the same findings, ids and order.

### Fixed
- The 0.35.0 entry gave the Finnish relationship names as provisional; the maintainer has confirmed them.

### Tests
- The relationships a luck pillar forms, and the natal halves it absorbs, against independent readings of the canon on every combination of four natal branches and a luck branch (248,832), and of four natal stems and a luck stem (100,000).
- The design's sample chart (14 August 1975, 07:45, Helsinki, female), decade by decade by hand, and through the API.
- Phases, and their leap-day anniversaries.
- `tests.test_api_luck_context` runs in the API integration gate.
- Version bumped to `0.37.0`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`. (0.36.0 was skipped: it was held for PR #48, released as 0.41.0.)

## 0.35.0

Standard reads every relationship family the canon defines. Luck pillars will form these families with a chart most of all, so they come first.

### Added
- **Five more relationship families**, rules 22–44. They follow `canon/Taxonomy.md` where Evolution's catalog differs from it:
  - half-frames: two of a frame's three branches, one of them its Peak Branch (子 Zi, 卯 Mao, 午 Wu or 酉 You). Birth and Storage without the Peak only cradle it and are not listed;
  - the four directional combinations, 亥子丑 Hai-Zi-Chou, 寅卯辰 Yin-Mao-Chen, 巳午未 Si-Wu-Wei and 申酉戌 Shen-You-Xu, all three present;
  - the punishments: the triangles of Ingratitude, 寅巳申 Yin-Si-Shen, and of Bullying by Strength, 丑未戌 Chou-Wei-Xu, two of three as a half-punishment, and 子卯 Zi-Mao;
  - the four self-punishments: 辰 Chen, 午 Wu, 酉 You or 亥 Hai in two pillars;
  - the six harms.

  A complete frame or triangle absorbs the halves among its own members.
- **Their readings, in English.** Each finding reads the canon's paragraphs for its own form:
  - a half-frame: its frame's opening, the points of its two branches and the paragraph on half-frames;
  - a whole punishment: what applies to the whole, and a half-punishment what applies to two of three;
  - a self-punishment: its own branch.

  Every paragraph of the canon now reaches some chart's reading. The labels the reading relies on are checked when the app starts.
- **A line of its own for each form.** Under its name in the list, and on a pillar's page, a relationship reads the canon's sentence about its own form:
  - a half-frame or a half-punishment: the sentence on its own two branches; a half-frame's names the branch it lacks;
  - a whole punishment: its character;
  - a harm: what it does in practice, which runs both ways;
  - a self-punishment: its own branch's first sentence;
  - with a pillar pairing, the pairing's first sentence, and anything else its entry's first sentence, as before.

  The reading gives the line as `line`, and the sentences it chooses are checked when the app starts.
- **On the chart.** A combination, clash or frame keeps an arc of its own, as before. A half-frame, directional combination, punishment or harm joins an arc that already spans the same columns, as a strand 3px inside the one before. Where none does, it gets an arc of its own.
  - Without the strands, 730 of the 20,736 combinations of four branches would need more than the four levels the arcs' rows hold. With them, every one fits in four levels and at most three strands.
  - Charts with only the earlier families are laid out exactly as before.
- **A line for each kind**, on the arcs, in the list and around the selected cards:
  - a directional combination: 2px solid;
  - a punishment, half-punishment or self-punishment: 2px dashed;
  - a harm: 2px dotted;
  - a half-frame: double, like its frame.
- **Names.** English: Half-frame, Directional combination, Punishment, Half-punishment, Self-punishment, Branch harm. Finnish: Puolikas kolmen haaran harmonia, Suuntayhdistelmä, Rangaistus, Puolikas rangaistus, Itserangaistus, Haarojen vahinko.

### Changed
- `include_interactions`: `kind` takes six more values, and `completeness` takes `half` (two of a triple's three). Rules 1–21, their ids and their order are unchanged.
- An empty list says "No relationships between these pillars."
- The canon's "About" lines under the list go by family, so a frame and a half-frame share one.

### Fixed
- A sentence that ends inside quotes ends there, in the reading and on the page: 'hence "uncivilized."' closes the Zi-Mao punishment's character.

### Tests
- New tests:
  - a brute-force reading of the canon's own tables, compared with the detector on every combination of four branches;
  - the shared families' findings, ids and order, compared with the detection before these families came, on every combination of four branches and of four stems;
  - each form's paragraphs, and its line in the list, word for word; every relationship's line is one whole sentence of its own reading, and a canon without a form's sentence is refused;
  - the arcs' levels and strands on every combination;
  - real charts for each new family, an arc of three strands and six feet on one card.
- Browser expectations that named a chart's relationships now include what the canon finds besides. The chart with none is 1990-01-15 12:00 in Chengdu; 1990-01-01 holds a harm and a half-punishment, twice.
- Version bumped to `0.35.0`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`. (0.34.0 was skipped: it was held for PR #48, released as 0.41.0.)

## 0.33.1

CI and the linters test the Python that production runs, 3.11. Nothing the app computes or serves changes.

### Fixed
- **CI tested other Pythons than the one production runs.** The production image is `python:3.11-slim`, but the seven test gates, the accounts gate among them, ran Python 3.13 and the style and type gates 3.12; ruff targeted 3.12 and pyright checked for 3.12. Code that needs 3.12 passed every gate, then failed on the server, which deploys a merge to `main` within about five minutes: an f-string that reuses its quotes, a `type` statement or a type parameter list is a syntax error on 3.11, so its module cannot be imported, and `itertools.batched`, `typing.override` or `Path.walk` raises where it runs.
  - Every gate now runs 3.11; ruff targets `py311`, and pyright checks for 3.11.
  - At 3.11, ruff refuses the three syntax forms and pyright all six; at 3.12, neither refused any.
- **The test gates check the numbers production computes.** From Python 3.12, built-in `sum()` adds floats with compensation, and the explorer's model sums with it. On one machine, the same 30 explorer runs give 3,220 values that differ between 3.11 and 3.13, by at most 5.6e-14 of their size: a basin's mass is 0.9999999999999996 on 3.11 and 1.0 on 3.13. Nothing else differs: every jie from 1950 to 2100, 7,858 apparent solar longitudes and 400 charts with every section are identical byte for byte.

### Changed
- The developer guide names Python 3.11 and creates its venv with `python3.11`.

### Tests
- **`test_production_python`**, in the regression-safety gate, fails when `requires-python`'s floor, ruff's target, pyright's version or any workflow's `python-version` names another Python than the Dockerfile's. Each job must set up its own Python with `actions/setup-python`, one version per step: a job without it runs the runner's Python, whatever the other jobs set up. On 0.33.0 it fails 11 times: the nine workflows' jobs, ruff and pyright.
- Version bumped to `0.33.1`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`.

## 0.33.0

The backup gets ready to run on the server: it says when it is alive, its repository can watch it, and the image carries the tools it runs. Nothing on the page changes.

### Added
- **`backup --heartbeat SECONDS`.** With nothing new, a run commits an empty `backup: alive` once the last commit is that old. The server uses an hour, so a quiet backup can be told from a stopped one.
- **The backup repository's freshness check** ([`docs/Developer/backup-freshness.yml`](docs/Developer/backup-freshness.yml)). It runs hourly in the repository and fails once the last commit is three hours old; GitHub then emails whoever last changed its schedule. The repository's owner commits it, so that is the owner.
- **Git and OpenSSH in the image**, which the backup job runs.

### Changed
- **The backup leaves `.github/` to the repository's owner.** It never writes there, and takes commits that change nothing but `.github/` as the owner's, building on them, so the owner's check does not stop it. Any other commit it did not make still stops it.

### Tests
- The heartbeat (quiet runs, a recent commit, a run with something new), the owner's folder (seeded before the first run, changed later, refused as a link, kept through a restore) and `--heartbeat` refusing zero.
- Version bumped to `0.33.0`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`.

## 0.32.0

The account API: people can sign in with a code sent by email. The page starts using it in the next release; until then nothing on it changes, and charts need no account.

### Added
- **Signing in with a code**, without passwords or a separate sign-up.
  - Asking for a code to create an account takes its language, Finnish or English, which then sets the language of its emails.
  - The first code redeemed for a new address creates the account. Codes have six digits, work once, for ten minutes, with at most five wrong tries.
  - Every request gets the same answer, `202`, so the answer never tells who has an account. The email says what happened instead: a code to create the account, a code to sign in, word that the account exists already, or word that there is none.
  - Codes and session tokens are kept only as keyed hashes.
- **Sessions** in an HttpOnly, SameSite=Lax cookie (`__Host-` over HTTPS) for 30 days, extended when used in their second half. Signing out ends this browser's session or every session of the account.
- **The account API** (`/api/account`): ask for a code, sign in, read the account, change its language, sign out, download everything kept for the account as JSON (its record, sessions, a pending code, and the codes asked for with the client addresses they came from), and delete it after typing its address again. Every request that changes something must come from the site's own origin. See [Accounts](docs/Developer/Accounts.md).
- **Emails** in Finnish and English, plain text, sent over SMTP with TLS from the first byte (Resend, from nektari.fi), or written to a folder when running on a laptop.
- **Cloudflare Turnstile** checks for a person before any email is sent. Without an answer from Cloudflare, nothing is sent.
- **Limits:** codes per address and per client per hour, both set by the environment. Refused requests do not count, so asking again never lengthens a wait.
- **Settings** come from environment variables and are checked together: a missing or malformed one is named.

### Changed
- The account database is at schema 2: sessions, sign-in codes and the record of codes asked for. None of them is backed up. Deleting an account deletes its sessions and sign-in code; the record of codes asked for stays until it is an hour old, so that deleting and creating an account again does not reset the hourly limits.
- Migrations read the database's version under the write lock, so two processes opening an older database at once never run one twice.

### Tests
- The `accounts-gate` adds the sign-in logic, the emails and Turnstile, the settings and every account endpoint, among them the same answer for every address, the cookie's attributes, the Origin check and the hourly limits.
- Version bumped to `0.32.0`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`.

## 0.31.0

Accounts get a home: one database, and a backup of every account as its own encrypted file in a private Git repository, from which the database can be rebuilt with one command. Nothing on the page changes; signing in comes in a later release.

### Added
- **The account database** (`eight_characters/accounts/`), one SQLite file.
  - A user has an id, an email address (trimmed and lowercased; one account per address), a language (`fi` or `en`), a plan (`free`, `basic`, `pro` or `max`) and when it was made and last changed.
  - The file is owner-only, writes ahead to a log and syncs every commit, so a finished change survives a crash or a deploy.
  - It opens only an existing account database, never creating an empty one, and refuses a schema newer than the app knows. Migrations are numbered and run in their own transactions.
  - New and restored databases are built aside, in a file created exclusively, and moved into place when complete.
  - Account databases carry SQLite's application id, so another application's file is never taken for one.
  - Every change to a backed-up record is logged in the same transaction as the change.
- **The backup.** Each run copies the accounts changed since the last run that reached the remote into a Git checkout, one file per account, encrypted with age to a public key, so the server and GitHub hold nothing readable. It writes a manifest (the key and the count), commits, pushes, and only then counts the changes as backed up: a failed push leaves them for the next run.
  - A checkout with changes of its own, a file or a link the backup never writes, records without a manifest, another key, or a file count that differs from the database stops the run with the reason.
  - The database remembers the backup's last commit. The server cannot read the files, but any commit it did not make, such as a file corrupted by hand, stops the run before anything is added to it, even one undone since: a push would publish it.
  - A run that fails before its commit puts the checkout back as it found it, so the next run names the same problem instead of its predecessor's files. A run stopped outright while writing (killed, or the server restarting) leaves a marker, and the next run puts its changes back and writes them again.
  - Git never waits for a password and each command has two minutes.
  - `squash-history` replaces the backup's history with one commit of its files, so deleted accounts leave it. It squashes only the backup the database last wrote, whole: its layout, a manifest that counts its records, and the commit the database recorded. It is recorded before anything moves: stopped part way, it stops the backup until run again, which finishes it; a refused push leaves the history as it was.
  - A commit is recorded as pending before the branch moves to it, so a run stopped between the two is taken up by the next run.
- **The restore** rebuilds a database from a clone of the backup and the private key. It holds the checkout's lock and checks the manifest, the key, the layout, every file's decryption and form, and the count before the new database appears.
- **Commands:** `python -m eight_characters.accounts init`, `keygen`, `backup`, `restore` and `squash-history`. See [Accounts](docs/Developer/Accounts.md).

### Changed
- `requires-python` is `>=3.11`: the engine has needed 3.11 (`datetime.UTC`, `typing.NotRequired`) all along.
- New dependency: `pyrage==1.4.0`, for age. It ships no type stubs, so `typings/` carries the ones the app uses.

### Tests
- A new `accounts-gate` runs 76 tests: records, the database (including eight sign-ups with one address at once), backup runs against a real Git remote (including that no address reaches any Git object), squashing, restores of tampered backups, identity files and the commands.
- Version bumped to `0.31.0`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`.

## 0.30.0

The Evolution explorer: a parameter pane, and runs that carry their own parameters. This rebuilds PR #7 from today's `main`.

### Added
- **A parameter pane in the explorer.** The Parameters button opens it beside the graph.
  - It holds the run (particles, temperature steps, sweeps, seed), the clustering, the conventions and every constant of the model, in groups, each with its default and range.
  - Recompute asks for the chart again with every value that differs from its default, so earlier changes stay applied. A change made while a recompute runs waits for the next.
  - Discard Changes returns to what the chart was computed with; Reset to Defaults sets every value back to its default. Either one drops a recompute on its way, even one that changes nothing but the seed.
  - A refused recompute says why, and the chart stays as it was.

  On a phone the pane is a sheet over the foot of the page.
- **`GET /api/evolution_controls`** lists every run setting, convention and model parameter, with its default, range, step and labels.
- **`POST /api/evolution_explorer` takes `run` and `model`**: the run's size, seed and clustering, and overrides of the model's parameters by name. Each is checked against its range before any work, and the largest run takes about 4.5 times as long as the default one. `graph_data.parameters` reports what the run used.

### Changed
- **Each run carries its own parameters.** The energy, mechanics, rule families, inference, post-processing and the explorer's graph builder read every constant from the immutable `ModelParameters` the run is given, never from module state.
  - Given none, a run uses the model's own values.
  - The explorer's output equals 0.29.2's byte for byte for ten births.
- Post-processing's five motif thresholds, which were written into the code, are model parameters now, with the same values.
- `POST /api/evolution_explorer` refuses fields it doesn't know.
- **The explorer measures its graph again whenever the canvas changes size**, not only when the window does: when the pane opens or closes, and when the web fonts arrive after the first drawing. Until now, at 1440 or 1100 px wide, the graph stayed drawn for a canvas 17 px taller than the one it ended up in.

### Removed
- The fallback that invented a basin (Standard mode, every ten god a Companion) when clustering formed none. Such a run is refused with 400, naming the two clustering settings; the explorer's default settings always form one.

### Tests
- New tests cover:
  - the parameters' defaults, limits, wiring and isolation;
  - the API's catalogue, overrides, refusals and concurrency;
  - the pane in the browser, desktop and mobile.

  Twenty-four planted faults, among them each of the reviews' findings on PR #7, fail them.
- Version bumped to `0.30.0`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`.

## 0.29.2

Unused strings leave the page's translations. Nothing on the page changes.

### Removed
- **The old Support page's strings**, in Finnish and English: `context_support`, `context_companions`, `context_resources`, `context_support_meta`, `context_support_note`, `context_hidden` and `context_both`. Roles replaced that page, and nothing has read them since:
  - no script, template, test or doc names them;
  - no key the page builds at runtime can be one of them. The one `context_` key built from data takes a season's name, checked first to be one of the four seasons.

### Changed
- Version bumped to `0.29.2`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`.

## 0.29.1

The installed package serves every file the app uses. Nothing changes where the app runs from its source tree, as on Render.

### Fixed
- **The explorer's files and the start page's fonts were missing from the package.** `package-data` had never listed anything under `eight_characters/explorer/`, so the wheel and the sdist carried only the explorer's Python module.
  - Installed from its wheel and run from another directory, the app answered 404 for the explorer's stylesheet, d3, data and script, and for the two fonts the start page loads from `/explorer/vendor/fonts/`, Manrope and Cormorant Garamond.
  - The Docker image served them only because uvicorn puts its working directory, `/app`, first on `sys.path`, so the copied source tree shadows the installed package.

  `package-data` now lists the explorer's stylesheets, scripts, sample payloads, d3 and fonts.
- **A test keeps it so** (`test_served_files_ship_in_the_package`): every file in a directory the app serves from (`/static`, `/explorer`) or renders templates from must match a `package-data` pattern, expanded the way setuptools expands it. On 0.29.0 it fails, naming the explorer's 16 files.

### Changed
- Version bumped to `0.29.1`; the static assets' cache keys follow it. The regression fixture changes only in `engine.version`.

## 0.29.0

### Added
- Backend ten-year luck pillars, opt-in through `include_luck_pillars` on
  `POST /api/four_pillars`, with explicit `male`/`female` gender input and
  1-12 actual cycles (default 10).
- Direction from the Lichun-resolved year stem, progression from the natal
  month pillar, and onset from the engine's own Jie instants in TT.
- A documented continuous three-days-per-year convention, UTC calendar
  boundaries, symbolic onset ages, pre-luck period and visible uncertainty.
- Engine/API regression tests and independent package comparisons, included
  in the core and API CI gates. No frontend integration.

### Changed
- Reject negative or non-finite birth-time uncertainty instead of calculating
  with invalid uncertainty; reject finite values that overflow luck-age scaling.
  Existing natal-only response sections are unchanged.

## 0.28.0

Readings: the canon's taxonomy, `canon/Taxonomy.md`, in the pages the chart already has.

### Changed
- **Readings.** In an English chart, each page reads what the canon says of this chart. The engine chooses the passages that apply:
  - the Day Master;
  - each pillar's stem and branch;
  - the life stages;
  - the relationships it finds.

  The words are the canon's, and nothing assesses strength or predicts. The cards stay as they are.
- **A reading is one line:** a key, the passage's own first sentence, and the hidden stems' chevron. The rest opens beneath, and what is open stays open from page to page. A line points at its cards, as the panel's other lines do.
- **A pillar's page** reads:
  - the Day Master's lens on the pillar;
  - who stands on its stem, and that stem's own stage on its branch;
  - its ground;
  - the Day Master on this ground, and its stage here;
  - the relationships that touch the pillar.
- **The Day Master line** opens the Day Master's own page, `topic=day-master`. The page reads:
  - what the Day Master is, and how it meets any ground;
  - its lens on each pillar;
  - its cycle, as a sentence and as a ring of the twelve stages with this chart's branches on it;
  - the twelve stages;
  - the pattern of reconception.
- **Relationships** read their first sentence in the list, what each kind is, and on each page:
  - the canon's pairing;
  - for a stem combination, the Day Master's part in it, its dynamic and its mechanics;
  - the entry.

  A condition the chart settles, the Zi–Wu clash's season, is said before the entry.
- **Roles, the season and the roots** read their own lines beside their evidence.
- **Links in a reading** open their page at the line they name, in one step of the history.
- **R on a focused card** opens its pillar at the card's own line. While a pillar's page is open, the arrow keys turn it.
- **English only.** The canon is English. A Finnish chart asks for no reading, and every Finnish page is as it was, pixel for pixel.
- **The API.** `POST /api/four_pillars` takes `include_reading` and returns `reading` under the policy `canon_taxonomy_v1`:
  - the canon is packaged with the app and parsed into keyed passages;
  - a malformed canon is refused;
  - the exact words the reading relies on are checked when the app starts.

  A new `life_stages` module gives the life stage of any stem on any branch. It matches the canon's table and lunar_python on all 120 cells.
- **The canon writes pinyin without diacritics,** as the app does: its 148 marked letters are plain. A test refuses any diacritic. The canon's arrow is drawn, as the app's other arrows are, since the page fonts have none.
- **A full panel keeps the page's margins.** Beside the chart, from 1200px, a panel at its full height made the page 48px taller than the window. Where scroll bars take room, the bar then moved the chart a second time, as the Roles page already did. The panel now keeps the page's margin above and below, as the `--page-block` token.
- **What is not in yet** is listed in #39, found by building the reading for every path the engine can select. 523 of the canon's 579 paragraphs reach some chart's reading. The rest are the punishments, harms and directional combinations Standard does not detect yet. A test keeps that list exact.
- **Docs.**
  - New: `docs/Standard-Readings.md`.
  - `docs/api.md` documents `include_reading`.
  - The keyboard and links pages name R and `topic=day-master`.
- **Tests.**
  - Python: the canon parser, including every paragraph read once and five malformed canons refused.
  - Python: the life stages against the canon and lunar_python.
  - Python: the reading, for every Day Master in every pillar on every branch, and every relationship.
  - Python: what no reading can show.
  - A browser suite for readings, `reading.test.mjs`.
  - The foundations suite's font, glyph and contrast audits also visit the readings, open.
- Version bumped to `0.28.0`; the static assets' cache keys and the regression fixture's `engine.version` follow it.

## 0.27.0

Stage 5 of the Standard view overhaul (#20), part 3: two charts side by side.

### Changed
- **Compare**, in a chart's bar and among the commands, asks for the second birth. The form names the chart it will be compared with; Cancel goes back to it.
- **The two charts stand side by side.** Each is the chart view itself, in a frame of its own. It keeps its display, Copy as text, topics, panel (a sheet over the foot of its frame) and the pointing from its panel. Nothing is drawn between the charts.
- **The comparison's bar** holds:
  - the language, which asks both charts again in it;
  - Swap sides, where each chart keeps what is open in it;
  - Copy link, for the pair;
  - Close, which goes to the first chart.

  Narrower than 900px, one chart shows at a time, with a switch between them.
- **The pair's address**, `#compare?a=…&b=…`, holds both charts' links. It follows what is open in either, so the link reopens both as they were. With `a` alone, the form asks for the second chart. Back steps from the pair to its form, then to the first chart; what is done within a chart adds nothing to the history. A comparison link that names no pair says why.
- **Embedded chart view** (`?embed=1`). The chart view can be embedded in a comparison's frame: its bar keeps the chart's own controls, its steps replace its history entry, and it tells the page each address.
- **Docs.** New `docs/Standard-Compare.md`; the links and keyboard pages point to it.
- **Tests.** A browser suite for comparing (`compare.test.mjs`), with the charts' pillars checked against the API. Each of four faults put in fails at least one of its tests:
  - a compared chart adding history entries;
  - Swap moving the frames, which reloads them without their open topics;
  - the language not passed on;
  - the pair's address not following its charts.
- Version bumped to `0.27.0`; the static assets' cache keys follow it.

## 0.26.0

Stage 5 of the Standard view overhaul (#20), part 2: a dark theme.

### Changed
- **A dark theme**, on screen when the system's setting is dark. The colour tokens take the embers palette, chosen from three drawn on the real chart:
  - a dark warm page with light ink;
  - deep element colours with light type (metal `#5C5851`, fire `#7C3E34`, wood `#3D5C38`, earth `#6B5E2E`, water `#384E5F`);
  - the element tints, mixed on the dark page as by day.

  It changes on an open page as the setting changes. The page declares its colour scheme, so the browser's own controls, such as the date and time pickers, follow it. Paper keeps the day's colours.
- **Contrast.** Every ink meets WCAG AA on the page, on each tinted panel and on its card, and each element's ring is 3:1 or more. The foundations suite's contrast audit, which visits every state in both languages, now runs in both themes.
- **Docs.** `docs/Developer/Design-Tokens.md` gives the dark values and their contrast.
- **Tests.** A browser suite for the theme (`theme.test.mjs`):
  - the setting chooses the palette, live;
  - every card takes its element's dark colours;
  - print keeps the day's colours when the screen is dark.
- Version bumped to `0.26.0`; the static assets' cache keys follow it.

## 0.25.0

Stage 5 of the Standard view overhaul (#20), part 1: the chart out of the page, as text and on paper.

### Changed
- **Copy as text**, in the chart's bar and among the commands, copies two lines for notes and messages:
  - the pillars on the chart's cards, in written order, year to hour: `丁卯 癸丑 己丑 壬申`;
  - the birth as entered, its true solar time, and the convention that set the day: `February 4, 1988 · 16:30 · Chengdu · True solar time 15:12:24 · Day changes at midnight`. In the Zi hour it names the convention the chart was read with.

  A message says the text was copied, or that the browser refused. In Finnish the bar's tools now take two rows at desktop widths, as they already did on narrower screens.
- **Print.** The browser's print, or Print among the commands, prints:
  - the chart's name and precision line;
  - the pillars in their element colours, with their arcs and any opened hidden stems;
  - any open topic, below the chart at the page's width.

  The controls and the page's tone are left out. A Zi-hour chart prints its convention as text, and a heading moves to the next page with what it heads.
- On paper, the arcs' rows are laid out as ordinary grid items: paged, Chromium does not place an absolutely placed grid item in its area.
- **Docs.** New `docs/Standard-Copy-and-Print.md`.
- **Tests.** A browser suite for the output (`output.test.mjs`). The copied text is checked against the API and the screen, in both languages and both Zi conventions. The printed layout, the arcs on paper, a refused copy and the commands are checked too. Each of four faults put in fails at least one of its tests:
  - pillars copied hour first;
  - the default convention named for every chart;
  - the panel left as a sheet on paper;
  - the arcs' rows left absolutely placed.
- Version bumped to `0.25.0`; the static assets' cache keys follow it.

## 0.24.0

The Standard view: the panel points at the chart. A follow-up to #19, suggested while reviewing its last part.

### Changed
- **Each line in the panel points at the chart.** A page still highlights all its evidence at once, and now each line in it rings its own part, with a dark ring:
  - a stem, its card;
  - a hidden stem, its branch's card, and its row where hidden stems show;
  - a relationship, its cards and its arc;
  - a role or a group of roles, every place it occurs;
  - a stem's roots control, the roots it leads to.
- **When it rings:**
  - after the pointer rests on a line for half a second; while a ring shows, the next line rings at once, and the ring goes shortly after the pointer leaves every line;
  - for as long as a click or tap keeps it, on a line that leads nowhere else. This serves touch, which has no hover, and a pointer that moves over to the chart to look closer. A second click lets it go. A control keeps its own action;
  - at once, while a control in the panel has keyboard focus.
- Meanwhile the page's other outlines step back and the other arcs fade. The ring is 2px of ink, within half the gap between stacked cards. Nothing moves, opens, turns or changes colour.
- A line may name only what the chart shows; each page checks this as it is built. A page closed or redrawn takes its rings with it.
- **Docs.** `docs/Standard-Day-Master-Context.md` describes the rings; the Roles, Relationships and Keyboard pages and the design tokens add their parts.
- **Tests.** A browser suite for the pointing (`pointing.test.mjs`) checks:
  - the half second, and the quick switch after it;
  - what every kind of line rings, from the API's records;
  - keeping by click, tap and focus;
  - that nothing moves.

  Each of seven faults put into the pointing fails at least one of its tests: no half second, no quick switch, nothing kept, a hidden stem without its row, a ring past half the gap, focus that rings nothing, a ring left behind a closed page.
- Version bumped to `0.24.0`; the static assets' cache keys follow it.

## 0.23.0

Stage 4 of the Standard view overhaul (#19), part 5: what the panel says. This completes #19.

### Changed
- **Roles is a matrix.** Each role stands in its group, with a mark in two columns, the visible stems and the hidden stems: a filled dot where it is visible, a ring where it is hidden, a small dot where it is not. The marks are drawn, not typed.
  - Each group shows its element's colour beside its name, on one line.
  - A role the chart lacks is set in the secondary ink and can still be chosen.
  - Screen readers still hear each role's state in words.
  - The Finnish column headings, "Näkyvissä" and "Piilossa", take the words of the existing presence states.
- **A stem in the panel is a line of text**, with its element's colour, not a box outlined like an input field. The outlines stay on the chart.
- **Nothing is said twice.**
  - A role's page names the role once, in its title, not again under each occurrence.
  - Each occurrence's pillar stands beside it, not over it.
  - The season page no longer stacks "Month branch composition" over "Month".
  - A visible stem no longer says Visible under Visible stems.
- **Every page reads from the left**, as the list of relationships already did. It ends with one note in one style, of about 60 to 75 characters to the line where the panel has room: 66 to 69 on average on a sheet 1024px wide, and never more than 75. When a page has nothing to list, it says so in running text, not in the style of a note.
- **One style for the pillars' names**: the panel writes them in the capitals of their column headers. Page titles keep the detail heading's size in the narrow panel.
- **Docs.** `docs/Standard-Roles.md`, `docs/Standard-Day-Master-Context.md` and `docs/Developer/Design-Tokens.md` describe the panel's pages.
- **Tests.** A browser suite for the panel (`panel.test.mjs`) checks:
  - the matrix and its marks;
  - rows without boxes;
  - no repeated names and no stacked labels;
  - the notes' alignment, style and line length;
  - the pillars' names.

  Every test in it fails on the previous version.
- Version bumped to `0.23.0`; the static assets' cache keys follow it.

## 0.22.0

Stage 4 of the Standard view overhaul (#19), part 4: the chart by keyboard.

### Changed
- **The cards take one tab stop**, the card used last or the hour stem on a new chart. Left and Right move along the pillars, Up and Down between stem and branch; the arrows stop at the edges and do not scroll the page.
- **Enter or Space** opens and closes a branch's hidden stems, as a click does. **T** turns the card with focus to its Ten Gods and back, as a long press does, once even when held.
- **A hint above the card with keyboard focus** says its keys, and a ring inside the card's edge shows the focus.
- **For screen readers**, a branch card is a button with `aria-expanded` and a stem card a group, each named by its pillar and the side it shows; the pillars are a group described by the keys.
- **`?` lists the keys** in a dialog while focus is on the chart (WCAG 2.1.4).
- **⌘K or Ctrl+K opens the commands**: the topics, each relationship, role page and pillar's changes, the display, the other language, the Evolution view, Copy link, Edit, New chart, Close and Keys. Words narrow them; a topic opens in one step of the history.
- **Escape in a dialog** closes the dialog only, and focus returns.
- `docs/Standard-Keyboard.md` describes the keys.
- **Tests.** A browser suite for the keyboard (`keyboard.test.mjs`); in WebKit it steps with Option+Tab, as Safari does without Full Keyboard Access. The suites' `settled()` counts a transition that the next change interrupts as done.
- Version bumped to `0.22.0`; the static assets' cache keys follow it.

## 0.21.0

Stage 4 of the Standard view overhaul (#19), part 3: chart links.

### Changed
- **Each chart has an address of its own.** It names the chart on screen, its open topic and its display, in the address's fragment (`#chart?date=…&time=…&place=…&city=…&latitude=…&longitude=…&timezone=…&lang=…`, then `zi`, `display` and `topic` where they differ from a new chart's), which browsers never send to the server. A topic is named down to its page, such as `roles/direct_wealth/stem/hour` or `relationships/stem_combination:4:year-hour`.
- **Opening a link** — a reload, another tab, or someone else's browser — fills the form with its birth and opens the chart at its topic and display, in the link's language.
- **Back and Forward** step through new charts, topics, Edit and New chart; Back from a chart returns to the form with its birth. The language, the Zi-hour convention and the display replace the current entry. A chart reached through the history is calculated again, and only the latest step's chart is drawn.
- **A link that opens no chart says why**, naming the part that is missing or not valid, and the address becomes the form's; a valid birth waits in the form.
- **Copy link**, in the bar, copies the address. A message over the foot of the page says it was copied, or that the browser refused, and is read out.
- `docs/Standard-Links.md` describes the address.
- **Tests.** A browser suite for chart links (`links.test.mjs`): the address of a new chart, reloads, a new tab in another language, every kind of topic, Back and Forward, Edit and New chart, the entries that settings replace, broken links, a chart that arrives after a later step, and Copy link. `openLink` in `chart-helpers.mjs` opens a link as a new tab would.
- Version bumped to `0.21.0`; the static assets' cache keys follow it.

## 0.20.0

Stage 4 of the Standard view overhaul (#19), part 2: the relationships drawn on the chart.

### Changed
- **Arcs on the chart.** Stem combinations arch above the stems, and branch combinations, clashes and complete frames hang below the branches, each from the middle of its first card to the middle of its last, in the list's lines: solid, dashed for a clash, double for a frame. A frame's middle member has a foot of its own.
  - An arc rises a level for each column it spans, and above every arc it spans or crosses. Four levels hold every combination of four stems or four branches, which a unit test walks through; a chart that needed more would fail visibly.
  - The arcs have rows of their own in the pillar grid, one height each, so the cards stand in the same place whatever the relationships. Real charts have up to seven.
  - The branch arcs' feet reach up to the cards past any opened hidden stems, whose panels cover them. The element tints behind hidden stems are now opaque: the element's colour mixed with the page's tone (`color-mix()`), the same colours as before to within a level.
  - Selecting a relationship darkens its arc and fades the others.
  - With two pillars to a row, on phones, no arcs are drawn; the sheet lists the relationships.
- From 641px wide the pillar headers keep 8px less room below them, since the stem arcs' row keeps its own. Phones are unchanged.
- **Tests.** A browser suite for the arcs (`arcs.test.mjs`) checks each arc's ends, line, feet and level on eight charts at 1440, 1024 and 700px; the chosen arc; the feet behind opened hidden stems; the guard against arcs that would not fit; and, on desktop and mobile, the cards' places with none to seven relationships.
- Version bumped to `0.20.0`; the static assets' cache keys follow it.

## 0.19.0

Stage 4 of the Standard view overhaul (#19), part 1: the chart becomes a workbench. One bar above it, and a panel that explains the chosen topic beside it.

### Changed
- **One bar above the chart** replaces the rows of controls around it. On the left: the chart's date, time, place and true solar time. On the right:
  - a display switch, Characters | Ten Gods | Hidden stems (Merkit | Kymmenen jumalaa | Piilorungot), for every card at once. It replaces Show/Hide Ten Gods;
  - the view, Standard | Evolution. Evolution opens the explorer for this chart's birth, so the landing page no longer asks for a view before there is a chart;
  - FI | EN, which asks for the same chart again in the other language and keeps its display;
  - Edit, which returns to the form with the birth kept and replaces the Back button below the chart, and New chart, which returns to an empty form.
- **The topics in one row above the pillars**: the Day Master, its season, roots and roles, and Relationships (with their number), as buttons rather than the page's faintest text.
- **A panel explains the chosen topic.** From 1200px wide it stands beside the chart, 420px wide, and scrolls on its own. The chart moves over once, when the panel first opens, and keeps its width from 1436px. Narrower, the panel is a sheet over the foot of the page, at most half the screen tall, and the chart keeps room to scroll clear of it. Close, Escape or the topic's own button closes it; the Clear button inside each detail is gone. At 1440×900 every topic's highlighted cards and its explanation are on screen together.
- **Relationships** list in the panel, so their number no longer moves the pillars.
- **Hidden stems join the flow** as a shared row of the pillars' grid: an opened panel moves what follows down instead of hanging over it. The room kept below the pillars and the Back button at the bottom are gone.
- **Pillar names**: each column header pairs the plain name with the poetic one ("HOUR" over "Action gate"). Everywhere else the plain names come in the chart's order (Hour, Day, Month, Year): "Hour–Year · Stem combination", "Year · 丁卯 Ding Mao".
- **A card turns after half a second held**, not one. Under the mouse, a hint above the card says so ("Press and hold: Ten Gods"). A card turned or opened by hand makes the display switch read mixed; pressing its choice again applies it to every card.
- **While the chart is asked for again** (in the other language, or under the other Zi-hour convention), it takes no other clicks.
- On phones the bar's tools read from the left, the display switch spans the width, and the pillars stay two to a row.
- **Tests.**
  - A browser suite for the workbench (`workbench.test.mjs`) checks the acceptance at 1440×900, the one move of the chart, the sheet, the display switch, the half-second hold and its hint, the language switch, Edit and New chart, and the pillar names.
  - The design-system suite checks that opened hidden stems share a row and cover nothing, and that no text on a card or in its hidden stems is clipped or broken inside a word, in any display, from 320 to 1440px, in both languages.
  - The browser suites retry a chart request only when a pooled connection resets before any response.
- Version bumped to `0.19.0`; the static assets' cache keys follow it.

## 0.18.0

Stage 3 of the Standard view overhaul (#18): spacing, type and ink on scales, and one grid for all four pillars.

### Changed
- **Tokens.** Every colour, space, font size and tracking in `style.css` comes from tokens defined once on `:root`. A unit test fails on any raw spacing, font size, tracking or ink value outside them. `docs/Developer/Design-Tokens.md` lists the tokens and their uses, with a specimen.
  - **Space**: one 4px scale, `--space-1` to `--space-8` (4 to 64px). Spacing that was 2, 3, 5, 6, 9, 10, 14, 18, 20, 28, 36, 40, 44 or 56px is rounded onto it. The `-8px` margin patch under the chart header is gone.
  - **Type**: six sizes, `--text-1` to `--text-6` (13, 15, 18, 22, 32 and 52px), where there were fourteen (11 to 52px). Nothing that is read is smaller than 13px, and weight 300 is no longer used below display sizes. Three trackings in em (text, capitals, the eyebrow) replace ten values.
  - **Ink**: `--ink-1` to `--ink-3`, `--line-1` and `--line-2`, `--surface-1` to `--surface-3` and a few more replace ink written out as `rgba()` with eleven alphas. The two near-identical secondary greys are now one, the darker, so every text keeps WCAG AA.
- **One grid for the pillars.** The four pillars share row tracks (label, name, mark, stem, branch) through CSS subgrid, so their rows line up and the cards of a row share one height, front and back.
  - A Finnish label that wraps ("SISÄINEN VUODENAIKA") no longer drops its column's cards.
  - With Ten Gods on, the branch cards are one height instead of 205, 187, 187 and 180px.
- **Room for the hidden stems.** The 110px kept below the pillars is now derived from the tallest hidden-stem panel (three rows) through tokens: 120px.
- **Tests.** A browser suite checks that:
  - the rows line up from 641 to 1440px, in both languages, front and back;
  - the branch chevron clears its card's text;
  - the room below the pillars holds the tallest panel.

  The location list's offset below its field is now read from the spacing token.
- Version bumped to `0.18.0`; the static assets' cache keys follow it.

## 0.17.0

Stage 2 of the Standard view overhaul (#17): the chart shows what the engine knows, and nothing that contradicts it.

### Added
- **Each pillar's own name**: above each pillar, its characters and pinyin (丁卯 Ding Mao) replace the raw Gregorian value, which contradicted the pillar near a boundary. The canonical chart (1988-02-04 16:30, Chengdu) showed "1988" over 丁卯, six hours before Lichun.
- **The characters on the cards**: each card's stem or branch is its main glyph, and the gua lines are secondary. The characters come from a self-hosted subset of Noto Serif TC holding only the 22 stems and branches (SIL OFL 1.1; provenance and licence in `static/fonts/`). Every font stack names it, so they look the same wherever they appear.
- **True solar time**: the header gives the true solar time the day and hour pillars are read from, and its offset from clock time ("True solar time 15:12:24 · 1 h 17 min 36 s behind clock time"), with its date when that differs. The header itself is built on the client from the birth as entered, in the page's language (Finnish writes 16.30); `chart.header` is unchanged in the API.
- **Pillar changes in the engine**: every pillar reports when it last changed before the birth and when it next changes, as `four_pillars.<pillar>.changes.previous` and `.next`. Each gives the elapsed seconds (TT), the pillar on the far side, and the solar term (year, month) or the clock and its reading (day, hour). Day and hour changes follow the clocks the conventions choose, including daylight-saving jumps, and each is confirmed against the engine's own rules. See `conventions-and-output.md`.
- **Marks and exact changes**: a pillar at most 30 minutes from a change is marked beneath its name ("changed 12 min 24 s ago"). Pressing a pillar's name opens its exact changes: the distance to a tenth of a second, the term or the clock, and the pillars on either side.
- **Zi-hour conventions**: where the birth falls in the Zi hour and the two conventions give other pillars, the header offers both, with the chart's own pressed. Choosing the other redraws the whole chart under it (Day Master, Ten Gods, roots, relationships, roles), for that chart only.
- **Notices**: `high_latitude_warning` and `solar_term_ambiguous` are shown when true.

### Changed
- **Precision data is checked before a chart is shown**: an unreadable true solar time, missing or contradictory pillar changes, or flags that contradict the chart stop it, and the form says why.
- **Regression fixture**: gains the four `changes` blocks, each checked against an independent value (`lunar-python` for the terms, a bisection of true solar time for the clocks); otherwise only `engine.version` changes.
- The pillar changes add about 11 ms to a chart.
- New tests: `test_pillar_changes` in the core-engine gate, and an engine-truth browser suite. The browser foundations audits now require the stems and branches to be drawn from the page's own font, and walk the new details, a Zi-hour chart and a high-latitude chart.
- Version bumped to `0.17.0`; the static assets' cache keys follow it.

### Fixed
- The 0.16.1 notes gave the seed kernel's difference from `lunar-python` as a median of 120 s and up to 494 s. Measured again, it is 119 s and 496 s.

## 0.16.1

The engine computes solar terms with the models it reports (#24). The month and year pillars change at the right instants; they were up to 8 minutes off.

### Fixed
- **Solar terms up to 8 minutes off**: the engine evaluated a 6-term seed of VSOP87D and a 4-term nutation series, while reporting `VSOP87D_full_Earth` and `IAU_2000A`. Its jie differed from `lunar-python` by a median of 120 s and up to 494 s (1950-2100), and from the Hong Kong Observatory by −358 s to +328 s. A birth within that margin of a jie could get the wrong month pillar, and at Lichun the wrong year pillar. The engine now evaluates:
  - all 2,425 terms of VSOP87D for the Earth, from IMCCE's published `VSOP87D.ear`;
  - IAU 2000A nutation with the IAU 2006 adjustments: 1,358 and 1,056 terms, IERS Conventions 2010 Tables 5.3a/b. `engine.nutation_model` reads `IAU_2000A_R06`;
  - the FK5 correction of Meeus eq. 32.3.
- **Equinox of date**: VSOP87D carries positions to the date with the IAU 1976 rate of precession (Bretagnon & Francou 1988), but the engine's obliquity and nutation belong to the IAU 2006 precession. Longitudes now refer to the IAU 2006 equinox of date (new decision D-007b; new `engine.precession_model: IAU_2006`). Without this change, the jie drifted by 0.3″ a century against both references: +3 s in the 1950s, −8 s by 2100.
- **Checked against references**:
  - All 240 Hong Kong Observatory terms, 2019-2028, fall within 30.9 s of the published minute; 238 of them round to it.
  - Every jie 1950-2100 is within 2.7 s of `lunar-python` (median 0.6 s).
  - Meeus's Example 25.b is reproduced to 0.0012″. The engine was 3.0″ off.
- The equation of time refers the mean Sun to the same equinox as the true Sun. It had missed the FK5 correction. True solar time moves by 0.006 s.
- **Regression fixture** (1988-02-04, Chengdu): the pillars are unchanged.
  - Lichun 1988 moves from 14:42:08 to 14:42:49.5 UTC. The year and month boundary distances change from 22328.3 s to 22369.5 s. `lunar-python` puts Lichun 0.44 s earlier in TT.
  - The solar longitude changes from 314.738003° to 314.737513°. `lunar-python` gives 314.737519°.
  - `hour_boundary_proximity_seconds` changes from 744.0 to 744.1. The seed series had moved the Sun 1.76″ in the equation of time, 0.12 s of true solar time.

### Changed
- **Model tables checked at startup**: the app reads VSOP87D and both nutation tables when it starts, and checks each one's SHA-256, term counts and term numbering. An altered or truncated table stops it, where before the results would silently change. The tables ship in the package (`resources/astronomy/*`, with a provenance README), and `.gitattributes` keeps them byte for byte on every checkout.
- **Solar term solving**: each jie is solved once per process and reused, and a chart solves only the four nearest its birth. The first chart in a season takes about 90 ms (at most 140 ms); later charts take about 1 ms. The tables load in about 20 ms.
- **Stricter reference tests**:
  - The HKO check converts the engine's TT instants to UTC; it had compared TT with civil time. It now allows 31.5 s against the published minute, down from 420 s.
  - `lunar-python` covers every jie 1950-2100 in TT.
  - New checks: IMCCE's VSOP87D check values; ERFA's `eraP06e` values for the IAU 2006 precession and obliquity; VSOP87D's precession constant as read from its own series.
- **Docs**: `conventions-and-output.md` describes the models step by step. `validation.md` gives the measured accuracy and the one known residual: the engine's instants lie about 0.85 s after the Observatory's. The J2000 equinox tie (FK5, versus the inertial dynamical equinox of the IAU 2006 framework) is about that size. `flags.model_uncertainty_seconds` (0.5 s from 1972) is below that offset.
- Version bumped to `0.16.1`. Besides the numbers above, the regression fixture changes only in `engine.version`, `engine.nutation_model` and the new `engine.precession_model`.

## 0.16.0

Stage 1 of the Standard view overhaul (#16): defects and polish on the landing page and chart, with the layout unchanged.

### Added
- **Birth dates limited to the engine's scope**: the date field's bounds come from the engine policy (1949-2100, decision D-001) through the template, and the page checks the date and time before any request. A missing or out-of-range value is named in the page language beneath its own field, which is marked invalid and focused; editing clears the message. The engine checks the local date's year, so every local date from 1949-01-01 to 2100-12-31 is accepted in any timezone.
- **Progress while a chart is created**: Create chart reads "Creating chart…" / "Luodaan karttaa…", is disabled and the form is `aria-busy` until the chart shows or fails; a second submit meanwhile is ignored.
- **Tab titles**: the landing page's title follows the chosen language, and an open chart names itself by date, time and place ("February 4, 1988 · 16:30 · Chengdu — BaZi").
- **八 tab icon**: two brush strokes in the page's ink on its cream, as SVG with a 16/32/48 px ICO. `GET /favicon.ico` serves it, so no page load gets a 404 any more (the explorer page included).
- **Foundations browser suite** (`tests/browser/foundations.test.mjs`): fonts and (in Chromium) the font that drew every glyph, WCAG contrast composited through every ancestor, element dots and the expand chevron, highlight geometry, third-party and failed requests, form validation and errors, progress, headings, mode labels, and titles, in English and Finnish, desktop and mobile.

### Changed
- **`POST /api/location_suggest` suggests settlements only**: GeoNames populated places (`PPL*`) and administrative areas (`ADM*`). Airports, glaciers, islands, parks, mountains, whole countries, and results without a feature code are left out: "Helsinki" listed a Svalbard glacier, an island and two airports, and the first match for "Luxembourg" was the country's centre, 16 km from the city. The geocoder is asked for 20 candidates, and `limit` counts settlements. Every city-state has its own settlement entry, so Hong Kong (no country) is still suggested. Name resolution in city/country mode is unchanged.
- **Fonts served by the app**: the page used a render-blocking `@import` from Google Fonts; it now uses the variable Manrope and Cormorant Garamond files the explorer already serves, preloaded, one face per family. The page makes no third-party requests.
- **Contrast meets WCAG AA**: the two greys are AA-verified on the page and all five element-tinted panels (`#675F57`, `#655F58`; field labels, pillar labels and Back were 2.7:1, every 11px note and toggle 4.2:1); card subtitles and qi labels use their full ink; the branch expand chevron rises from 1.4:1 to at least 3:1.
- **Hidden-stem dots show their element**: each is filled with its element's colour and ringed in its ink (3:1 on every surface); they were all near-black at half opacity, 1.27:1 apart.
- Location suggestions hang 6px below their field instead of below the status line, list all eight without an inner scrollbar, and form an ARIA combobox/listbox (`aria-expanded`, `aria-activedescendant`, `aria-selected`). A pointer pick leaves focus in the field. An empty answer reads "No matching places."; an answer without a `suggestions` array is reported as a failed search instead of being treated as empty.
- The three birth-data fields share one height (48px; date and time stood 2px taller) and left-aligned text.
- Each view's visible title is its `h1`; the "Four pillars" eyebrow is a paragraph.
- The mode switch is translated (Standardi / Evoluutio) and set in capitals by CSS; the turned-over Ten Gods toggle reads "Hide Ten Gods" / "Piilota kymmenen jumalaa" instead of "Show characters".
- Back arrows are drawn in CSS: the page fonts have no arrow glyph, so "←" came from a system font.
- Version bumped to `0.16.0` with coordinated static-asset cache keys. Only `engine.version` changes in the numerical regression fixture; icons are included in the package data.

### Fixed
- **Chart failures are reported above the button**: every chart error (API failures, and evidence that fails its consistency checks) replaced the picked place's status line. They now appear in the form's alert region; the place status keeps describing the place. The browser suites that corrupt evidence read the error from the new region.
- Form controls inherit the page fonts: the FI/EN and Standard/Evolution switches and every location suggestion rendered in Arial.
- Card highlights stay within the 4px gap between stacked cards; outlines reached 6px (8px for a complete frame) over the neighbouring card.
- Only branch cards, which open on a click, lift under the pointer; stem cards lifted without a click action.

## 0.15.0

### Added
- **Complete Roles view**: Standard's Support control becomes Roles, showing all ten individual Ten Gods under Companion, Output, Wealth, Authority, and Resource. Group and individual states explicitly distinguish visible only, hidden only, both, and not present.
- **Role occurrence inspection**: selects exact visible stems and hidden-stem rows, with precise source and qi position; absent roles remain inspectable with natal scope stated.
- **Roots for every visible stem**: inspect all four positions, including the separately identified Day Master. A dotted outline marks the inspected stem; solid outlines identify same-element hidden-stem root evidence. Exact character matches and opposite-polarity roots remain distinct.
- **Exact hidden-to-visible links**: character-identical matches link to every visible position, including a separately labeled Day Master match. Same-element opposite-polarity roots are never mislabeled as exact matches.
- **Opt-in role profile API**: independent `include_role_profile` flag with `natal_roles_v1` data, stable within-chart occurrence IDs, complete role groups, visible stems, roots, and exact-match references. Existing API sections, including `day_master_context.support`, are unchanged.
- Finnish/English labels, scoped absence states, nested back/focus navigation, exclusive reading selection, and role-profile consistency checks before chart display.
- Independent-reference API tests and a complete Roles browser suite, sharing the browser harness with the existing context and relationship suites.

### Changed
- Root and natal-occurrence collection are shared by Day Master context and Roles to keep their evidence consistent. Ten Gods always remain relative to the natal Day Master, even when inspecting a different stem.
- No new strength weights, favorability ratings, transformations, production dependencies, or Evolution changes.
- Version bumped to `0.15.0` with coordinated static-asset cache keys. Only `engine.version` changes in the numerical regression fixture.

## 0.14.1

### Added
- **Location browser tests** (`tests/browser/location.test.mjs`): same-name places told apart and the picked one charted and opened in the explorer by its coordinates, stale suggestion answers ignored, a picked place editable and kept when returning from the chart, and explorer links with a partial or doubled place rejected. They run in the existing Chromium/WebKit harness, desktop and mobile; the relationship and Day Master context tests' suggestion stubs now have the coordinates the page sends as `location`.

### Changed
- Version bumped to `0.14.1` so HTML, JavaScript, and CSS use coordinated cache keys, and returning visitors load the fixed location code.
- Updated only the regression fixture's `engine.version` metadata; numerical engine results are unchanged.
- **`POST /api/location_suggest` identifies each place**: every suggestion also carries `region` (the geocoder's first-level region, such as a province or state), `latitude` and `longitude`, and `display` names the region: `Chengdu, Sichuan, China` rather than `Chengdu, China`. Empty parts are left out, so a place without a country reads `Hong Kong`, not `Hong Kong, `. Names repeat even within a region (two places called Chengdu in Sichuan, two in Jiangxi), so the coordinates are what identify a suggestion.
- `resolved_location` (city/country mode of `POST /api/four_pillars` and `POST /api/evolution_explorer`, and `POST /api/location_search`) also reports `region`, `latitude` and `longitude`, so a caller can see which place a name was resolved to. A name still resolves to the first geocoder match in the given country; send `location` to compute for a particular place.

### Fixed
- **The chart is computed for the place picked from the suggestions**: the page sent only the picked place's city and country, and the server resolved that name again to the first geocoder match. Picking the second `Chengdu, China` (in Jiangxi, 115.34° E) silently computed the chart for Chengdu, Sichuan (104.07° E), 45 minutes of true solar time away, which can change the hour pillar: 15:40 on 1988-02-04 is a 申 hour in the Jiangxi Chengdu and a 未 hour in the Sichuan one. The page now sends the picked place's coordinates and timezone as `location`.
- The suggestion list and the selected-place status show each place's coordinates, so places that share a name and region can be told apart.
- A place without a country in the geocoder data, such as Hong Kong, can be charted; the page used to send an empty country, which the API rejected.
- **A picked place can be changed without reloading the page**: the field locked after a pick until the chart's Back button, so a wrong pick could only be undone by reloading. The field now stays editable; editing it drops the pick and searches again, and Create chart is disabled until a place is picked.
- **Back from the chart keeps the picked place**: Back cleared the pick and disabled Create chart, so changing only the date or time meant picking the same place again. The pick now stays, with its status line, and Create chart stays enabled.
- **The evolution explorer computes for the picked place too**: its link carried only the city and country, which the explorer resolved by name again. The link now carries the picked place's `latitude`, `longitude` and `timezone`, and the explorer sends them as `location`. Links with `city` and `country` from before still open, resolved by name as they were.
- The explorer no longer shows its bundled sample chart when a link carries only part of the birth, or none of the place: a link from a Hong Kong pick, which had no country, silently opened the sample chart. Such links, and links that name the place both by coordinates and by city, now show an error; `/explorer/` with no birth at all still shows the sample.
- The evolution explorer page is rendered from a template with versioned asset URLs (`?v=<version>`), like the start page. Its script and data were served with no cache instructions, so after an update a browser could keep running the cached old explorer. The page is served at `/explorer/`; `/explorer/index.html` no longer exists.
- **Location suggestions only ever list results for the current input**: responses were applied in the order they arrived, so a slow response for a partial query could replace the list for the full query. Typing `Chengdu` could list `Zhengzhou, China` first (the top result for `Che`, `Chen` and `Cheng`), and picking the top entry gave the wrong birthplace, longitude and true solar time. A lookup is now cancelled as soon as the input changes, and a response for anything other than the current input is discarded.
- The previous list is hidden as soon as the input changes, so Enter or a click can no longer pick a result for an earlier query while the new lookup runs.
- Clearing the input or choosing a city cancels the pending lookup, which could otherwise reopen the list or replace the status. A cancelled lookup is never reported as an error; a failure of the current lookup still is.

## 0.14.0

### Added
- **Day Master context in Standard mode**: a restrained summary beneath the date with Month, Roots, and Support controls. Details show the resolved solar month's traditional group and branch composition, exact same-element hidden-stem roots, and visible/hidden Companion and Resource occurrences.
- **Precise evidence highlights**: participating cards and the matching hidden-stem rows are outlined without changing natal colors, card geometry, flip state, or open panels. Context and relationship details are mutually exclusive.
- **Day Master context API**: independent `include_day_master_context` enrichment with explicit `natal_presence_v1` policy. Root matches distinguish exact stems from opposite polarity; Resource is separate, and the Day Master itself is excluded from Companion occurrences.
- Finnish/English context labels, keyboard controls, focus return, live announcements, reduced-motion support, and explicit absence states.
- Reference-based API tests, real-API desktop/mobile browser coverage, and user/API documentation.

### Fixed
- Escape dismisses the active reading even when pointer activation leaves keyboard focus outside the chart (including WebKit).
- Missing or inconsistent context, hidden-stem composition, or highlight surfaces stop chart creation visibly rather than showing contradictory evidence.

### Changed
- Version bumped to `0.14.0` so HTML, JavaScript, and CSS use coordinated cache keys.
- Updated only the regression fixture's `engine.version` metadata. Numerical engine results, dependencies, and Evolution definitions/inference are unchanged.
- Seasonal groups and month-branch composition are displayed separately. No overall-strength, favorability, transformation, or within-month governing-qi assessment is introduced.

## 0.13.0

### Added
- **Natal relationships API**: `POST /api/four_pillars` accepts `include_interactions`, independently of all other enrichments. It returns every occurrence of the five stem combinations, six branch combinations, six branch clashes, and four complete three-harmony frames, including repeated and non-adjacent matches.
- **Standard-mode relationship strip**: selecting an entry outlines the participating cards without moving the pillars or changing their element colors. Details below the chart show identities, natal elements, Ten Gods, and every hidden-stem role. Solid, dashed, and double line styles distinguish pairs, clashes, and complete frames without good/bad color coding.
- **Chart-wide Ten Gods toggle**: turn all cards together while retaining individual long presses and branch-panel clicks/taps. Mixed card states are exposed accessibly.
- Keyboard selection, Escape/clear focus return, screen-reader announcements, reduced-motion support for new controls, and Finnish/English relationship labels.
- Independent reference tests for relationship recognition and API compatibility; API CI includes the new suite. A Node/Playwright browser harness covers desktop/mobile interaction and layout regressions using explicitly configured existing tooling.
- Relationship policy, API contract, and browser-test documentation.

### Changed
- Version bumped to `0.13.0`, including static-asset cache keys.
- Updated only the regression fixture’s `engine.version` metadata; every other engine output field is unchanged.
- Standard explicitly distinguishes detected presence from transformation: complete frames require all three members; partial frames are not emitted; transformation is never asserted. Potential elements are shown only for stem combinations and complete frames.
- The shared Evolution catalog remains unchanged; Standard does not use its nearest-pair selection or inference.

## 0.12.0

### Added
- **Ten gods API enrichment**: `POST /api/four_pillars` accepts `include_ten_gods` and returns a `ten_gods` section with the ten god of each pillar's stem and of every hidden stem, relative to the Day Master (the day stem itself is `day_master`).
- **Ten gods chart interaction**: holding any chart card for one second flips it to its ten god; branch cards list the ten gods of all hidden stems with their qi type, in the same format as the hidden stems panel. Holding again flips the card back.
- **Ten gods mapping loader** (`eight_characters/ten_gods.py`): `ten-gods.csv` is now the runtime source. It is validated at startup, and every cell must agree with the element-cycle derivation in `evolution.primitives.ten_god_index`.
- **Ten gods test suite** (`tests/test_api_ten_gods.py`): checks the mapping against `evolution.primitives.ten_god_index` and the `lunar-python` reference, pins the canonical 1988-02-04 chart through the API, and compares the ten gods for 300 random `lunar-python` charts with `lunar-python`'s own.
- **Index route test** (`tests/test_api_index_route.py`).
- Ten god names in `localization.js` (Finnish and English).

### Changed
- `tzdata` is pinned to `2026.4` (IANA 2026d) and the regression fixture's `engine.tzdb_version` is updated to match. Compared with the fixture's previous `2025.3`, this changes offsets from late 2026 onward in British Columbia, Alberta, the Northwest Territories, Morocco and Western Sahara; in Moldova since 2022; before 1967 in the legacy `EST5EDT`, `CST6CDT`, `MST7MDT` and `PST8PDT` zones; and for one day each in Bogotá (1992) and Tehran (1979).
- `engine.tzdb_version` no longer falls back to `system`; `tzdata` is a required dependency.
- A quick click on a branch card still toggles its hidden stems panel; the release that ends a long press does not.
- Chart cards are no longer text-selectable, so a long press on touch devices flips the card instead of selecting text.
- Version bumped to `0.12.0`.

### Fixed
- **Reproducible timezone conversion**: zones are now loaded only from the pinned `tzdata` package. Previously Python's `zoneinfo` preferred the host's system tz database, so results could differ between machines and `engine.tzdb_version` could name data that was not used (for example, a birth in Inuvik on 2026-12-01 at 12:00 resolved to 19:00 UTC on a host with IANA 2026c, while the reported `tzdata` 2026.4 gives 18:00 UTC).
- Unknown timezone identifiers are rejected with the same error on every host; case-insensitive filesystems no longer accept keys such as `asia/shanghai`.
- The regression-safety gate no longer fails on fresh installs because of an unpinned `tzdata` version.
- `GET /` returned 500 with Starlette 1.x, which removed the `TemplateResponse(name, context)` signature; the index now uses the request-first signature.

## 0.11.0

### Added
- **Hidden stems API** (`POST /api/hidden_stems`): resolves hidden stems (main, middle, residual qi) for each earthly branch in the four pillars, returning enriched data with element, polarity, and qi type.
- **Hidden stems chart interaction**: clicking any branch card in the chart view reveals its hidden stems in a smooth animated panel that slides out below the card.
- **Hidden stems data** (`eight_characters/resources/mappings/hidden-stems.csv`): canonical mapping of all 12 earthly branches to their hidden stem characters.
- **Ten gods data** (`eight_characters/resources/mappings/ten-gods.csv`): reference mapping for ten gods relationships.
- **Hidden stems test suite** (`tests/test_api_hidden_stems_endpoint.py`).
- Element name and qi-type translations in `localization.js` (Finnish and English).

### Changed
- Branch cards in the chart view are now interactive (click to expand/collapse hidden stems).
- Hidden stems panel uses absolute positioning so expanding a panel never shifts the chart, header, or back button.
- Back button positioned with extra clearance to avoid overlap with expanded panels.
- Date input restricted to 4-digit years (`max="9999-12-31"`).
- Version bumped to `0.11.0`.

### Fixed
- Chart view pinned to top of viewport (`align-self: flex-start`) so expanding hidden stems only pushes content downward, never upward.

## 0.10.4

Previous release — BaZi Four Pillars chart with location autosuggest, i18n (Finnish/English), Docker/Render deployment, and full astrometric engine.
