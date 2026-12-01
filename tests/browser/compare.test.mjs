// Run with Node's built-in test runner and an explicitly selected Playwright install.
// Stage 5 of the Standard view (#20): two charts side by side. Compare, on a chart, asks
// for the second birth; the pair then shows as two charts, each the chart view embedded in
// a frame of its own, with its own topics. The pair has an address of its own.
import {
  assert, describe, it, engineName, profiles, openChart, settled, withPage, CHENGDU, HELSINKI, press,
} from './chart-helpers.mjs';
import { REPEATED, ASKED, question, asked, choose } from './clock-helpers.mjs';

const SECOND = { date: '1990-05-09', time: '12:00' };

// A chart's pillars as the API gives them, hour to year: stems, then branches.
async function pillarsOf(page, date, time, lang = 'en') {
  const response = await page.request.post(new URL('/api/four_pillars', page.url()).href, {
    data: { date, time, lang, location: { timezone: CHENGDU.timezone, longitude: CHENGDU.longitude, latitude: CHENGDU.latitude } },
  });
  assert.equal(response.status(), 200);
  const pillars = (await response.json()).four_pillars;
  const order = ['hour', 'day', 'month', 'year'];
  return { stems: order.map((name) => pillars[name].stem.chinese).join(''), branches: order.map((name) => pillars[name].branch.chinese).join('') };
}
// What a side's frame shows: its chart's stems and branches, and whether a topic is open.
// Drawn, whether or not its side is the one shown (a narrow screen shows one at a time).
async function side(page, key) {
  const frame = page.frameLocator(`#compare-charts .compare-frame[data-side="${key}"]`);
  await frame.locator('#chart-view:not(.hidden) #pillars .card').first().waitFor({ state: 'attached' });
  return {
    frame,
    stems: await frame.locator('#pillars .card.stem').evaluateAll((cards) => cards.map((card) => card.dataset.char).join('')),
    branches: await frame.locator('#pillars .card.branch').evaluateAll((cards) => cards.map((card) => card.dataset.char).join('')),
    topic: await frame.locator('#context-detail').evaluate((node) => (node.classList.contains('hidden') ? null : node.dataset.topic)),
  };
}
// Both charts drawn: nothing asked of the API is left in flight when a frame goes.
async function bothDrawn(page) {
  await page.locator('#compare-view').waitFor({ state: 'visible' });
  return [await side(page, 'a'), await side(page, 'b')];
}
// A side's chart drawn again in Chinese: its true solar time, written as the chart is
// drawn, reads so. The frame's own words, and the pair's address, take a language at once.
async function drawnInChinese(page, key) {
  await page.frameLocator(`#compare-charts .compare-frame[data-side="${key}"]`)
    .locator('#chart-solar-time').filter({ hasText: /^真太阳时/ }).waitFor({ state: 'attached' });
}
const pairIn = (url) => {
  const params = new URLSearchParams(new URL(url).hash.slice('#compare?'.length));
  return { a: new URLSearchParams(params.get('a') ?? ''), b: params.has('b') ? new URLSearchParams(params.get('b')) : null };
};
// From a chart: Compare, and the second birth (openChart answers the place's search).
async function compareWithSecond(page, lang = 'en') {
  await openChart(page, { lang });
  await askForSecond(page);
}
// On a chart: Compare, and the second birth.
async function askForSecond(page) {
  await press(page, '#compare-btn');
  await page.locator('#compare-note').waitFor({ state: 'visible' });
  await page.locator('#date').fill(SECOND.date);
  await page.locator('#time').fill(SECOND.time);
  await page.locator('#location').fill(CHENGDU.city);
  await page.locator('.location-suggestion').click();
  await page.locator('#create-chart-btn').click();
}

for (const profile of profiles) {
  describe(`${engineName} / ${profile.name} / compare`, { concurrency: false }, () => {
    const check = (name, run) => it(name, { timeout: 90000 }, () => withPage(profile, run));

    if (profile.name === 'desktop') check('a rapid second swap retains chart momentum across frame replacement', async (page) => {
      await compareWithSecond(page);
      await bothDrawn(page);
      await settled(page);
      await press(page, '#compare-swap');
      // Chart a on its way right, pressed again once it carries momentum: some 10px on, a
      // frame or two, and long before its spring turns (about 350 ms on), whatever the check
      // of the session before each swap takes.
      await page.waitForFunction(() => {
        const frame = document.querySelector('.compare-frame[data-flow-key="a"][data-flow-layout]');
        const moving = frame && window.EC_MOTION.value(frame, 'layout');
        if (!moving) return false;
        window.__ecSwapFrom ??= moving.x;
        return moving.x - window.__ecSwapFrom > 10;
      });
      const drift = await page.evaluate(() => new Promise((resolve) => {
        const charts = document.querySelector('#compare-charts');
        const observer = new MutationObserver(() => {
          const frame = charts.querySelector('.compare-frame[data-flow-key="a"]');
          const start = frame.getBoundingClientRect().x;
          observer.disconnect();
          requestAnimationFrame(() => resolve(frame.getBoundingClientRect().x - start));
        });
        observer.observe(charts, { childList: true });
        document.querySelector('#compare-swap').click();
      }));
      // The first swap moves chart a rightward. Reversal decelerates that motion
      // before it turns left; replacing the frame must not restart from rest.
      assert.ok(drift > .1, `The reversed chart lost its rightward momentum: ${drift}px`);
      await settled(page);
    });

    check('Compare asks for the second birth, naming the first, and Cancel goes back to it', async (page) => {
      await openChart(page, { lang: 'en' });
      const first = await page.locator('#chart-date').textContent();
      await press(page, '#compare-btn');
      await page.locator('#compare-note').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#compare-note-text').textContent(), `Second chart, to compare with ${first}`);
      assert.equal(await page.locator('#create-chart-btn').textContent(), 'Compare');
      // A new birth: the form starts empty.
      assert.deepEqual(await page.evaluate(() => ['date', 'time', 'location'].map((id) => document.getElementById(id).value)), ['', '', '']);
      const pair = pairIn(page.url());
      assert.equal(pair.a.get('date'), '1988-02-04');
      assert.equal(pair.b, null);
      await page.locator('#compare-cancel').click();
      await page.locator('#chart-view').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#chart-date').textContent(), first);
      assert.equal(await page.locator('#create-chart-btn').textContent(), 'Create chart');
      assert.equal(await page.locator('#compare-note').isVisible(), false);
    });

    check('the second chart can be a saved one, chosen by its name and birth; the first is not offered', async (page) => {
      await openChart(page, { lang: 'en', gender: 'female' });
      const place = { name: CHENGDU.display, city: CHENGDU.city, timezone: CHENGDU.timezone, latitude: CHENGDU.latitude, longitude: CHENGDU.longitude };
      // The account keeps the chart on screen and one other: only the other is offered.
      const keep = (births) => page.evaluate(async (births) => {
        const write = async (method, path, body) => {
          const read = await (await fetch('/api/account/settings')).json();
          const response = await fetch(path, {
            method, headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...body, key: read.key, updated_at: read.updated_at }),
          });
          if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
        };
        for (const chart of (await (await fetch('/api/account/settings')).json()).charts) {
          await write('DELETE', `/api/account/charts/${chart.id}`, {});
        }
        for (const birth of births) await write('POST', '/api/account/charts', birth);
      }, births);
      await keep([
        { name: 'First', date: '1988-02-04', time: '16:30', gender: 'female', place, zi: 'split_midnight' },
        { name: 'Second', date: SECOND.date, time: SECOND.time, gender: 'male', place, zi: 'split_midnight' },
      ]);
      await press(page, '#compare-btn');
      // Listed as the start page and the library list them, over the form for a new birth.
      await page.locator('#start-charts').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#start-charts-title').textContent(), 'Saved charts');
      assert.deepEqual(await page.locator('#start-charts-list .saved-name').allTextContents(), ['Second']);
      assert.deepEqual(await page.locator('#start-charts-list .saved-birth').allTextContents(), ['May 9, 1990 · 12:00 · Chengdu']);
      assert.equal(await page.locator('#start-charts-list .saved-strip').count(), 1);
      assert.equal(await page.locator('#start-new-title').textContent(), 'New chart');
      // Nothing is marked as yours from here.
      assert.equal(await page.locator('[data-start-mine]').count(), 0);
      assert.equal(await page.locator('#start-charts-note').isHidden(), true);
      await page.locator('#start-charts-list [data-start-chart]').click();
      const [, b] = await bothDrawn(page);
      const expected = await pillarsOf(page, SECOND.date, SECOND.time);
      assert.deepEqual([b.stems, b.branches], [expected.stems, expected.branches]);
      const pair = pairIn(page.url());
      assert.deepEqual([pair.a.get('date'), pair.b.get('date'), pair.b.get('time'), pair.b.get('gender')],
        ['1988-02-04', SECOND.date, SECOND.time, 'male']);
      // Without saved charts other than the first, the form asks for a birth alone.
      await keep([]);
      await page.goto(new URL(`/#compare?${new URLSearchParams({ a: pair.a.toString() })}`, process.env.EC_BASE_URL).href);
      await page.locator('#compare-note').waitFor({ state: 'visible' });
      await settled(page);
      assert.equal(await page.locator('#start-charts').isVisible(), false);
    });

    check('the second birth shows both charts side by side, each the chart view with only its own controls', async (page) => {
      await compareWithSecond(page);
      await bothDrawn(page);
      assert.equal(await page.locator('#input-view').isVisible(), false);
      assert.equal(await page.locator('#chart-view').isVisible(), false);
      const expectedA = await pillarsOf(page, '1988-02-04', '16:30');
      const expectedB = await pillarsOf(page, SECOND.date, SECOND.time);
      const [a, b] = [await side(page, 'a'), await side(page, 'b')];
      // Side by side on a wide screen; on a narrow one, one at a time, the other a switch away.
      const shown = () => page.locator('.compare-frame').evaluateAll((frames) => frames.filter((frame) => frame.checkVisibility()).map((frame) => frame.dataset.side));
      assert.deepEqual(await shown(), profile.name === 'mobile' ? ['a'] : ['a', 'b']);
      assert.equal(await page.locator('#compare-sides').isVisible(), profile.name === 'mobile');
      if (profile.name === 'mobile') {
        await page.locator('#compare-sides button[data-compare-side="b"]').click();
        assert.deepEqual(await shown(), ['b']);
        assert.equal(await page.locator('#compare-sides button[data-compare-side="b"]').getAttribute('aria-pressed'), 'true');
        await b.frame.locator('#chart-view').waitFor({ state: 'visible' });
      }
      assert.deepEqual([a.stems, a.branches], [expectedA.stems, expectedA.branches]);
      assert.deepEqual([b.stems, b.branches], [expectedB.stems, expectedB.branches]);
      // Each frame keeps the chart's own display and Copy as text; the page holds the rest.
      // Copy as text stands in the bar from the actions' box, which the frame sets aside.
      assert.deepEqual(await (profile.name === 'mobile' ? b : a).frame.locator('.chart-tools > *, .chart-tools .bar-menu-items > *')
        .evaluateAll((nodes) => nodes.filter((node) => node.checkVisibility()).map((node) => node.id)),
        ['display-switch', 'copy-text-btn']);
      assert.deepEqual(await page.locator('.compare-frame').evaluateAll((frames) => frames.map((frame) => frame.title)), [
        'Chart 1: February 4, 1988 · 16:30 · Chengdu', 'Chart 2: May 9, 1990 · 12:00 · Chengdu']);
      assert.equal(await page.title(), 'Comparison: February 4, 1988 · 16:30 · Chengdu and May 9, 1990 · 12:00 · Chengdu — Eightchord');
      const pair = pairIn(page.url());
      assert.deepEqual([pair.a.get('date'), pair.b.get('date'), pair.b.get('time')], ['1988-02-04', SECOND.date, SECOND.time]);
    });

    // The two times are an hour apart, and so are their hour pillars.
    for (const [lang, fold] of [['en', 1], ['zh', 0]]) {
      check(`a second birth at a time the clocks repeated is drawn at the time chosen in its frame (${lang})`, async (page) => {
        const where = { timezone: HELSINKI.timezone, latitude: HELSINKI.latitude, longitude: HELSINKI.longitude };
        const charts = [];
        for (const pass of [0, 1]) {
          const response = await page.request.post(new URL('/api/four_pillars', process.env.EC_BASE_URL).href, {
            data: { ...REPEATED, lang, location: { ...where, fold: pass } },
          });
          assert.equal(response.status(), 200);
          const pillars = (await response.json()).four_pillars;
          const order = ['hour', 'day', 'month', 'year'];
          charts.push({ stems: order.map((name) => pillars[name].stem.chinese).join(''), branches: order.map((name) => pillars[name].branch.chinese).join('') });
        }
        assert.notDeepEqual(charts[0], charts[1]);
        // The first chart from its link; Compare, and a second birth in Helsinki, whose
        // clocks went back that night.
        await page.route('**/api/location_suggest', (route) => route.fulfill({ json: { suggestions: [HELSINKI] } }));
        const first = new URLSearchParams({
          date: '1988-02-04', time: '16:30', place: CHENGDU.display, city: CHENGDU.city,
          latitude: String(CHENGDU.latitude), longitude: String(CHENGDU.longitude), timezone: CHENGDU.timezone, lang,
        });
        await page.goto(new URL(`/#chart?${first}`, process.env.EC_BASE_URL).href);
        await page.locator('#chart-view:not(.hidden) #pillars .card').first().waitFor();
        await settled(page);
        await press(page, '#compare-btn');
        await page.locator('#compare-note').waitFor({ state: 'visible' });
        await page.locator('#date').fill(REPEATED.date);
        await page.locator('#time').fill(REPEATED.time);
        await page.locator('#location').fill(HELSINKI.city);
        await page.locator('.location-suggestion').click();
        await page.locator('#create-chart-btn').click();
        // The second chart's frame asks which time it was, in the pair's language (a narrow
        // screen shows one chart at a time: the second's, on its switch).
        await page.locator('#compare-view').waitFor({ state: 'visible' });
        if (profile.name === 'mobile') await page.locator('#compare-sides button[data-compare-side="b"]').click();
        const frame = page.frameLocator('#compare-charts .compare-frame[data-side="b"]');
        await asked(frame);
        assert.deepEqual(await question(frame), ASKED[lang]);
        // The time chosen draws the chart at it, and the pair's address names it.
        await choose(frame, fold);
        await page.waitForFunction((fold) => new URLSearchParams(new URLSearchParams(location.hash.slice('#compare?'.length)).get('b'))
          .get('fold') === String(fold), fold);
        const [a, b] = await bothDrawn(page);
        assert.deepEqual([b.stems, b.branches], [charts[fold].stems, charts[fold].branches]);
        const expectedA = await pillarsOf(page, '1988-02-04', '16:30', lang);
        assert.deepEqual([a.stems, a.branches], [expectedA.stems, expectedA.branches]);
        const pair = pairIn(page.url());
        assert.deepEqual([pair.b.get('date'), pair.b.get('time'), pair.a.get('fold')], [REPEATED.date, REPEATED.time, null]);
        assert.deepEqual(await question(frame), { text: '', passes: null });
      });
    }

    check('each chart opens its own topics, the pair\'s address follows, and nothing is added to the history', async (page) => {
      await openChart(page, { lang: 'en' });
      const a = new URLSearchParams(new URL(page.url()).hash.slice('#chart?'.length));
      const b = new URLSearchParams({ ...Object.fromEntries(a), date: SECOND.date, time: SECOND.time });
      await page.goto(new URL(`/#compare?${new URLSearchParams({ a: a.toString(), b: b.toString() })}`, page.url()).href);
      const [first] = await bothDrawn(page);
      const length = await page.evaluate(() => history.length);
      await first.frame.locator('button[data-context="roots"]').click();
      await first.frame.locator('#context-detail').waitFor({ state: 'visible' });
      await page.waitForFunction(() => new URLSearchParams(new URLSearchParams(location.hash.slice('#compare?'.length)).get('a')).get('topic') === 'roots');
      if (profile.name === 'mobile') await page.locator('#compare-sides button[data-compare-side="b"]').click();
      assert.equal((await side(page, 'b')).topic, null);
      assert.equal(await page.evaluate(() => history.length), length);
      // The pair's link, opened anew, shows both charts and the open topic.
      const link = page.url();
      await page.goto('about:blank');
      await page.goto(link);
      assert.equal((await side(page, 'a')).topic, 'roots');
      assert.equal((await side(page, 'b')).topic, null);
    });

    check('Swap sides keeps each chart with what is open in it; Close goes to the first; Back walks the comparison', async (page) => {
      await compareWithSecond(page);
      const [before] = await bothDrawn(page);
      await before.frame.locator('button[data-context="roots"]').click();
      await page.waitForFunction(() => location.hash.includes('topic%3Droots'));
      await press(page, '#compare-swap');
      // The session is made sure of first; then the charts change sides.
      await page.waitForFunction((date) => {
        const pair = new URLSearchParams(location.hash.slice('#compare?'.length));
        return new URLSearchParams(pair.get('a')).get('date') === date;
      }, SECOND.date);
      if (profile.name === 'mobile') {
        // The chart shown stays the one shown: it is now on the other side.
        assert.equal(await page.locator('#compare-sides button[data-compare-side="b"]').getAttribute('aria-pressed'), 'true');
        await page.locator('#compare-sides button[data-compare-side="a"]').click();
      }
      const a = await side(page, 'a');
      if (profile.name === 'mobile') await page.locator('#compare-sides button[data-compare-side="b"]').click();
      const b = await side(page, 'b');
      assert.equal(b.stems, before.stems);
      assert.equal(b.topic, 'roots');
      assert.notEqual(a.stems, before.stems);
      const pair = pairIn(page.url());
      assert.equal(pair.a.get('date'), SECOND.date);
      assert.equal(pair.b.get('topic'), 'roots');
      await page.locator('#compare-close').click();
      await page.locator('#chart-view').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#compare-view').isVisible(), false);
      assert.equal(await page.locator('#pillars .card.stem').evaluateAll((cards) => cards.map((card) => card.dataset.char).join('')), a.stems);
      // Back: the comparison, the form for its second chart, then the first chart.
      await page.goBack();
      await bothDrawn(page);
      await page.goBack();
      await page.locator('#compare-note').waitFor({ state: 'visible' });
      await page.goBack();
      await page.locator('#chart-view').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#chart-date').textContent(), 'February 4, 1988 · 16:30 · Chengdu');
    });

    check('the comparison\'s language asks both charts again in it', async (page) => {
      await compareWithSecond(page);
      await bothDrawn(page);
      await page.locator('#compare-language button[data-compare-lang="zh"]').click();
      await page.waitForFunction(() => {
        const pair = new URLSearchParams(location.hash.slice('#compare?'.length));
        return ['a', 'b'].every((key) => new URLSearchParams(pair.get(key)).get('lang') === 'zh');
      });
      for (const key of ['a', 'b']) await drawnInChinese(page, key);
      assert.equal(await page.locator('#compare-close').textContent(), '关闭对照');
      assert.equal(await page.locator('#compare-language button[data-compare-lang="zh"]').getAttribute('aria-pressed'), 'true');
      for (const key of ['a', 'b']) {
        if (profile.name === 'mobile') await page.locator(`#compare-sides button[data-compare-side="${key}"]`).click();
        const { frame } = await side(page, key);
        assert.equal(await frame.locator('html').getAttribute('lang'), 'zh-Hans');
        assert.match(await frame.locator('#chart-solar-time').textContent(), /^真太阳时/);
      }
    });

    check('the comparison\'s language, set while a chart is still on its way, is that chart\'s too', async (page) => {
      await openChart(page, { lang: 'en' });
      // The second chart's first answer is held, before openChart's route asks the API.
      let release;
      const held = new Promise((resolve) => { release = resolve; });
      let reached;
      const holding = new Promise((resolve) => { reached = resolve; });
      const asked = [];
      await page.route('**/api/four_pillars', async (route) => {
        const body = route.request().postDataJSON();
        if (body.date === SECOND.date) {
          asked.push(body.lang);
          if (asked.length === 1) {
            reached();
            await held;
          }
        }
        return route.fallback();
      });
      await askForSecond(page);
      await page.locator('#compare-view').waitFor({ state: 'visible' });
      await side(page, 'a');
      await holding;
      await page.locator('#compare-language button[data-compare-lang="zh"]').click();
      await drawnInChinese(page, 'a');
      // The second chart's answer, in English, comes after: it is asked for again in Chinese.
      release();
      await drawnInChinese(page, 'b');
      assert.deepEqual(asked, ['en', 'zh']);
      const pair = pairIn(page.url());
      assert.deepEqual([pair.a.get('lang'), pair.b.get('lang')], ['zh', 'zh']);
      if (profile.name === 'mobile') await page.locator('#compare-sides button[data-compare-side="b"]').click();
      const { frame } = await side(page, 'b');
      assert.equal(await frame.locator('html').getAttribute('lang'), 'zh-Hans');
      assert.match(await frame.locator('#chart-solar-time').textContent(), /^真太阳时/);
    });

    check('while the session is made sure of, the comparison takes no other change: one is made at a time', async (page) => {
      await compareWithSecond(page);
      await bothDrawn(page);
      // The page's check of the session, before the frames ask again, is held.
      let release;
      const held = new Promise((resolve) => { release = resolve; });
      let reached;
      const holding = new Promise((resolve) => { reached = resolve; });
      let checks = 0;
      await page.route((url) => url.pathname === '/api/account', async (route) => {
        if (route.request().method() === 'GET' && route.request().frame() === page.mainFrame()) {
          checks += 1;
          reached();
          await held;
        }
        return route.fallback();
      });
      await press(page, '#compare-swap');
      await holding;
      assert.equal(await page.locator('#compare-view').getAttribute('aria-busy'), 'true');
      // Meanwhile neither the sides nor the language take a click.
      await press(page, '#compare-swap');
      await page.locator('#compare-language button[data-compare-lang="zh"]').click();
      release();
      await page.waitForFunction(() => !document.getElementById('compare-view').hasAttribute('aria-busy'));
      await bothDrawn(page);
      // The sides changed once, in the language they were in.
      const pair = pairIn(page.url());
      assert.deepEqual([pair.a.get('date'), pair.b.get('date')], [SECOND.date, '1988-02-04']);
      assert.deepEqual([pair.a.get('lang'), pair.b.get('lang')], ['en', 'en']);
      assert.equal(await page.locator('#compare-language button[data-compare-lang="en"]').getAttribute('aria-pressed'), 'true');
      assert.equal(checks, 1);
      // Then it takes a change again.
      await page.locator('#compare-language button[data-compare-lang="zh"]').click();
      for (const key of ['a', 'b']) await drawnInChinese(page, key);
    });

    check('a check of the session that fails says so, and the comparison stays as it was', async (page) => {
      await compareWithSecond(page);
      await bothDrawn(page);
      // The server fails the page's first check of the session.
      let failed = false;
      await page.route((url) => url.pathname === '/api/account', async (route) => {
        if (!failed && route.request().method() === 'GET' && route.request().frame() === page.mainFrame()) {
          failed = true;
          return route.fulfill({ status: 500, json: { detail: 'Internal Server Error' } });
        }
        return route.fallback();
      });
      await press(page, '#compare-swap');
      const toast = page.locator('.toast.is-error');
      await toast.waitFor({ state: 'visible' });
      assert.equal(await toast.textContent(), 'The server answered 500. Try again.');
      await page.waitForFunction(() => !document.getElementById('compare-view').hasAttribute('aria-busy'));
      const pair = pairIn(page.url());
      assert.deepEqual([pair.a.get('date'), pair.b.get('date')], ['1988-02-04', SECOND.date]);
      // Asked again, the sides change.
      await press(page, '#compare-swap');
      await page.waitForFunction((date) => {
        const pair = new URLSearchParams(location.hash.slice('#compare?'.length));
        return new URLSearchParams(pair.get('a')).get('date') === date;
      }, SECOND.date);
      await bothDrawn(page);
    });

    check('a swap made before a chart has taken the comparison\'s new language draws it in that language', async (page) => {
      await compareWithSecond(page);
      await bothDrawn(page);
      // The first chart's answer in Chinese never comes: its frame goes with the swap.
      let withhold;
      const withheld = new Promise((resolve) => { withhold = resolve; });
      let held = false;
      await page.route('**/api/four_pillars', async (route) => {
        const body = route.request().postDataJSON();
        if (!held && body.date === '1988-02-04' && body.lang === 'zh') {
          held = true;
          withhold();
          return;
        }
        return route.fallback();
      });
      await page.locator('#compare-language button[data-compare-lang="zh"]').click();
      // The address names the language at once, before the charts are drawn again in it.
      await page.waitForFunction(() => {
        const pair = new URLSearchParams(location.hash.slice('#compare?'.length));
        return ['a', 'b'].every((key) => new URLSearchParams(pair.get(key)).get('lang') === 'zh');
      });
      await withheld;
      await press(page, '#compare-swap');
      await page.waitForFunction((date) => {
        const pair = new URLSearchParams(location.hash.slice('#compare?'.length));
        return new URLSearchParams(pair.get('a')).get('date') === date;
      }, SECOND.date);
      await bothDrawn(page);
      for (const key of ['a', 'b']) {
        if (profile.name === 'mobile') await page.locator(`#compare-sides button[data-compare-side="${key}"]`).click();
        const { frame } = await side(page, key);
        assert.equal(await frame.locator('html').getAttribute('lang'), 'zh-Hans');
        assert.match(await frame.locator('#chart-solar-time').textContent(), /^真太阳时/);
      }
      const pair = pairIn(page.url());
      assert.deepEqual([pair.a.get('lang'), pair.b.get('lang')], ['zh', 'zh']);
    });

    check('a comparison link that names no pair says why, and Copy link copies the pair', async (page) => {
      await page.addInitScript(() => {
        window.__copied = [];
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.__copied.push(text); } } });
      });
      await compareWithSecond(page);
      await bothDrawn(page);
      await press(page, '#compare-copy-link');
      await page.waitForFunction(() => document.querySelector('.toast').textContent === 'Comparison link copied');
      // Said where it shows: over the comparison, which hides the chart view.
      assert.equal(await page.locator('.toast').isVisible(), true);
      assert.deepEqual(await page.evaluate(() => window.__copied), [page.url()]);
      for (const [hash, why] of [
        ['#compare?b=date%3D1990-05-09', 'Chart 1 is missing'],
        ['#compare?a=date%3D1990-13-40', 'the birth date is not valid'],
        ['#compare?a=x&c=1', 'the app does not know its part “c”'],
      ]) {
        await page.goto(new URL(`/${hash}`, page.url()).href);
        await page.locator('#form-error').waitFor({ state: 'visible' });
        assert.equal(await page.locator('#form-error').textContent(), `This link does not open a chart: ${why}.`, hash);
        assert.equal(await page.locator('#compare-view').isVisible(), false);
        assert.equal(new URL(page.url()).hash, '');
      }
    });

    check('the commands offer Compare on a chart, and leave the page\'s actions out of a compared chart', async (page) => {
      await compareWithSecond(page);
      const [{ frame }] = await bothDrawn(page);
      await frame.locator('#pillars .card.stem').first().click();
      await page.keyboard.press('Control+k');
      const inFrame = await frame.locator('#palette-list .palette-label').allTextContents();
      for (const left of ['Compare', 'Edit', 'New chart', 'Copy link', 'Evolution', '中文']) assert.ok(!inFrame.includes(left), `${left} in ${inFrame}`);
      assert.ok(inFrame.includes('Copy as text') && inFrame.includes('Print'), inFrame.join(', '));
      await page.keyboard.press('Escape');
      await page.locator('#compare-close').click();
      await page.locator('#chart-view').waitFor({ state: 'visible' });
      await settled(page);
      await page.keyboard.press('Control+k');
      assert.ok((await page.locator('#palette-list .palette-label').allTextContents()).includes('Compare'));
    });
  });
}
