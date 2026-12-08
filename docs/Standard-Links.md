# Chart links in Standard mode

The address of a chart names the chart on screen, its open topic and its display.
Reloading the page, opening the address in another tab or browser, or sending it
to someone shows the same chart, open at the same place.

## What the address holds

The chart lives in the address's fragment, the part after `#`:

```
/#chart?date=1988-02-04&time=16%3A30&place=Chengdu%2C+Sichuan%2C+China&city=Chengdu&latitude=30.658&longitude=104.066&timezone=Asia%2FShanghai&lang=en
```

- `date`, `time`: the birth as entered, on the place's local clock. Without a known
  time, `time=unknown`: the link opens the [first chart](Standard-First-Chart.md), what
  the date and place settle, and names nothing a chart without its time does not have.
- `place`, `city`: the picked place's full name, shown in the form, and its short
  name, shown in the chart's heading.
- `latitude`, `longitude`, `timezone`: the picked place itself. The chart is
  calculated for these, since place names repeat.
- `lang`: the chart's language, `en` or `zh`. A link made in Finnish (`fi`), which the
  app no longer offers, opens in English.
- `gender`, only when one was given: `female` or `male`. The chart then has its
  [luck pillars](Standard-Luck-Pillars.md).
- `zi`, only when it is not the engine's default: the Zi-hour convention,
  `whole_zi_23`.
- `fold`, only for a time the place's clocks repeat: `0` for its first pass, `1` for
  its second. The form makes no such link; a saved birth that names its pass, opened
  from the library or [Settings](Standard-Settings.md), does, and the chart keeps it for
  the library.
- `display`, only when it is not Characters: `ten-gods` or `hidden-stems`.
- `luck`, only while a luck pillar stands in the chart: `before`, or
  `<decade>/<stem|branch>` such as `5/stem` (see
  [Luck pillars](Standard-Luck-Pillars.md)). It needs `gender`.
- `life`, only while the life grid's view is the pillars alone: `pillars`. It needs
  `gender`. The grid itself shows while the luck pillar does.
- `topic`, only when one is open: `season`, `roots`, `roles`, `roles/<role>`,
  `roles/stem/<pillar>`, `roles/<role>/stem/<pillar>` (a stem's roots reached
  from a role's page), `relationships`, `relationships/<id>` (the API's
  relationship id), `pillar/<pillar>` (a pillar's exact changes), `luck/before`
  or `luck/<decade>/<stem|branch>` (a decade's page at a phase, in a chart with
  a gender), or, in an English or Chinese chart, `day-master` (the Day Master's page of
  [readings](Standard-Readings.md)). Which readings are open is a reader's own
  and not part of the link.

Browsers never send the fragment to the server, so a birth in a link stays out of
server logs. The chart itself is still calculated by the API, which receives the
birth in the body of its request, as it does when the form is used.

## History

- Creating a chart, opening another topic, Edit (a saved chart's correction, at
  `#save?as=correct&chart=<id>&back=chart`) and New chart each add a history
  entry, and Back and Forward step through them. Back from a chart returns to the
  form, with the chart's birth in it. A chart made again from that form keeps the
  chart's Zi-hour convention, and its pass of a repeated hour while its day, time and
  zone are unchanged; New chart starts with neither.
- The language, the Zi-hour convention, the display, the luck pillar and the life
  grid's view replace the current entry.
- A chart reached through Back or Forward is calculated again when another chart
  is on screen. Only the chart of the latest step is drawn: one that arrives after
  a later step is dropped.

Opened without an account, a chart's link shows its
[first chart](Standard-First-Chart.md), with the offer of the whole chart.

## Links that open no chart

A link that names no chart, whose part is missing or not valid, or whose topic
this chart does not have, does not open a chart. The form says why, in the page's
language: which part is missing, not valid or given more than once, each part
named in words as the page would name it (the birth date, the time zone, the open
topic), never as the address spells it; a part no link takes is quoted as the link
has it. The address becomes the form's. The parts of the birth the link gives right
wait in the form, each on its own: the date, the time, the place (whole) and the
gender. A part it gets wrong leaves its field empty. With its whole moment
and place, the form keeps the link's Zi-hour convention too, so Create chart opens the
chart the link meant, in the display it opens in by default.

## The start page in a language

The bare address opens the app in the language kept in this browser, or else in the
browser's own. A link from elsewhere names the language instead, as eightchord.com's
Chinese pages do, so their visitor reads the app in Chinese whatever the browser speaks:

```
/#start?lang=zh
```

- `lang`, the link's one part: `en` or `zh`, the languages the app offers. No link was
  made in Finnish while the app offered it, so `fi` is not one.

The page takes the language and keeps it, as its own switch does, and the address
becomes the bare one, so Back never comes to the link again. The page is then what the
bare address shows: the start page, or, signed in, your chart's day
([Coming back](Standard-Settings.md#coming-back)), in that language. The account's own
language stays as it was. A start link whose part is missing or not valid, given more
than once, or beside a part it does not take, opens the start page in the page's
language, which it leaves as it was; the form says why, as for a chart link (above).

## Comparisons

Two charts side by side have an address of their own, holding both charts' links:
see [Comparing two charts](Standard-Compare.md).

## Today and Settings

A chart's day has an address of its own: `#today?` with the chart's link parts, then
`day`, and `who`, `partner` and `topic` where they apply. See
[Today](Standard-Today.md#its-address). `partner` is the one part that is not a birth: it
is a saved chart's id in the account that opens the link, so in another account it names
none of its charts, and the page says so.
Settings are at `#settings` ([Settings](Standard-Settings.md)).

## Copy link

Copy link, in the bar above the chart, copies the address. A message over the foot
of the page says that it was copied, or that the browser refused. Copy as text copies
the chart itself (see [Copying and printing](Standard-Copy-and-Print.md)).

See [browser regression tests](../tests/browser/README.md): `links.test.mjs`.
