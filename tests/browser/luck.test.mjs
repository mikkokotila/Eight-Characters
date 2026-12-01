// Run with Node's built-in test runner and an explicitly selected Playwright install.
// The luck pillars of a chart asked for with a gender: a ribbon of its decades under the
// topics, the chosen period standing in the chart as a fifth pillar, and its page in the
// panel. Each decade is a stem phase, its first five years, and a branch phase, its last
// five; a chart without a gender has none. A chart with one opens natal, as a chart
// without one: the luck pillar, its ribbon and its column show only once it is shown.
import {
  assert, describe, it, engineName, profiles, openChart, openLink, settled, geometry, screenshot, withPage,
  openRelationships, showDisplay, HELSINKI, CHENGDU, press,
} from './chart-helpers.mjs';
import { SAMPLE, TODAY, DECADES, sampleLink, TAB, openSample, linkPart, click, showLuck } from './luck-helpers.mjs';

// The four_pillars requests the page sends.
function requests(page) {
  const sent = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/api/four_pillars')) sent.push(request.postDataJSON());
  });
  return sent;
}

// The ribbon as it reads: each group's name and its chips.
function ribbon(page) {
  return page.locator('#luck-ribbon .luck-group').evaluateAll((groups) => groups.map((group) => ({
    name: group.querySelector('.luck-direction').textContent.trim(),
    chips: [...group.querySelectorAll('.luck-chip')].map((chip) => chip.dataset.luck),
  })));
}

// Where the ribbon is: the chosen chip, today's, and the phases each marks.
function ribbonState(page) {
  return page.locator('#luck-ribbon').evaluate((node) => ({
    expanded: [...node.querySelectorAll('.luck-chip[aria-expanded="true"]')].map((chip) => chip.dataset.luck),
    selected: [...node.querySelectorAll('.luck-chip.is-selected')].map((chip) => chip.dataset.luck),
    today: [...node.querySelectorAll('.luck-chip.is-today')].map((chip) => chip.dataset.luck),
    chosenPhase: [...node.querySelectorAll('.luck-chip-phases i.is-chosen')]
      .map((bar) => `${bar.closest('.luck-chip').dataset.luck}/${bar.dataset.phase}`),
    todayPhase: [...node.querySelectorAll('.luck-chip-phases i[data-today]')]
      .map((bar) => `${bar.closest('.luck-chip').dataset.luck}/${bar.dataset.phase}`),
    stop: [...node.querySelectorAll('.luck-chip[tabindex="0"]')].map((chip) => chip.dataset.luck),
    todayDisabled: node.querySelector('[data-luck-today]').disabled,
  }));
}

// The open decade's page as it reads.
function decadePage(page) {
  return page.locator('#luck-detail').evaluate((detail) => {
    const text = (node) => (node ? node.textContent.replace(/\s+/g, ' ').trim() : null);
    const rows = (selector) => [...detail.querySelectorAll(selector)].map((row) => ({
      identity: text(row.querySelector('.context-evidence-identity > span:first-child')),
      type: text(row.querySelector('.hidden-stem-type')),
      role: text(row.querySelector('.context-evidence-role')),
      resting: row.classList.contains('is-resting'),
    }));
    return {
      sequence: text(detail.querySelector('.luck-sequence')),
      title: text(detail.querySelector('#luck-detail-title')),
      meta: text(detail.querySelector('.luck-meta')),
      phases: [...detail.querySelectorAll('[data-luck-phase]')].map((button) => ({
        name: text(button.querySelector('.luck-phase-name')),
        when: text(button.querySelector('.luck-phase-when')),
        pressed: button.getAttribute('aria-pressed'),
      })),
      brings: rows('.luck-occurrence'),
      stage: text(detail.querySelector('.luck-stage')),
      roots: rows('.luck-root'),
      relationships: [...detail.querySelectorAll('.luck-relationship')].map((row) => ({
        kind: row.dataset.kind,
        name: text(row.querySelector('.luck-relationship-name')),
        chars: text(row.querySelector('.luck-relationship-chars')),
        when: text(row.querySelector('.luck-relationship-when')),
        resting: row.classList.contains('is-resting'),
      })),
      elementsHeading: text([...detail.querySelectorAll('.luck-subheading')].at(-1)),
      // Each element's count, and its cells: the natal chart's, then the luck pillar's.
      elements: [...detail.querySelectorAll('.luck-element')].map((row) => [
        row.dataset.element, text(row.querySelector('.luck-element-count')),
        row.querySelectorAll('.luck-element-cells i:not(.is-luck)').length,
        row.querySelectorAll('.luck-element-cells i.is-luck').length,
      ]),
    };
  });
}

// The fifth pillar as it reads: its state, its name, its mark and its cards' parts.
function column(page) {
  return page.locator('.pillar.is-luck').evaluate((node) => ({
    state: node.dataset.luckState,
    inert: node.inert,
    poetic: node.querySelector('.pillar-poetic').textContent,
    name: node.querySelector('[data-luck-identity]').textContent.replace(/\s+/g, ' ').trim(),
    mark: node.querySelector('.luck-mark').textContent,
    parts: [...node.querySelectorAll('.card')].map((card) => `${card.dataset.char}:${card.dataset.luckPart || '-'}`),
    setAside: node.querySelector('.luck-set-aside')?.textContent ?? null,
  }));
}

function focused(page) {
  return page.evaluate(() => {
    const node = document.activeElement;
    if (node.matches('#pillars .card')) return `${node.dataset.pillar} ${node.classList.contains('stem') ? 'stem' : 'branch'}`;
    if (node.dataset.luck) return `chip ${node.dataset.luck}`;
    if (node.dataset.luckStep) return `step ${node.dataset.luckStep}`;
    if (node.dataset.luckPhase) return `phase ${node.dataset.luckPhase}`;
    if (node.hasAttribute('data-luck-today')) return 'today';
    return node.id || node.textContent.replace(/\s+/g, ' ').trim();
  });
}

// The chart as it is drawn, within its pillars: every pillar's, card's, arc's and opened
// hidden stems' box from the pillars' corner (what is not drawn has no box: phones draw
// no arcs), the pillars' size and classes, the room between the topics and the pillars,
// what stands between them, and the notices.
function chartLayout(page) {
  return page.evaluate(() => {
    const pillars = document.getElementById('pillars');
    const corner = pillars.getBoundingClientRect();
    const round = (value) => Math.round(value * 10) / 10;
    const parts = [...pillars.querySelectorAll('.pillar, .card, .relationship-arc, .hidden-stems-panel')]
      .filter((node) => node.getClientRects().length > 0)
      .map((node) => {
        const box = node.getBoundingClientRect();
        const name = node.matches('.pillar') ? `pillar ${node.dataset.pillar}`
          : node.matches('.card') ? `${node.dataset.pillar} ${node.classList.contains('stem') ? 'stem' : 'branch'}`
            : node.matches('.hidden-stems-panel') ? `${node.dataset.pillar} hidden` : `arc ${node.dataset.relationshipId}`;
        return `${name} ${round(box.x - corner.x)},${round(box.y - corner.y)} ${round(box.width)}x${round(box.height)}`;
      });
    const topics = document.getElementById('day-master-context').getBoundingClientRect();
    const between = [...document.querySelectorAll('#day-master-context ~ *')]
      .filter((node) => node.compareDocumentPosition(pillars) & Node.DOCUMENT_POSITION_FOLLOWING)
      .filter((node) => node.getClientRects().length > 0 && !node.matches('.sr-only'))
      .map((node) => node.id || node.className);
    return {
      parts,
      size: `${round(corner.width)}x${round(corner.height)}`,
      classes: pillars.className,
      gap: round(corner.top - topics.bottom),
      between,
      notices: [...document.querySelectorAll('#chart-notices li')].filter((node) => node.getClientRects().length > 0)
        .map((node) => node.textContent),
    };
  });
}

// The decade 己丑 Ji Chou in its stem phase, as on 7 October 2026.
const JI_CHOU_STEM = {
  sequence: 'Luck pillar 5 of 10 · forward',
  title: '己丑 Ji Chou',
  meta: 'Dec 18, 2023 – Dec 18, 2033 · age 48–58 · North, winter',
  phases: [
    { name: 'Stem phase · now', when: 'Dec 18, 2023 – Dec 18, 2028', pressed: 'true' },
    { name: 'Branch phase', when: 'Dec 18, 2028 – Dec 18, 2033', pressed: 'false' },
  ],
  brings: [
    { identity: '己 Ji · Yin Earth', type: 'Stem phase', role: 'Direct Officer · new to this chart', resting: false },
    { identity: '己 Ji · Yin Earth', type: 'Main', role: 'Direct Officer · new to this chart', resting: false },
    { identity: '癸 Gui · Yin Water', type: 'Mid', role: 'Rob Wealth', resting: false },
    { identity: '辛 Xin · Yin Metal', type: 'Residual', role: 'Direct Resource · new to this chart', resting: false },
  ],
  stage: 'Day Master on 丑 Chou: Decline, stage 6 of 12',
  roots: [{ identity: '癸 Gui · Yin Water', type: 'Mid', role: 'Same element, opposite polarity', resting: false }],
  relationships: [
    { kind: 'stem_combination', name: 'Stem combination', chars: '甲 Jia · Month 己 Ji · Luck', when: 'acts in the stem phase', resting: false },
    { kind: 'stem_combination', name: 'Stem combination', chars: '甲 Jia · Hour 己 Ji · Luck', when: 'acts in the stem phase', resting: false },
  ],
  elementsHeading: 'Elements: 10 characters with the luck pillar',
  elements: [['wood', '4', 4, 0], ['fire', '0', 0, 0], ['earth', '2 +2', 2, 2], ['metal', '1', 1, 0], ['water', '1', 1, 0]],
};

for (const profile of profiles) {
  describe(`${engineName} / ${profile.name} / luck pillars`, { concurrency: false }, () => {
    const check = (name, run) => it(name, { timeout: 60000 }, () => withPage(profile, run));

    check('the gender is optional, and a chart without one has no luck pillars and asks for none', async (page) => {
      const sent = requests(page);
      await page.goto(new URL('/', process.env.EC_BASE_URL).href);
      await page.locator('[data-lang="zh"]').click();
      assert.equal(await page.locator('.gender-group legend').textContent(), '性别（可选）');
      assert.deepEqual(await page.locator('#chart-form .gender-option').allTextContents(), ['不填', '女', '男']);
      await page.locator('[data-lang="en"]').click();
      assert.equal(await page.locator('.gender-group legend').textContent(), 'Gender (optional)');
      assert.deepEqual(await page.locator('#chart-form .gender-option').allTextContents(), ['Not given', 'Female', 'Male']);
      assert.equal(await page.locator('#gender-hint').textContent(), 'For the luck pillars and the day, whose direction depends on it.');
      assert.equal(await page.locator('input[name="gender"]:checked').getAttribute('value'), '');
      const payload = await openChart(page);
      assert.equal(sent.length, 1);
      for (const key of ['gender', 'include_luck_pillars', 'include_luck_context']) assert.equal(key in sent[0], false, key);
      assert.equal('luck_pillars' in payload, false);
      assert.equal(await page.locator('#luck-ribbon').isVisible(), false);
      assert.equal(await page.locator('#luck-ribbon').innerHTML(), '');
      assert.equal(await linkPart(page, 'gender'), null);
    });

    check('the ribbon shows each decade by its names, years and age, grouped by direction, with today marked', async (page) => {
      const sent = requests(page);
      const payload = await openSample(page);
      assert.deepEqual([sent[0].gender, sent[0].include_luck_pillars, sent[0].include_luck_context], ['female', true, true]);
      assert.equal(await linkPart(page, 'gender'), 'female');
      // The chart opens natal: the ribbon comes with the luck pillar.
      assert.equal(await page.locator('#luck-ribbon').isVisible(), false);
      await showLuck(page);
      assert.equal(await page.locator('#luck-ribbon').isVisible(), true);
      assert.deepEqual(await ribbon(page), [
        { name: 'Before', chips: ['before'] },
        { name: 'West · Autumn', chips: ['1', '2'] },
        { name: 'North · Winter', chips: ['3', '4', '5'] },
        { name: 'East · Spring', chips: ['6', '7', '8'] },
        { name: 'South · Summer', chips: ['9', '10'] },
      ]);
      const chips = await page.locator('.luck-chip:not(.is-before)').evaluateAll((nodes) => nodes.map((chip) => [
        chip.querySelector('.luck-chip-chars').textContent, chip.querySelector('.luck-chip-names').textContent,
        chip.querySelector('.luck-chip-age').textContent, chip.getAttribute('aria-label'),
      ]));
      assert.deepEqual(chips, DECADES.map(([chars, names, from, to, age]) => [chars, names, String(age),
        `${names}, ${from} to ${to}, age ${age}${chars === '己丑' ? ', now' : ''}`]));
      // The characters are the engine's, and so are the stems' names.
      assert.deepEqual(DECADES.map(([chars]) => chars),
        payload.luck_pillars.pillars.map((pillar) => pillar.stem.chinese + pillar.branch.chinese));
      assert.deepEqual(DECADES.map(([, names]) => names.split(' ')[0]),
        payload.luck_context.decades.map((decade) => decade.occurrences[0].pinyin));
      const before = page.locator('.luck-chip.is-before');
      assert.equal((await before.textContent()).trim(), '0–8');
      assert.equal(await before.getAttribute('aria-label'), 'Before the first luck pillar, age 0 to 8');
      // The luck pillar shows at today's phase; no page opens.
      assert.deepEqual(await ribbonState(page), {
        expanded: [], selected: ['5'], today: ['5'], chosenPhase: ['5/stem'], todayPhase: ['5/stem'], stop: ['5'], todayDisabled: false,
      });
      await settled(page);
      assert.equal(await page.locator('#chart-panel').isVisible(), false);
      assert.equal(await linkPart(page, 'topic'), null);
      assert.equal(await linkPart(page, 'luck'), '5/stem');
      // The track scrolls within the ribbon, never the page, and shows today's decade.
      const fit = await page.evaluate(() => {
        const track = document.querySelector('.luck-track').getBoundingClientRect();
        const today = document.querySelector('.luck-chip.is-today').getBoundingClientRect();
        return {
          page: document.documentElement.scrollWidth <= innerWidth,
          inSight: today.left >= track.left && today.right <= track.right,
          scrolls: document.querySelector('.luck-track').scrollWidth > document.querySelector('.luck-track').clientWidth,
        };
      });
      assert.deepEqual(fit, { page: true, inSight: true, scrolls: profile.name === 'mobile' });
      await screenshot(page, `${profile.name}-luck-ribbon`);
    });

    check('Today opens the decade at today\'s phase: what it brings, its roots, relationships and elements', async (page) => {
      await openSample(page);
      await showLuck(page);
      const before = await geometry(page);
      await click(page, '[data-luck-today]');
      assert.equal(await linkPart(page, 'topic'), 'luck/5/stem');
      assert.equal(await page.locator('#luck-detail').isVisible(), true);
      assert.deepEqual(await decadePage(page), JI_CHOU_STEM);
      assert.deepEqual(await ribbonState(page), {
        expanded: ['5'], selected: ['5'], today: ['5'], chosenPhase: ['5/stem'], todayPhase: ['5/stem'], stop: ['5'], todayDisabled: true,
      });
      // Today is chosen and its button is spent: focus goes to the chosen chip.
      assert.equal(await focused(page), 'chip 5');
      assert.equal(await page.locator('#luck-status').textContent(), 'Shown: Ji Chou, Stem phase.');
      assert.equal(await page.locator('#luck-detail').getAttribute('data-topic'), 'luck/5/stem');
      // The decade stands in the chart, and nothing else on it moves.
      assert.equal(await linkPart(page, 'luck'), '5/stem');
      assert.equal((await column(page)).state, 'on');
      assert.deepEqual(await geometry(page), before);
      // A relationship points at its cards, the natal one and the luck pillar's, and its arc.
      await page.locator('.luck-relationship').first().click();
      assert.deepEqual(await page.locator('#pillars .is-spotlit').evaluateAll((nodes) => nodes.map((node) => (node.matches('.card')
        ? `${node.classList.contains('stem') ? 'stem' : 'branch'}:${node.dataset.pillar}` : `arc:${node.dataset.relationshipId}`))),
      ['stem:month', 'stem:luck', 'arc:stem_combination:1:month-luck']);
      await screenshot(page, `${profile.name}-luck-decade`);
    });

    check('the branch phase sets the stem aside, and the ribbon and the address follow the phase', async (page) => {
      await openSample(page);
      await showLuck(page);
      await click(page, '[data-luck-today]');
      await click(page, '[data-luck-phase="branch"]');
      assert.equal(await linkPart(page, 'topic'), 'luck/5/branch');
      assert.equal(await focused(page), 'phase branch');
      assert.equal(await page.locator('#luck-status').textContent(), 'Shown: Ji Chou, Branch phase.');
      const shown = await decadePage(page);
      assert.deepEqual(shown.phases.map((phase) => [phase.name, phase.pressed]),
        [['Stem phase · now', 'false'], ['Branch phase', 'true']]);
      assert.deepEqual(shown.brings.map((row) => [row.type, row.resting]),
        [['Stem phase, not now', true], ['Main', false], ['Mid', false], ['Residual', false]]);
      assert.deepEqual(shown.relationships.map((row) => [row.when, row.resting]),
        [['acts in the stem phase, not now', true], ['acts in the stem phase, not now', true]]);
      assert.equal(shown.elementsHeading, 'Elements: 9 characters with the luck pillar');
      assert.deepEqual(shown.elements, [['wood', '4', 4, 0], ['fire', '0', 0, 0], ['earth', '2 +1', 2, 1], ['metal', '1', 1, 0], ['water', '1', 1, 0]]);
      assert.deepEqual(await ribbonState(page), {
        expanded: ['5'], selected: ['5'], today: ['5'], chosenPhase: ['5/branch'], todayPhase: ['5/stem'], stop: ['5'], todayDisabled: false,
      });
      // The keys step from the page too, and focus stays on its chosen phase.
      await page.keyboard.press(']');
      await settled(page);
      assert.deepEqual([await linkPart(page, 'topic'), await focused(page)], ['luck/6/stem', 'phase stem']);
      await page.keyboard.press('[');
      await page.keyboard.press('[');
      await page.keyboard.press('[');
      await settled(page);
      assert.deepEqual([await linkPart(page, 'topic'), await focused(page)], ['luck/4/branch', 'phase branch']);
      await click(page, '[data-luck="before"]');
      await page.locator('[data-luck="1"]').focus();
      await page.keyboard.press('Enter');
      await settled(page);
      await page.locator('[data-luck-phase="stem"]').focus();
      await page.keyboard.press('{');
      await settled(page);
      assert.deepEqual([await linkPart(page, 'topic'), await focused(page)], ['luck/before', 'chip before']);
      // Back to today.
      await click(page, '[data-luck-today]');
      assert.equal(await linkPart(page, 'topic'), 'luck/5/stem');
      assert.deepEqual(await decadePage(page), JI_CHOU_STEM);
    });

    check('the steps walk the luck pillar through the phases in order, and an open page follows', async (page) => {
      await openSample(page);
      const steps = [];
      const stepBy = async (by) => {
        await click(page, `[data-luck-step="${by}"]`);
        assert.equal(await focused(page), `step ${by}`);
        steps.push(`${await linkPart(page, 'luck')} ${await linkPart(page, 'topic')}`);
      };
      // Shown, the luck pillar stands at today's phase, and a step goes from there; no page opens.
      await showLuck(page);
      await stepBy(1);
      await stepBy(1);
      await stepBy(-1);
      await stepBy(-1);
      assert.deepEqual(steps, ['5/branch null', '6/stem null', '5/branch null', '5/stem null']);
      assert.deepEqual((await column(page)).parts, ['己:leading', '丑:acting']);
      // With its page open, the page follows, from the years before the decades to the last.
      await click(page, '[data-luck="before"]');
      steps.length = 0;
      await stepBy(-1);
      await stepBy(1);
      await click(page, '[data-luck="10"]');
      await stepBy(1);
      await stepBy(1);
      assert.deepEqual(steps, ['before luck/before', '1/stem luck/1/stem', '10/branch luck/10/branch', '10/branch luck/10/branch']);
      assert.deepEqual((await ribbonState(page)).chosenPhase, ['10/branch']);
    });

    check('a chip opens its decade and closes it; Escape and Close give focus back to it', async (page) => {
      await openSample(page);
      await showLuck(page);
      // Today does not fall in the fourth decade: it opens at its stem phase.
      await click(page, '[data-luck="4"]');
      assert.equal(await linkPart(page, 'topic'), 'luck/4/stem');
      assert.equal(await focused(page), 'chip 4');
      assert.equal((await decadePage(page)).title, '戊子 Wu Zi');
      await click(page, '[data-luck="4"]');
      assert.equal(await linkPart(page, 'topic'), null);
      await settled(page);
      assert.equal(await page.locator('#chart-panel').isVisible(), false);
      assert.equal(await focused(page), 'chip 4');
      // The page closes; the decade still stands in the chart.
      assert.equal(await linkPart(page, 'luck'), '4/stem');
      assert.deepEqual([(await ribbonState(page)).expanded, (await ribbonState(page)).selected], [[], ['4']]);
      // The fifth opens at today's phase.
      await click(page, '[data-luck="5"]');
      assert.equal(await linkPart(page, 'topic'), 'luck/5/stem');
      await page.keyboard.press('Escape');
      await settled(page);
      assert.equal(await linkPart(page, 'topic'), null);
      assert.equal(await focused(page), 'chip 5');
      await click(page, '[data-luck="7"]');
      await click(page, '[data-close-panel]');
      assert.equal(await linkPart(page, 'topic'), null);
      assert.equal(await focused(page), 'chip 7');
      // Another topic replaces the decade, and the decade replaces it.
      await click(page, '[data-luck="5"]');
      await click(page, 'button[data-context="roots"]');
      assert.equal(await linkPart(page, 'topic'), 'roots');
      await settled(page);
      assert.equal(await page.locator('#luck-detail').isVisible(), false);
      assert.deepEqual((await ribbonState(page)).expanded, []);
      await click(page, '[data-luck="5"]');
      assert.equal(await linkPart(page, 'topic'), 'luck/5/stem');
      await settled(page);
      assert.equal(await page.locator('#context-detail').isVisible(), false);
      assert.equal(await page.locator('button[data-context="roots"]').getAttribute('aria-expanded'), 'false');
      await openRelationships(page);
      await settled(page);
      assert.equal(await page.locator('#luck-detail').isVisible(), false);
      await click(page, '[data-luck="5"]');
      assert.equal(await page.locator('#relationships-panel').isVisible(), false);
      assert.equal(await page.locator('#relationships-topic').getAttribute('aria-expanded'), 'false');
    });

    check('the chips take one tab stop, arrows move between them, and Enter opens one', async (page) => {
      await openSample(page);
      await showLuck(page);
      await page.locator('#relationships-topic').focus();
      const reached = [];
      for (let presses = 0; presses < 4; presses += 1) {
        await page.keyboard.press(TAB);
        reached.push(await focused(page));
      }
      assert.deepEqual(reached, ['step -1', 'chip 5', 'step 1', 'today']);
      await page.locator('[data-luck="5"]').focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await focused(page), 'chip 6');
      await page.keyboard.press('Home');
      assert.equal(await focused(page), 'chip before');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await focused(page), 'chip before');
      await page.keyboard.press('End');
      assert.equal(await focused(page), 'chip 10');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await focused(page), 'chip 9');
      // Moving opens nothing; the chip moved to keeps the stop.
      assert.equal(await linkPart(page, 'topic'), null);
      assert.deepEqual((await ribbonState(page)).stop, ['9']);
      await page.keyboard.press('Enter');
      await settled(page);
      assert.equal(await linkPart(page, 'topic'), 'luck/9/stem');
      assert.deepEqual((await ribbonState(page)).stop, ['9']);
      await page.keyboard.press('Space');
      await settled(page);
      assert.equal(await linkPart(page, 'topic'), null);
      assert.equal(await linkPart(page, 'luck'), '9/stem');
    });

    check('the years before the first decade have their own page', async (page) => {
      await openSample(page);
      await showLuck(page);
      await click(page, '[data-luck="before"]');
      assert.equal(await linkPart(page, 'topic'), 'luck/before');
      assert.equal(await page.locator('#luck-detail').innerText().then((text) => text.replace(/\s+/g, ' ').trim()),
        'Before the first luck pillar Aug 14, 1975 – Dec 18, 1983 · age 0–8 '
        + 'No luck pillar falls here: the first starts at age 8 y 4 mo 4 d. The chart reads as natal.');
      assert.equal(await page.locator('#luck-status').textContent(), 'Shown: Before the first luck pillar.');
      assert.deepEqual((await ribbonState(page)).expanded, ['before']);
    });

    check('years before a first decade that starts within the year read in its largest unit, never 0–0, and one year once', async (page) => {
      // Born in Chengdu, female, after Jingzhe 1988 (16:46:32): the decades run backward,
      // and the first starts 2 mo 26 d, 6 d or 6 h 54 min after the birth.
      for (const [date, time, lang, chip, label, mark, meta, note] of [
        ['1988-03-06', '10:00', 'en', '0–2 mo', 'Before the first luck pillar, age 0 to 2 mo', 'No luck pillar until age 2 mo',
          'Mar 6, 1988 – Jun 1, 1988 · age 0–2 mo', 'No luck pillar falls here: the first starts at age 2 mo 26 d. The chart reads as natal.'],
        ['1988-03-05', '18:00', 'en', '0–6 d', 'Before the first luck pillar, age 0 to 6 d', 'No luck pillar until age 6 d',
          'Mar 5, 1988 – Mar 11, 1988 · age 0–6 d', 'No luck pillar falls here: the first starts at age 6 d. The chart reads as natal.'],
        ['1988-03-05', '16:50', 'en', '0–6 h', 'Before the first luck pillar, age 0 to 6 h', 'No luck pillar until age 6 h',
          'Mar 5, 1988 · age 0–6 h', 'No luck pillar falls here: the first starts at age 6 h 54 min. The chart reads as natal.'],
        // Chinese writes an age with its unit after it, and no word for "age" before it.
        ['1988-03-06', '10:00', 'zh', '0–2 个月', '第一步大运之前，0 至 2 个月', '未满 2 个月，没有大运',
          '1988年3月6日 – 1988年6月1日 · 0–2 个月', '这里没有大运：第一步从 2 个月 26 天开始。命盘按本命盘来读。'],
      ]) {
        await openSample(page, { date, time, lang, place: CHENGDU, gender: 'female' }, new Date('2026-10-07T12:00:00Z'));
        await showLuck(page);
        await click(page, '[data-luck="before"]');
        const before = page.locator('.luck-chip.is-before');
        const words = (text) => text.replace(/\s+/g, ' ').trim();
        assert.equal(words(await before.textContent()), chip, `${date} ${time} ${lang}`);
        assert.equal(words(await before.getAttribute('aria-label')), label);
        const shown = await column(page);
        assert.equal(shown.poetic, '1988');
        assert.equal(words(shown.mark), mark);
        const read = await decadePage(page);
        assert.equal(read.meta, meta);
        assert.equal(words(await page.locator('#luck-detail .relationship-note').textContent()), note);
        // The number keeps its unit on its line.
        assert.match(await before.textContent(), /\d \S/);
      }
    });

    check('a child\'s chart is before its first decade today, an old one past its last, and a birth to come before all', async (page) => {
      // Born 1 June 2025 in Chengdu, male: the decades run backward from age 8. Shown, the
      // luck pillar stands at today's period, the years before.
      await openSample(page, { date: '2025-06-01', time: '12:00', place: CHENGDU, gender: 'male' });
      await showLuck(page);
      assert.deepEqual(await ribbonState(page), {
        expanded: [], selected: ['before'], today: ['before'], chosenPhase: [], todayPhase: [], stop: ['before'], todayDisabled: false,
      });
      assert.equal((await column(page)).state, 'none');
      await click(page, '[data-luck-today]');
      assert.equal(await linkPart(page, 'topic'), 'luck/before');
      assert.equal((await decadePage(page)).title, 'Before the first luck pillar');
      // Born 1 March 1949, female, seen in 2060: the last decade ended in 2050. Natal, a
      // step back goes from just past the end, to the last phase, and shows it.
      await openSample(page, { date: '1949-03-01', time: '12:00', place: CHENGDU, gender: 'female' }, new Date('2060-01-01T12:00:00Z'));
      await page.locator('.card.stem[data-pillar="hour"]').focus();
      await page.keyboard.press('[');
      await settled(page);
      assert.equal(await linkPart(page, 'luck'), '10/branch');
      assert.deepEqual(await ribbonState(page), {
        expanded: [], selected: ['10'], today: [], chosenPhase: ['10/branch'], todayPhase: [], stop: ['10'], todayDisabled: true,
      });
      // Born 1 March 2040, female, seen in 2026: today is before the birth, and no period
      // holds it. Natal, a step goes from just before the start, to the years before.
      await openSample(page, { date: '2040-03-01', time: '12:00', place: CHENGDU, gender: 'female' });
      await page.locator('.card.stem[data-pillar="hour"]').focus();
      await page.keyboard.press(']');
      await settled(page);
      assert.equal(await linkPart(page, 'luck'), 'before');
      assert.deepEqual(await ribbonState(page), {
        expanded: [], selected: ['before'], today: [], chosenPhase: [], todayPhase: [], stop: ['before'], todayDisabled: true,
      });
      assert.equal(await page.locator('.luck-chip.is-before').getAttribute('aria-label'), 'Before the first luck pillar, age 0 to 8');
      assert.equal((await column(page)).state, 'none');
    });

    check('a birth within the luck pillars’ allowance of a solar term has a nominal timeline, and says so', async (page) => {
      await openSample(page);
      assert.equal(await page.locator('#chart-notices').isVisible(), false);
      // Seconds from Jingzhe on 5 March 1988, and from Lichun on 4 February: further than
      // the natal calculation's 0.5 s, within the luck pillars' 3 s.
      const near = (date, time) => `/#chart?${new URLSearchParams({
        date, time, place: CHENGDU.display, city: CHENGDU.city, latitude: String(CHENGDU.latitude),
        longitude: String(CHENGDU.longitude), timezone: CHENGDU.timezone, lang: 'en', gender: 'female', topic: 'luck/1/stem',
      })}`;
      for (const [date, time, notice] of [
        ['1988-03-05', '16:46:30', 'The birth lies within the luck pillars’ allowance (3 s) of a solar term, so their decades and the age they start at could be other ones.'],
        ['1988-02-04', '22:42:47', 'The birth lies within the luck pillars’ allowance (3 s) of Lichun, so their decades, the age they start at and their direction could be other ones.'],
      ]) {
        await page.goto('about:blank');
        const payload = await openLink(page, near(date, time), { place: CHENGDU });
        assert.deepEqual([payload.flags.solar_term_ambiguous, payload.luck_pillars.uncertainty.boundary_ambiguous], [false, true]);
        assert.deepEqual(await page.locator('#chart-notices li').allTextContents(), [notice]);
        assert.equal(await page.locator('#luck-detail .luck-nominal').textContent(), 'The dates are nominal: see the notice at the top of the chart.');
        await click(page, '[data-luck="before"]');
        assert.equal(await page.locator('#luck-detail .luck-nominal').count(), 1);
        // Natal, the chart reads as one without luck pillars: their notice goes with them.
        await click(page, '#luck-switch [data-luck-show="off"]');
        assert.equal(await page.locator('#chart-notices').isVisible(), false);
        await showLuck(page);
        assert.deepEqual(await page.locator('#chart-notices li').allTextContents(), [notice]);
      }
      // 0.48 s after Jingzhe: within the natal calculation's 0.5 s too. Natal, its notice stays.
      await page.goto('about:blank');
      const both = await openLink(page, near('1988-03-05', '16:46:33'), { place: CHENGDU });
      assert.deepEqual([both.flags.solar_term_ambiguous, both.luck_pillars.uncertainty.boundary_ambiguous], [true, true]);
      const natalNotice = 'The birth lies within the calculation’s uncertainty (0.5 s) of a solar term, so the month pillar could be the other one.';
      assert.deepEqual(await page.locator('#chart-notices li').allTextContents(), [natalNotice,
        'The birth lies within the luck pillars’ allowance (3 s) of a solar term, so their decades and the age they start at could be other ones.']);
      await click(page, '#luck-switch [data-luck-show="off"]');
      assert.deepEqual(await page.locator('#chart-notices li').allTextContents(), [natalNotice]);
    });

    check('a link opens the decade and phase it names, and the form keeps the gender for Edit', async (page) => {
      await page.clock.setFixedTime(TODAY);
      await openLink(page, sampleLink({ topic: 'luck/4/branch' }), { place: HELSINKI });
      assert.equal(await linkPart(page, 'topic'), 'luck/4/branch');
      assert.deepEqual(await decadePage(page), {
        sequence: 'Luck pillar 4 of 10 · forward',
        title: '戊子 Wu Zi',
        meta: 'Dec 18, 2013 – Dec 18, 2023 · age 38–48 · North, winter',
        phases: [
          { name: 'Stem phase', when: 'Dec 18, 2013 – Dec 18, 2018', pressed: 'false' },
          { name: 'Branch phase', when: 'Dec 18, 2018 – Dec 18, 2023', pressed: 'true' },
        ],
        brings: [
          { identity: '戊 Wu · Yang Earth', type: 'Stem phase, not now', role: 'Seven Killings', resting: true },
          { identity: '癸 Gui · Yin Water', type: 'Main', role: 'Rob Wealth', resting: false },
        ],
        stage: 'Day Master on 子 Zi: Emperor’s Peak, stage 5 of 12',
        roots: [{ identity: '癸 Gui · Yin Water', type: 'Main', role: 'Same element, opposite polarity', resting: false }],
        relationships: [
          { kind: 'harmony_frame', name: 'Three-harmony frame', chars: '辰 Chen · Day 申 Shen · Month 子 Zi · Luck', when: 'acts in both phases', resting: false },
          { kind: 'harmony_frame', name: 'Three-harmony frame', chars: '辰 Chen · Hour 申 Shen · Month 子 Zi · Luck', when: 'acts in both phases', resting: false },
          { kind: 'punishment', name: 'Punishment', chars: '卯 Mao · Year 子 Zi · Luck', when: 'acts in both phases', resting: false },
        ],
        elementsHeading: 'Elements: 9 characters with the luck pillar',
        elements: [['wood', '4', 4, 0], ['fire', '0', 0, 0], ['earth', '2', 2, 0], ['metal', '1', 1, 0], ['water', '1 +1', 1, 1]],
      });
      assert.deepEqual(await ribbonState(page), {
        expanded: ['4'], selected: ['4'], today: ['5'], chosenPhase: ['4/branch'], todayPhase: ['5/stem'], stop: ['4'], todayDisabled: false,
      });
      // A frame points at both its natal branches and the luck pillar's.
      await page.locator('.luck-relationship').first().click();
      assert.deepEqual(await page.locator('#pillars .card.is-spotlit').evaluateAll((nodes) =>
        nodes.map((node) => node.dataset.pillar).sort()), ['day', 'luck', 'month']);
      // Edit keeps the birth with its gender; a new chart starts without one.
      await press(page, '#back-btn');
      assert.equal(await page.locator('input[name="gender"]:checked').getAttribute('value'), 'female');
      await page.locator('#create-chart-btn').click();
      await page.locator('#chart-view').waitFor({ state: 'visible' });
      await settled(page);
      assert.equal(await linkPart(page, 'gender'), 'female');
      // It opens natal, the switch ready to show the luck pillar.
      assert.deepEqual([await page.locator('#luck-switch').isVisible(), await page.locator('#luck-ribbon').isVisible()], [true, false]);
      await press(page, '#new-chart-btn');
      assert.equal(await page.locator('input[name="gender"]:checked').getAttribute('value'), '');
    });

    check('a whole the luck pillar completes names the natal half it takes in', async (page) => {
      // 15 April 1960, 12:00, Chengdu, female: the third decade's branch completes the
      // Hour and Day branches' half-frame into a three-harmony frame.
      await page.clock.setFixedTime(TODAY);
      const payload = await openLink(page, `/#chart?${new URLSearchParams({
        date: '1960-04-15', time: '12:00', place: CHENGDU.display, city: CHENGDU.city,
        latitude: String(CHENGDU.latitude), longitude: String(CHENGDU.longitude), timezone: CHENGDU.timezone,
        lang: 'en', gender: 'female', topic: 'luck/3/stem',
      })}`, { place: CHENGDU });
      assert.deepEqual(payload.luck_context.decades[2].absorbed.map((a) => [a.id, a.by]),
        [['half_frame:25:day-hour', ['harmony_frame:21:day-hour-luck']]]);
      const rows = await page.locator('.luck-relationship').evaluateAll((nodes) => nodes.map((node) => [
        node.dataset.relationship,
        [...node.querySelectorAll('.luck-relationship-absorbs')].map((line) => line.textContent),
      ]));
      assert.deepEqual(rows, [
        ['branch_combination:6:year-luck', []],
        ['harmony_frame:21:day-hour-luck', ['takes in the natal Half-frame · 巳 Si · Hour – 酉 You · Day for the decade']],
      ]);
    });

    check('a link to a decade the chart has not opens no chart, and says why', async (page) => {
      await page.clock.setFixedTime(TODAY);
      for (const [address, part] of [
        [sampleLink({ topic: 'luck/11/stem' }), 'the open topic'],
        [sampleLink({ topic: 'luck/0/branch' }), 'the open topic'],
        [sampleLink({ gender: 'other' }), 'the gender'],
        [sampleLink({ luck: '11/stem' }), 'the luck pillar'],
        [sampleLink({ luck: '5/leaf' }), 'the luck pillar'],
        [sampleLink({ luck: '4/stem', topic: 'luck/5/stem' }), 'the open topic'],
      ]) {
        await page.goto('about:blank');
        await openLink(page, address, { place: HELSINKI, success: false });
        assert.equal(await page.locator('#form-error').textContent(), `This link does not open a chart: ${part} is not valid.`, address);
      }
      // Without a gender there are no luck pillars to open.
      const parts = Object.fromEntries(new URLSearchParams(sampleLink({ topic: 'luck/4/stem' }).split('?')[1]));
      delete parts.gender;
      await page.goto('about:blank');
      await openLink(page, `/#chart?${new URLSearchParams(parts)}`, { place: HELSINKI, success: false });
      assert.equal(await page.locator('#form-error').textContent(), 'This link does not open a chart: the open topic is not valid.');
      delete parts.topic;
      await page.goto('about:blank');
      await openLink(page, `/#chart?${new URLSearchParams({ ...parts, luck: '4/stem' })}`, { place: HELSINKI, success: false });
      assert.equal(await page.locator('#form-error').textContent(), 'This link does not open a chart: the luck pillar is not valid.');
    });

    check('luck pillars that do not hold together are refused, and no chart is drawn', async (page) => {
      const broken = [
        // Asked for with a gender, answered without the context.
        (payload) => { delete payload.luck_context; },
        // An element counted in the stem phase that no character carries.
        (payload) => { payload.luck_context.decades[2].counts.stem.elements.earth += 1; },
        // A relationship of the luck pillar's that names no luck member.
        (payload) => { payload.luck_context.decades[4].interactions[0].members.pop(); },
        // Phases that do not meet.
        (payload) => { payload.luck_pillars.pillars[6].phases[1].start_utc = payload.luck_pillars.pillars[6].phases[1].end_utc; },
        // A stem combination said to act in the branch phase too, against the phase rule.
        (payload) => { payload.luck_context.decades[4].interactions[0].phases = ['stem', 'branch']; },
      ];
      // Each is the real API's answer, changed on its way to the page.
      for (const mutate of broken) {
        await page.clock.setFixedTime(TODAY);
        await openChart(page, { ...SAMPLE, success: false }, mutate);
        assert.equal(await page.locator('#form-error').textContent(), 'Could not read the luck pillars.');
        assert.equal(await page.locator('#chart-view').isVisible(), false);
        await page.unrouteAll();
      }
    });

    check('in Chinese, and through a change of language that keeps the luck pillars', async (page) => {
      await openSample(page, { lang: 'zh' });
      assert.deepEqual(await page.locator('#luck-switch button').allTextContents(), ['本命', '加大运']);
      await showLuck(page);
      assert.deepEqual((await ribbon(page)).map((group) => group.name),
        ['起运前', '西方 · 秋', '北方 · 冬', '东方 · 春', '南方 · 夏']);
      assert.equal(await page.locator('[data-luck-today]').textContent(), '今天');
      // A whole-year age as Chinese writes it, with its unit.
      assert.equal(await page.locator('.luck-chip.is-before').getAttribute('aria-label'), '第一步大运之前，0 至 8\u00a0岁');
      // Chinese names a decade by its characters: it writes no pinyin.
      assert.equal(await page.locator('[data-luck="5"]').getAttribute('aria-label'), '己丑，2023 至 2033，48 岁，现在');
      await click(page, '[data-luck-today]');
      const shown = await decadePage(page);
      assert.equal(shown.sequence, '第 5 步大运，共 10 步 · 顺行');
      assert.equal(shown.meta, '2023年12月18日 – 2033年12月18日 · 48–58 岁 · 北方，冬');
      assert.deepEqual(shown.phases.map((phase) => phase.name), ['天干阶段 · 现在', '地支阶段']);
      assert.equal(shown.stage, '日主在丑：衰，十二长生的第 6 阶段');
      assert.equal(shown.relationships[0].name, '天干合');
      await click(page, '[data-chart-lang="en"]');
      await page.locator('#chart-view:not([aria-busy])').waitFor();
      assert.equal(await linkPart(page, 'gender'), 'female');
      assert.equal(await linkPart(page, 'lang'), 'en');
      // The decade still stands in the chart; the page closed with the old language.
      assert.equal(await linkPart(page, 'luck'), '5/stem');
      assert.deepEqual([(await column(page)).state, (await column(page)).mark], ['on', 'Stem phase until 2028']);
      assert.deepEqual((await ribbon(page)).map((group) => group.name),
        ['Before', 'West · Autumn', 'North · Winter', 'East · Spring', 'South · Summer']);
    });

    check('a chart with a gender opens natal, drawn as the chart without one, and L or the switch shows the luck pillar', async (page) => {
      // The chart as it is drawn, in every display and at every width.
      const widths = profile.name === 'desktop' ? [1440, 1024, 900, 700] : [profile.viewport.width, 320];
      const layouts = async () => {
        const seen = {};
        for (const display of ['characters', 'ten-gods', 'hidden-stems']) {
          await showDisplay(page, display);
          for (const width of widths) {
            await page.setViewportSize({ width, height: profile.viewport.height });
            // The pointer rests clear of the cards: a branch under it lifts.
            await page.mouse.move(0, 0);
            await settled(page);
            seen[`${display} ${width}px`] = await chartLayout(page);
          }
        }
        await page.setViewportSize(profile.viewport);
        await showDisplay(page, 'characters');
        return seen;
      };
      // The same birth without a gender: the chart as it was before the luck pillars.
      await openSample(page, { gender: null });
      const plain = await layouts();
      await openSample(page);
      const switched = () => page.locator('#luck-switch button').evaluateAll((nodes) =>
        nodes.map((node) => `${node.textContent} ${node.getAttribute('aria-pressed')}`));
      assert.deepEqual(await switched(), ['Natal true', 'With luck false']);
      assert.equal(await linkPart(page, 'luck'), null);
      assert.deepEqual([await page.locator('.pillar.is-luck').count(), await page.locator('#luck-ribbon').isVisible()], [0, false]);
      assert.deepEqual(await layouts(), plain);
      // L shows the luck pillar at today's phase, beside the Year, and its ribbon over the
      // chart; focus stays where it was.
      await page.locator('.card.stem[data-pillar="year"]').focus();
      await page.keyboard.press('l');
      await settled(page);
      assert.deepEqual(await switched(), ['Natal false', 'With luck true']);
      assert.deepEqual(await column(page), {
        state: 'on', inert: false, poetic: '5 of 10 · 2023–2033', name: '己丑 Ji Chou', mark: 'Stem phase until 2028',
        parts: ['己:leading', '丑:acting'], setAside: null,
      });
      assert.equal(await linkPart(page, 'luck'), '5/stem');
      assert.equal(await page.locator('#luck-status').textContent(), 'Luck pillar shown.');
      // Shown, the natal arcs recede for the luck pillar's (is-luck-shown).
      assert.deepEqual(await chartLayout(page).then(({ classes, between }) => [classes, between]), ['pillars has-luck is-luck-shown', ['luck-ribbon']]);
      assert.equal(await focused(page), 'year stem');
      // L again hides them, and the chart is drawn as it was.
      await page.keyboard.press('l');
      await settled(page);
      assert.equal(await page.locator('#luck-status').textContent(), 'Luck pillar hidden.');
      assert.equal(await linkPart(page, 'luck'), null);
      await page.evaluate(() => document.activeElement.blur());
      await page.mouse.move(0, 0);
      await settled(page);
      assert.deepEqual(await chartLayout(page), plain[`characters ${profile.viewport.width}px`]);
      // The switch does what L does, and the luck pillar's cards come in the chart's display.
      await showDisplay(page, 'ten-gods');
      await showLuck(page);
      assert.deepEqual(await switched(), ['Natal false', 'With luck true']);
      assert.equal(await page.locator('.pillar.is-luck .card.is-flipped').count(), 2);
      await showDisplay(page, 'characters');
      // In the branch phase the stem is set aside.
      await click(page, '[data-luck-step="1"]');
      assert.deepEqual((await column(page)).parts, ['己:resting', '丑:leading']);
      assert.equal((await column(page)).setAside, 'Set aside');
      assert.equal((await column(page)).mark, 'Branch phase until 2033');
      await screenshot(page, `${profile.name}-luck-column`);
      // Hidden from the ribbon, focus goes to the chart's cards, where the keys go on.
      await page.locator('[data-luck="5"]').focus();
      await page.keyboard.press('l');
      await settled(page);
      assert.equal(await focused(page), 'year stem');
      assert.deepEqual([await page.locator('.pillar.is-luck').count(), await page.locator('#luck-ribbon').isVisible()], [0, false]);
      await page.keyboard.press('l');
      assert.equal(await linkPart(page, 'luck'), '5/branch');
      await click(page, '#luck-switch [data-luck-show="off"]');
      assert.deepEqual(await switched(), ['Natal true', 'With luck false']);
      assert.equal(await page.locator('.pillar.is-luck').count(), 0);
      assert.equal(await linkPart(page, 'luck'), null);
    });

    check('the keys\' hint stays over its card as the luck pillar comes and goes, and as its page opens', async (page) => {
      await openSample(page);
      // The pointer rests clear of the cards: a card that comes under it takes the hint.
      await page.mouse.move(0, 0);
      // Where the hint stands from the top middle of the card with focus, in whole pixels
      // (+ 0 makes a -0 a 0), or null hidden. A focus that scrolls the page sends its scroll
      // event, which places the hint again, when the engine has scrolled: in WebKit on a
      // phone that can be some frames later. So the hint has up to 60 frames to stand over
      // its card; one that never follows it does not.
      const hint = () => page.evaluate(async () => {
        const read = () => {
          const node = document.querySelector('.card-hint');
          if (node.classList.contains('hidden')) return null;
          const card = document.activeElement.getBoundingClientRect();
          return [parseFloat(node.style.left) - (card.left + card.width / 2), parseFloat(node.style.top) - card.top]
            .map((offset) => Math.round(offset) + 0);
        };
        for (let frame = 0; frame < 60; frame += 1) {
          const offsets = read();
          if (offsets !== null && offsets.every((offset) => offset === 0)) return offsets;
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        return read();
      });
      // Into the cards with Tab, and on to the Month's stem with the arrows: keyboard focus,
      // which the hint is for (keyboard.test.mjs). WebKit shows none for a script's focus.
      await page.locator('.pillar-identity[data-pillar="hour"]').focus();
      await page.keyboard.press(TAB);
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      assert.equal(await focused(page), 'month stem');
      assert.deepEqual(await hint(), [0, 0]);
      // L makes room for the luck pillar and its ribbon, and gives the room back.
      for (const presses of [1, 2]) {
        await page.keyboard.press('l');
        await settled(page);
        assert.deepEqual(await hint(), [0, 0], `L ${presses}`);
      }
      // N shows the luck pillar and opens today's page; from 1200px wide the panel opens
      // beside the chart and moves it over.
      await page.keyboard.press('n');
      await settled(page);
      assert.deepEqual([await focused(page), await hint()], ['month stem', [0, 0]]);
      if (profile.name === 'desktop') {
        // The pointer's hint over the luck pillar's card goes with the card as L takes it
        // away. Read at once, as the key and the panel's closing are handled: the pointer's
        // next move then gives the hint to the card under it.
        await page.locator('.card.stem[data-pillar="luck"]').hover();
        assert.equal(await page.locator('.card-hint').isVisible(), true);
        assert.equal(await page.evaluate(async () => {
          document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true }));
          await Promise.resolve();
          return document.querySelector('.card-hint').classList.contains('hidden');
        }), true);
        assert.equal(await page.locator('.pillar.is-luck').count(), 0);
      }
    });

    check('the keys move the luck pillar while the chart has focus: [ and ] a phase, { and } a decade, N to now, L', async (page) => {
      await openSample(page);
      // Keys act only while the chart has focus (WCAG 2.1.4).
      await page.locator('body').click({ position: { x: 1, y: 1 } });
      await page.keyboard.press(']');
      assert.equal(await linkPart(page, 'luck'), null);
      await page.locator('.card.stem[data-pillar="hour"]').focus();
      const moves = [];
      for (const key of [']', '}', '{', '{', '[']) {
        await page.keyboard.press(key);
        moves.push(await linkPart(page, 'luck'));
      }
      assert.deepEqual(moves, ['5/branch', '6/stem', '5/stem', '4/stem', '3/branch']);
      assert.equal(await linkPart(page, 'topic'), null);
      await page.keyboard.press('n');
      await settled(page);
      assert.deepEqual([await linkPart(page, 'luck'), await linkPart(page, 'topic')], ['5/stem', 'luck/5/stem']);
      // L hides the luck pillar, and its page with it; L again shows it where it was.
      await page.locator('.card.stem[data-pillar="hour"]').focus();
      await page.keyboard.press('l');
      await settled(page);
      assert.deepEqual([await linkPart(page, 'luck'), await linkPart(page, 'topic')], [null, null]);
      assert.equal(await page.locator('#luck-status').textContent(), 'Luck pillar hidden.');
      await page.keyboard.press('Shift+L');
      assert.equal(await linkPart(page, 'luck'), '5/stem');
      // N from the Today button spends it: focus goes to today's chip, and the keys go on.
      await click(page, '[data-luck="4"]');
      await page.locator('[data-luck-today]').focus();
      await page.keyboard.press('n');
      await settled(page);
      assert.deepEqual([await linkPart(page, 'topic'), await focused(page)], ['luck/5/stem', 'chip 5']);
      await page.keyboard.press(']');
      assert.equal(await linkPart(page, 'luck'), '5/branch');
      await page.keyboard.press('[');
      // L from the open page closes it with the luck pillar and its ribbon, and focus goes
      // to the chart's cards, on the card that had it last.
      await page.keyboard.press('n');
      await settled(page);
      await page.locator('[data-luck-phase="branch"]').focus();
      await page.keyboard.press('l');
      await settled(page);
      assert.deepEqual([await linkPart(page, 'luck'), await linkPart(page, 'topic'), await focused(page)], [null, null, 'hour stem']);
      await page.keyboard.press('l');
      assert.equal(await linkPart(page, 'luck'), '5/stem');
      // At the last decade a decade's step stays where it is, in either phase.
      const ends = [];
      for (const key of ['}', '}', '}', '}', '}', '}', ']', '}']) {
        await page.keyboard.press(key);
        ends.push(await linkPart(page, 'luck'));
      }
      assert.deepEqual(ends, ['6/stem', '7/stem', '8/stem', '9/stem', '10/stem', '10/stem', '10/branch', '10/branch']);
      await page.keyboard.press('n');
      await settled(page);
      await page.locator('.card.stem[data-pillar="hour"]').focus();
      // ? lists them.
      await page.keyboard.press('?');
      assert.deepEqual(await page.locator('#keys-dialog .key-row-luck dd').evaluateAll((nodes) =>
        nodes.filter((node) => node.checkVisibility()).map((node) => node.textContent)),
      ['Shows and hides the luck pillar', 'A phase back or forward', 'A decade back or forward', 'The luck pillar now',
        'Between the life grid’s phases']);
      await page.keyboard.press('Escape');
      // A chart without a gender has none of them.
      await openChart(page);
      await page.locator('.card.stem[data-pillar="hour"]').focus();
      await page.keyboard.press('l');
      await page.keyboard.press('?');
      assert.equal(await page.locator('#keys-dialog .key-row-luck:not(.hidden)').count(), 0);
      assert.equal(await page.locator('.pillar.is-luck').count(), 0);
      assert.equal(await page.locator('#luck-switch').isVisible(), false);
    });

    check('the luck pillar\'s cards show what every card shows, and the cards\' keys reach them while it shows', async (page) => {
      await openSample(page);
      await showDisplay(page, 'ten-gods');
      await click(page, '#luck-switch [data-luck-show="on"]');
      await settled(page);
      const backs = () => page.locator('.pillar.is-luck').evaluate((node) => ({
        flipped: node.querySelectorAll('.card.is-flipped').length,
        stem: node.querySelector('.card.stem .ten-god-name').textContent,
        branch: [...node.querySelectorAll('.card.branch .hidden-stem-item')].map((item) => item.textContent.replace(/\s+/g, ' ').trim()),
      }));
      assert.deepEqual(await backs(), { flipped: 2, stem: 'Direct Officer', branch: ['Direct Officer Main', 'Rob Wealth Mid', 'Direct Resource Residual'] });
      assert.equal(await page.locator('#display-switch button[data-display="ten-gods"]').getAttribute('aria-pressed'), 'true');
      await showDisplay(page, 'hidden-stems');
      assert.deepEqual(await page.locator('#hidden-stems-luck.is-expanded .hidden-stem-item').evaluateAll((nodes) =>
        nodes.map((node) => node.textContent.replace(/\s+/g, ' ').trim())), ['Yin Earth Main', 'Yin Water Mid', 'Yin Metal Residual']);
      await showDisplay(page, 'characters');
      // The arrows reach the luck pillar after the Year, while it shows.
      await page.locator('.card.stem[data-pillar="year"]').focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await focused(page), 'luck stem');
      await page.keyboard.press('ArrowRight');
      assert.equal(await focused(page), 'luck stem');
      await page.keyboard.press('ArrowDown');
      assert.equal(await focused(page), 'luck branch');
      await page.keyboard.press('Enter');
      await settled(page);
      assert.equal(await page.locator('.card.branch[data-pillar="luck"]').getAttribute('aria-expanded'), 'true');
      await page.keyboard.press('t');
      await settled(page);
      assert.equal(await page.locator('#display-switch button[data-display="characters"]').getAttribute('aria-pressed'), 'mixed');
      // R opens the decade's page.
      await page.keyboard.press('r');
      await settled(page);
      assert.equal(await linkPart(page, 'topic'), 'luck/5/stem');
      // Hidden, the luck pillar's cards take no focus: it goes to the Year's.
      await page.locator('.card.branch[data-pillar="luck"]').focus();
      await page.keyboard.press('l');
      await settled(page);
      assert.equal(await focused(page), 'year branch');
      await page.keyboard.press('ArrowRight');
      assert.equal(await focused(page), 'year branch');
    });

    check('after a luck card had focus, a change of language, of convention or of chart draws the chart', async (page) => {
      await openSample(page);
      const reachLuck = async () => {
        await click(page, '#luck-switch [data-luck-show="on"]');
        await page.locator('.card.stem[data-pillar="year"]').focus();
        await page.keyboard.press('ArrowRight');
        assert.equal(await focused(page), 'luck stem');
      };
      await reachLuck();
      await click(page, '[data-chart-lang="zh"]');
      await page.locator('#chart-view:not([aria-busy])').waitFor();
      assert.equal(await page.locator('#form-error').isVisible(), false);
      assert.deepEqual([await linkPart(page, 'lang'), await linkPart(page, 'luck')], ['zh', '5/stem']);
      assert.equal(await page.locator('.card[tabindex="0"]').getAttribute('data-pillar'), 'year');
      // Another chart, through the address, as Back and Forward reach one.
      await reachLuck();
      const other = sampleLink({ date: '1975-08-15', lang: 'zh' });
      await page.evaluate((hash) => { location.hash = hash; }, other.slice(other.indexOf('#')));
      await page.waitForFunction(() => new URLSearchParams(location.hash.split('?')[1]).get('date') === '1975-08-15'
        && !document.getElementById('chart-view').hasAttribute('aria-busy'));
      await settled(page);
      assert.equal(await page.locator('#form-error').isVisible(), false);
      assert.equal(await page.locator('#chart-view').isVisible(), true);
      // Its link names no luck pillar: it opens natal, the tab stop on a natal card.
      assert.deepEqual([await page.locator('#pillars .pillar').count(), await page.locator('.pillar.is-luck').count()], [4, 0]);
      assert.equal(await page.locator('.card[tabindex="0"]').getAttribute('data-pillar'), 'year');
    });

    check('a link names the luck pillar standing in the chart, with or without its page', async (page) => {
      await page.clock.setFixedTime(TODAY);
      await openLink(page, sampleLink({ luck: '5/branch' }), { place: HELSINKI });
      assert.deepEqual([await linkPart(page, 'luck'), await linkPart(page, 'topic')], ['5/branch', null]);
      assert.deepEqual((await column(page)).parts, ['己:resting', '丑:leading']);
      assert.deepEqual(await ribbonState(page), {
        expanded: [], selected: ['5'], today: ['5'], chosenPhase: ['5/branch'], todayPhase: ['5/stem'], stop: ['5'], todayDisabled: false,
      });
      await page.goto('about:blank');
      await openLink(page, sampleLink({ luck: 'before' }), { place: HELSINKI });
      assert.deepEqual(await column(page), {
        state: 'none', inert: false, poetic: '1975–1983', name: '乙酉 Before', mark: 'No luck pillar until age 8',
        parts: ['乙:-', '酉:-'], setAside: null,
      });
      await page.goto('about:blank');
      await openLink(page, sampleLink({ luck: '4/stem', topic: 'luck/4/stem', display: 'ten-gods' }), { place: HELSINKI });
      assert.deepEqual([await linkPart(page, 'luck'), await linkPart(page, 'topic')], ['4/stem', 'luck/4/stem']);
      assert.equal(await page.locator('.pillar.is-luck .card.is-flipped').count(), 2);
      assert.equal((await decadePage(page)).title, '戊子 Wu Zi');
    });

    check('on a phone the luck pillar follows the two-by-two chart, as it stands right of the Year, its stem beside its branch', async (page) => {
      await openSample(page);
      await click(page, '#luck-switch [data-luck-show="on"]');
      const at = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#pillars .card')].map((card) => {
        const box = card.getBoundingClientRect();
        return [`${card.dataset.pillar} ${card.classList.contains('stem') ? 'stem' : 'branch'}`, { x: box.x, y: box.y + scrollY, bottom: box.bottom + scrollY }];
      })));
      if (profile.name === 'mobile') {
        assert.ok(at['luck stem'].x < at['luck branch'].x && at['luck stem'].y === at['luck branch'].y, JSON.stringify(at));
        assert.ok(at['luck stem'].y > at['year branch'].bottom && at['luck stem'].y > at['month branch'].bottom, JSON.stringify(at));
        assert.ok(at['hour stem'].y === at['day stem'].y && at['month stem'].y > at['hour branch'].bottom, JSON.stringify(at));
      } else {
        // Beside the Year, in the cards' own rows.
        assert.ok(at['luck stem'].x > at['year stem'].x && at['luck stem'].y === at['year stem'].y && at['luck branch'].y === at['year branch'].y, JSON.stringify(at));
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    });

    check('the luck pillar\'s relationships stand as arcs in an outer band, their feet beyond the natal arcs\'', async (page) => {
      await openSample(page);
      // A natal arc: its relationship, its depth, and whether it spans from the middle of
      // its first card to the middle of its last (phones draw none).
      const natal = () => page.locator('#pillars .relationship-arcs .relationship-arc').evaluateAll((arcs) => arcs.map((arc) => {
        const box = arc.getBoundingClientRect();
        const component = arc.closest('.relationship-arcs').dataset.component;
        const middles = [...document.querySelectorAll(`#pillars .card.${component}`)].map((card) => {
          const r = card.getBoundingClientRect();
          return Math.round(r.x + r.width / 2);
        });
        const meets = (x) => middles.some((middle) => Math.abs(middle - x) <= 1);
        const depth = Math.round(arc.querySelector('.relationship-arc-line').getBoundingClientRect().height);
        return `${arc.dataset.relationshipId} ${depth} ${box.width === 0 || (meets(box.x) && meets(box.x + box.width))}`;
      }));
      const before = await natal();
      await showLuck(page);
      const luckArcs = () => page.evaluate(() => [...document.querySelectorAll('#pillars .luck-arcs .relationship-arc')].map((arc) => ({
        id: arc.dataset.relationshipId,
        level: Number(arc.style.getPropertyValue('--level')),
        resting: arc.classList.contains('is-resting'),
        middles: arc.querySelectorAll('.relationship-arc-foot').length,
        depth: Math.round(arc.querySelector('.relationship-arc-line').getBoundingClientRect().height),
        // The arc spans from the middle of its first card to the middle of the luck card.
        ends: (() => {
          const box = arc.getBoundingClientRect();
          const component = arc.closest('.luck-arcs').dataset.component;
          const middles = [...document.querySelectorAll(`#pillars .card.${component}`)].map((card) => {
            const r = card.getBoundingClientRect();
            return Math.round(r.x + r.width / 2);
          });
          return [middles.some((x) => Math.abs(x - box.x) <= 1), Math.abs(box.x + box.width - middles.at(-1)) <= 1];
        })(),
      })));
      // 己丑 Ji Chou's stem combinations with the Month's and the Hour's 甲 Jia, in the stem phase.
      const stems = await luckArcs();
      assert.deepEqual(stems.map(({ id, level, resting, middles }) => [id, level, resting, middles]), [
        ['stem_combination:1:month-luck', 1, false, 0],
        ['stem_combination:1:hour-luck', 2, false, 0],
      ]);
      // Phones draw no arcs; elsewhere they rise in the outer band, above the natal four levels.
      if (profile.name === 'desktop') {
        assert.ok(stems.every((arc) => arc.depth > 44 && arc.ends.every(Boolean)), JSON.stringify(stems));
      }
      // The natal arcs keep their depth, span their cards in the chart's five columns, and recede.
      assert.deepEqual(await natal(), before);
      assert.equal(await page.locator('#pillars').evaluate((node) => node.classList.contains('is-luck-shown')), true);
      // In the branch phase the stem's relationships rest.
      await click(page, '[data-luck-step="1"]');
      assert.deepEqual((await luckArcs()).map((arc) => arc.resting), [true, true]);
      // 戊子 Wu Zi's Zi completes two Water frames and punishes the Year's Mao: the narrower
      // stands lower, and each frame's Month stands under it.
      await page.goto('about:blank');
      await page.clock.setFixedTime(TODAY);
      await openLink(page, sampleLink({ luck: '4/branch' }), { place: HELSINKI });
      const branches = await luckArcs();
      assert.deepEqual(branches.map(({ id, level, resting, middles }) => [id, level, resting, middles]), [
        ['harmony_frame:18:month-day-luck', 2, false, 1],
        ['harmony_frame:18:month-hour-luck', 3, false, 1],
        ['punishment:34:year-luck', 1, false, 0],
      ]);
      // Their feet: on the Day, the Hour and the Year beyond the natal arcs', which stand there
      // already; on the luck card, around its middle.
      const feet = await page.locator('#pillars .luck-arcs .relationship-arc').evaluateAll((arcs) =>
        arcs.map((arc) => [arc.style.getPropertyValue('--foot-from').trim(), arc.style.getPropertyValue('--foot-to').trim()]));
      assert.deepEqual(feet, [['1.5', '0'], ['1.5', '1'], ['1.5', '-1']]);
      // A relationship on the page rings its arc.
      await click(page, '[data-luck="4"]');
      await page.locator('.luck-relationship').first().click();
      assert.deepEqual(await page.locator('#pillars .is-spotlit').evaluateAll((nodes) =>
        nodes.filter((node) => node.matches('.relationship-arc')).map((node) => node.dataset.relationshipId)), ['harmony_frame:18:month-day-luck']);
      // Hidden, the luck pillar draws none.
      await click(page, '#luck-switch [data-luck-show="off"]');
      assert.equal(await page.locator('#pillars .luck-arcs').count(), 0);
      assert.equal(await page.locator('#pillars').evaluate((node) => node.classList.contains('is-luck-shown')), false);
      await screenshot(page, `${profile.name}-luck-arcs`);
    });

    check('the topics carry what the luck pillar adds while it shows, and natal read as a chart\'s without one', async (page) => {
      // Each topic as it reads, and its box within the topics' row: a chart with a gender has
      // the Natal / With luck switch in its header, above the row.
      const topics = () => page.evaluate(() => {
        const row = document.getElementById('day-master-context').getBoundingClientRect();
        return [...document.querySelectorAll('#context-controls button, #relationships-topic')].map((button) => {
          const box = button.getBoundingClientRect();
          return {
            text: button.textContent.replace(/\s+/g, ' ').trim(),
            label: button.getAttribute('aria-label'),
            box: `${Math.round(box.x - row.x)},${Math.round(box.y - row.y)} ${Math.round(box.width)}x${Math.round(box.height)}`,
          };
        });
      });
      // Each topic's icon badge (controls.js), by topic: the month's is its branch.
      const badges = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#context-controls button, #relationships-topic')]
        .map((button) => [button.dataset.context ?? 'relationships', button.querySelector('.control-caption')?.dataset.caption ?? null])));
      // The same birth without a gender, then with one: natal, its topics are the same.
      await openSample(page, { gender: null });
      const plain = await topics();
      await openSample(page);
      const natal = await topics();
      assert.deepEqual(natal.map((topic) => topic.text), ['Shen month', 'Roots in 3 branches', 'Roles', 'Relationships · 3']);
      assert.deepEqual(natal, plain);
      assert.deepEqual(await badges(), { season: 'Shen', roots: '3', roles: null, relationships: '3' });
      await page.locator('.card.stem[data-pillar="year"]').focus();
      await page.keyboard.press('l');
      await settled(page);
      const shown = await topics();
      // 己丑 Ji Chou's stem phase: a root on Chou, two roles new to the chart, two stem
      // combinations; the badges say so too.
      assert.deepEqual(shown.map((topic) => topic.text), ['Shen month', 'Roots in 3 branches + luck', 'Roles + 2 new', 'Relationships · 3 + 2']);
      assert.deepEqual(await badges(), { season: 'Shen', roots: '3+1', roles: '+2', relationships: '3+2' });
      assert.equal(await page.locator('button[data-context="roots"]').getAttribute('aria-label'), 'Roots · Roots in 3 branches + luck');
      // Hidden again, the topics are natal again, badges too.
      await page.keyboard.press('l');
      await settled(page);
      assert.deepEqual(await topics(), natal);
      assert.deepEqual(await badges(), { season: 'Shen', roots: '3', roles: null, relationships: '3' });
      await page.keyboard.press('l');
      await settled(page);
      // The Roots page adds the luck branch's root, and points at it.
      await click(page, 'button[data-context="roots"]');
      const luckRoot = page.locator('#context-detail .relationship-member').last();
      // As it reads on screen: the position in capitals and the qi in lower case, as the
      // natal members read.
      assert.equal((await luckRoot.innerText()).replace(/\s+/g, ' ').trim(), 'LUCK 丑 Chou Yin Earth 癸 Gui · Yin Water mid Rob Wealth · Same element, opposite polarity');
      assert.equal(await page.locator('.card.branch[data-pillar="luck"]').evaluate((node) => node.classList.contains('is-context-source')), true);
      // The Roles page adds what the luck pillar brings in the phase.
      await click(page, 'button[data-context="roles"]');
      assert.equal(await page.locator('#context-detail h4').last().textContent(), 'Brought by the luck pillar');
      assert.deepEqual(await page.locator('#context-detail .context-evidence-list').last().locator('.context-evidence-role').allTextContents(),
        ['Direct Officer · new to this chart', 'Direct Officer · new to this chart', 'Rob Wealth', 'Direct Resource · new to this chart']);
      // The relationships list adds the luck pillar's, which open as the natal ones do.
      await click(page, '#relationships-topic');
      assert.equal(await page.locator('.relationship-luck-heading').textContent(), 'With the luck pillar');
      const luckChips = page.locator('.relationship-luck-heading ~ .relationship-chip');
      // Each named as the natal ones are; in English the canon's line follows (luck readings).
      assert.deepEqual(await luckChips.evaluateAll((chips) => chips.map((chip) => `${chip.querySelector('.relationship-chip-kind').textContent} · ${
        [...chip.querySelectorAll('.relationship-chip-member')].map((member) => member.textContent).join(' – ')}`)),
      ['Stem combination · 甲 Jia · Month – 己 Ji · Luck', 'Stem combination · 甲 Jia · Hour – 己 Ji · Luck']);
      // Each arc's ink as it reads: in the ink, or receded. No line in the panel points.
      const inks = async () => {
        assert.equal(await page.locator('#pillars[data-spotlight]').count(), 0);
        return page.evaluate(() => {
          const probe = (ink) => {
            const node = document.createElement('span');
            node.style.borderLeft = `1px solid var(${ink})`;
            document.body.append(node);
            const color = getComputedStyle(node).borderLeftColor;
            node.remove();
            return color;
          };
          const named = { [probe('--ink-1')]: 'ink', [probe('--line-2')]: 'receded' };
          return Object.fromEntries([...document.querySelectorAll('#pillars .relationship-arc')].map((arc) =>
            [arc.dataset.relationshipId, named[getComputedStyle(arc.querySelector('.relationship-arc-line')).borderLeftColor] ?? 'neither']));
        });
      };
      const natalArcs = { 'self_punishment:35:day-hour': 'receded', 'harm:42:year-day': 'receded', 'harm:42:year-hour': 'receded' };
      // While the luck pillar shows, the natal arcs recede for its own.
      assert.deepEqual(await inks(), { ...natalArcs, 'stem_combination:1:month-luck': 'ink', 'stem_combination:1:hour-luck': 'ink' });
      // A relationship chosen stands in the ink, and every other arc recedes, natal or not.
      await page.locator('.relationship-chip[data-relationship="self_punishment:35:day-hour"]').click();
      await settled(page);
      assert.deepEqual(await inks(), {
        ...natalArcs, 'self_punishment:35:day-hour': 'ink', 'stem_combination:1:month-luck': 'receded', 'stem_combination:1:hour-luck': 'receded',
      });
      await luckChips.first().click();
      await settled(page);
      assert.deepEqual(await inks(), { ...natalArcs, 'stem_combination:1:month-luck': 'ink', 'stem_combination:1:hour-luck': 'receded' });
      assert.equal(await linkPart(page, 'topic'), 'relationships/stem_combination:1:month-luck');
      assert.equal(await page.locator('#relationship-detail-title').textContent(), 'Stem combination');
      assert.deepEqual(await page.locator('#relationship-detail .relationship-identity').allTextContents(), ['甲 Jia', '己 Ji']);
      assert.equal(await page.locator('.card.stem[data-pillar="luck"]').evaluate((node) => node.classList.contains('is-related')), true);
      assert.equal(await page.locator('.luck-arcs .relationship-arc.is-active').getAttribute('data-relationship-id'), 'stem_combination:1:month-luck');
      // In the branch phase the stem combinations rest: the chosen one closes, and the topics follow.
      await page.locator('.card.stem[data-pillar="year"]').focus();
      await page.keyboard.press(']');
      await settled(page);
      assert.equal(await page.locator('#relationship-detail').isVisible(), false);
      assert.equal(await page.locator('.relationship-luck-heading').count(), 0);
      assert.deepEqual((await topics()).map((topic) => topic.text), ['Shen month', 'Roots in 3 branches + luck', 'Roles + 2 new', 'Relationships · 3']);
      // A link opens a luck relationship with the luck pillar it names.
      await page.goto('about:blank');
      await page.clock.setFixedTime(TODAY);
      await openLink(page, sampleLink({ luck: '4/branch', topic: 'relationships/punishment:34:year-luck' }), { place: HELSINKI });
      assert.equal(await page.locator('#relationship-detail-title').textContent(), 'Punishment');
      // A choice that still acts stays in the ink as the period moves and the luck pillar's
      // arcs are drawn anew, and every other arc recedes. The punishment acts in both phases.
      await page.mouse.move(0, 0);
      await page.locator('.card.stem[data-pillar="year"]').focus();
      await page.keyboard.press('[');
      await settled(page);
      assert.equal(await linkPart(page, 'luck'), '4/stem');
      assert.deepEqual(await inks(), {
        ...natalArcs, 'harmony_frame:18:month-day-luck': 'receded', 'harmony_frame:18:month-hour-luck': 'receded', 'punishment:34:year-luck': 'ink',
      });
      assert.equal(await page.locator('.card.branch[data-pillar="luck"]').evaluate((node) => node.classList.contains('is-related')), true);
      // A natal relationship chosen stays so into the next decade, whose arcs recede.
      await page.locator('.relationship-chip[data-relationship="self_punishment:35:day-hour"]').click();
      await page.mouse.move(0, 0);
      await page.locator('.card.stem[data-pillar="year"]').focus();
      await page.keyboard.press('}');
      await settled(page);
      assert.equal(await linkPart(page, 'luck'), '5/stem');
      assert.deepEqual(await inks(), {
        ...natalArcs, 'self_punishment:35:day-hour': 'ink', 'stem_combination:1:month-luck': 'receded', 'stem_combination:1:hour-luck': 'receded',
      });
      await screenshot(page, `${profile.name}-luck-topics`);
    });

    check('in English a decade reads its stem and branch from the Day Master\'s seat, and what it settles', async (page) => {
      const payload = await openSample(page);
      await showLuck(page);
      const read = payload.luck_reading.decades;
      const keys = () => page.locator('#luck-detail .canon-line').evaluateAll((lines) => lines.map((line) => [
        line.dataset.canonPart, line.querySelector('.canon-line-key').textContent.trim()]));
      // 己丑 Ji Chou: its 己 Ji is the Day Master's Direct Officer; 壬 Ren stands in Decline on 丑 Chou.
      await click(page, '#luck-ribbon [data-luck="5"]');
      assert.deepEqual(await keys(), [
        ['luck-stem', 'Its stem · Direct Officer'],
        ['luck-ground-about', 'About the Ox'],
        ['luck-meets', 'Your Water on this ground · 壬 Ren on 丑 Chou'],
        ['luck-stage', 'Your Water’s stage here · Decline 衰'],
      ]);
      // Each line opens to the rest of its passage, which unfolds from no height at all:
      // it is measured once it has.
      const stem = page.locator('#luck-detail .canon-line[data-canon-part="luck-stem"]');
      await stem.locator('.canon-line-toggle').click();
      assert.equal(await stem.locator('.canon-line-toggle').getAttribute('aria-expanded'), 'true');
      await settled(page);
      assert.equal(await stem.locator('.canon-line-passage').isVisible(), true);
      // Its relationships carry the canon's sentence about their form; the page says what it reads.
      assert.deepEqual(await page.locator('#luck-detail .luck-relationship .canon-chip-line').allTextContents(),
        ['stem_combination:1:month-luck', 'stem_combination:1:hour-luck'].map((id) => read[4].relationships[id].line));
      assert.match(await page.locator('#luck-detail .relationship-note').last().textContent(), /The canon has no passages for the luck position\./);
      assert.equal(await page.locator('#luck-detail .luck-settles').count(), 0);
      // 戊子 Wu Zi brings the Peak of 申子辰 that the natal Shen and the two Chen only cradle.
      await click(page, '#luck-ribbon [data-luck="4"]');
      const settles = page.locator('#luck-detail .luck-settles');
      assert.equal(await settles.count(), 1);
      assert.equal(await settles.getAttribute('data-settles'), 'cradle');
      assert.equal((await settles.textContent()).replace(/\s+/g, ' ').trim(),
        `This luck pillar brings the Peak the natal Birth and Storage wait for: Three-harmony frame · 辰 Chen · Day – 申 Shen · Month – 子 Zi · Luck, Three-harmony frame · 辰 Chen · Hour – 申 Shen · Month – 子 Zi · Luck. The canon reads ${read[3].settles[0].sentence}`);
      // A luck relationship opened from the list reads as its entry reads, with no pairing.
      await click(page, '#relationships-topic');
      await page.locator('.relationship-chip[data-relationship="punishment:34:year-luck"]').click();
      await settled(page);
      assert.deepEqual(await page.locator('#relationship-detail .canon-line').evaluateAll((lines) => lines.map((line) => line.dataset.canonPart)), ['entry']);
      assert.equal(await page.locator('.relationship-chip[data-relationship="punishment:34:year-luck"] .canon-chip-line').textContent(),
        read[3].relationships['punishment:34:year-luck'].line);
      await screenshot(page, `${profile.name}-luck-readings`);
      // In Chinese a decade reads the same parts, from the Chinese canon, and settles the same.
      await page.goto('about:blank');
      await page.clock.setFixedTime(TODAY);
      const zh = await openLink(page, sampleLink({ lang: 'zh', luck: '4/branch', topic: 'luck/4/branch' }), { place: HELSINKI });
      const zhRead = zh.luck_reading.decades;
      assert.deepEqual(Object.keys(zhRead[3].relationships).sort(), Object.keys(read[3].relationships).sort());
      assert.equal(await page.locator('#luck-detail .luck-settles').count(), 1);
      assert.equal(await page.locator('#luck-detail .luck-settles').getAttribute('data-settles'), 'cradle');
      await click(page, '#luck-ribbon [data-luck="5"]');
      assert.deepEqual(await keys(), [
        ['luck-stem', '它的天干 · 正官'],
        ['luck-ground-about', '关于牛'],
        ['luck-meets', '你的水在这片地上 · 壬坐丑'],
        ['luck-stage', '你的水在这里的阶段 · 衰'],
      ]);
      assert.deepEqual(await page.locator('#luck-detail .luck-relationship .canon-chip-line').allTextContents(),
        ['stem_combination:1:month-luck', 'stem_combination:1:hour-luck'].map((id) => zhRead[4].relationships[id].line));
    });

    check('with no natal root, the luck branch\'s root names the Roots topic and its page', async (page) => {
      // 15 April 1975, 12:00, Helsinki, female: Day Master 辛 Xin, whose Metal no natal branch
      // holds. The fourth decade, 甲申 Jia Shen, roots it in Shen's 庚 Geng.
      await page.clock.setFixedTime(TODAY);
      await openLink(page, `/#chart?${new URLSearchParams({
        date: '1975-04-15', time: '12:00', place: HELSINKI.display, city: HELSINKI.city,
        latitude: String(HELSINKI.latitude), longitude: String(HELSINKI.longitude), timezone: HELSINKI.timezone,
        lang: 'en', gender: 'female', luck: '4/stem',
      })}`, { place: HELSINKI });
      const roots = page.locator('button[data-context="roots"]');
      const read = async () => [(await roots.textContent()).replace(/\s+/g, ' ').trim(), await roots.getAttribute('aria-label')];
      assert.deepEqual(await read(), ['Root in the luck pillar’s branch', 'Roots · Root in the luck pillar’s branch']);
      await click(page, 'button[data-context="roots"]');
      assert.equal(await page.locator('#context-detail .relationship-meta').textContent(), 'Root in the luck pillar’s branch');
      assert.deepEqual(await page.locator('#context-detail .relationship-member .relationship-identity').allTextContents(), ['申 Shen']);
      // Natal, there is none, and the topic and its page say so.
      await page.locator('.card.stem[data-pillar="year"]').focus();
      await page.keyboard.press('l');
      await settled(page);
      assert.deepEqual(await read(), ['No roots detected', 'Roots · No roots detected']);
      assert.equal(await page.locator('#context-detail .relationship-meta').textContent(), 'No roots detected');
      assert.equal(await page.locator('#context-detail .relationship-member').count(), 0);
    });

    check('on paper a luck pillar shown stands fifth, and a natal chart has its four columns', async (page) => {
      await openSample(page);
      await page.setViewportSize({ width: 1024, height: 900 });
      await page.emulateMedia({ media: 'print' });
      const placed = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#pillars .card.stem')]
        .filter((card) => card.getClientRects().length > 0)
        .map((card) => [card.dataset.pillar, Math.round(card.getBoundingClientRect().left)])));
      const hidden = await placed();
      assert.deepEqual(Object.keys(hidden), ['hour', 'day', 'month', 'year']);
      await page.emulateMedia({ media: 'screen' });
      await click(page, '#luck-switch [data-luck-show="on"]');
      await page.emulateMedia({ media: 'print' });
      const shown = await placed();
      assert.deepEqual(Object.keys(shown), ['hour', 'day', 'month', 'year', 'luck']);
      assert.ok(shown.luck > shown.year, JSON.stringify(shown));
      // Its arcs come along: 己丑 Ji Chou's two stem combinations, over the stems.
      const stemTop = await page.locator('#pillars .card.stem[data-pillar="luck"]').evaluate((card) => card.getBoundingClientRect().top);
      assert.deepEqual(await page.locator('#pillars .luck-arcs .relationship-arc-line').evaluateAll((lines, top) => lines.map((line) => {
        const box = line.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && box.bottom <= top + 1;
      }), stemTop), [true, true]);
      const tops = await page.locator('#pillars .card.stem').evaluateAll((cards) => new Set(cards.map((card) => Math.round(card.getBoundingClientRect().top))).size);
      assert.equal(tops, 1);
      await page.emulateMedia({ media: 'screen' });
    });

    check('the commands offer the years before the decades and each decade', async (page) => {
      await openSample(page);
      await page.keyboard.press('ControlOrMeta+k');
      await page.keyboard.type('luck pillars');
      const options = await page.locator('.palette-option').evaluateAll((nodes) =>
        nodes.map((node) => node.textContent.replace(/\s+/g, ' ').trim()));
      assert.deepEqual(options, [
        'Before the first luck pillar, age 0 to 8 Luck pillars',
        ...DECADES.map(([chars, names, from, to, age]) => `${names}, ${from} to ${to}, age ${age}${chars === '己丑' ? ', now' : ''} Luck pillars`),
      ]);
      await page.keyboard.type(' wu zi');
      await page.keyboard.press('Enter');
      await settled(page);
      assert.equal(await linkPart(page, 'topic'), 'luck/4/stem');
    });
  });
}
