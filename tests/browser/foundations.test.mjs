// Run with Node's built-in test runner and an explicitly selected Playwright install.
// Page foundations of the Standard view: typography, contrast, form, location list, identity.
import {
  assert, describe, it, engineName, profiles, openChart, count, settled, withPage, showDisplay, openRelationships,
  HELSINKI, TROMSO, press,
} from './chart-helpers.mjs';
import { newAddress, stubTurnstile, turnstileAnswered } from './account-helpers.mjs';

const BRAND_FAMILIES = ['Manrope', 'Cormorant Garamond', 'Noto Serif TC'];
// The characters the page's own CJK font carries (static/fonts/README.md).
const STEMS_AND_BRANCHES = '甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥';

// In-page helpers, installed before the page's own scripts run.
const AUDIT = () => {
  // Elements that directly hold text a reader can see.
  const textElements = () => {
    const elements = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const element = walker.currentNode.parentElement;
      if (!walker.currentNode.textContent.trim() || elements.has(element)) continue;
      if (element.closest('.sr-only, script, style, title')) continue;
      if (!element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      // A control's tooltip shows half a second after the pointer comes to rest on it, and
      // fades in: settled() cannot wait for a fade that has not begun. It is measured once
      // it has arrived, never part of the way in or out.
      const tip = element.closest('.control-tooltip');
      if (tip && getComputedStyle(tip).opacity !== '1') continue;
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      // Collapsed hidden-stem panels clip their rows to nothing.
      if (element.closest('.hidden-stems-panel:not(.is-expanded)')) continue;
      elements.add(element);
    }
    return [...elements];
  };
  const describe = (element) => `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}`
    + `${element.classList.length ? `.${[...element.classList].join('.')}` : ''} "${element.textContent.trim().slice(0, 40)}"`;
  const firstFamily = (element) => getComputedStyle(element).fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '');

  // WCAG 2.2 contrast, with backgrounds and opacity composited through every ancestor.
  const parse = (value) => {
    const rgb = value.match(/^rgba?\(([^)]+)\)$/);
    // A mixed colour (color-mix) is given in sRGB's own terms, each channel from 0 to 1.
    const srgb = value.match(/^color\(srgb ([^)]+)\)$/);
    if (!rgb && !srgb) throw new Error(`Unexpected colour value: ${value}`);
    const [r, g, b, a = 1] = (rgb ?? srgb)[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return srgb ? [r * 255, g * 255, b * 255, a] : [r, g, b, a];
  };
  const over = ([r, g, b, a], below) => [r, g, b].map((channel, i) => channel * a + below[i] * (1 - a));
  const opacity = (element) => {
    let product = 1;
    for (let node = element; node; node = node.parentElement) product *= Number(getComputedStyle(node).opacity);
    return product;
  };
  const backdrop = (element) => {
    const chain = [];
    for (let node = element; node; node = node.parentElement) chain.unshift(node);
    return chain.reduce((below, node) => {
      const [r, g, b, a] = parse(getComputedStyle(node).backgroundColor);
      return a > 0 ? over([r, g, b, a * opacity(node)], below) : below;
    }, [255, 255, 255]);
  };
  const luminance = (rgb) => {
    const [r, g, b] = rgb.map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
  };
  const inkOn = (element, colour, surface) => {
    const [r, g, b, a] = parse(colour);
    return ratio(over([r, g, b, a * opacity(element)], surface), surface);
  };
  const contrastFailures = () => textElements().flatMap((element) => {
    // Disabled controls are exempt (WCAG 1.4.3).
    if (element.closest('button:disabled')) return [];
    const style = getComputedStyle(element);
    const size = parseFloat(style.fontSize);
    const needed = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
    const got = inkOn(element, style.color, backdrop(element));
    return got < needed ? [`${describe(element)} ${got.toFixed(2)}:1, needs ${needed}:1`] : [];
  });
  // The branch expand chevron is the only cue that a branch card opens (WCAG 1.4.11: 3:1).
  const chevronFailures = () => [...document.querySelectorAll('.branch-expand-hint')]
    .filter((hint) => hint.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
    .flatMap((hint) => {
      const got = inkOn(hint, getComputedStyle(hint).color, backdrop(hint.parentElement));
      const card = hint.closest('.card');
      return got < 3 ? [`chevron on ${card.dataset.pillar} ${[...card.classList].join('.')} ${got.toFixed(2)}:1`] : [];
    });
  // Hidden-stem dots encode the element: its own colour, and a ring of 3:1 on the surface.
  const dotFailures = () => {
    const root = getComputedStyle(document.documentElement);
    const hex = (value) => {
      const digits = value.trim().replace('#', '');
      return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16));
    };
    return [...document.querySelectorAll('.hidden-stem-dot')]
      .filter((dot) => dot.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
        && !dot.closest('.hidden-stems-panel:not(.is-expanded)'))
      .flatMap((dot) => {
        const element = ['metal', 'fire', 'wood', 'earth', 'water'].find((name) => dot.classList.contains(name));
        const style = getComputedStyle(dot);
        const fill = parse(style.backgroundColor).slice(0, 3);
        const expected = hex(root.getPropertyValue(`--${element}-bg`));
        const ring = style.boxShadow.match(/rgba?\([^)]+\)/);
        const where = `${element} dot in ${describe(dot.parentElement)}`;
        if (fill.join() !== expected.join()) return [`${where}: fill ${fill} is not the ${element} colour ${expected}`];
        if (!ring) return [`${where}: no ring`];
        const got = inkOn(dot, ring[0], backdrop(dot.parentElement));
        return got < 3 ? [`${where}: ring ${got.toFixed(2)}:1`] : [];
      });
  };
  window.__ecAudit = { textElements, describe, firstFamily, contrastFailures, chevronFailures, dotFailures, parse, backdrop, inkOn };
};

// The canon's readings (reading.test.mjs), every line open: the Day Master's page, a
// pillar's and a relationship's. `inspect` runs in each.
async function visitReadings(page, lang, inspect) {
  const pages = {
    "Day Master's page": () => page.locator('.canon-day-master-line').click(),
    "hour's page": () => page.locator('.pillar-identity[data-pillar="hour"]').click(),
    "relationship's page": async () => {
      await openRelationships(page);
      await page.locator('.relationship-chip').first().click();
    },
  };
  for (const [name, open] of Object.entries(pages)) {
    await open();
    await page.locator('#chart-panel .canon-line-toggle').evaluateAll((buttons) => buttons
      .filter((button) => button.checkVisibility() && button.getAttribute('aria-expanded') === 'false')
      .forEach((button) => button.click()));
    await settled(page);
    await inspect(`${lang} ${name}, readings open`);
    await page.keyboard.press('Escape');
  }
}

// A chart with luck pillars (luck.test.mjs): natal, then with its luck pillar and ribbon,
// a decade's page in each phase, and the years before the first decade. `inspect` runs
// in each.
async function visitLuck(page, lang, inspect) {
  await openChart(page, { lang, place: HELSINKI, date: '1975-08-14', time: '07:45', gender: 'female' });
  await inspect(`${lang} natal, with a gender`);
  await page.locator('#luck-switch [data-luck-show="on"]').click();
  await settled(page);
  await inspect(`${lang} luck pillars`);
  await page.locator('.luck-chip[data-luck="5"]').click();
  await page.locator('[data-luck-phase="stem"]').click();
  await settled(page);
  await inspect(`${lang} a decade's stem phase`);
  await page.locator('[data-luck-phase="branch"]').click();
  await settled(page);
  await inspect(`${lang} a decade's branch phase`);
  await page.locator('.luck-chip[data-luck="before"]').click();
  await settled(page);
  await inspect(`${lang} the years before the decades`);
  await page.keyboard.press('Escape');
}

// Every chart state and detail page, in both languages; `inspect` runs in each.
async function visitStates(page, inspect) {
  for (const lang of ['en', 'zh']) {
    await openChart(page, { lang });
    await press(page, '#back-btn');
    await page.locator('#location').fill('Chengdu');
    await page.locator('.location-suggestion').first().waitFor();
    await inspect(`${lang} landing with suggestions`);
    await page.locator('.location-suggestion').first().click();
    await inspect(`${lang} landing with a picked place`);
    await page.locator('#date').fill('1947-10-04');
    await page.locator('#create-chart-btn').click();
    await page.locator('#date-status.is-error').waitFor();
    await inspect(`${lang} landing with a date error`);
    await page.locator('#date').fill('1988-02-04');
    await page.locator('#create-chart-btn').click();
    await page.locator('#chart-view').waitFor({ state: 'visible' });
    await settled(page);
    await inspect(`${lang} chart`);
    // In the toolbar's words, its Actions menu open over the chart.
    await page.locator('#chart-actions-button').click();
    await settled(page);
    await inspect(`${lang} chart with its Actions menu open`);
    await page.keyboard.press('Escape');
    await page.locator('.card.stem[data-pillar="day"]').hover();
    await page.locator('.card-hint').waitFor({ state: 'visible' });
    await inspect(`${lang} chart with the long-press hint`);
    await showDisplay(page, 'hidden-stems');
    await inspect(`${lang} chart with hidden stems`);
    // Ten Gods, and each branch's hidden stems opened by hand: the display reads mixed.
    await showDisplay(page, 'ten-gods');
    for (const pillar of ['hour', 'day', 'month', 'year']) await page.locator(`.card.branch[data-pillar="${pillar}"]`).click();
    await settled(page);
    await inspect(`${lang} Ten Gods with hidden stems`);
    await showDisplay(page, 'characters');
    for (const topic of ['season', 'roots', 'roles']) {
      await page.locator(`button[data-context="${topic}"]`).click();
      await inspect(`${lang} ${topic}`);
    }
    await page.locator('button.role-choice[data-role="friend"]').click();
    await inspect(`${lang} role`);
    await page.locator('button[data-role-back]').click();
    await page.locator('.role-stem-entry button[data-root-pillar="year"]').click();
    await inspect(`${lang} stem roots`);
    await page.keyboard.press('Escape');
    await openRelationships(page);
    await inspect(`${lang} relationships`);
    await page.locator('.relationship-chip').first().click();
    await inspect(`${lang} relationship`);
    await page.keyboard.press('Escape');
    for (const pillar of ['hour', 'year']) {
      await page.locator(`.pillar-identity[data-pillar="${pillar}"]`).click();
      await inspect(`${lang} ${pillar} changes`);
      await page.keyboard.press('Escape');
    }
    await visitReadings(page, lang, inspect);
    await openChart(page, { lang, place: HELSINKI, date: '1988-06-15', time: '00:50' });
    await inspect(`${lang} Zi-hour chart`);
    await openChart(page, { lang, place: TROMSO, date: '1988-06-15', time: '12:00' });
    await inspect(`${lang} high-latitude chart`);
    await visitLuck(page, lang, inspect);
  }
}

async function installAudit(page) {
  await page.addInitScript(AUDIT);
}

// Glyphs drawn from a font the page did not load, per visible text element (DevTools protocol).
// The stems and branches come from the page's own CJK font. Other CJK characters are exempt,
// the Han characters and Chinese punctuation (its symbols and full-width forms): the page
// fonts have none, and Chinese text takes the system's Simplified Chinese faces. They are
// counted in the text DevTools counts the glyphs of: the element's own and its generated
// content's (a button's room for its busy label), and its laid-out children's.
async function systemGlyphFailures(page, cdp, state) {
  const texts = await page.evaluate((chartCharacters) => window.__ecAudit.textElements().map((element, index) => {
    element.setAttribute('data-glyph-audit', String(index));
    const generated = (node) => ['::before', '::after'].map((pseudo) => {
      const content = getComputedStyle(node, pseudo).content;
      const attribute = /^attr\(([\w-]+)\)$/.exec(content);
      if (attribute) return node.getAttribute(attribute[1]) ?? '';
      return /^".*"$/.test(content) ? JSON.parse(content) : '';
    });
    const counted = (node, depth) => [...generated(node), ...[...node.childNodes].flatMap((child) => {
      if (child.nodeType === Node.TEXT_NODE) return [child.textContent];
      return child.nodeType === Node.ELEMENT_NODE && depth > 1 && child.getClientRects().length > 0
        ? counted(child, depth - 1) : [];
    })];
    const own = counted(element, 2).join('');
    const exempt = [...own].filter((char) => /[\p{Script=Han}\u3000-\u303f\uff00-\uffef]/u.test(char)
      && !chartCharacters.includes(char)).length;
    return { label: window.__ecAudit.describe(element), exempt };
  }), STEMS_AND_BRANCHES);
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-glyph-audit]' });
  assert.equal(nodeIds.length, texts.length);
  const failures = [];
  for (const nodeId of nodeIds) {
    const { attributes } = await cdp.send('DOM.getAttributes', { nodeId });
    const text = texts[Number(attributes[attributes.indexOf('data-glyph-audit') + 1])];
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    const system = fonts.filter((font) => !font.isCustomFont);
    if (system.reduce((sum, font) => sum + font.glyphCount, 0) > text.exempt) {
      failures.push(`${state}: ${text.label} → ${system.map((font) => `${font.familyName} ×${font.glyphCount}`).join(', ')}`);
    }
  }
  await page.evaluate(() => document.querySelectorAll('[data-glyph-audit]')
    .forEach((element) => element.removeAttribute('data-glyph-audit')));
  return failures;
}

async function fontFamilyFailures(page, families) {
  return page.evaluate((families) => window.__ecAudit.textElements()
    .filter((element) => !families.includes(window.__ecAudit.firstFamily(element)))
    .map((element) => `${window.__ecAudit.describe(element)} → ${getComputedStyle(element).fontFamily}`), families);
}

// The account's saved charts, each removed as the saved charts' page removes one: the
// suite's account is shared by its tests, and Today's audit saves a couple in it.
async function removeSavedCharts(page) {
  await page.evaluate(async () => {
    const settings = async () => (await fetch('/api/account/settings')).json();
    for (let read = await settings(); read.charts.length; read = await settings()) {
      const response = await fetch(`/api/account/charts/${read.charts[0].id}`, {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: read.key, updated_at: read.updated_at }),
      });
      if (!response.ok) throw new Error(`Removing a saved chart: ${response.status} ${await response.text()}`);
    }
  });
}

for (const profile of profiles) {
  describe(`${engineName} / ${profile.name} / page foundations`, { concurrency: false }, () => {
    const check = (name, run) => it(name, { timeout: 60000 }, () => withPage(profile, run));

    // Each state in the two languages, four charts drawn anew in each, the readings and the
    // luck pillars: as the glyph and contrast audits walk them, more than one page's checks.
    it('every visible text is set in the page fonts, in both languages', { timeout: 120000 }, () => withPage(profile, async (page) => {
      await installAudit(page);
      for (const lang of ['en', 'zh']) {
        await openChart(page, { lang });
        await press(page, '#back-btn');
        await page.locator('#location').fill('Chengdu');
        await page.locator('.location-suggestion').first().waitFor();
        assert.deepEqual(await fontFamilyFailures(page, BRAND_FAMILIES), [], `${lang} landing with suggestions`);
        await page.locator('.location-suggestion').first().click();
        await page.locator('#create-chart-btn').click();
        await page.locator('#chart-view').waitFor({ state: 'visible' });
        await page.locator('button[data-context="roles"]').click();
        assert.deepEqual(await fontFamilyFailures(page, BRAND_FAMILIES), [], `${lang} chart with roles`);
        await page.locator('.pillar-identity[data-pillar="year"]').click();
        assert.deepEqual(await fontFamilyFailures(page, BRAND_FAMILIES), [], `${lang} chart with a pillar's changes`);
        await page.keyboard.press('Escape');
        await visitReadings(page, lang, async (state) => {
          assert.deepEqual(await fontFamilyFailures(page, BRAND_FAMILIES), [], state);
        });
        await openChart(page, { lang, place: HELSINKI, date: '1988-06-15', time: '00:50' });
        assert.deepEqual(await fontFamilyFailures(page, BRAND_FAMILIES), [], `${lang} Zi-hour chart`);
        await openChart(page, { lang, place: TROMSO, date: '1988-06-15', time: '12:00' });
        assert.deepEqual(await fontFamilyFailures(page, BRAND_FAMILIES), [], `${lang} high-latitude chart`);
        await visitLuck(page, lang, async (state) => {
          assert.deepEqual(await fontFamilyFailures(page, BRAND_FAMILIES), [], state);
        });
      }
    }));

    it('every glyph is drawn from the page fonts, except CJK characters beyond the stems and branches', {
      timeout: 120000,
      skip: engineName !== 'chromium' && 'Platform-font inspection needs the Chromium DevTools protocol.',
    }, () => withPage(profile, async (page) => {
      await installAudit(page);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('DOM.enable');
      await cdp.send('CSS.enable');
      const failures = [];
      for (const lang of ['en', 'zh']) {
        await openChart(page, { lang });
        await press(page, '#back-btn');
        await page.locator('#location').fill('Chengdu');
        await page.locator('.location-suggestion').first().waitFor();
        failures.push(...await systemGlyphFailures(page, cdp, `${lang} landing`));
        await page.locator('.location-suggestion').first().click();
        await page.locator('#create-chart-btn').click();
        await page.locator('#chart-view').waitFor({ state: 'visible' });
        await showDisplay(page, 'ten-gods');
        for (const pillar of ['hour', 'day', 'month', 'year']) await page.locator(`.card.branch[data-pillar="${pillar}"]`).click();
        await settled(page);
        await page.locator('.card.stem[data-pillar="day"]').hover();
        await page.locator('.card-hint').waitFor({ state: 'visible' });
        failures.push(...await systemGlyphFailures(page, cdp, `${lang} chart`));
        for (const topic of ['season', 'roots', 'roles']) {
          await page.locator(`button[data-context="${topic}"]`).click();
          failures.push(...await systemGlyphFailures(page, cdp, `${lang} ${topic}`));
        }
        await page.locator('button.role-choice[data-role="friend"]').click();
        failures.push(...await systemGlyphFailures(page, cdp, `${lang} role`));
        await page.locator('button[data-role-back]').click();
        await page.locator('.role-stem-entry button[data-root-pillar="year"]').click();
        failures.push(...await systemGlyphFailures(page, cdp, `${lang} stem roots`));
        await page.keyboard.press('Escape');
        await openRelationships(page);
        await page.locator('.relationship-chip').first().click();
        failures.push(...await systemGlyphFailures(page, cdp, `${lang} relationship`));
        await page.keyboard.press('Escape');
        for (const pillar of ['hour', 'year']) {
          await page.locator(`.pillar-identity[data-pillar="${pillar}"]`).click();
          failures.push(...await systemGlyphFailures(page, cdp, `${lang} ${pillar} changes`));
          await page.keyboard.press('Escape');
        }
        await visitReadings(page, lang, async (state) => {
          failures.push(...await systemGlyphFailures(page, cdp, state));
        });
        await openChart(page, { lang, place: HELSINKI, date: '1988-06-15', time: '00:50' });
        failures.push(...await systemGlyphFailures(page, cdp, `${lang} Zi-hour chart`));
        await openChart(page, { lang, place: TROMSO, date: '1988-06-15', time: '12:00' });
        failures.push(...await systemGlyphFailures(page, cdp, `${lang} high-latitude chart`));
        await visitLuck(page, lang, async (state) => {
          failures.push(...await systemGlyphFailures(page, cdp, state));
        });
      }
      assert.deepEqual(failures, []);
    }));

    // In the day's colours and in the dark theme's, which the system's setting chooses.
    for (const scheme of ['light', 'dark']) {
      // Some 50 states in the two languages, each a chart drawn anew or a motion come to
      // rest before it is measured: about a minute on a quiet machine, as the glyph audit's
      // walk takes, more than one page's checks.
      it(`text meets WCAG AA contrast, and the chevron and element dots 3:1, in every state (${scheme})`, { timeout: 120000 }, () => withPage(profile, async (page) => {
        await page.emulateMedia({ colorScheme: scheme });
        await installAudit(page);
        const failures = [];
        await visitStates(page, async (state) => {
          // Measure settled colours, not a fade or a flip in progress.
          await settled(page);
          const found = await page.evaluate(() => [...window.__ecAudit.contrastFailures(),
            ...window.__ecAudit.chevronFailures(), ...window.__ecAudit.dotFailures()]);
          failures.push(...found.map((failure) => `${state}: ${failure}`));
        });
        assert.deepEqual([...new Set(failures)], []);
        // The theme measured is the one asked for.
        assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
          scheme === 'dark' ? 'rgb(28, 25, 22)' : 'rgb(245, 240, 232)');
      }));
    }

    // Today, with each of its topics, and Settings, in both languages: the account keeps
    // where you are and a partner's chart (made-up births, of nobody).
    for (const scheme of ['light', 'dark']) {
      // Twelve pages, each asked for anew: more time than one page's checks.
      it(`Today and Settings are set in the page fonts and meet AA contrast (${scheme})`, { timeout: 180000 }, () => withPage(profile, async (page) => {
        await page.emulateMedia({ colorScheme: scheme });
        await installAudit(page);
        await page.clock.setFixedTime(new Date('2026-10-11T09:00:00Z'));
        await page.goto(process.env.EC_BASE_URL);
        const place = {
          name: HELSINKI.display, city: HELSINKI.city, timezone: HELSINKI.timezone,
          latitude: HELSINKI.latitude, longitude: HELSINKI.longitude,
        };
        const statuses = await page.evaluate(async (place) => {
          const write = async (method, path, body) => {
            const read = await (await fetch('/api/account/settings')).json();
            const response = await fetch(path, {
              method, headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...body, key: read.key, updated_at: read.updated_at }),
            });
            return response.status;
          };
          // The chart the day is read for, saved and paired with a partner: a couple, in
          // a library emptied first (each scheme saves them again).
          for (const chart of (await (await fetch('/api/account/settings')).json()).charts) {
            await write('DELETE', `/api/account/charts/${chart.id}`, {});
          }
          const self = await write('POST', '/api/account/charts', {
            date: '1975-08-14', time: '07:45', place, gender: 'female', zi: 'split_midnight',
          });
          const saved = (await (await fetch('/api/account/settings')).json()).charts.at(-1).id;
          return [
            await write('PUT', '/api/account/place', { place }),
            self,
            await write('POST', '/api/account/charts', {
              date: '1988-11-02', time: '21:05:30', place, gender: 'male', zi: 'split_midnight', couple_with: saved,
            }),
          ];
        }, place);
        assert.deepEqual(statuses, [200, 201, 201]);
        const failures = [];
        const inspect = async (state) => {
          await settled(page);
          const found = [
            ...await page.evaluate(() => window.__ecAudit.contrastFailures()),
            ...await fontFamilyFailures(page, BRAND_FAMILIES),
          ];
          failures.push(...found.map((failure) => `${state}: ${failure}`));
        };
        const shown = async (selector) => {
          await page.locator(selector).waitFor({ state: 'visible' });
          await page.waitForFunction((selector) => !document.querySelector(selector).hasAttribute('aria-busy'), selector);
        };
        for (const lang of ['en', 'zh']) {
          const chart = new URLSearchParams({
            date: '1975-08-14', time: '07:45', place: HELSINKI.display, city: HELSINKI.city,
            latitude: String(HELSINKI.latitude), longitude: String(HELSINKI.longitude), timezone: HELSINKI.timezone,
            lang, gender: 'female',
          });
          for (const topic of ['day', 'marriage', 'work', 'health', 'pillar/luck']) {
            await page.goto(new URL(`/#today?${chart}&day=2026-10-11&topic=${topic}`, process.env.EC_BASE_URL).href);
            await shown('#today-view');
            assert.equal(await page.locator('#today-body').isVisible(), true, `${lang} ${topic}`);
            await inspect(`${lang} Today, ${topic}`);
          }
          // Settings and the saved charts: two pages of one view.
          for (const [address, name] of [['/#settings', 'Settings'], ['/#charts', 'Saved charts']]) {
            await page.goto(new URL(address, process.env.EC_BASE_URL).href);
            await shown('#settings-view');
            await inspect(`${lang} ${name}`);
          }
        }
        assert.deepEqual([...new Set(failures)], []);
      }));
    }

    // The account dialog, signed in (the account, with deleting it open) and signed out
    // (creating an account and the code, each with what to fix), in both languages.
    for (const scheme of ['light', 'dark']) {
      check(`the account dialog is set in the page fonts and meets AA contrast (${scheme})`, async (page) => {
        await page.emulateMedia({ colorScheme: scheme });
        await installAudit(page);
        await stubTurnstile(page);
        const failures = [];
        const inspect = async (state) => {
          await settled(page);
          const found = [
            ...await page.evaluate(() => window.__ecAudit.contrastFailures()),
            ...await fontFamilyFailures(page, BRAND_FAMILIES),
          ];
          failures.push(...found.map((failure) => `${state}: ${failure}`));
        };
        for (const lang of ['en', 'zh']) {
          await page.goto(process.env.EC_BASE_URL);
          await page.locator(`[data-lang="${lang}"]`).click();
          await page.locator('#account-btn').click();
          await page.locator('#account-delete-open').click();
          // Nothing typed: the dialog says so, and deletes nothing.
          await page.locator('#account-delete-confirm').click();
          await page.locator('#account-delete-status.is-error').waitFor();
          await inspect(`${lang} account`);
          await page.keyboard.press('Escape');
        }
        await page.context().clearCookies();
        for (const lang of ['en', 'zh']) {
          await page.goto(process.env.EC_BASE_URL);
          await page.locator(`[data-lang="${lang}"]`).click();
          await page.locator('#account-btn').click();
          // The button opens signing in; making an account is its other side.
          await page.locator('#account-mode').click();
          await turnstileAnswered(page);
          await page.locator('#account-send').click();
          await page.locator('#account-email-status.is-error').waitFor();
          await inspect(`${lang} creating an account, with what to fix`);
          await page.locator('#account-mode').click();
          await page.locator('#account-email').fill(newAddress('audit'));
          await page.locator('#account-send').click();
          await page.locator('#account-code-step').waitFor({ state: 'visible' });
          await page.locator('#account-verify').click();
          await page.locator('#account-code-status.is-error').waitFor();
          await inspect(`${lang} the code, with what to fix`);
        }
        assert.deepEqual([...new Set(failures)], []);
      });
    }

    check('the birth-data fields share one height and one text alignment', async (page) => {
      await openChart(page, { lang: 'en' });
      await press(page, '#back-btn');
      // The form comes in moving (its view slides up into place): its fields are measured
      // at rest, as a field read mid-slide can measure a float's error from the others.
      await settled(page);
      const fields = await page.locator('#date, #time, #location').evaluateAll((inputs) => inputs.map((input) => ({
        height: input.getBoundingClientRect().height, align: getComputedStyle(input).textAlign,
      })));
      assert.equal(new Set(fields.map((field) => field.height)).size, 1, JSON.stringify(fields));
      assert.equal(new Set(fields.map((field) => field.align)).size, 1, JSON.stringify(fields));
    });

    check('dates outside the engine range are refused on the date field, before any request', async (page) => {
      const sent = [];
      page.on('request', (request) => {
        if (request.url().endsWith('/api/four_pillars')) sent.push(request.postDataJSON().date);
      });
      const messages = { en: 'Charts can be calculated for 1949–2100.', zh: '可排盘的年份为 1949–2100。' };
      for (const [lang, message] of Object.entries(messages)) {
        await openChart(page, { lang });
        await press(page, '#back-btn');
        for (const date of ['1948-12-31', '2101-01-01']) {
          await page.locator('#date').fill(date);
          await page.locator('#create-chart-btn').click();
          assert.equal(await page.locator('#date-status.is-error').textContent(), message);
          assert.equal(await page.locator('#date').getAttribute('aria-invalid'), 'true');
          assert.equal(await page.evaluate(() => document.activeElement.id), 'date');
          assert.equal(await page.locator('#input-view').isVisible(), true);
        }
        // Editing clears the message; the range's first day is accepted.
        await page.locator('#date').fill('1949-01-01');
        assert.equal(await page.locator('#date-status').textContent(), '');
        assert.equal(await page.locator('#date').getAttribute('aria-invalid'), null);
        await page.locator('#create-chart-btn').click();
        await page.locator('#chart-view').waitFor({ state: 'visible' });
      }
      assert.deepEqual(sent, ['1988-02-04', '1949-01-01', '1988-02-04', '1949-01-01']);
    });

    check('a missing date or time is named on its own field', async (page) => {
      await openChart(page, { lang: 'en' });
      await press(page, '#back-btn');
      await page.locator('#date').fill('');
      await page.locator('#time').fill('');
      await page.locator('#create-chart-btn').click();
      assert.equal(await page.locator('#date-status.is-error').textContent(), 'Enter the birth date.');
      assert.equal(await page.locator('#time-status.is-error').textContent(), 'Enter the birth time.');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'date');
      assert.equal(await page.locator('#input-view').isVisible(), true);
    });

    check('a chart that cannot be created is reported above the button, not under the place', async (page) => {
      await openChart(page, { lang: 'en' });
      await press(page, '#back-btn');
      const placeStatus = await page.locator('#location-status').textContent();
      await page.route('**/api/four_pillars', (route) => route.fulfill({ status: 500, json: { detail: 'Stopped by the test.' } }));
      await page.locator('#create-chart-btn').click();
      const error = page.locator('#form-error');
      await error.waitFor({ state: 'visible' });
      assert.equal(await error.textContent(), 'The server could not answer just now. Try again in a moment.');
      assert.equal(await error.getAttribute('role'), 'alert');
      assert.equal(await page.locator('#location-status').textContent(), placeStatus);
      assert.equal(await page.locator('#chart-view').isVisible(), false);
      assert.equal(await page.locator('#create-chart-btn').isEnabled(), true);
      assert.equal(await page.locator('#create-chart-btn').textContent(), 'Create chart');
      await page.locator('#time').fill('16:31');
      assert.equal(await error.isVisible(), false);
    });

    check('creating a chart shows progress and takes no second submit', async (page) => {
      await openChart(page, { lang: 'zh' });
      await press(page, '#back-btn');
      let release;
      const held = new Promise((resolve) => { release = resolve; });
      let requests = 0;
      // Held until inspected, then handed to the real API.
      await page.route('**/api/four_pillars', async (route) => { requests += 1; await held; await route.fallback(); });
      const button = page.locator('#create-chart-btn');
      await button.click();
      await page.waitForFunction(() => document.getElementById('create-chart-btn').classList.contains('is-pending'));
      assert.equal(await button.isDisabled(), true);
      assert.equal(await button.textContent(), '正在排盘…');
      assert.equal(await page.locator('#chart-form').getAttribute('aria-busy'), 'true');
      await page.locator('#time').press('Enter');
      await page.evaluate(() => document.getElementById('chart-form').requestSubmit());
      release();
      await page.locator('#chart-view').waitFor({ state: 'visible' });
      assert.equal(requests, 1);
      await press(page, '#back-btn');
      assert.equal(await button.isEnabled(), true);
      assert.equal(await button.textContent(), '排盘');
      assert.equal(await page.locator('#chart-form').getAttribute('aria-busy'), null);
    });

    check('each view has one top-level heading: the title it shows', async (page) => {
      const headings = () => page.evaluate(() => [...document.querySelectorAll('h1, h2')]
        .filter((heading) => heading.checkVisibility())
        .map((heading) => `${heading.tagName} ${heading.textContent.trim()}`));
      // The start page of an account with nothing saved. An account's saved charts are
      // listed on it under headings of their own, drawn once its settings arrive.
      await page.goto(process.env.EC_BASE_URL);
      await removeSavedCharts(page);
      await page.goto(process.env.EC_BASE_URL);
      await page.locator('[data-lang="en"]').click();
      assert.deepEqual(await headings(), ['H1 Eightchord']);
      await openChart(page, { lang: 'en' });
      assert.deepEqual(await headings(), ['H1 February 4, 1988 · 16:30 · Chengdu', 'H2 Day Master · 己 Ji — Yin Earth']);
    });

    check('card highlights stay within half the gap between stacked cards', async (page) => {
      const intrusions = (state) => page.evaluate((state) => {
        const highlighted = [...document.querySelectorAll('.card.is-related, .card.is-context-source, .card.is-context-reference')];
        if (!highlighted.length) throw new Error(`${state}: nothing highlighted`);
        return highlighted.flatMap((card) => {
          const cards = card.closest('.pillar-cards');
          // The gap as drawn, from the stem card's foot to the branch card's top.
          const gap = cards.querySelector('.card.branch').getBoundingClientRect().top
            - cards.querySelector('.card.stem').getBoundingClientRect().bottom;
          const style = getComputedStyle(card);
          const reach = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
          return reach > gap / 2
            ? [`${state}: ${style.outlineStyle} outline on ${card.dataset.pillar} reaches ${reach}px into a ${gap}px gap`] : [];
        });
      }, state);
      const found = [];
      await openChart(page, { lang: 'en' });
      await openRelationships(page);
      await page.locator('[data-kind="stem_combination"]').click();
      found.push(...await intrusions('stem combination'));
      await page.locator('button[data-context="roots"]').click();
      found.push(...await intrusions('roots'));
      await page.locator('button[data-context="roles"]').click();
      await page.locator('.role-stem-entry button[data-root-pillar="year"]').click();
      found.push(...await intrusions('stem roots'));
      await openChart(page, { date: '1990-01-05', time: '12:00' });
      await openRelationships(page);
      await page.locator('[data-kind="branch_clash"]').first().click();
      found.push(...await intrusions('branch clash'));
      await openChart(page, { date: '1990-01-08', time: '12:00' });
      await openRelationships(page);
      await page.locator('[data-kind="harmony_frame"]').first().click();
      found.push(...await intrusions('harmony frame'));
      assert.deepEqual(found, []);
    });

    check('only cards that open on a click lift under the pointer', async (page) => {
      await openChart(page, { lang: 'en' });
      const lift = async (selector) => {
        await page.locator(selector).hover();
        await settled(page);
        return page.locator(selector).evaluate((card) => ({
          transform: getComputedStyle(card).transform,
          shadow: getComputedStyle(card.querySelector('.card-front')).boxShadow,
        }));
      };
      assert.deepEqual(await lift('.card.stem[data-pillar="day"]'), { transform: 'none', shadow: 'none' });
      const branch = await lift('.card.branch[data-pillar="day"]');
      assert.equal(branch.transform, 'matrix(1, 0, 0, 1, 0, -2)');
      assert.notEqual(branch.shadow, 'none');
    });

    check('the display switch names each view in the page language', async (page) => {
      const labels = {
        en: ['Show', 'Characters', 'Ten Gods', 'Hidden stems'],
        zh: ['显示', '汉字', '十神', '藏干'],
      };
      for (const [lang, [group, ...choices]] of Object.entries(labels)) {
        await openChart(page, { lang });
        assert.equal(await page.locator('#display-switch').getAttribute('role'), 'group');
        assert.equal(await page.locator('#display-switch-label').textContent(), group);
        assert.deepEqual(await page.locator('#display-switch button').allTextContents(), choices);
        await showDisplay(page, 'ten-gods');
        await count(page, '.card.is-flipped', 8);
        assert.deepEqual(await page.locator('#display-switch button').evaluateAll((buttons) =>
          buttons.map((button) => button.getAttribute('aria-pressed'))), ['false', 'true', 'false']);
      }
    });

    check('neither the landing page nor the chart offers another view: the explorer opens at its address only', async (page) => {
      await page.goto(process.env.EC_BASE_URL);
      assert.equal(await page.locator('#input-view button[data-view], #input-view [data-mode]').count(), 0);
      for (const lang of ['zh', 'en']) {
        await openChart(page, { lang });
        assert.equal(await page.locator('#view-switch, [data-view], a[href*="/explorer"]').count(), 0, lang);
      }
    });

    check('the tab names the page in its language, and the open chart by date and place', async (page) => {
      await page.goto(process.env.EC_BASE_URL);
      await page.locator('[data-lang="en"]').click();
      assert.equal(await page.title(), 'Eightchord — Four pillars');
      await page.locator('[data-lang="zh"]').click();
      assert.equal(await page.title(), 'Eightchord — 四柱');
      await openChart(page, { lang: 'en' });
      assert.equal(await page.title(), 'February 4, 1988 · 16:30 · Chengdu — Eightchord');
      await press(page, '#back-btn');
      assert.equal(await page.title(), 'Eightchord — Four pillars');
    });

    check('an address the app does not have reads in the reader’s language', async (page) => {
      const missing = new URL('/no-such-page', process.env.EC_BASE_URL).href;
      const shown = () => page.evaluate(() => [document.documentElement.lang, document.title,
        document.querySelector('.not-found .title').textContent, document.querySelector('.not-found-home a').textContent]);
      const chinese = ['zh-Hans', '页面不存在 · Eightchord', '这个页面不在这里。', '回到首页'];
      const english = ['en', 'Not found · Eightchord', 'This page is not here.', 'Go to the home page'];
      // Without a choice made in the app, the browser's first language.
      await page.setExtraHTTPHeaders({ 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8' });
      await page.goto(missing);
      assert.deepEqual(await shown(), chinese);
      await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-US,en;q=0.9' });
      await page.goto(missing);
      assert.deepEqual(await shown(), english);
      // The language chosen in the app outweighs the browser's, as on every other page; a
      // saved language the app no longer offers reads in English.
      for (const [saved, expected] of [['zh', chinese], ['fi', english]]) {
        await page.evaluate((value) => localStorage.setItem('eight_characters_lang', value), saved);
        await page.setExtraHTTPHeaders({ 'Accept-Language': saved === 'zh' ? 'en-US' : 'zh-CN' });
        await page.goto(missing);
        assert.deepEqual(await shown(), expected, saved);
      }
    });

    check('nothing the landing page or chart loads fails, and both tab icons are served', async (page) => {
      const failed = [];
      page.on('response', (response) => { if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`); });
      page.on('requestfailed', (request) => failed.push(`failed ${request.url()}`));
      await openChart(page, { lang: 'en' });
      await press(page, '#back-btn');
      assert.deepEqual(failed, []);
      // Fetched outside the page: Playwright's routing blocks a page's own /favicon.ico fetch.
      const icons = [];
      for (const href of await page.locator('link[rel="icon"]').evaluateAll((links) => links.map((link) => link.href))) {
        const response = await page.request.get(href);
        icons.push(`${response.status()} ${response.headers()['content-type'].split(';')[0]}`);
      }
      assert.deepEqual(icons, ['200 image/vnd.microsoft.icon', '200 image/svg+xml']);
    });

    check('the page requests nothing from other origins and loads one face per font', async (page) => {
      const origin = new URL(process.env.EC_BASE_URL).origin;
      const foreign = [];
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (url.protocol !== 'data:' && url.origin !== origin) foreign.push(request.url());
      });
      await openChart(page, { lang: 'en' });
      const loaded = await page.evaluate(async () => {
        await document.fonts.ready;
        return [...document.fonts].filter((face) => face.status === 'loaded')
          .map((face) => face.family.replace(/["']/g, '')).sort();
      });
      assert.deepEqual(foreign, []);
      assert.deepEqual(loaded, ['Cormorant Garamond', 'Manrope', 'Noto Serif TC']);
    });
  });
}
