// Run with Node's built-in test runner and an explicitly selected Playwright install.
// Covers picking the birth place and handing it to the chart and the explorer.
import assert from 'node:assert/strict';
import { before, after, describe } from 'node:test';
import { newAccount, deleteAccount, signInPage } from './account-helpers.mjs';
import { press } from './bar-helpers.mjs';
import { REPEATED, SKIPPED, ASKED, question, asked, choose } from './clock-helpers.mjs';
import { profiles, it } from './profiles.mjs';

const moduleName = process.env.EC_PLAYWRIGHT_MODULE;
const baseURL = process.env.EC_BASE_URL;
const engineName = process.env.EC_BROWSER;
assert.ok(moduleName, 'Set EC_PLAYWRIGHT_MODULE to playwright or its index.mjs path.');
assert.ok(baseURL, 'Set EC_BASE_URL to the app under test.');
assert.ok(['chromium', 'webkit'].includes(engineName), 'Set EC_BROWSER to chromium or webkit.');
const playwright = await import(moduleName);
let browser;
// Charts need an account: the suite signs in to one of its own, which every page gets.
let account;
// A run whose name pattern matches none of a file's tests reaches `after` while `before`
// is still under way, so `after` waits for it to settle (its failure is `before`'s to
// report): the browser it launches is closed, and the run ends.
let setup = null;
before(() => {
  setup = (async () => {
    browser = await playwright[engineName].launch({ headless: true });
    account = await newAccount(playwright);
  })();
  return setup;
});
after(async () => {
  await Promise.allSettled([setup]);
  if (account) await deleteAccount(playwright, account);
  if (browser) await browser.close();
});

// Suggestions as /api/location_suggest returns them, from open-meteo results (2026-09-25).
function place(city, region, country, timezone, latitude, longitude) {
  const display = [city, region, country].filter(Boolean).join(', ');
  return { city, region, country, timezone, latitude, longitude, display };
}
const CHENGDU_SICHUAN = place('Chengdu', 'Sichuan', 'China', 'Asia/Shanghai', 30.66667, 104.06667);
const CHENGDU_JIANGXI = place('Chengdu', 'Jiangxi', 'China', 'Asia/Shanghai', 26.36828, 115.34289);
const CHENGDU_JIAN = place('Chengdu', 'Jiangxi', 'China', 'Asia/Shanghai', 26.983, 114.207);
const ZHENGZHOU = place('Zhengzhou', 'Henan', 'China', 'Asia/Shanghai', 34.75778, 113.64861);
const HELSINKI = place('Helsinki', 'Uusimaa', 'Finland', 'Europe/Helsinki', 60.16952, 24.93545);
const SUGGESTIONS = {
  // The partial query ranks another city first.
  Cheng: [ZHENGZHOU, CHENGDU_SICHUAN],
  Chengdu: [CHENGDU_SICHUAN, CHENGDU_JIANGXI, CHENGDU_JIAN],
  // A full list: eight settlements, the most the page asks for.
  Chengd: [
    CHENGDU_SICHUAN,
    place('Chengde', 'Hebei', 'China', 'Asia/Shanghai', 40.9519, 117.95883),
    place('Chengdi', 'Shanxi', 'China', 'Asia/Shanghai', 36.71667, 113.1),
    place('Xiabancheng', 'Hebei', 'China', 'Asia/Shanghai', 40.77028, 118.16972),
    place('Chengde', 'Jilin', 'China', 'Asia/Shanghai', 43.24478, 126.06567),
    place('Chengde', 'Taiwan', 'Taiwan', 'Asia/Taipei', 22.6105, 120.60327),
    place('Chengdi', 'Fujian', 'China', 'Asia/Shanghai', 26.13078, 116.96451),
    place('Chengdi', 'Jiangxi', 'China', 'Asia/Shanghai', 26.14101, 116.07928),
  ],
  Helsinki: [HELSINKI],
};

const locationOf = ({ timezone, latitude, longitude }) => ({ timezone, latitude, longitude });

// Only geocoding is stubbed; charts and explorer graphs are calculated by the real API.
async function stubSuggestions(page, delays = {}) {
  await page.route('**/api/location_suggest', async (route) => {
    const { query } = route.request().postDataJSON();
    if (delays[query]) await new Promise((resolve) => setTimeout(resolve, delays[query]));
    await route.fulfill({ json: { suggestions: SUGGESTIONS[query] ?? [] } });
  });
}

async function rows(page) {
  return page.locator('.location-suggestion').evaluateAll((buttons) => buttons.map((button) => [
    button.querySelector('.location-suggestion-city').textContent,
    button.querySelector('.location-suggestion-meta').textContent,
  ]));
}

async function search(page, query, firstDisplay) {
  await page.locator('#location').fill(query);
  await page.waitForFunction(({ query, firstDisplay }) =>
    document.getElementById('location').value === query
    && !document.getElementById('location-suggestions').classList.contains('hidden')
    && document.querySelector('.location-suggestion-city')?.textContent === firstDisplay,
  { query, firstDisplay });
}

// The page at rest: the list's entrance (motion.js) has ended, so the list stands where it
// hangs, not on its way there.
async function settled(page) {
  await page.waitForFunction(() => !window.EC_MOTION.active());
}

async function createChart(page) {
  const request = page.waitForRequest('**/api/four_pillars');
  await page.locator('#create-chart-btn').click();
  const body = (await request).postDataJSON();
  await page.locator('#chart-view').waitFor({ state: 'visible' });
  return body;
}

async function hourPillar(page) {
  return page.evaluate(() => ['stem', 'branch']
    .map((kind) => document.querySelector(`#pillars .card.${kind}[data-pillar="hour"]`).dataset.char)
    .join(''));
}

async function formState(page) {
  return page.evaluate(() => ({
    value: document.getElementById('location').value,
    status: document.getElementById('location-status').textContent,
    found: document.getElementById('location-status').classList.contains('is-found'),
    createDisabled: document.getElementById('create-chart-btn').disabled,
  }));
}

for (const profile of profiles) {
  describe(`${engineName} / ${profile.name} / location`, { concurrency: false }, () => {
    const check = (name, run) => it(name, { timeout: 30000 }, async () => {
      const { name: _name, ...options } = profile;
      const page = await browser.newPage(options);
      await signInPage(page, account);
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      try {
        await run(page);
        assert.deepEqual(errors, [], 'Uncaught browser errors');
      } finally {
        await page.close();
      }
    });

    check('picking a place keeps the form still and uses the same quiet ink in Settings', async (page) => {
      await stubSuggestions(page);
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme });
        for (const lang of ['en', 'zh']) {
          await page.goto(baseURL);
          await page.locator(`[data-lang="${lang}"]`).click();
          await page.evaluate(() => document.fonts.ready);
          const geometry = () => page.locator('#date, #time, #location, .gender-group, #create-chart-btn')
            .evaluateAll((elements) => elements.map((element) => {
              const { x, y, width, height } = element.getBoundingClientRect();
              return { x, y, width, height };
            }));
          const before = await geometry();
          await search(page, 'Helsinki', HELSINKI.display);
          const suggestionInk = await page.locator('.location-suggestion-meta').first()
            .evaluate((element) => getComputedStyle(element).color);
          await page.locator('#location').press('ArrowDown');
          await page.locator('#location').press('Enter');
          assert.equal((await formState(page)).found, true);
          assert.deepEqual(await geometry(), before, `${lang} / ${colorScheme}: picking must not move the form`);
          const pickedInk = await page.locator('#location-status').evaluate((element) => getComputedStyle(element).color);
          assert.equal(pickedInk, suggestionInk, 'picked coordinates use the suggestions’ secondary ink');
          await page.locator('#location').fill('');
          assert.deepEqual(await geometry(), before, 'clearing must not move the form');

          await page.goto(new URL('/#settings', baseURL).href);
          await page.locator('#settings-view').waitFor({ state: 'visible' });
          await page.waitForFunction(() => !document.getElementById('settings-view').hasAttribute('aria-busy'));
          await page.locator('#settings-location').fill('Helsinki');
          await page.locator('#settings-location-suggestions .location-suggestion').click();
          assert.equal(await page.locator('#settings-location-status').evaluate((element) => getComputedStyle(element).color),
            pickedInk, 'Settings uses the same location ink');
        }
      }
    });

    check('a Chinese page looks a place up in Chinese, and names it and its coordinates so', async (page) => {
      // As /api/location_suggest answers a Chinese page (2026-11-30).
      const dalian = { city: '大连市', region: '辽宁', country: '中国', timezone: 'Asia/Shanghai',
        latitude: 38.91222, longitude: 121.60222, display: '大连市，辽宁，中国' };
      const asked = [];
      await page.route('**/api/location_suggest', async (route) => {
        asked.push(route.request().postDataJSON());
        await route.fulfill({ json: { suggestions: [dalian] } });
      });
      await page.goto(baseURL);
      await page.locator('[data-lang="zh"]').click();
      await search(page, '大连', dalian.display);
      assert.deepEqual(asked.at(-1), { query: '大连', limit: 8, language: 'zh' });
      assert.deepEqual(await rows(page), [['大连市，辽宁，中国', '北纬 38.91°，东经 121.60° · Asia/Shanghai']]);
      await page.locator('.location-suggestion').click();
      assert.equal((await formState(page)).status, '大连市 · 北纬 38.91°，东经 121.60° · Asia/Shanghai');
      // Settings' search asks in the page's language too.
      await page.goto(new URL('/#settings', baseURL).href);
      await page.locator('#settings-view').waitFor({ state: 'visible' });
      await page.waitForFunction(() => !document.getElementById('settings-view').hasAttribute('aria-busy'));
      await page.locator('#settings-location').fill('大连');
      await page.locator('#settings-location-suggestions .location-suggestion').waitFor();
      assert.deepEqual(asked.at(-1), { query: '大连', limit: 8, language: 'zh' });
    });

    check('a birth time the clocks skipped or repeated is said in the page’s language', async (page) => {
      await stubSuggestions(page);
      // Helsinki's clocks went forward from 03:00 on 2020-03-29, and back from 04:00 on
      // 2020-10-25: the API names which, and the page says it in its own words. Only a
      // repeated time is asked which of its two times it was.
      const skipped = {
        en: 'That clock time did not happen there that day: the clocks went forward past it. Check the birth time.',
        zh: '当天当地没有这个钟表时间：时钟拨快，跳过了它。请检查出生时间。',
      };
      for (const lang of ['en', 'zh']) {
        await page.goto(baseURL);
        await page.locator(`[data-lang="${lang}"]`).click();
        await search(page, 'Helsinki', HELSINKI.display);
        await page.locator('.location-suggestion').click();
        for (const [birth, clock] of [[SKIPPED, 'skipped'], [REPEATED, 'repeated']]) {
          await page.locator('#date').fill(birth.date);
          await page.locator('#time').fill(birth.time);
          const answer = page.waitForResponse('**/api/four_pillars');
          await page.locator('#create-chart-btn').click();
          assert.equal((await (await answer).json()).clock, clock);
          const said = clock === 'skipped' ? { text: skipped[lang], passes: null } : ASKED[lang];
          await page.waitForFunction((text) => document.getElementById('form-error').textContent === text, said.text);
          assert.deepEqual(await question(page), said);
        }
      }
    });

    // The two times are an hour apart, and so are their charts' hour pillars.
    for (const [lang, fold] of [['en', 1], ['zh', 0]]) {
      check(`a birth time the clocks repeated is charted at the time the reader chooses (${lang})`, async (page) => {
        await stubSuggestions(page);
        const hours = [];
        for (const pass of [0, 1]) {
          const response = await page.request.post(new URL('/api/four_pillars', baseURL).href, {
            data: { ...REPEATED, location: { ...locationOf(HELSINKI), fold: pass } },
          });
          assert.equal(response.status(), 200);
          const { hour } = (await response.json()).four_pillars;
          hours.push(`${hour.stem.chinese}${hour.branch.chinese}`);
        }
        assert.notEqual(hours[0], hours[1]);
        await page.goto(baseURL);
        await page.locator(`[data-lang="${lang}"]`).click();
        await search(page, 'Helsinki', HELSINKI.display);
        await page.locator('.location-suggestion').click();
        await page.locator('#date').fill(REPEATED.date);
        await page.locator('#time').fill(REPEATED.time);
        await page.locator('#create-chart-btn').click();
        await asked(page);
        assert.deepEqual(await question(page), ASKED[lang]);
        // In a language chosen meanwhile, the question and its passes are said in it.
        const other = lang === 'en' ? 'zh' : 'en';
        await page.locator(`[data-lang="${other}"]`).click();
        assert.deepEqual(await question(page), ASKED[other]);
        await page.locator(`[data-lang="${lang}"]`).click();
        assert.deepEqual(await question(page), ASKED[lang]);
        // An edit is a new attempt: another time, and the question goes with it, as it does
        // when the time is made unknown; it comes again when the time is charted again.
        await page.locator('#time').fill('03:45');
        assert.deepEqual(await question(page), { text: '', passes: null });
        await page.locator('#time').fill(REPEATED.time);
        await page.locator('#create-chart-btn').click();
        await asked(page);
        await page.locator('#time-unknown').click();
        assert.deepEqual(await question(page), { text: '', passes: null });
        await page.locator('#time-unknown').click();
        await page.locator('#time').fill(REPEATED.time);
        await page.locator('#create-chart-btn').click();
        await asked(page);
        // The time chosen charts the same birth at it, and the chart's address names it.
        const request = page.waitForRequest('**/api/four_pillars');
        await choose(page, fold);
        const body = (await request).postDataJSON();
        assert.deepEqual([body.date, body.time, body.lang, body.location], [REPEATED.date, REPEATED.time, lang, { ...locationOf(HELSINKI), fold }]);
        await page.locator('#chart-view').waitFor({ state: 'visible' });
        assert.equal(await hourPillar(page), hours[fold]);
        assert.equal(await page.evaluate(() => new URLSearchParams(location.hash.split('?')[1]).get('fold')), String(fold));
        assert.deepEqual(await question(page), { text: '', passes: null });
      });
    }

    check('a refusal that comes back after the birth was edited asks nothing of the edited birth', async (page) => {
      await stubSuggestions(page);
      await page.goto(baseURL);
      await page.locator('[data-lang="en"]').click();
      await search(page, 'Helsinki', HELSINKI.display);
      await page.locator('.location-suggestion').click();
      await page.locator('#date').fill(REPEATED.date);
      await page.locator('#time').fill(REPEATED.time);
      // The refusal of 03:30 is held back until the time has been changed to 03:45, which
      // the clocks repeated too: an answer to it would chart 03:45 at a time asked of 03:30.
      let release;
      const held = new Promise((resolve) => { release = resolve; });
      await page.route('**/api/four_pillars', async (route) => {
        const response = await route.fetch();
        await held;
        await route.fulfill({ response });
      });
      const answered = page.waitForResponse('**/api/four_pillars');
      await page.locator('#create-chart-btn').click();
      await page.locator('#chart-form[aria-busy="true"]').waitFor({ state: 'attached' });
      await page.locator('#time').fill('03:45');
      release();
      assert.equal((await (await answered).json()).clock, 'repeated');
      await page.locator('#chart-form:not([aria-busy])').waitFor({ state: 'attached' });
      assert.deepEqual(await question(page), { text: '', passes: null });
      // Asked of the time the form holds, the question comes, and its answer charts that time.
      await page.unroute('**/api/four_pillars');
      await page.locator('#create-chart-btn').click();
      await asked(page);
      const request = page.waitForRequest('**/api/four_pillars');
      await choose(page, 1);
      const body = (await request).postDataJSON();
      assert.deepEqual([body.date, body.time, body.location.fold], [REPEATED.date, '03:45', 1]);
      await page.locator('#chart-view').waitFor({ state: 'visible' });
    });

    // A chart's link made by hand that names no time of a birth time the clocks repeated:
    // the form, holding its birth, asks which time it was, and the chart opens at it.
    for (const [lang, fold] of [['en', 0], ['zh', 1]]) {
      check(`a chart link that names no time of a birth time the clocks repeated asks which, and opens at it (${lang})`, async (page) => {
        const link = new URLSearchParams({
          ...REPEATED, place: HELSINKI.display, city: HELSINKI.city, latitude: String(HELSINKI.latitude),
          longitude: String(HELSINKI.longitude), timezone: HELSINKI.timezone, lang,
        });
        await page.goto(`${baseURL}/#chart?${link}`);
        await asked(page);
        assert.deepEqual(await question(page), ASKED[lang]);
        assert.deepEqual(await page.locator('#date, #time, #location').evaluateAll((fields) => fields.map((field) => field.value)),
          [REPEATED.date, REPEATED.time, HELSINKI.display]);
        const request = page.waitForRequest('**/api/four_pillars');
        await choose(page, fold);
        assert.deepEqual((await request).postDataJSON().location, { ...locationOf(HELSINKI), fold });
        await page.locator('#chart-view').waitFor({ state: 'visible' });
        assert.equal(await page.evaluate(() => new URLSearchParams(location.hash.split('?')[1]).get('fold')), String(fold));
      });
    }

    check('places sharing a name are told apart and the picked one is charted', async (page) => {
      await stubSuggestions(page);
      await page.goto(baseURL);
      await page.locator('[data-lang="en"]').click();
      await page.locator('#date').fill('1988-02-04');
      await page.locator('#time').fill('15:40');
      await search(page, 'Chengdu', CHENGDU_SICHUAN.display);
      assert.deepEqual(await rows(page), [
        ['Chengdu, Sichuan, China', '30.67° N, 104.07° E · Asia/Shanghai'],
        ['Chengdu, Jiangxi, China', '26.37° N, 115.34° E · Asia/Shanghai'],
        ['Chengdu, Jiangxi, China', '26.98° N, 114.21° E · Asia/Shanghai'],
      ]);
      await page.locator('.location-suggestion').nth(1).click();
      assert.deepEqual(await formState(page), {
        value: 'Chengdu, Jiangxi, China',
        status: 'Chengdu\u00a0· 26.37° N, 115.34° E\u00a0· Asia/Shanghai',
        found: true,
        createDisabled: false,
      });
      const body = await createChart(page);
      assert.deepEqual(body.location, locationOf(CHENGDU_JIANGXI));
      assert.equal('city' in body || 'country' in body, false);
      // True solar time is 15:07 there; the Sichuan Chengdu would give 14:22, a 未 hour.
      assert.equal(await hourPillar(page), '壬申');
      assert.match(await page.locator('#chart-date').textContent(), / · Chengdu$/);
    });

    check('a slower answer for an earlier query never replaces the list', async (page) => {
      await stubSuggestions(page, { Cheng: 1500 });
      const aborted = [];
      page.on('requestfailed', (request) => {
        if (request.url().endsWith('/api/location_suggest')) aborted.push(request.postDataJSON().query);
      });
      await page.goto(baseURL);
      await page.locator('[data-lang="en"]').click();
      await page.evaluate(() => {
        // Every list the page shows, with the text it was shown under. A list is shown as its
        // options are written and its `hidden` class goes. Its entrance (motion.js) then
        // writes its style and its motion attributes on every frame, which shows no list.
        window.shownLists = [];
        const list = document.getElementById('location-suggestions');
        new MutationObserver(() => {
          const first = list.querySelector('.location-suggestion-city');
          if (!list.classList.contains('hidden') && first) {
            window.shownLists.push([document.getElementById('location').value, first.textContent]);
          }
        }).observe(list, { childList: true, attributes: true, attributeFilter: ['class'], subtree: true });
      });
      const partial = page.waitForRequest((request) => request.url().endsWith('/api/location_suggest')
        && request.postDataJSON().query === 'Cheng');
      await page.locator('#location').fill('Cheng');
      await partial;
      await search(page, 'Chengdu', CHENGDU_SICHUAN.display);
      await page.waitForTimeout(2000);
      assert.deepEqual(aborted, ['Cheng']);
      assert.deepEqual(await page.evaluate(() => window.shownLists), [['Chengdu', CHENGDU_SICHUAN.display]]);
      assert.equal(await page.locator('#location-status').textContent(), 'Select a city from the list.');
    });

    check('editing a picked place drops the pick until another is chosen', async (page) => {
      await stubSuggestions(page);
      await page.goto(baseURL);
      await page.locator('[data-lang="en"]').click();
      await search(page, 'Chengdu', CHENGDU_SICHUAN.display);
      await page.locator('.location-suggestion').nth(1).click();
      assert.equal(await page.locator('#location').isEditable(), true);
      await page.locator('#location').fill('Helsinki');
      const edited = await formState(page);
      assert.equal(edited.createDisabled, true);
      assert.equal(edited.found, false);
      await search(page, 'Helsinki', HELSINKI.display);
      await page.locator('.location-suggestion').first().click();
      assert.deepEqual(await formState(page), {
        value: 'Helsinki, Uusimaa, Finland',
        status: 'Helsinki\u00a0· 60.17° N, 24.94° E\u00a0· Europe/Helsinki',
        found: true,
        createDisabled: false,
      });
    });

    check('returning from the chart keeps the pick for another date', async (page) => {
      await stubSuggestions(page);
      await page.goto(baseURL);
      await page.locator('[data-lang="en"]').click();
      await page.locator('#date').fill('1990-06-12');
      await page.locator('#time').fill('09:40');
      await search(page, 'Helsinki', HELSINKI.display);
      await page.locator('.location-suggestion').first().click();
      const picked = await formState(page);
      assert.deepEqual((await createChart(page)).location, locationOf(HELSINKI));
      await press(page, '#back-btn');
      assert.deepEqual(await formState(page), picked);
      await page.locator('#date').fill('1991-07-13');
      const again = await createChart(page);
      assert.equal(again.date, '1991-07-13');
      assert.deepEqual(again.location, locationOf(HELSINKI));
      assert.match(await page.locator('#chart-date').textContent(), /1991 · 09:40 · Helsinki$/);
      await press(page, '#back-btn');
      await page.locator('#location').fill(HELSINKI.display.slice(0, -1));
      const edited = await formState(page);
      assert.equal(edited.createDisabled, true);
      assert.equal(edited.found, false);
    });

    check('suggestions are a listbox hanging from the field, showing all eight without scrolling', async (page) => {
      await stubSuggestions(page);
      await page.goto(baseURL);
      await page.locator('[data-lang="en"]').click();
      await search(page, 'Chengd', CHENGDU_SICHUAN.display);
      await settled(page);
      const layout = await page.evaluate(() => {
        const field = document.getElementById('location').getBoundingClientRect();
        const list = document.getElementById('location-suggestions');
        const box = list.getBoundingClientRect();
        // The list hangs one step of the spacing scale below the field.
        const step = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--space-2'));
        return {
          gap: Math.round(box.top - field.bottom) - step, left: box.left - field.left, width: box.width - field.width,
          scrolls: list.scrollHeight > list.clientHeight,
        };
      });
      assert.deepEqual(layout, { gap: 0, left: 0, width: 0, scrolls: false });
      const field = page.locator('#location');
      assert.equal(await field.getAttribute('role'), 'combobox');
      assert.equal(await field.getAttribute('aria-expanded'), 'true');
      assert.equal(await field.getAttribute('aria-controls'), 'location-suggestions');
      assert.equal(await page.locator('#location-suggestions').getAttribute('role'), 'listbox');
      assert.equal(await page.locator('#location-suggestions [role="option"]').count(), 8);
      await field.press('ArrowDown');
      await field.press('ArrowDown');
      assert.equal(await field.getAttribute('aria-activedescendant'), 'location-option-1');
      assert.deepEqual(await page.locator('[role="option"]').evaluateAll((options) =>
        options.map((option) => option.getAttribute('aria-selected'))),
      ['false', 'true', 'false', 'false', 'false', 'false', 'false', 'false']);
      await field.press('Escape');
      assert.equal(await field.getAttribute('aria-expanded'), 'false');
      assert.equal(await field.getAttribute('aria-activedescendant'), null);
    });

    check('a place picked with the pointer leaves focus in the field', async (page) => {
      await stubSuggestions(page);
      await page.goto(baseURL);
      await page.locator('[data-lang="en"]').click();
      await search(page, 'Chengdu', CHENGDU_SICHUAN.display);
      await page.locator('.location-suggestion').nth(1).click();
      assert.equal(await page.evaluate(() => document.activeElement.id), 'location');
      assert.equal((await formState(page)).value, 'Chengdu, Jiangxi, China');
    });

    check('a search with no place says so, and a malformed answer is an error', async (page) => {
      await stubSuggestions(page);
      await page.goto(baseURL);
      await page.locator('[data-lang="en"]').click();
      await page.locator('#location').fill('Atlantis');
      await page.waitForFunction(() => document.getElementById('location-status').textContent === 'No matching places.');
      assert.equal(await page.locator('#location-suggestions').isVisible(), false);
      assert.equal(await page.locator('#location').getAttribute('aria-expanded'), 'false');
      await page.route('**/api/location_suggest', (route) => route.fulfill({ json: { places: [] } }));
      await page.locator('#location').fill('Helsinki');
      await page.waitForFunction(() => document.getElementById('location-status').classList.contains('is-error'));
      assert.equal(await page.locator('#location-status').textContent(), 'Could not search for places.');
    });

    // No control leads to the explorer (#108): it is opened at its address, which names
    // the place by its coordinates.
    check('the explorer, opened at its address, computes for the place the address names', async (page) => {
      const request = page.waitForRequest('**/api/evolution_explorer');
      await page.goto(`${baseURL}/explorer/?date=1988-02-04&time=15:40&latitude=26.36828&longitude=115.34289`
        + '&timezone=Asia%2FShanghai&lang=en');
      const body = (await request).postDataJSON();
      assert.deepEqual(body, { date: '1988-02-04', time: '15:40', location: locationOf(CHENGDU_JIANGXI) });
      await page.waitForFunction(() => /nodes visible/.test(document.getElementById('statusBar').textContent));
    });

    check('explorer links name the place once, completely', async (page) => {
      const sent = [];
      await page.route('**/api/evolution_explorer', (route) => {
        sent.push(route.request().postDataJSON());
        return route.fulfill({ status: 400, json: { detail: 'Stopped by the test.' } });
      });
      const open = async (query) => {
        await page.goto(`${baseURL}/explorer/?${query}`);
        await page.waitForFunction(() => document.getElementById('statusBar').textContent.trim() !== '');
        return page.locator('#statusBar').textContent();
      };
      assert.match(await open('date=1988-02-04&time=15:40&latitude=26.36828'),
        /needs a numeric latitude and longitude and a timezone/);
      assert.match(await open('date=1988-02-04&time=15:40&latitude=26.36828&longitude=115.34289'
        + '&timezone=Asia%2FShanghai&city=Chengdu&country=China'), /names the place twice/);
      assert.match(await open('date=1988-02-04&time=15:40&city=Hong+Kong&country='),
        /needs both the city and the country/);
      assert.deepEqual(sent, []);
      // Links from before coordinates were passed still resolve the place by name.
      assert.match(await open('date=1988-02-04&time=15:40&city=Chengdu&country=China'), /Stopped by the test/);
      assert.deepEqual(sent, [{ date: '1988-02-04', time: '15:40', city: 'Chengdu', country: 'China' }]);
      // A time the place's clocks repeat names its pass, 0 or 1, as the chart's link does.
      const repeated = 'date=2020-10-25&time=03:30&latitude=60.17&longitude=24.94&timezone=Europe%2FHelsinki';
      assert.match(await open(`${repeated}&fold=2`), /fold other than 0 or 1/);
      assert.equal(sent.length, 1);
      assert.match(await open(`${repeated}&fold=1`), /Stopped by the test/);
      assert.deepEqual(sent.at(-1), {
        date: '2020-10-25', time: '03:30', location: { timezone: 'Europe/Helsinki', latitude: 60.17, longitude: 24.94, fold: 1 },
      });
    });
  });
}
