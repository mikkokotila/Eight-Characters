# Browser regression tests

## Running them

`python tests/run_checks.py browser` runs the essential tests, and `--full` runs every
suite. Run each in both engines, `--browser chromium` and `--browser webkit`:

```bash
python tests/run_checks.py browser --browser chromium
```

```bash
python tests/run_checks.py browser --browser chromium --full
```

A command that names suites runs exactly those: `--suite NAME` (repeatable) runs
`NAME.test.mjs` in both profiles. Flags alone steer the essential run: `--name PATTERN`
keeps the tests whose names match (a pattern no test matches fails the run), `--profile
desktop` or `mobile` one profile, `--exclude NAME` leaves a suite out, `--workers N`
sets how many runs go at once (two fewer than the CPUs by default, at most eight), and
`--tap-dir DIR` keeps each run's TAP. `--suite foundations --name 'text meets WCAG'`
isolates the contrast checks.

Use the Python that has the app installed (`pip install -e .`). `EC_NODE` names the
Node executable (`python tests/run_checks.py syntax` checks the page scripts with it)
and `EC_PLAYWRIGHT_MODULE` the Playwright module: its `index.mjs` path, or `playwright`
when that resolves from the repository, from an installation with the browser's
matching binary. No missing browser is skipped or substituted. The harness installs
nothing and adds no build step. `python tests/run_checks.py types` runs Pyright.

The runner prints the suites it chose, then a line as each run (a suite's profile, or
a part of one) finishes, with its seconds. At the end it prints every failed test with
its TAP diagnostics (or the end of the output of a run that failed otherwise), the
totals, the slowest runs, and the load average at the start and the end. It exits 0
only when every run passed.

Timing tests fail when the machine is starved: when the load average was far above the
CPU count, run the failed suites again when it is quieter before reading a failure.

### The essential tests

Agents and pull requests run the same set, which `tests/run_checks.py` chooses:

- [`essential.txt`](essential.txt): the core journeys, the suites that guard what must
  never break: the engine's numbers on the chart (`engine-truth`); who is signed in,
  and whose charts, settings and day a page shows (`account`, `account-sessions`,
  `settings`, `today`); and the plans' payments (`account-billing`). A new suite that
  guards one of those belongs in this list. Changing the list runs every suite.
- Any suite the change edits, and any suite that directly imports a changed helper
  (`chart-helpers.mjs`, `account-page.mjs` and the others). One step only.
- The suites mapped to a changed area of the app (`AREAS` in `tests/run_checks.py`): a
  page module and the API module behind it, or the style sheet and the fonts. A path
  outside those areas, such as `app.js` or `index.html`, adds no suite.

The change is the work compared with `origin/main`, including uncommitted and
untracked files. The run stops with a message if git cannot find `origin/main`.

So passing the essential tests proves those suites on that change, not the whole
suite, and a change can break a suite outside the set until the next full run.

### The full run

`--full` runs every suite. It runs on main, not as a pull request's check: nightly at
03:41 UTC, as poise's and isomora's full suites do, and by hand. GitHub runs it, with
nothing else: [`full-browser-suite.yml`](../../.github/workflows/full-browser-suite.yml)
runs `--full` on main in Chromium and in WebKit, each engine's desktop and mobile
profiles on runners of their own (Ubuntu, Python 3.11, Node 24, and the Playwright
release the workflow names, with its own browsers). By hand, it is Run workflow on its
page under Actions.

Then [`full_suite_report.py`](../full_suite_report.py) reports the run. A run that
fails opens one issue, `fix: the full browser suite fails on main`, naming the commit
and the failed tests. While it is open, each failed run adds a comment, never an edit,
marking the tests that did not fail the run before. A run that passes closes it. A run
that stops before its tests end fails, and the issue says so. The failure is fixed in a
pull request of its own.

A pull request runs the essential tests, which are every suite when it changes
`essential.txt`. One that changes the nightly run (the workflow, or
`full_suite_report.py`) also runs the full suite on GitHub as a trial, which files
nothing: its report says, on the run's page, what it would file.

### How a run is made fast

Every worker has an app server of its own (`app_server.py`), with a new database and
mail folder, on a free port: the runner binds the socket and hands it to the app, so
no port is fixed and no other process can take it. Each suite's desktop and mobile
profiles are runs of their own (`EC_PROFILE`, read by `profiles.mjs`), each in a Node
process and a browser of its own, one after another on a worker's server. A profile
that takes over two minutes runs in parts of about two minutes (`EC_PART`): of every n
tests the suite registers, part k runs the k-th, through `profiles.mjs`'s `it`.
[`durations.txt`](durations.txt) gives each suite's seconds in each profile, from a
full run one file at a time; the longest runs start first. Each run signs in to an
account of its own, as every suite did. The tests outside a suite's profiles run once,
in the desktop profile (`describeOnce`). No test asserts or waits for anything other
than it did.

The servers run with throwaway settings: Turnstile's test keys (which the app still
checks with Cloudflare, so a run needs the network), mail written to the folder, and
request limits a whole run stays within. None of the shell's `EC_` settings reaches
them, and the runner refuses to start with `EC_BASE_URL` or `EC_MAIL_DIRECTORY` set.

### Timings

Measured on 2026-11-27 on a 10-CPU Apple M1 Max, with eight workers, while other
work kept the machine at load averages of 25 to 160 (10 keeps it busy):

| Run, in Chromium unless named | Load average, start to end | Time |
|---|---|---|
| Every suite one file at a time, main 0.71.1 | 24 to 76 | 83 min 39 s |
| Every suite one file at a time, main 0.75.0 | 57 to 33 | 88 min 45 s |
| `--full`, the same 0.75.0 commit | 34 to 127 | 24 min 10 s |
| `--full`, main 0.79.1 | 45 to 33 | 13 min 1 s |
| `--full` in WebKit, main 0.79.1 | 33 to 126 | 14 min 59 s |
| The essential tests' core journeys, main 0.79.1 | 60 to 45 | 3 min 36 s |

The suites hold about 88 minutes of work, 11 a worker. A busy machine stretches each
run, up to about twice its seconds, and fails timing tests whichever way they run. A
pull request's essential run takes the core journeys' time plus that of any suites
its change adds.

### Against a server of your own

`node --test` runs a suite against an app you start yourself, both profiles in one
process unless `EC_PROFILE` names one (and every test, unless `EC_PART` names a part).
Start the app with its account settings (see
[Accounts, on a laptop](../../docs/Developer/Accounts.md#on-a-laptop)), with:
- `EC_MAIL_TRANSPORT=directory`, and that folder as `EC_MAIL_DIRECTORY` here too;
- Turnstile's test keys, which the app still checks with Cloudflare, so the run needs
  the network;
- `EC_APP_ORIGIN` the same as `EC_BASE_URL` here, since the app refuses account
  requests from another origin;
- `EC_CODE_REQUESTS_PER_HOUR_PER_CLIENT` of at least 1000: every suite, and most
  account tests, ask for a code, all from one client within the hour. The account
  sessions suite alone asks for some 125 over its two profiles, and one engine's full
  run for some 175.
- `EC_ADMIN_EMAILS` naming an admin, set here as well: the admin suite signs in as its
  first address (tests/run_checks.py gives its servers and suites `admin@example.com`).

Then run from the repository root:

```bash
EC_PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs \
EC_BASE_URL=http://127.0.0.1:8000 \
EC_MAIL_DIRECTORY=/the/app/mail/folder \
EC_BROWSER=chromium \
node --test --test-concurrency=1 tests/browser/links.test.mjs
```

## The suites

Charts need an account. Each suite signs in to an account of its own through the app's
API, as the page does (`account-helpers.mjs`), reads the code from the folder the app
writes its emails to, gives every page it opens that session, and deletes the account
at the end. The account suites open their pages signed out instead, and make the
accounts their tests need, on `example.com` addresses. Each run covers desktop and
touch-enabled mobile contexts.

Set `EC_SCREENSHOT_DIR` to an output directory to save overview, selection, clash,
frame, and Finnish-language screenshots. Nothing is written into the repository
by default. Review the screenshots alongside the behavioral assertions when
changing typography, spacing, or responsive layout.

The tests calculate charts and explorer graphs through the real API. They stub
only location suggestions, whose fixed test coordinates the page sends as the
chart's `location`, so no test depends on the geocoder, and, in the account suites and
the foundations audit of the dialog, Cloudflare's Turnstile widget. The account
sessions suite also answers some requests itself, a refusal or an answer held on its
way, to play the late answers it checks. Malformed-response tests intentionally modify the real
response to verify visible errors. No real birth records or saved user data are used,
and every account is made for the run, on `example.com` addresses.

The classic controls suite covers preserved action names and command text, local
icons on rerendered panels, chart evidence counts, luck and Zi-hour selections,
localized keyboard descriptions, cancelled 500 ms hovers, hoverable tooltips,
touch hold versus tap, Escape, reduced motion, dark mode and 320px layouts.
It also verifies that printing keeps the selected Zi convention as readable text.
Gender help describes the radio input, a tooltip stays open on return to its trigger,
and branch help leaves the card's existing turn instructions unobscured.
Tooltip text remains hoverable while passing clicks through to underlying controls,
and activating a control cancels pending hover help.

The account suite (`account.test.mjs`) checks:
- that the start page needs no account, and that creating a chart signed out shows its
  first chart, whose offer opens the account dialog before any chart is asked for, with
  no language preset;
- that a new account needs its language, that its email and then the page take it, and
  that the chart is asked for in it, once; a wrong code is said;
- signing in an existing account, in its own language and in any letter case;
- that closing the dialog asks for no chart and leaves the first chart as it was, its
  birth in Edit's form;
- that a Turnstile script that does not load is said, and no code is asked for;
- the account: its address and plan, its language (the page follows it, and a chart
  on screen, or on its way, is asked for again in it, in the language set last),
  Download my data, Sign out, Sign out on every device (from the commands, on a
  chart), and Delete account, which needs the address typed again;
- that going back to a chart's address after signing out shows only its first chart,
  whose offer asks for a sign-in;
- that a chart link and a comparison opened signed out ask first, the comparison
  before its frames, in the account's language, and that swapping a comparison's
  sides after the session ended asks for a sign-in before its frames do, and draws
  both in the account's language;
- that a code is described as it was asked for, even if the dialog changes side
  while the answer is on its way;
- that the explorer links a visitor to the start page;
- that the dialog fits a phone's screen.

The account sessions suite (`account-sessions.test.mjs`) checks:
- that a session ended elsewhere asks for a sign-in once, and the chart, or a
  comparison before its frames, is asked for again;
- that an answer arriving late changes nothing it should not: a refusal for a chart
  or a comparison no longer wanted, a comparison's check after a sign-out and a new
  sign-in or a language set meanwhile, and a menu action answered after the page took
  another session (signing out everywhere still signs the page out);
- that tabs, which share the session cookie, are followed: another tab signing in to
  another account is named by the menu (and by Download my data, refused for the
  account left), taken by a comparison's check, and kept when a refusal crosses it;
  a language set in another tab shows in the menu, and a sign-in answered after the
  page took another tab's session keeps that one;
- that the newest answer decides who is signed in: a sign-in whose answer sets its
  cookie after the page took another tab's session signs the page in, in its language,
  and one whose session ends before its account arrives asks for a sign-in again,
  asking for no chart meanwhile; a language set while an older check finds the session
  ended signs the page in to that session, one answered after newer checks keeps the
  language they found, and one saved after a newer check read the old one is kept; a
  menu check answered late keeps a later change it read, a chart left while its check
  reads a later language keeps it, an account made again with its address in
  another tab shows its own language, Download my data for such an account does
  nothing, and says so, a code answered after the page took another tab's session
  leaves the account's menu, and a language saved while another account is held is
  kept when that account comes back.

Their pages are shared through `account-page.mjs`. The two are separate files, so each
runs in a browser of its own: WebKit stops loading pages after some sixty contexts in
one browser (the 64th, a phone's 32nd, never loaded). The account sessions suite opens
62 when both profiles run in one process, as `node --test` runs it, so a test more on
each profile needs another file first. The runner runs each profile, or each part of
one, in a browser of its own.

The foundations suite also audits the account dialog's fonts and contrast, signed in
and signed out, in both languages and both themes.

Coverage includes selection and keyboard focus, unchanged pillar geometry and
natal colors, the display switch and individual flips (and the switch's mixed state),
long-press release suppression,
quick clicks/taps, cancelled touch holds, repeated combinations, complete frames,
empty results, Finnish, narrow viewports, reduced motion, chart reset, and explicit
errors for absent or malformed relationship data.


The Day Master context suite additionally checks all three controls, exact versus
opposite-polarity root evidence on both hidden-stem surfaces, Companion/Resource
presence, no/one/four-root layouts, explicit support absence, resolved solar-month
boundaries, mutually exclusive relationship/context details, and rejection of
missing or inconsistent context. Screenshots include context overview, season,
roots, support, flipped cards, absence, four roots, and Finnish layouts.

The Roles suite covers all ten individual roles, five-group presence states,
exact hidden-to-visible matching (including the separately labeled Day Master),
all visible-stem roots, unchanged natal role reference, stable occurrence IDs,
absent roles, unrooted visible stems, repeated visible identities, nested back/focus
navigation, exclusive selection, card gestures, Finnish layouts, and corrupted
profile rejection. `chart-helpers.mjs` is shared by the role, context, and relationship suites.

The first chart suite (`first.test.mjs`) checks every pillar, change and Day Master
against `POST /api/first_chart`, and:
- that Time unknown sets the time field aside, and opens what the date and place settle:
  the hour open, each change of the day with both its sides and the one shown, and the
  Day Master with the other side's named when the day changes; its address, its reload,
  and Edit's form with the time still unknown;
- that a visitor's link opens all four pillars and the offer, asks for no whole chart,
  is left as it was when the dialog closes, and opens the whole chart once signed up,
  offered to be kept as the account's own (its gender asked, none chosen), after which
  the chart takes the gender and the next visit opens its day; an account with a chart
  of its own is offered nothing; a link naming a topic opens it beside the cards on a
  wide screen, and on a phone leaves the cards in sight, the topic a press away;
- that a link without the time opens no day, no comparison and no topic, keeping its
  birth in the form;
- that a first chart made again from the form (Edit, then Create chart) keeps its link's
  Zi-hour convention, with its time or without it, and the pass of a repeated hour;
- that the forms that save a birth or ask for a comparison's second chart do not offer
  the choice;
- that the first chart reads the Zi-hour convention its link names, and that a chart
  made from a scrolled form opens at its top.

The Settings suite (`settings.test.mjs`) makes every change through the API, from the
settings as read, and checks:
- the saved charts: saved from the library, named as text, renamed, corrected,
  removed after a confirmation that says what else ends, and a full library said
  before anything is asked; a chart without a gender given one in the save window (not
  saved without one), the chart on screen taking it, My own chart marking it, and the
  same birth with the same gender said to be saved already; the save window's bar (its
  title as the library's, and Close, which saves nothing) and Save its one action; an
  error toast leaving when another page opens;
- your chart and the couples, from each chart's own buttons: marked and unmarked (the
  focus going to the button in its place), a partner added as a new birth and paired
  at once, each couple on a line of its own under each of its charts, with its End,
  Pair with… offering only the charts a chart can pair with (taking the focus, and
  giving it back when closed or paired), no pair left, a plan's cap said and kept out
  of the choices (a chart reaching it elsewhere closing its own), and a partner kept
  from before charts pairing (or, past a cap, not);
- where you are and the schools: searched, saved, removed and chosen, with late
  answers and failures changing nothing later;
- answers refused, never drawn: a couple naming one chart twice, the same pair twice,
  a missing or malformed `couples_per_chart`; a change made from settings another tab
  has changed is refused, and the page shows them as they are;
- coming back: the bare address opens your chart's day, replacing the address; without
  a chart of your own, the start page begins with the saved charts, each opening its
  chart, in the page's language, and Mark as yours (refused when the settings changed
  elsewhere, then drawn anew) opens the day each visit then opens.

The Today suite (`today.test.mjs`) checks every number against the API's answer, and:
- the library's button in the day's heading: the chart by its saved name, the saved
  charts listed with it marked and no save, another chosen opening its day on the date
  shown (Back returning), and the day copied naming its chart;
- the days: the chosen day as the chart's cards (each character in its element's
  colours, with its pinyin and the answer's lines), the run's days beside it (two on
  either side, one on a phone), moved by a press, by Left, Right, Home and End while
  they have focus (a held key steps once, and elsewhere the arrows are not the day's),
  and by a drag that asks once when let go; a drag up, or cancelled, moves nothing;
  reduced motion moves the days in place; a step passes over Apia's skipped day;
- the days known past the run (#97): fetched when fewer than four lie ahead or behind,
  one request a way at a time, a date not known yet as a pending card, Apia's skipped
  day passed over and never asked for as the day, the engine's first and last dates,
  disjoint runs never joined, days for a reading left never merged, a failure said and
  asked again, a disagreeing day said, Home and End on the strip, and days arriving
  mid-drag. `recordToday` records the day's own requests (`POST /api/today`), with
  `pause` to hold them all; `recordDays` records the requests for days, and can hold,
  fail or change the next one;
- the scale: the marker at the score, the band ticks, both ends and the five gods in
  words, each layer on the same scale, and a pull past its ends refused;
- In your chart: every relationship's pillars, the chart's own among them, three
  members where there are three;
- the hours: one wedge per hour with its call's mark, the hour now on today alone, and
  the table;
- the couple: both pulls, the pull-apart sentence, turned around on the partner's day,
  and none without a couple;
- copy and print: the five gods in Copy as text; print while a day is on its way says
  so, and a drawn day prints the chosen day alone, without the dial;
- the date on the clock: read from its parts, so Chart · Today, Today and today's mark
  still find it where `en-CA` writes dates as `M/D/YYYY`.

The readings suite (`reading.test.mjs`) reads the canon's own example chart and
charts with each kind of relationship, each well clear of an hour's or a month's
change. It checks:
- that an English chart asks for its reading and a Finnish one asks for none and
  shows none, in every page and across the language switch;
- that each line's words are the API's own, first sentence and passage;
- that kinds of reading stay open from page to page;
- the Day Master's page, its cycle and ring, and its link after a reload;
- the ring's labels: every point's stage, its branch by pinyin and character, and
  the pillars on it, one to a line, and the Day Master over its pinyin in the
  centre, for the canon's example and for a chart with all four pillars on one
  branch. For every Day Master, the ring is drawn with the four pillars on every
  set of stages they can stand on together (13,650 rings), and no line's ink may
  meet another line, the ring, a point or the figure's edge;
- that links open their page at their line, one step in the history;
- R and the arrow keys;
- that a full panel keeps the page's margins;
- relationship conditions, stem combinations with and without the Day Master,
  and frames;
- the refusal of a reading that does not match its chart, or whose ring lacks a
  branch's pinyin or contradicts the chart's;
- print.

The foundations suite's font, glyph and contrast audits also visit the Day
Master's page, a pillar's and a relationship's with every reading open.

The location suite checks that places sharing a name are told apart by region and
coordinates, that the picked place's coordinates reach the chart and the evolution
explorer, that a slow answer for an earlier query never replaces the list, that a
picked place can be edited and is kept when returning from the chart, and that
explorer links naming the place partly, twice, or only by city and country behave
as documented.

The foundations suite checks the page as a whole, on the landing page, the chart
with hidden stems and Ten Gods, the long-press hint, the relationships list, and
every detail page, in English and Finnish:
every visible text is set in the self-hosted page fonts (and, in Chromium, the
DevTools protocol confirms which font drew every glyph; the stems and branches
must come from the page's own CJK font, and only other CJK characters may come
from a system font), text meets WCAG AA contrast with backgrounds and
opacity composited through every ancestor, the expand chevron and element dots
meet 3:1, card highlights stay within the gap between cards, the page loads
nothing from another origin and nothing fails to load, and the form's date
range, field messages, error region, progress state, headings, display and view
switch labels, and tab titles behave as documented.

The engine-truth suite checks what the chart shows of the engine's own results:
each pillar's identity and characters, the header built from the birth as entered
(in Finnish, times such as 16.30), and the true solar time with its offset from
clock time, dated when it falls on another day. It checks that only a pillar
within 30 minutes of a change is marked, before or after the birth; that every
pillar's exact changes open on demand, naming the solar term or the clock and its
date; that Escape returns focus; and that one detail is open at a time. A chart
whose true solar time cannot be read, or whose pillar changes are missing or
contradict the chart, is not shown. On the Helsinki 00:50 chart (true solar
23:29) the Zi-hour switch appears, sends the other convention, and the Day Master,
pillars, marks, Ten Gods, roots, relationships and roles all follow it and return
with it; charts whose conventions agree show no switch, and a switched chart that
cannot be read sends the form back with the reason. The high-latitude and
solar-term notices appear, and flags that contradict the chart stop it. The
foundations audits also walk the pillar change details, a Zi-hour chart and a
high-latitude chart. They also visit a chart with luck pillars: natal, then with its
luck pillar and ribbon, a decade's page in each phase, and the years before the first
decade.

The design-system suite checks the one grid of the pillars: the stem and branch
rows and the pillar names share top edges and heights across the four pillars,
front and back, in English and Finnish, at widths from 641px to 1440px (and in
pairs on mobile); a wrapped pillar label keeps the names level; the branch
chevron clears its card's text; opened hidden stems share a row in the flow and
cover nothing; and no text on a card or in its hidden stems is clipped or broken
inside a word, in any display, from 320px to 1440px, in both languages.

The workbench suite checks the chart's layout (#19): at 1440×900 every topic keeps
its highlighted cards and its explanation on screen together without scrolling;
the chart moves over once when the panel first opens, not again while topics
change, and back when it closes; below 1200px the panel is a sheet over the foot
of the page, and the chart scrolls clear of it; the display switch shows
characters, Ten Gods or hidden stems on every card; a card turns after half a
second held, and the mouse finds a hint saying so, right above the card; the
chart's language switch asks for the chart again and keeps its display; Edit
keeps the birth and New chart empties the form; and the column headers pair each
plain pillar name with its poetic one, while the panel uses the plain names in
the chart's order.

The arcs suite checks the relationships drawn on the chart (#19). On thirteen
charts the API calculates, from none to ten relationships, with four levels of stem
or branch arcs, every new family of the canon, an arc of three strands and six feet
on one card, at 1440, 1024 and 700px: every relationship has one arc, from the
middle of its first card to the middle of its last, in its line and width (solid,
dashed, dotted or double), standing on the stems or hanging from the branches
within its own row; a triple's middle member has its foot; the feet on one card
stand 6px apart, the strands of one arc 3px, around its middle; relationships on
the same columns nest, each strand 3px inside the one before; and arcs that span
or cross each other stand at different heights, the wider above. It also checks that a chosen relationship darkens its arc and
fades the others until cleared; that opened hidden stems cover the feet passing
behind them (compared pixel for pixel with the arcs hidden) while the arcs keep
their shape; that arcs needing more than the rows hold fail visibly; and, on
desktop and mobile, that the cards stand in the same place with none to all seven
of one chart's relationships. Phones draw no arcs.

The chart links suite checks the chart's address (#19). A new chart's address names
it, and a reload shows the same chart, with its birth in the form for Edit. The open
topic and the display come back in a new tab with nothing stored, in the link's
language. Every kind of topic (season, roots, roles and their pages, relationships
and a chosen one, a pillar's changes) comes back from its link. Back and Forward walk
through the topics, the chart and the form; Edit and New chart are steps of their
own, and an earlier chart is asked for again. The display, the Zi-hour convention
and the language replace the current entry. Links that open no chart say why, keep
a valid birth in the form and leave the form's address. A chart that arrives after
a later step is not drawn. Copy link puts the address on the clipboard and says so,
and says so when the browser refuses. `openLink` in `chart-helpers.mjs` opens a
link as a new tab would, with every chart calculated by the real API.

The keyboard suite checks the chart by keyboard (#19). The eight cards take one tab
stop, the arrows move between them and stop at the edges without scrolling the page,
and Tab comes back to the card used last. Enter and Space open and close a branch's
hidden stems and keep `aria-expanded` in step; on a stem they do nothing. T turns the
card with focus once, even held down, and is only a letter elsewhere; the cards are
named by their pillar and the side they show. A hint above the card with keyboard
focus says its keys; a click shows the pointer's hint instead. Escape closes the open
topic. `?` lists the keys while the chart has focus, and Escape closes only the dialog
and gives focus back. ⌘K or Ctrl+K finds a command and runs it as its control would, a
topic in one step of the history. Every control of the chart is reached by Tab, the
cards at one stop. In WebKit the suite steps with Option+Tab, as Safari does without
Full Keyboard Access.

The panel suite checks what the panel says (#19).
- **Roles is a matrix.** Each role has a drawn mark under the visible and the hidden
  stems (filled, ring or small dot), centred under its column's heading.
  - Each group's heading shows its element's swatch on one line with its name.
  - A role the chart lacks is in the secondary ink.
  - Each role gives its state in words to assistive technology.
- **A stem is a line of text** on every page, with its element's swatch, never a
  box. The chart's highlight stays on the chart.
- **Nothing is said twice.** A role's page names the role once, an occurrence's
  pillar stands beside it, and no label in capitals stands directly over another.
- **Every page reads from the left** and ends with one note in one style.
  - The notes never hold more than 75 characters to the line.
  - Where the page has room (a sheet 1024px wide), they average 60 to 75.
- **Pillar names** in the panel are written as their column headers write them.

The pointing suite checks that the panel points at the chart (#19).
- **Timing.** A line rings on the chart what it names after half a second at rest,
  never sooner, measured in the page. While a ring shows, the next line rings at
  once. None stays once the pointer has left, and after a pause the half second
  applies again.
- **Targets.** Every kind of line rings exactly what the API's records say it names:
  - the season's branch and hidden stems;
  - each role and group, and each visible stem and its roots;
  - each occurrence on a role's page, and each visible stem it leads to;
  - each relationship's cards and arc, and each member of a chosen one.

  An absent role names nothing.
- **Keeping and letting go.** A click or tap keeps a line's ring, even while the pointer
  is on the chart, and a second lets it go. A role's click opens its page and nothing
  rings until the pointer moves. Keyboard focus rings at once.
- **Nothing else changes.** Pointing moves, opens, turns and recolours nothing, keeps
  within half the gap between cards, and leaves no ring behind a closed page.

The output suite checks the chart out of the page (#20).
- **Copy as text.** The copied pillars match the API's record and the cards, year to
  hour. The second line matches the screen's name, true solar time and convention,
  in English and Finnish. In the Zi hour, switching the convention changes both
  lines. A refusal says so. The commands offer Copy as text and Print.
- **Print.** With print media, the chart keeps its eight cards, colours and precision
  line; the controls are gone; the open topic follows below at the page's width;
  and with no topic, nothing follows.
- **Arcs on paper.** Each arc stands on its cards as on screen, and the arcs' rows
  are laid out for paged output: Chromium places absolutely placed grid items
  wrongly there, and emulated print is not paged. A Zi-hour chart prints its
  convention as text.

The theme suite checks the dark theme (#20):
- the system's setting chooses the day's colours or the embers palette, and changes
  them on an open page;
- every card takes its element's dark colours;
- paper keeps the day's colours when the screen is dark.

The foundations suite's contrast audit runs in both themes.

The compare suite checks two charts side by side (#20).
- **Starting.** Compare asks for the second birth, naming the first and starting
  empty; Cancel goes back. The saved charts but the first are listed over the form as
  the library lists them, nothing to mark among them, and one chosen opens the pair.
  The pair's bar is a chart's: Swap sides and Copy link in its Actions menu (pressed
  through it), then Account and Close.
- **The pair.** Both charts' pillars match the API. Each frame keeps only its own
  controls; frames and page are titled; the address names both.
- **Topics and address.** Each chart opens its own topics, and the pair's address
  follows without adding to the history. The pair's link reopens both as they were.
- **Swap, Close and Back.** Swap sides keeps each chart with what is open in it;
  Close goes to the first chart; Back walks the pair, its form, then the first chart.
- **Language and narrow screens.** The language asks both charts again in it, and a
  chart still on its way takes it too; a swap made before a chart has taken it draws
  it in it. On a narrow screen one chart shows at a time, and the switch shows the
  other.
- **One change at a time.** While the page makes sure of the session, before the
  charts are asked for again, the language and the sides take no clicks. A check that
  fails says so, and the comparison stays as it was.
- **Broken links and commands.** A link that names no pair says why. Copy link
  copies the pair, and says so over the comparison. The commands offer Compare on a chart and leave the page's
  actions out of a compared chart.

The luck pillars suite checks a chart asked for with a gender. It runs with the clock
at 7 October 2026, on the design's sample (14 August 1975, 07:45, Helsinki, female).
- **Natal.** The chart opens natal, drawn as the same birth without a gender: every
  pillar, card, panel and arc in the same place, the same room between the topics and
  the pillars, no ribbon and no fifth column, in all three displays, at widths from
  1440px to 700px and on phones.
- **The fifth pillar.** L and the switch show the chosen period beside the Year, with
  the ribbon, and hide them; hidden, the chart is drawn as it was, and focus that was
  on the ribbon, the page or the column goes to the chart's cards. The hint over a card
  stays over it as the chart moves, and as the page opens beside it. The stem leads in
  the stem phase, and the branch in the branch phase with the stem set aside. Its cards
  take the display, the cards' arrows, Enter, T and R. On a phone it stands above the
  two-by-two chart.
- **Keys.** [ ] { } N and L act only while the chart has focus; ? lists them, and a
  chart without a gender has none.
- **Arcs.** The luck pillar's relationships stand in the outer band, from the middle of
  their first card to the middle of the luck card. The narrower stands lower, and a
  frame's middle member stands under it. Their feet stand beyond the natal arcs'
  feet, and the natal arcs keep their depth and their cards. A stem's arc rests in the
  branch phase. A line on the decade's page rings its arc, and a hidden luck pillar
  draws none.
- **Topics.** Roots, Roles and Relationships carry what the period adds while the luck
  pillar shows; natal, they read and stand as the chart's without a gender. The pages add
  the luck branch's roots, the roles it brings, and its relationships, which open with its
  card and arc and close when they stop acting. A link opens one.
- **Asking.** The gender is optional, in both languages. A chart without one asks for
  no luck pillars, shows no ribbon, and its link names no gender.
- **The ribbon.** Each decade by its characters, names, years and starting age, and the
  years before the first, grouped by the direction their branch travels. Today's decade
  and phase are marked. The track scrolls within the ribbon, never the page, and shows
  today's decade on a phone.
- **A decade's page.** Today opens the decade at today's phase. The page names what the
  decade brings, the Day Master's stage and roots on its branch, its relationships with
  the natal chart and when they act, and the elements counted with it. The branch
  phase sets the stem aside. A relationship rings its natal cards, a whole names the
  natal half it takes in, and the pillars do not move.
- **Moving.** The steps walk the luck pillar through the phases in order, stop at the
  ends, and an open page follows them. A chip opens its decade and closes its page, the
  decade staying in the chart, and another topic replaces the page. Escape and Close
  give focus back to the chip. The chips take one tab stop, and arrows move between
  them.
- **Edges.** A child's chart is before its first decade today, an old one is past its
  last, and a birth still to come has no today. A birth seconds from Jingzhe or Lichun,
  within the luck pillars' allowance but not the natal one, has a notice and nominal
  dates; natal, the notice goes with the luck pillar. One within the natal allowance too
  keeps its natal notice.
- **Links, language and commands.** A link names the luck pillar standing in the chart
  and opens the page it names. Edit keeps the gender and New chart clears it. A link to
  a decade the chart lacks, to an unknown gender, or to a page other than the luck
  pillar's, says why. Finnish works, and a change of language keeps the luck pillar
  shown. The commands offer each decade.
- **Readings.** In English a decade's page reads its stem's role, its branch, and the
  Day Master there and its stage; each of its relationships has the canon's line, and
  its page reads its entry, without pairing. A decade that brings what the canon waits
  for quotes the sentence: 戊子 Wu Zi brings the Peak the natal Birth and Storage only
  cradle. A Finnish chart has no readings.
- **Refusal.** Luck pillars that do not hold together stop the chart with a message.

The life grid suite checks the grid under a chart asked for with a gender, while its
luck pillar shows, on the same sample and clock as the luck pillars suite:
- **Its rows.** The years before the first decade, then each decade's two phases,
  grouped by direction with their years; each row's character, name, role and years,
  and what it says to a screen reader. A chart without a gender has no grid, and one
  with a gender has none while natal.
- **Its columns** are the chart's, at widths from 1440px to 700px, and each mark stands
  under the character it touches in the head. A branch's relationships run through
  their decade and a stem's through its stem phase; the first natal member's mark names
  the characters, and a line joins the natal members. Phones draw the lines only.
- **Choosing.** A row chooses its phase everywhere: the chart, the ribbon, the page and
  the address. Pressed again, it closes the page. The head holds the chosen pair, sets
  its stem aside in the branch phase, and rings what the phase's relationships touch;
  the marks of what rests grow quiet.
- **Focus and keys.** A page opened from the grid gives focus back to its row on Escape
  and Close, one opened from the ribbon to its chip. The rows take one tab stop, the
  arrows move between them, and the chart's keys act from them. ? lists the arrows.
- **Today, L and the head.** Today stands in its row. L brings the grid with the luck
  pillar and takes it away, and focus on a row goes to the chart's cards. The head stays
  at the top while the grid scrolls, and the grid reads in Finnish without running past
  the page's edge.
- **Pillars only.** The switch folds the natal columns away and lists the life path,
  each phase's role, years, age, element or Day Master stage and roots; a line chooses
  as a row does. The link names the view, and refuses it without a gender.
- **Paper.** The grid prints after the chart, its head where it stands.

The explorer parameters suite checks the explorer's parameter pane (PR #7):
- **Loading.** The chart is asked for exactly as before; the pane asks for its
  controls only when it opens, and every control shows the value the graph was
  computed with, in its range and step.
- **Recompute.** It sends every value that differs from its default, so what was
  applied stays applied. A change made while one runs waits for the next, even one
  back to the value the chart had; only one runs at a time, and a discard or a reset
  drops the answer on its way.
- **Entries.** Sliders take fractional values and every one moves; an emptied entry
  is marked and sends nothing; a vector's bars rescale to its largest entry; the
  clustering weights stay shares of one, even when one is typed finer than its step.
- **The seed and refusals.** A new seed each run sends and shows a fresh seed; a
  refused recompute says why and leaves the chart and the edits.
- **Layout.** The graph is measured again as the pane opens and closes, on a wide
  screen, where the pane takes the basin column, and on a phone, where it is a
  sheet. Escape closes it; the sample chart has nothing to recompute.

`settled` in `chart-helpers.mjs` waits until nothing moves: a transition that the next
change interrupts counts as done, and one that starts meanwhile is waited for too.
