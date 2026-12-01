// A birth at a clock time the place's clocks repeated, and the form's question for it,
// as the chart, the first chart, a comparison's second chart and Settings' saves ask it.
// Helsinki's clocks went back from 04:00 to 03:00 on 25 October 2020, so 03:30 came twice:
// at 00:30 UTC in summer time (pass, or fold, 0) and at 01:30 UTC in winter time (fold 1),
// an hour pillar apart. They went forward past 03:00 on 29 March 2020: 03:30 never came.
export const REPEATED = { date: '2020-10-25', time: '03:30' };
export const SKIPPED = { date: '2020-03-29', time: '03:30' };

// The question in the page's languages, and its passes by their fold and their words.
export const ASKED = {
  en: {
    text: 'That clock time happened twice there that day, as the clocks went back. Which time was it?',
    passes: [['0', 'The first time, before the clocks went back'], ['1', 'The second time, after']],
  },
  zh: {
    text: '当天当地的这个钟表时间出现了两次，因为时钟往回拨了。是哪一次？',
    passes: [['0', '第一次（时钟回拨之前）'], ['1', '第二次（回拨之后）']],
  },
};

// What the form says, on a page or in a comparison's frame (`where`, a Page or a
// FrameLocator): its error's words, and the passes it offers, or null for none.
export const question = (where) => where.locator('#chart-form').evaluate((form) => {
  const passes = form.querySelector('#form-passes');
  return {
    text: form.querySelector('#form-error').textContent,
    passes: passes.checkVisibility()
      ? [...passes.querySelectorAll('button')].map((button) => [button.dataset.fold, button.textContent]) : null,
  };
});
// Until the form asks which time it was.
export const asked = (where) => where.locator('#form-passes:not(.hidden)').waitFor();
// The pass chosen, by its fold.
export const choose = (where, fold) => where.locator(`#form-passes button[data-fold="${fold}"]`).click();
