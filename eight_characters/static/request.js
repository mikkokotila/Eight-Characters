// Requests to the app's API, and what a failed one says. A person reads the page's own
// words when the server could not be reached or failed to answer, never the browser's
// ("Failed to fetch", "Load failed") nor a failed server's ("Internal Server Error"); a
// refusal (a 4xx) says what was wrong with the request, in the API's words. A failure's
// own words go to the console, for whoever looks into it.
(() => {
  const text = (key) => {
    const lang = window.EC_I18N.fromTag(document.documentElement.lang);
    const value = window.EC_I18N.dictionaries[lang]?.[key];
    if (typeof value !== 'string') throw new Error(`Missing request translation: ${lang}/${key}.`);
    return value;
  };
  // A request; one that never reached the server rejects in the page's words. One the
  // page itself stopped (a lookup overtaken by the next) rejects as it was stopped.
  const send = async (url, init) => {
    try {
      return await fetch(url, init);
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      throw new Error(text('request_offline'), { cause: err });
    }
  };
  // A response's JSON. A failed server's body that is not JSON (a proxy's page) reads as
  // nothing, which `said` names as the failure it is; any other answer that is not JSON
  // rejects with `fallback`, the page's words for what could not be done.
  const read = async (response, fallback) => {
    try {
      return await response.json();
    } catch (err) {
      console.error(err);
      if (response.status >= 500) return null;
      throw new Error(fallback, { cause: err });
    }
  };
  // A birth time the place's clocks skipped or repeated is a refusal the API names
  // (`clock`): its kind, 'skipped' or 'repeated', or null for any other answer.
  const CLOCK_REFUSALS = ['skipped', 'repeated'];
  const clockOf = (response, payload) => (response.status < 500 && CLOCK_REFUSALS.includes(payload?.clock) ? payload.clock : null);
  // What an answer that is not ok says: the API's words for a refusal (`fallback` when it
  // gives none), the page's for a failure. A refused clock time the page says in its own
  // words.
  const said = (response, payload, fallback) => {
    if (response.status >= 500) {
      console.error(`${response.url} answered ${response.status}.`, payload?.detail ?? '');
      return text('request_failed');
    }
    const clock = clockOf(response, payload);
    if (clock !== null) return text(`clock_${clock}`);
    return typeof payload?.detail === 'string' ? payload.detail : fallback;
  };
  // The error an answer that is not ok rejects with: what it says, and the kind of a
  // refused clock time (`clock`, or null), which the form answers. A repeated time is
  // charted at the pass the reader chooses.
  const refusal = (response, payload, fallback) => Object.assign(new Error(said(response, payload, fallback)), {
    clock: clockOf(response, payload),
  });
  window.EC_REQUEST = Object.freeze({ send, read, said, clockOf, refusal });
})();
