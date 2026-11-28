// Run with Node's built-in test runner and an explicitly selected Playwright install.
// No frontend build step or production dependencies are required.
import assert from 'node:assert/strict';
import { before, after, describe } from 'node:test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { newAccount, deleteAccount, signInPage } from './account-helpers.mjs';
import { press } from './bar-helpers.mjs';
import { profiles, it } from './profiles.mjs';

const moduleName = process.env.EC_PLAYWRIGHT_MODULE;
const baseURL = process.env.EC_BASE_URL;
const engineName = process.env.EC_BROWSER;
assert.ok(moduleName, 'Set EC_PLAYWRIGHT_MODULE to playwright or its index.mjs path.');
assert.ok(baseURL, 'Set EC_BASE_URL to the app under test.');
assert.ok(['chromium', 'webkit'].includes(engineName), 'Set EC_BROWSER to chromium or webkit.');
const playwright = await import(moduleName);
let browser;
// Charts need an account: each suite signs in to one of its own, which every page gets.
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

const CHENGDU = {
  city: 'Chengdu', region: 'Sichuan', country: 'China', display: 'Chengdu, Sichuan, China',
  timezone: 'Asia/Shanghai', longitude: 104.066, latitude: 30.658,
};
// Summer clock 00:50 here is true solar 23:29 the evening before: the Zi-hour conventions disagree.
const HELSINKI = {
  city: 'Helsinki', region: 'Uusimaa', country: 'Finland', display: 'Helsinki, Uusimaa, Finland',
  timezone: 'Europe/Helsinki', longitude: 24.94, latitude: 60.17,
};
// Above latitude 66°.
const TROMSO = {
  city: 'Tromsø', region: 'Troms', country: 'Norway', display: 'Tromsø, Troms, Norway',
  timezone: 'Europe/Oslo', longitude: 18.96, latitude: 69.65,
};

async function count(page, selector, expected) {
  await page.waitForFunction(({ selector, expected }) =>
    document.querySelectorAll(selector).length === expected, { selector, expected });
}

async function settled(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    // Until nothing moves. A transition that the next change interrupts is cancelled, and
    // counts as done; one that starts meanwhile is waited for too. Finished animations
    // that hold their end state are not moving.
    const moving = () => document.getAnimations().filter((animation) => animation.playState !== 'finished');
    for (let running = moving(); running.length > 0; running = moving()) {
      await Promise.allSettled(running.map((animation) => animation.finished));
    }
  });
  await page.waitForFunction(() => !window.EC_MOTION?.active());
  await count(page, '.is-turning', 0);
}

// The page at another size, as a reader's window takes one: the viewport is changed, and the
// page has had its resize event before anything is read or done. The event comes as the page
// next draws, sometimes after setViewportSize answers, once for each change. On it the
// natural flow ends every motion begun at the size before (motion.js): read sooner, the new
// layout can still hold such a motion's offsets, and a motion begun sooner is ended when the
// event comes. The event is the page's, whatever size it takes: a phone shows a page wider
// than its screen zoomed out, at a size of its own, which the test then reads as it is.
async function resize(page, viewport) {
  const { width, height } = page.viewportSize();
  if (width === viewport.width && height === viewport.height) return;
  await page.evaluate(() => {
    window.__ecResized = new Promise((resolve) => addEventListener('resize', () => resolve(), { once: true }));
  });
  await page.setViewportSize(viewport);
  await page.evaluate(() => window.__ecResized);
}

async function fillChart(page, { date = '1988-02-04', time = '16:30', lang = 'en', success = true, place = CHENGDU, gender = null } = {}) {
  await page.locator(`[data-lang="${lang}"]`).click();
  await page.locator('#date').fill(date);
  await page.locator('#time').fill(time);
  await page.locator('#location').fill(place.city);
  await page.locator('.location-suggestion').click();
  // The gender is optional: only a chart's luck pillars need it.
  if (gender !== null) await page.locator(`input[name="gender"][value="${gender}"]`).check();
  await page.locator('#create-chart-btn').click();
  await page.locator(success ? '#chart-view' : '#form-error').waitFor({ state: 'visible' });
  if (success) await settled(page);
}

// Every chart and context record is calculated by the real API, for the place's own
// coordinates. Gives the last chart's payload.
async function calculateCharts(page, place, mutate) {
  const location = { timezone: place.timezone, longitude: place.longitude, latitude: place.latitude };
  let calculated;
  await page.route('**/api/four_pillars', async (route) => {
    const body = route.request().postDataJSON();
    assert.equal(body.include_interactions, true);
    assert.equal(body.include_day_master_context, true);
    assert.equal(body.include_role_profile, true);
    // Assert the actual picked coordinates; do not rewrite the app's request.
    assert.deepEqual(body.location, location);
    assert.equal(body.city, undefined);
    assert.equal(body.country, undefined);
    // A pooled connection the server has just closed as idle resets before any
    // response; only that is retried, as a browser would. The API has no side effects.
    const response = await route.fetch({ maxRetries: 2 });
    assert.equal(response.status(), 200);
    const payload = await response.json();
    calculated = payload;
    if (mutate) mutate(payload);
    await route.fulfill({ response, json: payload });
  });
  return () => calculated;
}

async function openChart(page, options = {}, mutate = null) {
  // Only geocoding is stubbed.
  const place = options.place ?? CHENGDU;
  await page.route('**/api/location_suggest', (route) => route.fulfill({ json: { suggestions: [place] } }));
  const calculated = await calculateCharts(page, place, mutate);
  await page.goto(baseURL);
  await fillChart(page, options);
  return calculated();
}

// A chart's link, opened as in a new tab: the chart, its topic and its display.
async function openLink(page, link, { place = CHENGDU, success = true } = {}) {
  const calculated = await calculateCharts(page, place, null);
  await page.goto(new URL(link, baseURL).href);
  await page.locator(success ? '#chart-view' : '#form-error').waitFor({ state: 'visible' });
  if (success) await settled(page);
  return calculated();
}

// The pillars' boxes: their place on the page, with x taken within the chart column.
// The column moves over once, when the panel first opens beside it (workbench.test.mjs).
async function geometry(page) {
  await settled(page);
  return page.locator('.pillar').evaluateAll((pillars) => {
    const column = document.querySelector('.chart-column').getBoundingClientRect();
    return pillars.map((pillar) => {
      const r = pillar.getBoundingClientRect();
      return { x: r.x - column.x, y: r.y + scrollY, width: r.width, height: r.height };
    });
  });
}

// Every card shows its character, its Ten Gods or its hidden stems.
async function showDisplay(page, mode) {
  await page.locator(`#display-switch button[data-display="${mode}"]`).click();
  await settled(page);
}

// The relationships topic: their list, in the panel.
async function openRelationships(page) {
  const topic = page.locator('#relationships-topic');
  assert.equal(await topic.getAttribute('aria-expanded'), 'false', 'the relationships are open already');
  await topic.click();
  await page.locator('#relationships-panel').waitFor({ state: 'visible' });
}

async function natalColors(page) {
  return page.locator('.card-front').evaluateAll((cards) => cards.map((card) => getComputedStyle(card).backgroundColor));
}

async function longPress(page, card) {
  // Pressed where it can be seen: at the top of the screen, clear of a sheet over its foot.
  await card.evaluate((node) => node.scrollIntoView({ block: 'start' }));
  const box = await card.boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  assert.equal(await card.evaluate((node, [x, y]) => node.contains(document.elementFromPoint(x, y)), [x, y]), true,
    'the press lands on the card');
  await page.mouse.move(x, y);
  const component = await card.evaluate((node) => node.classList.contains('stem') ? 'stem' : 'branch');
  const pillar = await card.getAttribute('data-pillar');
  await page.mouse.down();
  try {
    await page.waitForFunction((selector) => document.querySelector(selector).classList.contains('is-flipped'),
      `.card.${component}[data-pillar="${pillar}"]`);
  } finally {
    await page.mouse.up();
  }
  await settled(page);
}

async function screenshot(page, name) {
  if (!process.env.EC_SCREENSHOT_DIR) return;
  await mkdir(process.env.EC_SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(process.env.EC_SCREENSHOT_DIR, `${engineName}-${name}.png`), fullPage: true });
}

// A page with the suite's session, opened as `withPage` opens one (a new tab, say).
async function signIn(page) {
  await signInPage(page, account);
}

export {
  assert, describe, it, engineName, profiles, openChart, openLink, fillChart, count, settled, resize, geometry, natalColors,
  longPress, screenshot, showDisplay, openRelationships, signIn, press, playwright, CHENGDU, HELSINKI, TROMSO,
};
// `signedIn: false` opens the page as a visitor without an account; `toolbar` opens it with
// this browser keeping that way of the toolbar (words is the default).
export async function withPage(profile, run, { signedIn = true, toolbar = null } = {}) {
  const { name, ...options } = profile;
  const page = await browser.newPage(options);
  if (toolbar !== null) await page.addInitScript((way) => localStorage.setItem('eight_characters_toolbar', way), toolbar);
  if (signedIn) await signIn(page);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    try {
      await run(page);
    } catch (error) {
      // An uncaught browser error is often why a step failed: it is told with the failure,
      // not hidden behind it.
      if (errors.length > 0) error.message += `\nUncaught browser errors: ${JSON.stringify(errors)}`;
      throw error;
    }
    assert.deepEqual(errors, [], 'Uncaught browser errors');
  } finally {
    // A request still on its way when the test is over is no longer the test's: its
    // routes stop first, so one that ends as the page closes is not reported as an
    // unhandled rejection after the test (as Playwright advises).
    if (!page.isClosed()) await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.close();
  }
}
