// Run with Node's built-in test runner and an explicitly selected Playwright install.
// Stage 4 of the Standard view (#19), part 3: chart links. The address names the chart on
// screen, its open topic and its display; a reload, a new tab, and Back and Forward show
// them again.
import {
  assert, describe, it, engineName, profiles, openChart, openLink, fillChart, settled, showDisplay,
  withPage, signIn, HELSINKI, press,
} from './chart-helpers.mjs';

// The canonical chart's link, as the app writes it.
const CANONICAL = {
  date: '1988-02-04', time: '16:30', place: 'Chengdu, Sichuan, China', city: 'Chengdu',
  latitude: '30.658', longitude: '104.066', timezone: 'Asia/Shanghai', lang: 'en',
};
const link = (parts) => `/#chart?${new URLSearchParams(parts)}`;

// The link's parts, or the bare fragment when it names no chart.
function linkParts(page) {
  return page.evaluate(() => (location.hash.startsWith('#chart?')
    ? Object.fromEntries(new URLSearchParams(location.hash.slice('#chart?'.length))) : location.hash));
}

// What a reader sees: the view, the chart's face, and what is open in the panel.
function onScreen(page) {
  return page.evaluate(() => {
    const visible = (node) => node && !node.closest('.hidden');
    // The panel's last open section: a chosen relationship's detail follows their list.
    const detail = [...document.querySelectorAll('#chart-panel > .chart-panel-body > section')].filter(visible).at(-1);
    return {
      view: visible(document.getElementById('chart-view')) ? 'chart' : 'form',
      heading: document.getElementById('chart-date').textContent,
      chars: [...document.querySelectorAll('#pillars .card')].map((card) => card.dataset.char).join(''),
      opened: [...document.querySelectorAll('.chart-column [aria-expanded="true"]')].map((node) => node.textContent.trim()),
      panel: detail ? (detail.querySelector('h3') ?? detail).textContent.trim().split('\n')[0] : null,
      chosen: document.querySelector('.relationship-chip.is-active')?.dataset.relationship ?? null,
      flipped: document.querySelectorAll('#pillars .card.is-flipped').length,
    };
  });
}

function fields(page) {
  return page.evaluate(() => ({
    date: document.getElementById('date').value,
    time: document.getElementById('time').value,
    location: document.getElementById('location').value,
  }));
}

const entries = (page) => page.evaluate(() => history.length);

// A step through the history: waits until the address has changed and the page has followed it.
async function step(page, direction) {
  const from = page.url();
  await page.evaluate((direction) => history.go(direction), direction);
  await page.waitForFunction((from) => location.href !== from, from);
  await page.waitForFunction(() => !document.getElementById('chart-view').hasAttribute('aria-busy')
    && !document.getElementById('chart-form').hasAttribute('aria-busy'));
  await settled(page);
}

for (const profile of profiles) {
  describe(`${engineName} / ${profile.name} / chart links`, { concurrency: false }, () => {
    const check = (name, run) => it(name, { timeout: 60000 }, () => withPage(profile, run));

    // Another tab, with nothing of this one's: no stored language, and a Finnish browser,
    // whose language the app keeps but no longer offers: it reads in English.
    async function inNewTab(page, run) {
      const { name, ...options } = profile;
      const tab = await page.context().browser().newPage({ ...options, locale: 'fi-FI' });
      await signIn(tab);
      const errors = [];
      tab.on('pageerror', (error) => errors.push(error.message));
      try { await run(tab); assert.deepEqual(errors, [], 'Uncaught browser errors in the new tab'); }
      finally { await tab.close(); }
    }

    // A visitor, as a link from another site brings one (eightchord.com's): no account,
    // nothing of the app's kept yet, and a browser in `locale`.
    async function asVisitor(page, locale, run) {
      const { name, ...options } = profile;
      const tab = await page.context().browser().newPage({ ...options, locale });
      const errors = [];
      tab.on('pageerror', (error) => errors.push(error.message));
      try { await run(tab); assert.deepEqual(errors, [], 'Uncaught browser errors in the visitor\'s tab'); }
      finally { await tab.close(); }
    }
    // The start page: its words, its address, the language kept for the next visit, and
    // what the form says.
    const startPage = (tab) => tab.evaluate(() => ({
      lang: document.documentElement.lang,
      title: document.title,
      create: document.getElementById('create-chart-btn').textContent,
      chosen: document.querySelector('.lang-btn.is-active').dataset.lang,
      address: `${location.pathname}${location.search}${location.hash}`,
      kept: localStorage.getItem('eight_characters_lang'),
      error: document.getElementById('form-error').textContent,
    }));
    const IN = {
      en: { lang: 'en', title: 'Eightchord — Four pillars', create: 'Create chart', chosen: 'en' },
      zh: { lang: 'zh-Hans', title: 'Eightchord — 四柱', create: '排盘', chosen: 'zh' },
    };
    const arrive = async (tab, address) => {
      await tab.goto(new URL(address, process.env.EC_BASE_URL).href);
      await tab.locator('#input-view').waitFor({ state: 'visible' });
    };

    check('a new chart\'s address names it, and a reload shows the same chart', async (page) => {
      await openChart(page, { lang: 'en' });
      assert.deepEqual(await linkParts(page), CANONICAL);
      const before = { ...(await onScreen(page)), title: await page.title() };
      assert.equal(before.chars, '壬申己丑癸丑丁卯');
      await page.reload();
      await page.locator('#chart-view').waitFor({ state: 'visible' });
      await settled(page);
      assert.deepEqual({ ...(await onScreen(page)), title: await page.title() }, before);
      assert.deepEqual(await linkParts(page), CANONICAL);
      // The birth is in the form, for Edit.
      await press(page, '#back-btn');
      assert.deepEqual(await fields(page), { date: '1988-02-04', time: '16:30', location: 'Chengdu, Sichuan, China' });
      assert.equal(await page.locator('#create-chart-btn').isDisabled(), false);
    });

    check('the open topic and the display come back in a new tab, in the link\'s language', async (page) => {
      await openChart(page, { lang: 'en' });
      await page.locator('button[data-context="roles"]').click();
      await page.locator('[data-role="direct_wealth"]').click();
      // The role's page offers the hour stem's roots once for each of its occurrences there.
      await page.locator('#context-detail button[data-root-pillar="hour"][data-from-role="direct_wealth"]').first().click();
      await showDisplay(page, 'ten-gods');
      assert.deepEqual(await linkParts(page),
        { ...CANONICAL, display: 'ten-gods', topic: 'roles/direct_wealth/stem/hour' });
      const before = await onScreen(page);
      assert.equal(before.flipped, 8);
      const address = page.url();
      await inNewTab(page, async (tab) => {
        await openLink(tab, address);
        assert.deepEqual(await onScreen(tab), before);
        assert.equal(tab.url(), address);
        assert.equal(await tab.evaluate(() => document.documentElement.lang), 'en');
        // Back to the roles of Direct Wealth, as the page's own back link would go.
        await tab.locator('#context-detail .roles-back').click();
        assert.equal((await linkParts(tab)).topic, 'roles/direct_wealth');
      });
    });

    check('every kind of topic comes back from its link', async (page) => {
      const topics = {
        season: 'Chou month',
        roots: 'Roots',
        roles: 'Roles',
        'roles/direct_wealth': 'Direct Wealth',
        'roles/stem/year': 'Stem roots · Year · 丁 Ding',
        relationships: 'Relationships',
        'relationships/stem_combination:4:year-hour': 'Stem combination',
        'pillar/month': 'Month · 癸丑 Gui Chou',
      };
      for (const [topic, heading] of Object.entries(topics)) {
        await page.goto('about:blank');
        await openLink(page, link({ ...CANONICAL, topic }));
        assert.equal((await linkParts(page)).topic, topic);
        const seen = await onScreen(page);
        assert.equal(seen.panel, heading, topic);
        assert.equal(seen.chosen, topic.startsWith('relationships/') ? topic.split('/')[1] : null, topic);
      }
    });

    check('Back and Forward walk through the topics, the chart and the form', async (page) => {
      await openChart(page, { lang: 'en' });
      await page.locator('button[data-context="season"]').click();
      await page.locator('button[data-context="roots"]').click();
      await page.locator('#relationships-topic').click();
      await page.locator('.relationship-chip').click();
      assert.equal((await linkParts(page)).topic, 'relationships/stem_combination:4:year-hour');
      const walk = [];
      for (const direction of [-1, -1, -1, -1, -1, 1, 1, 1]) {
        await step(page, direction);
        const seen = await onScreen(page);
        const parts = await linkParts(page);
        walk.push(`${seen.view} ${typeof parts === 'string' ? parts : parts.topic ?? '-'} ${seen.panel ?? '-'}`);
      }
      assert.deepEqual(walk, [
        'chart relationships Relationships',
        'chart roots Roots',
        'chart season Chou month',
        'chart - -',
        'form  -',
        'chart - -',
        'chart season Chou month',
        'chart roots Roots',
      ]);
    });

    check('Edit and New chart are steps back to the form; Back returns to the chart', async (page) => {
      await openChart(page, { lang: 'en' });
      const first = await onScreen(page);
      await press(page, '#back-btn');
      assert.equal(await linkParts(page), '');
      await step(page, -1);
      assert.deepEqual(await onScreen(page), first);
      await step(page, 1);
      assert.equal((await onScreen(page)).view, 'form');
      await page.locator('#create-chart-btn').click();
      await page.locator('#chart-view').waitFor({ state: 'visible' });
      await press(page, '#new-chart-btn');
      assert.deepEqual(await fields(page), { date: '', time: '', location: '' });
      await fillChart(page, { date: '1990-01-01', time: '12:00' });
      const second = await onScreen(page);
      assert.notEqual(second.chars, first.chars);
      await step(page, -1);
      assert.equal((await onScreen(page)).view, 'form');
      // The chart before is asked for again, and its birth goes back into the form.
      await step(page, -1);
      assert.deepEqual(await onScreen(page), first);
      assert.deepEqual(await fields(page), { date: '1988-02-04', time: '16:30', location: 'Chengdu, Sichuan, China' });
      await step(page, 1);
      await step(page, 1);
      assert.deepEqual(await onScreen(page), second);
    });

    check('the display, the Zi-hour convention and the language replace the current entry', async (page) => {
      await openChart(page, { lang: 'en', place: HELSINKI, date: '1988-06-15', time: '00:50' });
      const count = await entries(page);
      await showDisplay(page, 'hidden-stems');
      await page.locator('#zi-switch button[data-zi-convention="whole_zi_23"]').click();
      await page.waitForFunction(() => !document.getElementById('chart-view').hasAttribute('aria-busy'));
      await page.locator('#chart-language button[data-chart-lang="zh"]').click();
      await page.waitForFunction(() => !document.getElementById('chart-view').hasAttribute('aria-busy'));
      await settled(page);
      assert.equal(await entries(page), count);
      const parts = await linkParts(page);
      assert.deepEqual([parts.display, parts.zi, parts.lang], ['hidden-stems', 'whole_zi_23', 'zh']);
      const before = await onScreen(page);
      await page.reload();
      await page.locator('#chart-view').waitFor({ state: 'visible' });
      await settled(page);
      assert.deepEqual(await onScreen(page), before);
      assert.equal(await page.locator('#zi-switch button[aria-pressed="true"]').getAttribute('data-zi-convention'), 'whole_zi_23');
      assert.equal(await page.locator('#pillars .hidden-stems-panel.is-expanded').count(), 4);
      // One step back leaves the chart: nothing above was a step of its own.
      await step(page, -1);
      assert.equal((await onScreen(page)).view, 'form');
    });

    check('links that open no chart say why, keep a valid birth, and leave the form\'s address', async (page) => {
      // Each part is named in words, never as the address spells it; a part the app does
      // not know is quoted as the link has it. The form keeps the parts of the birth the
      // link gives right, each on its own, and leaves empty the ones it gets wrong.
      const { date, ...undated } = CANONICAL;
      const birth = { date: '1988-02-04', time: '16:30', location: 'Chengdu, Sichuan, China' };
      const empty = { date: '', time: '', location: '' };
      const bad = [
        ['#elsewhere', 'the app has no page at its address', empty],
        [link(undated), 'the birth date is missing', { ...birth, date: '' }],
        [link({ ...CANONICAL, date: '1988-02-30' }), 'the birth date is not valid', { ...birth, date: '' }],
        [link({ ...CANONICAL, time: '25:10' }), 'the birth time is not valid', { ...birth, time: '' }],
        [link({ ...CANONICAL, latitude: '91' }), 'the latitude is not valid', { ...birth, location: '' }],
        [link({ ...CANONICAL, lang: 'de' }), 'the language is not valid', birth],
        [link({ ...CANONICAL, zi: 'midnight' }), 'the Zi hour convention is not valid', birth],
        [link({ ...CANONICAL, fold: '2' }), 'the choice of a repeated clock time is not valid', birth],
        [link({ ...CANONICAL, display: 'glyphs' }), 'what the cards show is not valid', birth],
        [link({ ...CANONICAL, colour: 'red' }), 'the app does not know its part “colour”', birth],
        [`${link(CANONICAL)}&lang=fi`, 'it gives the language more than once', birth],
        [link({ ...CANONICAL, city: '' }), 'the city is missing', { ...birth, location: '' }],
        [link({ ...CANONICAL, topic: 'roles/stem/noon' }), 'the open topic is not valid', birth],
        // Settings' own links, to save a birth.
        ['#save?as=nothing', 'what to save is not valid', empty],
        ['#save?as=partner', 'the chart to pair it with is missing', empty],
        [`#save?as=correct&chart=${'g'.repeat(32)}`, 'the chart to correct is not valid', empty],
      ];
      for (const [address, why, kept] of bad) {
        await page.goto('about:blank');
        await openLink(page, address, { success: false });
        assert.equal(await page.locator('#form-error').textContent(), `This link does not open a chart: ${why}.`, address);
        assert.equal(await linkParts(page), '', address);
        assert.equal((await onScreen(page)).view, 'form', address);
        assert.deepEqual(await fields(page), kept, address);
      }
      // A birth kept whole opens as the link's chart would have: its convention too.
      await page.goto('about:blank');
      await openLink(page, link({ ...CANONICAL, zi: 'whole_zi_23', display: 'glyphs' }), { success: false });
      await page.locator('#create-chart-btn').click();
      await page.locator('#chart-view').waitFor({ state: 'visible' });
      await settled(page);
      assert.deepEqual(await linkParts(page), { ...CANONICAL, zi: 'whole_zi_23' });
      // In the page's language, the reader's, whatever language the link names.
      await page.goto('about:blank');
      await openLink(page, link({ ...CANONICAL, lang: 'zh' }));
      await page.goto('about:blank');
      await openLink(page, link({ ...CANONICAL, date: '1988-02-30' }), { success: false });
      assert.equal(await page.locator('#form-error').textContent(), '这个链接打不开命盘：出生日期无效。');
      await page.goto('about:blank');
      await openLink(page, `${link(CANONICAL)}&lang=en`, { success: false });
      assert.equal(await page.locator('#form-error').textContent(), '这个链接打不开命盘：它不止一次给出语言。');
      await page.goto('about:blank');
      await openLink(page, link({ ...CANONICAL, colour: 'red' }), { success: false });
      assert.equal(await page.locator('#form-error').textContent(), '这个链接打不开命盘：应用不认识其中的“colour”。');
      await page.goto('about:blank');
      await openLink(page, link({ ...CANONICAL, city: '' }), { success: false });
      assert.equal(await page.locator('#form-error').textContent(), '这个链接打不开命盘：缺少城市。');
      await page.goto('about:blank');
      await openLink(page, link({ ...CANONICAL, lang: 'en' }));
      // A birth the chart has, with a relationship it has not: the chart is not shown, but
      // the birth waits in the form.
      await page.goto('about:blank');
      await openLink(page, link({ ...CANONICAL, topic: 'relationships/branch_clash:17:month-day' }), { success: false });
      assert.equal(await page.locator('#form-error').textContent(), 'This link does not open a chart: the open topic is not valid.');
      assert.deepEqual(await fields(page), { date: '1988-02-04', time: '16:30', location: 'Chengdu, Sichuan, China' });
      assert.equal(await linkParts(page), '');
    });

    check('a start link opens the start page in its language, whatever the browser\'s, and keeps it', async (page) => {
      for (const [locale, own, asked] of [['en-US', 'en', 'zh'], ['zh-CN', 'zh', 'en']]) {
        await asVisitor(page, locale, async (tab) => {
          // The browser's own language, at the bare address.
          await arrive(tab, '/');
          assert.deepEqual(await startPage(tab), { ...IN[own], address: '/', kept: null, error: '' }, locale);
          // From another site: the page is in the link's language and keeps it, as the
          // page's switch keeps one, and the address is the bare one, the start page's.
          await tab.goto('about:blank');
          await arrive(tab, `/#start?lang=${asked}`);
          assert.deepEqual(await startPage(tab), { ...IN[asked], address: '/', kept: asked, error: '' }, locale);
          await tab.reload();
          await tab.locator('#input-view').waitFor({ state: 'visible' });
          assert.deepEqual(await startPage(tab), { ...IN[asked], address: '/', kept: asked, error: '' }, locale);
          // The page's switch changes it again.
          await tab.locator(`.lang-btn[data-lang="${own}"]`).click();
          assert.deepEqual(await startPage(tab), { ...IN[own], address: '/', kept: own, error: '' }, locale);
          // Followed within the page, as an address typed into the bar is: the link's own
          // entry becomes the bare address, so Back never comes to it again.
          const entries = await tab.evaluate(() => history.length);
          await tab.evaluate((hash) => {
            history.pushState(null, '', hash);
            dispatchEvent(new PopStateEvent('popstate'));
          }, `#start?lang=${asked}`);
          await tab.waitForFunction((lang) => document.documentElement.lang === lang, IN[asked].lang);
          assert.deepEqual(await startPage(tab), { ...IN[asked], address: '/', kept: asked, error: '' }, locale);
          assert.equal(await tab.evaluate(() => history.length), entries + 1, locale);
        });
      }
    });

    check('a start link whose language is wrong says why, and changes nothing', async (page) => {
      // Its one part is checked as a chart link's parts are, and named in words in the
      // page's language. The page keeps its language and keeps none for the next visit,
      // and the address is the bare one.
      const bad = [
        ['#start?lang=de', 'the language is not valid'],
        // Finnish is no longer offered, and no start link was made while it was.
        ['#start?lang=fi', 'the language is not valid'],
        ['#start?', 'the language is missing'],
        ['#start?lang=', 'the language is missing'],
        ['#start?lang=zh&lang=en', 'it gives the language more than once'],
        ['#start?lang=zh&colour=red', 'the app does not know its part “colour”'],
      ];
      await asVisitor(page, 'en-US', async (tab) => {
        for (const [address, why] of bad) {
          await tab.goto('about:blank');
          await arrive(tab, `/${address}`);
          await tab.locator('#form-error').waitFor({ state: 'visible' });
          assert.deepEqual(await startPage(tab),
            { ...IN.en, address: '/', kept: null, error: `This link does not open a chart: ${why}.` }, address);
        }
      });
      await asVisitor(page, 'zh-CN', async (tab) => {
        await arrive(tab, '/#start?lang=de');
        await tab.locator('#form-error').waitFor({ state: 'visible' });
        assert.deepEqual(await startPage(tab), { ...IN.zh, address: '/', kept: null, error: '这个链接打不开命盘：语言无效。' });
      });
    });

    check('an answer that arrives after a later step is not drawn', async (page) => {
      await openChart(page, { lang: 'en' });
      await press(page, '#new-chart-btn');
      await fillChart(page, { date: '1990-01-01', time: '12:00' });
      await step(page, -1);
      let release;
      const held = new Promise((resolve) => { release = resolve; });
      let asked = 0;
      await page.route('**/api/four_pillars', async (route) => {
        asked += 1;
        await held;
        await route.fallback();
      });
      // Back to the first chart, and forward again before it arrives.
      await page.evaluate(() => history.back());
      await page.waitForFunction(() => document.getElementById('chart-form').getAttribute('aria-busy') === 'true');
      await page.evaluate(() => history.forward());
      await page.waitForFunction(() => location.hash === '' && !document.getElementById('chart-form').hasAttribute('aria-busy'));
      const answered = page.waitForResponse('**/api/four_pillars');
      release();
      await answered;
      await settled(page);
      assert.equal(asked, 1);
      assert.equal((await onScreen(page)).view, 'form');
      assert.equal(await linkParts(page), '');
      assert.equal(await page.locator('#create-chart-btn').textContent(), 'Create chart');
    });

    check('Copy link puts the address on the clipboard and says so; a refusal is said too', async (page) => {
      await page.addInitScript(() => {
        window.__copied = [];
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: {
            writeText: async (text) => {
              if (window.__refuse) throw new DOMException('Write permission denied.', 'NotAllowedError');
              window.__copied.push(text);
            },
          },
        });
      });
      await openChart(page, { lang: 'en' });
      await page.locator('button[data-context="roots"]').click();
      const toast = page.locator('.toast[role="status"]');
      assert.equal(await toast.textContent(), '');
      await press(page, '#copy-link-btn');
      await page.waitForFunction(() => document.querySelector('.toast').classList.contains('is-shown'));
      assert.deepEqual(await page.evaluate(() => window.__copied), [page.url()]);
      assert.equal(await toast.textContent(), 'Link copied');
      assert.equal(await toast.evaluate((node) => node.classList.contains('is-error')), false);
      await page.evaluate(() => { window.__refuse = true; });
      await press(page, '#copy-link-btn');
      await page.waitForFunction(() => document.querySelector('.toast').textContent === 'Could not copy the link');
      assert.equal(await toast.evaluate((node) => node.classList.contains('is-error')), true);
      assert.equal(await page.evaluate(() => window.__copied.length), 1);
    });
  });
}
