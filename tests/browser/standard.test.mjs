// Run with Node's built-in test runner and an explicitly selected Playwright install.
// The GUI standard pass (2026-11-29): the same kind of thing looks and works one way
// wherever it stands (docs/Developer/Design-Tokens.md, "Controls" and "One of each").
// Every pill speaks in one size; the main action is the strongest thing on its page;
// every field takes one focus; a character comes before its pinyin; a line of parts
// never begins with a dot; Today's dates, names and columns hold together; a couple's
// people wear marks of their own; Settings keeps a place as it is picked; Close is an
// icon on every bar.
import {
  assert, describe, it, engineName, profiles, openLink, settled, withPage, resize, HELSINKI,
} from './chart-helpers.mjs';

const BIRTH = new URLSearchParams({
  date: '1975-08-14', time: '07:45', place: HELSINKI.display, city: HELSINKI.city,
  latitude: String(HELSINKI.latitude), longitude: String(HELSINKI.longitude), timezone: HELSINKI.timezone,
  lang: 'en', gender: 'female',
});
const PLACE = {
  name: HELSINKI.display, city: HELSINKI.city, timezone: HELSINKI.timezone,
  latitude: HELSINKI.latitude, longitude: HELSINKI.longitude,
};
const DAY = '2026-10-07';
const SELF = { date: '1975-08-14', time: '07:45', place: PLACE, gender: 'female', zi: 'split_midnight', mine: true };
const PARTNER = { name: 'Partner', date: '1988-02-04', time: '16:30', place: PLACE, gender: 'male', zi: 'split_midnight' };
// A stem's or a branch's pinyin directly before a character: the order the standard
// turns round (己丑 Ji Chou, never Ji Chou 己丑 nor Ji 己).
const PINYIN_FIRST = /\b(Jia|Yi|Bing|Ding|Wu|Ji|Geng|Xin|Ren|Gui|Zi|Chou|Yin|Mao|Chen|Si|Wei|Shen|You|Xu|Hai) [甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]/;

// Your chart, its partner in a couple, and where you are, written as Settings writes
// them. Every chart saved before is removed first.
async function keepCouple(page) {
  await page.evaluate(async ({ place, self, partner }) => {
    const write = async (method, path, body) => {
      const read = await (await fetch('/api/account/settings')).json();
      const response = await fetch(path, {
        method, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, key: read.key, updated_at: read.updated_at }),
      });
      const value = await response.json();
      if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${JSON.stringify(value)}`);
      return value;
    };
    for (const chart of (await (await fetch('/api/account/settings')).json()).charts) {
      await write('DELETE', `/api/account/charts/${chart.id}`, {});
    }
    await write('PUT', '/api/account/place', { place });
    const mine = await write('POST', '/api/account/charts', self);
    await write('POST', '/api/account/charts', { ...partner, mine: false, couple_with: mine.saved });
  }, { place: PLACE, self: SELF, partner: PARTNER });
}

async function openToday(page) {
  await page.goto(new URL(`/#today?${BIRTH}&day=${DAY}`, process.env.EC_BASE_URL).href);
  await page.locator('#today-body:not(.hidden)').waitFor();
  await page.waitForFunction(() => !document.getElementById('today-view').hasAttribute('aria-busy'));
  await settled(page);
}

// How a control is set, for comparing one with another.
function looks(page, selector) {
  return page.locator(selector).evaluateAll((nodes) => nodes.filter((node) => node.checkVisibility()).map((node) => {
    const s = getComputedStyle(node);
    return { text: node.textContent.trim().slice(0, 24), size: s.fontSize, weight: s.fontWeight, tracking: s.letterSpacing };
  }));
}

for (const profile of profiles) {
  describe(`${engineName} / ${profile.name} / standard`, { concurrency: false }, () => {
    const check = (name, run, options) => it(name, () => withPage(profile, run, options));

    check('every pill speaks in one size, and a chosen one and the main action share the ink', async (page) => {
      await openLink(page, `/#chart?${BIRTH}&luck=5/stem`, { place: HELSINKI });
      const pills = await looks(page, [
        '.segmented button', '.chart-topics .context-toggle', '#relationships-topic', '.library-btn',
        ':root[data-toolbar="words"] #chart-actions-button', '#chart-account',
      ].join(', '));
      assert.ok(pills.length >= 10, `${pills.length} pills read`);
      const odd = pills.filter((pill) => pill.size !== '13px' || pill.weight !== '500' || !['normal', '0px'].includes(pill.tracking));
      assert.deepEqual(odd, []);
      // The main action is filled as a chosen switch is: the ink, the page's tone for words.
      const ink = await page.evaluate(() => {
        const pressed = getComputedStyle(document.querySelector('.segmented button[aria-pressed="true"]'));
        return { background: pressed.backgroundColor, color: pressed.color };
      });
      await page.route('**/api/location_suggest', (route) => route.fulfill({ json: { suggestions: [HELSINKI] } }));
      await page.goto(new URL('/#', process.env.EC_BASE_URL).href);
      await page.locator('#input-view').waitFor({ state: 'visible' });
      const unknown = await looks(page, '#time-unknown');
      assert.deepEqual(unknown.map(({ size, weight }) => [size, weight]), [['13px', '500']]);
      assert.ok(['normal', '0px'].includes(unknown[0].tracking), unknown[0].tracking);
      // The form filled, its main action is available, and stands in the ink.
      await page.locator('#date').fill('1975-08-14');
      await page.locator('#time').fill('07:45');
      await page.locator('#location').fill(HELSINKI.city);
      await page.locator('.location-suggestion').click();
      await page.waitForFunction(() => !document.getElementById('create-chart-btn').disabled);
      await settled(page);
      const main = await page.locator('#create-chart-btn').evaluate((node) => {
        const s = getComputedStyle(node);
        return { background: s.backgroundColor, color: s.color };
      });
      assert.deepEqual(main, ink);
    });

    check('every field a person types in takes one focus', async (page) => {
      await page.goto(new URL('/#', process.env.EC_BASE_URL).href);
      await page.locator('#location').waitFor({ state: 'visible' });
      // Read once the focus has settled: a field eases into it.
      const focus = async (selector) => {
        await page.locator(selector).focus();
        await settled(page);
        return page.locator(selector).evaluate((node) => {
          const s = getComputedStyle(node);
          return { outline: s.outlineStyle, border: s.borderTopColor, shadow: s.boxShadow };
        });
      };
      const form = await focus('#location');
      assert.equal(form.outline, 'none');
      // The commands, from a chart.
      await openLink(page, `/#chart?${BIRTH}`, { place: HELSINKI });
      await page.locator('.pillar-identity[data-pillar="hour"]').focus();
      await page.keyboard.press('Control+k');
      await page.locator('#command-palette[open]').waitFor();
      await settled(page);
      assert.deepEqual(await focus('#palette-input'), form, 'the commands');
      await page.keyboard.press('Escape');
      await page.goto(new URL('/#settings', process.env.EC_BASE_URL).href);
      await page.locator('#settings-location').waitFor({ state: 'visible' });
      assert.deepEqual(await focus('#settings-location'), form, 'Settings');
    });

    check('a character comes before its pinyin on every page of the chart', async (page) => {
      const found = [];
      // Each topic with the luck pillar standing, in the phase its page is read at.
      for (const [topic, luck] of [['season', '5/stem'], ['roots', '5/stem'], ['roles', '5/stem'], ['roles/stem/year', '5/stem'],
        ['pillar/day', '5/stem'], ['day-master', '5/stem'], ['luck/5/branch', '5/branch']]) {
        await openLink(page, `/#chart?${BIRTH}&luck=${luck}&topic=${topic}`, { place: HELSINKI });
        const text = await page.locator('#chart-panel').innerText();
        for (const line of text.split('\n')) if (PINYIN_FIRST.test(line)) found.push(`${topic}: ${line.trim()}`);
      }
      assert.deepEqual(found, []);
    });

    check('the month\'s topic opens a page named as the topic is', async (page) => {
      await openLink(page, `/#chart?${BIRTH}&topic=season`, { place: HELSINKI });
      const topic = (await page.locator('button[data-context="season"]').getAttribute('data-title')).trim();
      assert.equal(await page.locator('#context-detail h3').first().innerText(), topic);
    });

    check('Today: dates, names and columns hold together, and the couple\'s people wear marks of their own', async (page) => {
      await page.goto(new URL('/', process.env.EC_BASE_URL).href);
      await keepCouple(page);
      await openToday(page);
      // A day's date keeps its month and its day on one line, however small its day.
      // Its lines are its text's rects (the date's own box is one, however many lines).
      const dates = await page.locator('.today-day .today-day-date').evaluateAll((nodes) => nodes.map((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
      }));
      assert.ok(dates.length >= 3);
      assert.deepEqual([...new Set(dates)], [1]);
      // The couple's section draws the day's pillar no third time (the page's head and At
      // noon draw it), and each person's mark is a triangle, not a pull's mark.
      assert.equal(await page.locator('#today-couple .today-cards').count(), 0);
      const marks = await page.locator('.today-couple-key, .today-couple .today-scale-marker').evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).clipPath));
      assert.equal(marks.length, 4);
      for (const mark of marks) assert.match(mark, /^polygon/);
      // The relationships' pillars stand in the same columns, their cards one width.
      const figures = await page.locator('#today-in-chart .today-relationship-figure').evaluateAll((nodes) => nodes.map((node) => [
        ...node.querySelectorAll('.today-member-pillar')].map((pillar) => Math.round(pillar.getBoundingClientRect().left))));
      assert.ok(figures.length >= 2, 'two relationships or more');
      for (const at of [0, 1]) assert.equal(new Set(figures.map((figure) => figure[at])).size, 1, `column ${at + 1}: ${figures.map((figure) => figure[at])}`);
      const widths = await page.locator('#today-in-chart .today-cards.is-tiny').evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().width)));
      assert.equal(new Set(widths).size, 1, `card widths ${[...new Set(widths)]}`);
      // A canon line shared by relationships in a row is said once.
      const lines = await page.locator('#today-in-chart .today-relationship').evaluateAll((items) => items.map((item) => item.querySelector('.today-relationship-line')?.textContent ?? null));
      lines.forEach((line, at) => { if (line !== null) assert.notEqual(line, lines[at + 1], `said twice: ${line}`); });
      // An hour with nothing to say shows no dash: the dash is Mixed's mark.
      const dashes = await page.locator('.today-hours tbody td').evaluateAll((cells) => cells.filter((cell) => cell.innerText.trim() === '—').length);
      assert.equal(dashes, 0);
    });

    check('a line of parts never begins with a dot', async (page) => {
      await page.goto(new URL('/', process.env.EC_BASE_URL).href);
      await keepCouple(page);
      await resize(page, { width: 320, height: 720 });
      await openToday(page);
      const { rows, starts } = await page.locator('#today-chart').evaluate((line) => {
        const left = line.getBoundingClientRect().left;
        const range = document.createRange();
        range.selectNodeContents(line);
        return {
          rows: new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size,
          // Each dot is its separator's last character.
          starts: [...line.querySelectorAll('.line-separator')].map((separator) => {
            const text = separator.lastChild;
            const dot = document.createRange();
            dot.setStart(text, text.length - 1);
            dot.setEnd(text, text.length);
            return Math.round(dot.getClientRects()[0].left - left);
          }),
        };
      });
      // At 320px the line wraps, so where it parts is put to the test.
      assert.ok(rows > 1, `the line is ${rows} line(s)`);
      assert.ok(starts.length >= 2, `${starts.length} dots`);
      assert.ok(starts.every((left) => left > 0), `a dot begins a line: ${starts}`);
    });

    check('Settings keeps a place as it is picked, and wears its groups\' names as labels', async (page) => {
      await page.route('**/api/location_suggest', (route) => route.fulfill({ json: { suggestions: [HELSINKI] } }));
      await page.goto(new URL('/', process.env.EC_BASE_URL).href);
      await keepCouple(page);
      await page.goto(new URL('/#settings', process.env.EC_BASE_URL).href);
      await page.locator('#settings-schools-body .settings-school').first().waitFor();
      // Each group's name stands inside its box, under its edge, never set into it.
      const names = await page.locator('.settings-school-name').evaluateAll((nodes) => nodes.map((node) => {
        const s = getComputedStyle(node);
        const box = node.closest('.settings-school-box').getBoundingClientRect();
        return [s.textTransform, s.fontSize, node.getBoundingClientRect().top - box.top >= parseFloat(getComputedStyle(node.closest('.settings-school-box')).paddingTop)];
      }));
      assert.ok(names.length >= 3);
      for (const name of names) assert.deepEqual(name, ['uppercase', '13px', true]);
      assert.equal(await page.locator('#settings-place-save').count(), 0);
      await page.locator('#settings-location').fill('Helsinki');
      await page.locator('#settings-location-suggestions .location-suggestion').click();
      await page.waitForFunction(() => document.getElementById('settings-location').value === '');
      // Saved charts: a chart to add; your own birth only while none is yours.
      await page.goto(new URL('/#charts', process.env.EC_BASE_URL).href);
      await page.locator('#settings-charts-body .saved-item').first().waitFor();
      assert.equal(await page.locator('[data-settings-action="add-new"]').innerText(), 'Add a chart');
      assert.equal(await page.locator('[data-settings-action="add-mine"]').count(), 0);
    });

    check('the library writes a couple as the saved charts\' page does, as a line', async (page) => {
      await page.goto(new URL('/', process.env.EC_BASE_URL).href);
      await keepCouple(page);
      await openToday(page);
      await page.locator('#today-library-btn').click();
      await page.locator('#library-dialog[open]').waitFor();
      await page.locator('#library-list .library-chart').first().waitFor();
      assert.equal(await page.locator('#library-list .saved-mark', { hasText: 'Couple with' }).count(), 0);
      // Each chart of the couple says it on a line of its own: yours, then the partner.
      const couples = await page.locator('#library-list .saved-couple-with').allInnerTexts();
      assert.equal(couples.length, 2);
      assert.equal(couples[0], 'Couple with Partner');
      assert.match(couples[1], /^Couple with /);
    });

    check('Close on a comparison\'s bar is an icon, as on every page and window', async (page) => {
      const pair = (date) => new URLSearchParams({ ...Object.fromEntries(BIRTH), date }).toString();
      await page.goto(new URL(`/#compare?a=${encodeURIComponent(pair('1975-08-14'))}&b=${encodeURIComponent(pair('1988-02-04'))}`, process.env.EC_BASE_URL).href);
      await page.locator('#compare-close').waitFor({ state: 'visible' });
      // Its words are its tip's and a screen reader's: clipped, as Settings' Close keeps its own.
      const words = (selector) => page.locator(selector).evaluate((node) => ({
        icon: node.classList.contains('icon-control'),
        clipped: getComputedStyle(node.querySelector('.control-label')).position === 'absolute',
      }));
      assert.deepEqual(await words('#compare-close'), { icon: true, clipped: true });
      assert.deepEqual(await words('#settings-close'), { icon: true, clipped: true });
    });
  });
}
