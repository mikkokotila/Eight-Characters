// ═══════════════════════════════════════════════════════
// Eight Characters — Client-side logic
// ═══════════════════════════════════════════════════════

document.addEventListener('DOMContentLoaded', () => {
  const motion = window.EC_MOTION;
  if (!motion) throw new Error('Natural flow is unavailable.');
  const i18n = window.EC_I18N;
  if (!i18n) {
    return;
  }
  // Embedded (?embed=1), the chart is one of a comparison's two, in a frame of the
  // comparison's page. Its bar keeps what belongs to this chart alone: the display and
  // Copy as text. Its steps replace its history entry rather than add to it, since the
  // page's history is the comparison's, and it tells the page each new address.
  const embedded = new URLSearchParams(location.search).get('embed') === '1';
  document.documentElement.classList.toggle('is-embedded', embedded);
  if (!window.EC_TOOLBAR) throw new Error('The toolbar is unavailable.');
  if (embedded) window.EC_TOOLBAR.embed();
  const inputView = document.getElementById('input-view');
  const chartView = document.getElementById('chart-view');
  const form = document.getElementById('chart-form');
  const backBtn = document.getElementById('back-btn');
  const createChartBtn = document.getElementById('create-chart-btn');
  const dateInput = document.getElementById('date');
  const dateStatus = document.getElementById('date-status');
  const timeInput = document.getElementById('time');
  const timeStatus = document.getElementById('time-status');
  const locationInput = document.getElementById('location');
  const locationSuggestions = document.getElementById('location-suggestions');
  const locationStatus = document.getElementById('location-status');
  const formError = document.getElementById('form-error');
  const formPasses = document.getElementById('form-passes');
  const languageButtons = [...document.querySelectorAll('.lang-btn')];
  if (
    !inputView ||
    !chartView ||
    !form ||
    !backBtn ||
    !createChartBtn ||
    !dateInput ||
    !dateStatus ||
    !timeInput ||
    !timeStatus ||
    !locationInput ||
    !locationSuggestions ||
    !locationStatus ||
    !formError ||
    !formPasses
  ) {
    return;
  }
  // The engine's supported years, rendered from its policy into the date field's bounds.
  const supportedYears = [dateInput.min, dateInput.max].map((bound) => Number(bound.slice(0, 4)));
  if (!supportedYears.every((year) => Number.isInteger(year) && year > 0)) {
    throw new Error('The birth date field has no supported range.');
  }

  // The chart's characters have a small font of their own. Fetch it now, before the
  // first chart needs it; a failure rejects, and shows in the console.
  document.fonts.load("500 1em 'Noto Serif TC'", '甲');

  let resolvedLocation = null;
  let suggestDebounce = null;
  let suggestRequest = null;
  let latestSuggestions = [];
  let activeSuggestionIndex = -1;
  let currentLanguage = i18n.getLanguage();
  const t = (key, vars = {}) => i18n.t(key, vars, currentLanguage);

  // ── The chart header: the birth moment as entered, and the true solar time ──
  const chartDate = document.getElementById('chart-date');
  const chartSolarTime = document.getElementById('chart-solar-time');
  const displaySwitch = document.getElementById('display-switch');
  const chartLanguage = document.getElementById('chart-language');
  const newChartBtn = document.getElementById('new-chart-btn');
  const relationshipsTopic = document.getElementById('relationships-topic');
  const relationshipsSection = document.getElementById('relationships-panel');
  const chartPanel = document.getElementById('chart-panel');
  if (!chartDate || !chartSolarTime || !displaySwitch || !chartLanguage || !newChartBtn
    || !relationshipsTopic || !relationshipsSection || !chartPanel) throw new Error('Chart view is incomplete.');
  // The language's formats: English, Simplified Chinese, Finnish.
  const locale = () => i18n.tag(currentLanguage);
  // The canon is written in English and Chinese; a chart in either reads it.
  const hasReadings = (lang) => lang === 'en' || lang === 'zh';
  // A clock reading, held as a UTC date so that formatting never moves it into the
  // viewer's own time zone. Readings no calendar has, such as 24:10, give null.
  const parseWallClock = (text) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text);
    if (!match) return null;
    const [year, month, day, hour, minute, second] = match.slice(1).map((part) => Number(part || 0));
    const reading = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
    const exact = reading.getUTCFullYear() === year && reading.getUTCMonth() === month - 1
      && reading.getUTCDate() === day && reading.getUTCHours() === hour
      && reading.getUTCMinutes() === minute && reading.getUTCSeconds() === second;
    return exact ? reading : null;
  };
  const formatDate = (reading) => new Intl.DateTimeFormat(locale(), { dateStyle: 'long', timeZone: 'UTC' })
    .format(reading);
  // Finnish writes 16.30, English 16:30; both on a 24-hour clock.
  const formatTime = (reading, withSeconds) => new Intl.DateTimeFormat(locale(), {
    timeStyle: withSeconds ? 'medium' : 'short', hourCycle: 'h23', timeZone: 'UTC',
  }).format(reading);
  // Whole seconds, or with `tenths` to a tenth of a second (the exact values on demand).
  // A number and its unit are joined by a no-break space, so a line never parts them.
  const formatDuration = (totalSeconds, tenths = false) => {
    const scale = tenths ? 10 : 1;
    let remaining = Math.round(totalSeconds * scale);
    const parts = [];
    for (const [size, unit] of [[86400, 'unit_days'], [3600, 'unit_hours'], [60, 'unit_minutes']]) {
      const amount = Math.floor(remaining / (size * scale));
      remaining -= amount * size * scale;
      if (amount) parts.push(`${amount}\u00a0${requiredTranslation(unit)}`);
    }
    if (remaining || tenths || !parts.length) {
      const digits = tenths ? 1 : 0;
      const seconds = new Intl.NumberFormat(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits })
        .format(remaining / scale);
      parts.push(`${seconds}\u00a0${requiredTranslation('unit_seconds')}`);
    }
    return parts.join(' ');
  };
  // A line of parts (a birth: its date · its time · its place), as markup that parts
  // only after a dot: each dot is held to the last word before it, so that no line
  // begins with one. A dot on its own would not do: a balanced line may part before an
  // element that holds it. The parts are text; the line is markup.
  const formatLine = (parts) => parts.map((part, at) => {
    if (at === parts.length - 1) return esc(part);
    const cut = part.lastIndexOf(' ') + 1;
    return `${esc(part.slice(0, cut))}<span class="line-separator">${esc(part.slice(cut))} ·</span>`;
  }).join(' ');
  // A pillar's mark (a change near it, or the luck pillar's phase), as markup that may
  // wrap only where every line keeps two words or more: its words in twos, each two kept
  // on one line, the last two or three together. Its words are its spaces' parts; a
  // number and its unit are one (formatDuration). text-wrap: balance alone left the first
  // word alone whenever a mark wrapped.
  const pillarMark = (text) => {
    const words = text.split(' ');
    const groups = [];
    for (let at = 0; at < words.length; at += 2) groups.push(words.slice(at, at + 2));
    if (groups.length > 1 && groups.at(-1).length === 1) groups.at(-2).push(...groups.pop());
    return groups.map((group) => `<span class='pillar-mark-words'>${esc(group.join(' '))}</span>`).join(' ');
  };
  // True solar time, and how far it lies from the clock the birth was recorded on.
  const describeSolarTime = (solarTime, birth) => {
    const reading = solarTime && typeof solarTime.true_solar_time === 'string'
      ? parseWallClock(solarTime.true_solar_time) : null;
    if (!reading) throw new Error(requiredTranslation('solar_time_error'));
    const time = formatTime(reading, true);
    const sameDay = reading.toISOString().slice(0, 10) === birth.toISOString().slice(0, 10);
    const shown = sameDay ? time : requiredTranslation('date_and_time', { date: formatDate(reading), time });
    const offset = Math.round((reading - birth) / 1000);
    const difference = offset === 0
      ? requiredTranslation('clock_offset_none')
      // The offset is one length of time, never parted ("1 h / 17 min"); the dot is
      // held to the word before it.
      : requiredTranslation(offset < 0 ? 'clock_offset_behind' : 'clock_offset_ahead',
        { duration: formatDuration(Math.abs(offset)).replaceAll(' ', '\u00a0') });
    const solar = requiredTranslation('true_solar_time', { time: shown });
    return { reading, solar, text: `${solar}\u00a0· ${difference}` };
  };

  // ── The chart's flags: the Zi-hour alternative, and notices ──
  const chartNotices = document.getElementById('chart-notices');
  const ziSwitch = document.getElementById('zi-switch');
  if (!chartNotices || !ziSwitch) throw new Error('Chart header is incomplete.');
  const ZI_CONVENTIONS = ['split_midnight', 'whole_zi_23'];
  // Reads the flags, checking them against the pillars; inconsistent flags stop the chart.
  // Luck pillars count their start from a jie too, within an allowance of their own: a
  // birth that close to one has a nominal luck timeline, and the chart says so while its
  // luck pillar shows. Each notice is { text, luck }.
  const readFlags = (flags, fourPillars, request, luckPillars) => {
    const fail = () => { throw new Error(requiredTranslation('flags_error')); };
    if (!flags || typeof flags.zi_hour_window !== 'boolean' || typeof flags.solar_term_ambiguous !== 'boolean'
      || typeof flags.high_latitude_warning !== 'boolean' || typeof flags.model_uncertainty_seconds !== 'number'
      || !(flags.model_uncertainty_seconds > 0)) fail();
    const pillarText = (pillar) => `${pillar?.stem?.chinese}${pillar?.branch?.chinese}`;
    const current = request.conventions?.zi_convention ?? ZI_CONVENTIONS[0];
    const alternative = flags.alternative_pillars;
    // The engine gives the other convention's pillars exactly when the birth is in the Zi hour.
    if (flags.zi_hour_window !== (alternative !== null && alternative !== undefined)) fail();
    let zi = null;
    if (flags.zi_hour_window) {
      const other = alternative.conventions?.zi_convention;
      if (!ZI_CONVENTIONS.includes(other) || other === current) fail();
      // Offered only where the other convention gives other pillars.
      if (pillarText(alternative.day) !== pillarText(fourPillars.day)
        || pillarText(alternative.hour) !== pillarText(fourPillars.hour)) zi = { current, other };
    }
    const notices = [];
    // The month changes at the jie on either side of the birth; the nearer decides the flag.
    const { previous, next } = fourPillars.month.changes;
    const nearest = previous.seconds <= next.seconds ? previous : next;
    const within = nearest.seconds < flags.model_uncertainty_seconds;
    // A millisecond either way: the engine and this check round differently.
    if (flags.solar_term_ambiguous !== within
      && Math.abs(nearest.seconds - flags.model_uncertainty_seconds) > 0.001) fail();
    if (flags.solar_term_ambiguous) {
      const seconds = new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(flags.model_uncertainty_seconds);
      notices.push({ text: requiredTranslation(
        nearest.term === 'lichun_315' ? 'notice_term_ambiguous_year' : 'notice_term_ambiguous_month', { seconds }), luck: false });
    }
    if (luckPillars) {
      const uncertainty = luckPillars.uncertainty;
      const allowance = uncertainty?.birth_time_seconds + uncertainty?.solar_term_allowance_seconds;
      if (typeof uncertainty?.boundary_ambiguous !== 'boolean' || !(allowance > 0)) fail();
      // Five hundredths either way: the engine and this check round differently.
      if (uncertainty.boundary_ambiguous !== (nearest.seconds <= allowance)
        && Math.abs(nearest.seconds - allowance) > 0.05) fail();
      if (uncertainty.boundary_ambiguous) {
        const seconds = new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(allowance);
        notices.push({ text: requiredTranslation(
          nearest.term === 'lichun_315' ? 'notice_luck_ambiguous_year' : 'notice_luck_ambiguous', { seconds }), luck: true });
      }
    }
    if (flags.high_latitude_warning) notices.push({ text: requiredTranslation('notice_high_latitude'), luck: false });
    return { zi, notices };
  };
  // The chart's notices; a luck pillar's only while it shows, so that a natal chart reads
  // as a chart without luck pillars.
  let chartNoticeList = [];
  const renderNotices = () => {
    const shown = chartNoticeList.filter((notice) => !notice.luck || luck.shown());
    chartNotices.innerHTML = shown.map((notice) => `<li>${esc(notice.text)}</li>`).join('');
    chartNotices.classList.toggle('hidden', shown.length === 0);
  };
  const renderFlags = ({ zi, notices }) => {
    chartNoticeList = notices;
    renderNotices();
    ziSwitch.classList.toggle('hidden', zi === null);
    ziSwitch.innerHTML = zi === null ? '' : `
      <p class="zi-switch-note" id="zi-switch-note">${esc(requiredTranslation('zi_switch_note'))}</p>
      <div class="zi-switch-options segmented">${ZI_CONVENTIONS.map((convention) => `
        <button type="button" data-zi-convention="${convention}" aria-pressed="${convention === zi.current}">${
          esc(requiredTranslation(`zi_${convention}`))}</button>`).join('')}
      </div>`;
  };

  const setFieldStatus = (status, text, state) => {
    status.textContent = text || '';
    status.classList.remove('is-found', 'is-error');
    if (state) {
      status.classList.add(state);
    }
  };

  const setLocationStatus = (text, state) => setFieldStatus(locationStatus, text, state);

  // A field's error is written beneath it and marks the field invalid; an empty text clears both.
  const setFieldError = (input, status, text) => {
    setFieldStatus(status, text, text ? 'is-error' : '');
    if (text) {
      input.setAttribute('aria-invalid', 'true');
    } else {
      input.removeAttribute('aria-invalid');
    }
  };

  // Returns the first field needing a fix, after writing every message.
  const checkBirthMoment = () => {
    let firstInvalid = null;
    const flag = (input, status, text) => {
      setFieldError(input, status, text);
      if (text && !firstInvalid) firstInvalid = input;
    };
    const year = Number(dateInput.value.split('-')[0]);
    flag(dateInput, dateStatus, !dateInput.value ? t('need_date')
      : year < supportedYears[0] || year > supportedYears[1]
        ? t('date_out_of_range', { min: supportedYears[0], max: supportedYears[1] })
        : '');
    flag(timeInput, timeStatus, timeInput.value || isTimeUnknown() ? '' : t('need_time'));
    return firstInvalid;
  };

  dateInput.addEventListener('input', () => setFieldError(dateInput, dateStatus, ''));
  timeInput.addEventListener('input', () => setFieldError(timeInput, timeStatus, ''));

  // Time unknown: the time field stands aside, and the chart is the first chart's, what
  // the date and place settle (first.js). A birth saved or compared needs its time, so
  // the choice is offered on the plain form alone.
  const timeUnknown = document.getElementById('time-unknown');
  if (!timeUnknown) throw new Error('The birth form is incomplete.');
  const isTimeUnknown = () => timeUnknown.getAttribute('aria-pressed') === 'true';
  const setTimeUnknown = (unknown) => {
    timeUnknown.setAttribute('aria-pressed', String(unknown));
    timeInput.disabled = unknown;
    if (unknown) timeInput.value = '';
    setFieldError(timeInput, timeStatus, '');
  };
  // An edit of the form's, as typing is: the message of the last attempt goes with it.
  timeUnknown.addEventListener('click', () => {
    setTimeUnknown(!isTimeUnknown());
    setFormError('');
  });
  const offerTimeUnknown = (offered) => {
    timeUnknown.classList.toggle('hidden', !offered);
    if (!offered) setTimeUnknown(false);
  };

  // Failures that belong to no single field: the chart request itself, or its evidence.
  // A birth time the API refused for its clock (`clock`, request.js) is said in the form's
  // own words, in each language the page takes. One the place's clocks repeated asks
  // which of its two times the birth was, and each answer makes the chart at it
  // (submitBirth). Such a refusal answers the birth it was asked for (`asked`, the
  // request) only while the form still holds it: one edited while the request was on its
  // way is a new attempt, and the refusal is not said, so that no answer is ever applied
  // to a birth it was not asked for.
  let formClock = null;
  const clockWords = (clock) => t(clock === 'repeated' ? 'clock_repeated_ask' : `clock_${clock}`);
  // Whether the form holds the moment of `asked`, a chart's request: its date, its time
  // and its place.
  const formHolds = (asked) => !isTimeUnknown() && form.date.value === asked.date && sameClock(form.time.value, asked.time)
    && resolvedLocation !== null && resolvedLocation.timezone === asked.location.timezone
    && resolvedLocation.latitude === asked.location.latitude && resolvedLocation.longitude === asked.location.longitude;
  const setFormError = (text, clock = null, asked = null) => {
    if (clock !== null && asked === null) throw new Error('A refused clock time is said with the request it refused.');
    const held = clock === null || formHolds(asked);
    formClock = held ? clock : null;
    const said = !held ? '' : clock === null ? text || '' : clockWords(clock);
    formError.textContent = said;
    formError.classList.toggle('hidden', !said);
    formPasses.classList.toggle('hidden', formClock !== 'repeated');
  };
  // The message describes the last attempt; any edit starts a new one.
  form.addEventListener('input', () => setFormError(''));

  // While a chart is being created the button says so and takes no second submit.
  let pending = false;
  const setPending = (value) => {
    pending = value;
    if (value) {
      form.setAttribute('aria-busy', 'true');
    } else {
      form.removeAttribute('aria-busy');
    }
    createChartBtn.classList.toggle('is-pending', value);
    createChartBtn.textContent = t(value ? 'creating_chart' : 'create_chart');
    createChartBtn.disabled = value || !resolvedLocation;
  };

  const applyLanguage = () => {
    document.documentElement.lang = i18n.tag(currentLanguage);
    // Readings, and so their key, are in the canon's languages only: English and Chinese.
    document.getElementById('key-read').classList.toggle('hidden', !hasReadings(currentLanguage));
    const textNodes = document.querySelectorAll('[data-i18n]');
    textNodes.forEach((node) => {
      const key = node.getAttribute('data-i18n');
      if (key) {
        node.textContent = t(key);
      }
    });
    // A refused clock time is said in it, as the answers to a repeated one are.
    if (formClock !== null) formError.textContent = clockWords(formClock);
    if (pending) {
      createChartBtn.textContent = t('creating_chart');
    }
    // Room for the working label, so the button keeps its width while it works.
    createChartBtn.dataset.reserve = t('creating_chart');
    const placeholderNodes = document.querySelectorAll('[data-i18n-placeholder]');
    placeholderNodes.forEach((node) => {
      const key = node.getAttribute('data-i18n-placeholder');
      if (key) {
        node.setAttribute('placeholder', t(key));
      }
    });
    languageButtons.forEach((button) => {
      button.classList.toggle('is-active', button.dataset.lang === currentLanguage);
    });
    chartLanguage.querySelectorAll('button[data-chart-lang]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.chartLang === currentLanguage));
    });
    if (!resolvedLocation && !locationStatus.textContent) {
      setLocationStatus('', '');
    }
    // The page's title names the chart on screen, which its own words above replaced.
    if (shown !== null && !chartView.classList.contains('hidden')) {
      document.title = t('chart_page_title', { chart: shown.heading });
    }
    account.refresh();
  };

  // The field is a combobox: focus stays in it and the active option is announced from it.
  const hideSuggestions = () => {
    latestSuggestions = [];
    activeSuggestionIndex = -1;
    locationSuggestions.innerHTML = '';
    locationSuggestions.classList.add('hidden');
    locationInput.setAttribute('aria-expanded', 'false');
    locationInput.removeAttribute('aria-activedescendant');
  };

  const showSuggestions = (suggestions) => {
    latestSuggestions = suggestions;
    activeSuggestionIndex = -1;
    if (!suggestions.length) {
      hideSuggestions();
      return;
    }
    locationSuggestions.innerHTML = suggestions
      .map(
        (item, index) => `
        <div
          role='option'
          id='location-option-${index}'
          class='location-suggestion'
          aria-selected='false'
          data-index='${index}'
        >
          <span class='location-suggestion-city'>${esc(item.display)}</span>
          <span class='location-suggestion-meta'>${esc(
            `${formatCoordinates(item.latitude, item.longitude)} · ${item.timezone}`
          )}</span>
        </div>
      `
      )
      .join('');
    locationSuggestions.classList.remove('hidden');
    locationInput.setAttribute('aria-expanded', 'true');
  };

  const updateActiveSuggestion = (nextIndex) => {
    const options = [...locationSuggestions.querySelectorAll('.location-suggestion')];
    if (!options.length) {
      activeSuggestionIndex = -1;
      return;
    }
    const max = options.length - 1;
    if (nextIndex < 0) {
      activeSuggestionIndex = max;
    } else if (nextIndex > max) {
      activeSuggestionIndex = 0;
    } else {
      activeSuggestionIndex = nextIndex;
    }
    options.forEach((option, index) => {
      const active = index === activeSuggestionIndex;
      option.classList.toggle('is-active', active);
      option.setAttribute('aria-selected', String(active));
    });
    const activeOption = options[activeSuggestionIndex];
    locationInput.setAttribute('aria-activedescendant', activeOption.id);
    activeOption.scrollIntoView({ block: 'nearest' });
  };

  const cancelSuggestionLookup = () => {
    clearTimeout(suggestDebounce);
    suggestDebounce = null;
    if (suggestRequest) {
      suggestRequest.abort();
      suggestRequest = null;
    }
  };

  // A place picked from the list, or named by a chart's link.
  const pickPlace = (place) => {
    // A lookup still pending must not reopen the list or replace the chosen city's status.
    cancelSuggestionLookup();
    // Kept whole: the chart is computed for these coordinates, since names repeat.
    resolvedLocation = place;
    locationInput.value = place.display;
    createChartBtn.disabled = pending;
    hideSuggestions();
    setLocationStatus(
      t('selected_city', {
        city: place.city,
        coordinates: formatCoordinates(place.latitude, place.longitude),
        timezone: place.timezone,
      }),
      'is-found'
    );
  };

  const applySuggestionAtIndex = (indexValue) => {
    const selected = latestSuggestions[indexValue];
    if (!selected) {
      return;
    }
    pickPlace(selected);
  };

  const clearResolvedLocation = () => {
    resolvedLocation = null;
    createChartBtn.disabled = true;
    hideSuggestions();
    setLocationStatus('', '');
  };

  const lookUpSuggestions = async (cityQuery) => {
    const request = new AbortController();
    suggestRequest = request;
    // Responses can arrive out of order; only the lookup for the current input may be shown.
    const isStale = () => request.signal.aborted || locationInput.value.trim() !== cityQuery;
    try {
      const res = await window.EC_REQUEST.send('/api/location_suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // In the page's language: Chinese finds 北京 by its Chinese name, and names it so.
        body: JSON.stringify({ query: cityQuery, limit: 8, language: currentLanguage }),
        signal: request.signal,
      });
      const data = await window.EC_REQUEST.read(res, t('suggest_error'));
      if (isStale()) {
        return;
      }
      if (!res.ok) {
        throw new Error(window.EC_REQUEST.said(res, data, t('suggest_error')));
      }
      if (!Array.isArray(data.suggestions)) {
        throw new Error(t('suggest_error'));
      }
      showSuggestions(data.suggestions);
      setLocationStatus(t(data.suggestions.length ? 'pick_city' : 'no_places'), '');
    } catch (err) {
      // A cancelled lookup rejects with an AbortError; only the current lookup's failures show.
      if (isStale()) {
        return;
      }
      hideSuggestions();
      setLocationStatus(err.message || t('suggest_error'), 'is-error');
    }
  };

  locationInput.addEventListener('input', () => {
    // The text no longer names the picked place, so a new pick is needed to create a chart.
    if (resolvedLocation) {
      clearResolvedLocation();
    }
    // The listed cities, and any lookup under way, belong to an earlier query.
    cancelSuggestionLookup();
    hideSuggestions();
    const cityQuery = locationInput.value.trim();
    if (!cityQuery) {
      setLocationStatus('', '');
      return;
    }
    suggestDebounce = setTimeout(() => lookUpSuggestions(cityQuery), 180);
  });

  locationInput.addEventListener('keydown', (event) => {
    const hasSuggestions =
      !locationSuggestions.classList.contains('hidden') &&
      locationSuggestions.querySelectorAll('.location-suggestion').length > 0;
    if (!hasSuggestions) {
      return;
    }

    const key = event.key;
    const keyCode = event.keyCode;
    const isArrowDown = key === 'ArrowDown' || key === 'Down' || keyCode === 40;
    const isArrowUp = key === 'ArrowUp' || key === 'Up' || keyCode === 38;
    const isEnter = key === 'Enter' || keyCode === 13;
    const isEscape = key === 'Escape' || key === 'Esc' || keyCode === 27;

    if (isArrowDown) {
      event.preventDefault();
      updateActiveSuggestion(activeSuggestionIndex + 1);
      return;
    }
    if (isArrowUp) {
      event.preventDefault();
      updateActiveSuggestion(activeSuggestionIndex - 1);
      return;
    }
    if (isEnter) {
      event.preventDefault();
      const chosenIndex = activeSuggestionIndex >= 0 ? activeSuggestionIndex : 0;
      applySuggestionAtIndex(chosenIndex);
      return;
    }
    if (isEscape) {
      event.preventDefault();
      hideSuggestions();
    }
  });

  // A pointer pick, like a keyboard pick, leaves focus in the field.
  locationSuggestions.addEventListener('mousedown', (event) => event.preventDefault());

  locationSuggestions.addEventListener('click', (event) => {
    const button = event.target.closest('.location-suggestion');
    if (!button) {
      return;
    }
    const indexValue = Number(button.dataset.index);
    applySuggestionAtIndex(indexValue);
  });

  document.addEventListener('click', (event) => {
    const clickedInside = event.target.closest('.location-group');
    if (!clickedInside) {
      hideSuggestions();
    }
  });

  // The chart on screen: the request that made it, its place and its heading, so that it
  // can be asked for again (in the other language, or under the other Zi-hour
  // convention) and named in the address.
  let shown = null;
  // The request of the chart whose birth the form holds: the form is filled with each
  // chart shown and each chart link followed, and holds none once it is reset. A chart made from it again (Edit,
  // then Create chart) keeps that chart's Zi-hour convention, and its pass of a
  // repeated hour while its day, time and zone stay as they were.
  let formChart = null;
  // Only the chart asked for last is drawn: an earlier answer that arrives later is
  // dropped. Leaving the chart drops any answer still on its way.
  let drawing = 0;

  // A chart for a birth at a picked place: its coordinates, not its name, which would
  // resolve to the first place so named. With a gender it has its luck pillars.
  const GENDERS = ['female', 'male'];
  const chartRequest = ({ date, time, place, lang, zi, gender = null, fold = null }) => ({
    date,
    time,
    // A time the place's clocks repeat needs its pass: 0 the first, 1 the second.
    location: { timezone: place.timezone, latitude: place.latitude, longitude: place.longitude, ...(fold === null ? {} : { fold }) },
    include_chart: true,
    include_hidden_stems: true,
    include_ten_gods: true,
    include_interactions: true,
    include_day_master_context: true,
    include_role_profile: true,
    lang,
    ...(zi === ZI_CONVENTIONS[0] ? {} : { conventions: { zi_convention: zi } }),
    ...(gender === null ? {} : { gender, include_luck_pillars: true, include_luck_context: true }),
  });
  // The form's gender, or null when none is given.
  const formGender = () => (GENDERS.includes(form.gender.value) ? form.gender.value : null);
  // Two clock times are the same moment of the day, written with or without seconds.
  const sameClock = (one, other) => {
    const clock = (time) => (time.length === 5 ? `${time}:00` : time);
    return clock(one) === clock(other);
  };
  const setFormGender = (gender) => {
    form.querySelector(`input[name="gender"][value="${gender ?? ''}"]`).checked = true;
  };

  // A chart's record from the API, and the request it answers. Charts need an account:
  // signed out, the account dialog asks for one first, and a session that ended
  // meanwhile (signed out elsewhere, or unused for 30 days) asks once more. Signing in
  // sets the page to the account's language, and the chart is asked for in it. A
  // refusal for a chart no longer wanted (`wanted` says) is not acted on: a newer
  // chart may have signed in since, and that account must not be forgotten.
  const askForPillars = async (request, wanted) => {
    // The canon speaks English and Chinese: its readings come with a chart in either.
    const post = (asked) => window.EC_REQUEST.send('/api/four_pillars', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...asked, include_reading: hasReadings(asked.lang) }),
    });
    let asked = request;
    if (!account.signedIn()) {
      await account.signIn();
      asked = { ...asked, lang: currentLanguage };
    }
    let response = await post(asked);
    if (response.status === 401 && wanted()) {
      // Refused, perhaps for a session another tab has replaced since: a sign-in is
      // asked for only if the browser holds none now, and the chart is still wanted.
      const holds = await account.recheck(wanted);
      if (!wanted()) return { asked, response };
      if (!holds) await account.signIn();
      asked = { ...asked, lang: currentLanguage };
      response = await post(asked);
    }
    return { asked, response };
  };

  // Requests a chart and draws it, and says whether it did: a later request supersedes
  // it. Anything missing or inconsistent throws before the chart view is shown.
  const showChart = async (wanted, place) => {
    const serial = ++drawing;
    let answer;
    try {
      answer = await askForPillars(wanted, () => serial === drawing);
    } catch (err) {
      // A sign-in given up, or a failed connection, for a chart no longer wanted.
      if (serial !== drawing) return false;
      throw err;
    }
    const { asked: request, response: pillarsRes } = answer;
    const withReading = hasReadings(request.lang);
    const pillarsData = await window.EC_REQUEST.read(pillarsRes, t('pillars_error'));
    if (serial !== drawing) return false;
    if (!pillarsRes.ok) {
      throw pillarsRes.status === 401 ? new Error(t('account_needed')) : window.EC_REQUEST.refusal(pillarsRes, pillarsData, t('pillars_error'));
    }
    // The page's language, set while the chart was on its way (in the account's menu,
    // say, or by the comparison around this chart), is the chart's: it is asked for again
    // in it. Nothing waits from here until the chart is drawn, so it is drawn in the
    // language the page is in.
    if (request.lang !== currentLanguage) return showChart({ ...request, lang: currentLanguage }, place);

    const chartData = pillarsData.chart;
    if (!chartData) {
      throw new Error(t('chart_error'));
    }
    const tenGodsData = pillarsData.ten_gods;
    if (!tenGodsData) {
      throw new Error(t('ten_gods_error'));
    }

    // The header shows the birth as it was entered; the API's header text is not used.
    const birth = parseWallClock(`${request.date}T${request.time}`);
    if (!birth) throw new Error(t('chart_error'));
    const headingParts = [formatDate(birth), formatTime(birth, request.time.length > 5), place.city];
    const heading = headingParts.join(' · ');
    const solarTime = describeSolarTime(pillarsData.solar_time, birth);

    const freshBirth = shown === null || request.date !== shown.request.date || request.time !== shown.request.time
      || request.location.latitude !== shown.request.location.latitude || request.location.longitude !== shown.request.location.longitude;
    renderChart(chartData, Object.fromEntries(
      ['hour', 'day', 'month', 'year'].map((name) => [name, requiredTranslation('pillar_' + name)])), freshBirth && !embedded);
    // The tab stop stays on its card, or on the Year's when the chart has none such yet:
    // the luck pillar's are drawn after.
    setKeyCard(cardAt(keyCard) ?? cardAt({ pillar: 'year', component: keyCard.component }));
    chartDate.innerHTML = formatLine(headingParts);
    chartSolarTime.textContent = solarTime.text;
    pillarChanges.render(pillarsData.four_pillars, chartData, { civil: birth, true_solar: solarTime.reading });
    // Read after the pillar changes are checked: the month's changes decide the term notice.
    renderFlags(readFlags(pillarsData.flags, pillarsData.four_pillars, request, pillarsData.luck_pillars ?? null));
    populateTenGods(tenGodsData);
    if (!pillarsData.hidden_stems) throw new Error(t('context_error'));
    populateHiddenStems(pillarsData.hidden_stems);
    // Read before the pages that quote it are built. An English chart with a gender reads
    // its luck pillars too.
    if (withReading && !pillarsData.reading) throw new Error(t('chart_error'));
    if (Boolean(pillarsData.luck_reading) !== (withReading && Boolean(request.gender))) throw new Error(t('luck_error'));
    canonReadings.render(withReading ? pillarsData.reading : null, chartData, tenGodsData, relationships.labelOf,
      pillarsData.luck_reading ?? null);
    relationships.render(pillarsData.interactions, chartData, tenGodsData);
    // A chart asked for with a gender has its luck pillars, their context and their
    // cards; one without has none of them. The topics take the luck pillar's period
    // only once their own pages are this chart's.
    natalRelationships = pillarsData.interactions.length;
    dayMasterContext.clear();
    const luckParts = [pillarsData.luck_pillars, pillarsData.luck_context, pillarsData.luck_chart];
    if (luckParts.some((part) => Boolean(part) !== Boolean(request.gender))) throw new Error(t('luck_error'));
    luck.render(pillarsData.luck_pillars ?? null, pillarsData.luck_context ?? null, pillarsData.luck_chart ?? null,
      { relationshipLabel: relationships.labelOf, feetEdge: relationships.feetEdge, natal: chartData.pillars, canon: canonReadings },
      request.location.timezone);
    luckKeys.forEach((row) => row.classList.toggle('hidden', !luck.has()));
    showRelationshipsTopic();
    dayMasterContext.render(pillarsData.day_master_context, chartData, tenGodsData, pillarsData.hidden_stems, pillarsData.role_profile);
    closePanel();
    applyDisplay(false);
    // The chart as text, for notes and messages: each pillar in the chart's order, hour
    // to year, by its name, with its characters and their pinyin ("Hour 甲辰 Jia Chen"),
    // then the birth as entered, its true solar time and the convention that set the day.
    // Characters never stand alone.
    const pillarsLine = ['hour', 'day', 'month', 'year'].map((name, index) => {
      const { stem, branch } = chartData.pillars[index];
      const py = i18n.pinyin(`${stem.pinyin} ${branch.pinyin}`, currentLanguage);
      return `${requiredTranslation('pillar_' + name)} ${stem.char}${branch.char}${py ? ` ${py}` : ''}`;
    }).join(' · ');
    const zi = request.conventions?.zi_convention ?? ZI_CONVENTIONS[0];
    const text = [
      pillarsLine,
      [heading, solarTime.solar, requiredTranslation(`zi_${zi}`)].join(' · '),
    ].join('\n');
    shown = { request, place, heading, text };
    revealChart();
    return true;
  };
  // Open charts are told apart by their tab. The form holds the chart's birth now, drawn
  // anew or come back to (Back to a chart after New chart, say).
  const revealChart = () => {
    document.title = t('chart_page_title', { chart: shown.heading });
    inputView.classList.add('hidden');
    chartView.classList.remove('hidden');
    formChart = shown.request;
    nameChart();
  };
  // The heading names the chart if it is saved, by the settings read for it.
  const nameChart = () => {
    library.sayName();
    if (!embedded && account.signedIn()) {
      const chosen = shown;
      settingsPage.load(() => shown === chosen).then(() => library.sayName(), (err) => {
        console.error(err);
        library.sayName();
      });
    }
  };

  // A form begun anew holds no chart's birth.
  form.addEventListener('reset', () => {
    formChart = null;
    // A form begun anew has its time field back.
    setTimeUnknown(false);
  });

  // The form's birth, made into its chart (or kept, or compared). `pass` is the pass the
  // reader chose of a time the place's clocks repeated, when the API asked which
  // (setFormError), or null: the form's chart keeps its own while its moment is unchanged.
  const submitBirth = async (pass) => {
    if (pending) {
      return;
    }

    setFormError('');
    const invalidField = checkBirthMoment();
    if (!resolvedLocation) {
      setLocationStatus(t('need_location'), 'is-error');
      createChartBtn.disabled = true;
    }
    if (invalidField || !resolvedLocation) {
      (invalidField || locationInput).focus();
      return;
    }

    const from = formChart;
    const sameMoment = from !== null && from.date === form.date.value && sameClock(from.time, form.time.value)
      && from.location.timezone === resolvedLocation.timezone;
    const request = chartRequest({
      date: form.date.value, time: form.time.value, place: resolvedLocation, lang: currentLanguage,
      zi: from?.conventions?.zi_convention ?? ZI_CONVENTIONS[0],
      gender: formGender(),
      fold: pass ?? (sameMoment ? (from.location.fold ?? null) : null),
    });

    // A birth from Settings is kept, and Settings shown again.
    if (saving !== null) {
      const mode = saving;
      const before = settingsPage.current();
      setPending(true);
      let problem;
      // A clock time the API refused, which the form answers: its kind.
      let clock = null;
      try {
        problem = await saveBirth(mode, request, resolvedLocation);
      } catch (err) {
        console.error(err);
        problem = err.message || t('settings_load_error');
        clock = err.clock ?? null;
      } finally {
        setPending(false);
      }
      // Saved as yours, a partner kept from before charts pairs with it: said, by name.
      const after = settingsPage.current();
      const paired = problem === null && mode.as === 'mine' && before !== null && after !== null && after.my_chart !== null
        ? window.EC_LIBRARY.pairedSince(before, after, after.my_chart) : null;
      const done = paired !== null
        ? requiredTranslation('save_chart_saved_paired', { name: settingsPage.chartName(paired) })
        : requiredTranslation(mode.as === 'correct' ? 'save_corrected' : 'save_chart_saved');
      // Cancelled, or left, while the save was on its way: kept all the same, it is said,
      // and the page stays where it went.
      if (saving !== mode) {
        if (problem === null) showToast(done, false);
        return;
      }
      if (problem === null) {
        showToast(done, false);
        leaveSaving(mode, 'replaceState');
      } else {
        setFormError(problem, clock, request);
        // Refused, the settings may have been read again: the next save is made from them.
        saving = { ...mode, basis: settingsPage.basis() };
      }
      return;
    }

    // A comparison's second chart is drawn in its own frame: the address names the pair.
    if (comparingWith !== null) {
      const pair = new URLSearchParams({ a: comparingWith, b: linkParams(request, resolvedLocation).toString() });
      history.pushState(null, '', `${formAddress()}${COMPARE_ROUTE}${pair}`);
      followAddress();
      return;
    }

    // Without the time, or without an account, the birth opens as the first chart, what
    // it settles (first.js), at the chart's own address.
    if (isTimeUnknown() || (!embedded && !account.signedIn())) {
      const params = linkParams(request, resolvedLocation);
      // Without its time a birth has no pass of a repeated hour; its Zi-hour convention
      // still moves the day's change, and is kept.
      if (isTimeUnknown()) {
        params.set('time', 'unknown');
        params.delete('fold');
      }
      history.pushState(null, '', `${formAddress()}${CHART_ROUTE}${params}`);
      await followAddress();
      // It opens at its top, wherever the form was scrolled to.
      if (!document.getElementById('first-view').classList.contains('hidden')) scrollTo(0, 0);
      return;
    }

    setPending(true);
    try {
      // A chart made from the form opens at its top, wherever the form was scrolled to:
      // a phone's form runs past the screen.
      if (await showChart(request, resolvedLocation)) {
        addressChart('pushState');
        scrollTo(0, 0);
      }
    } catch (err) {
      console.error(err);
      setFormError(err.message || t('chart_create_error'), err.clock, request);
    } finally {
      setPending(false);
    }
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submitBirth(null);
  });
  // A pass chosen of a time the place's clocks repeated: the same birth, at that pass.
  formPasses.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-fold]');
    if (button) submitBirth(Number(button.dataset.fold));
  });

  // The next chart starts as a new one: nothing open, characters on every card.
  const leaveChart = () => {
    drawing += 1;
    closePanel();
    displayMode = 'characters';
    keyCard = { pillar: 'hour', component: 'stem' };
    chartView.classList.add('hidden');
    inputView.classList.remove('hidden');
    document.title = t('page_title');
  };

  // The shown chart, asked for again with one thing changed. A chart that then fails
  // is not left half drawn: the form comes back with the reason. Focus returns to
  // the control that asked, found again in the redrawn chart.
  const reshow = async (changes, focusSelector) => {
    chartView.setAttribute('aria-busy', 'true');
    // The luck pillar standing in the chart stands in it again: the language and the
    // Zi-hour convention leave the decades as they are.
    const standing = luck.standing();
    const asked = { ...shown.request, ...changes };
    try {
      if (!(await showChart(asked, shown.place))) return;
      if (standing !== null && !luck.stand(standing)) throw new Error(t('luck_error'));
      addressChart('replaceState');
      if (focusSelector) chartView.querySelector(focusSelector).focus();
    } catch (err) {
      console.error(err);
      leaveChart();
      setFormError(err.message || t('chart_create_error'), err.clock, asked);
      addressForm('replaceState');
    } finally {
      chartView.removeAttribute('aria-busy');
    }
  };

  // Meanwhile the chart takes no clicks: they would act on a chart about to be
  // replaced, or leave it only for the new one to open over the form.
  chartView.addEventListener('click', (event) => {
    if (chartView.getAttribute('aria-busy') !== 'true') return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true });

  // The other Zi-hour convention, for this chart only.
  ziSwitch.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-zi-convention]');
    if (!button || button.getAttribute('aria-pressed') === 'true') return;
    const convention = button.dataset.ziConvention;
    reshow({ conventions: { zi_convention: convention } }, `button[data-zi-convention="${convention}"]`);
  });

  // The chart's own words come from the API in the chart's language, so a new
  // language asks for the chart again.
  chartLanguage.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-chart-lang]');
    if (!button || button.getAttribute('aria-pressed') === 'true') return;
    currentLanguage = i18n.setLanguage(button.dataset.chartLang);
    applyLanguage();
    reshow({ lang: currentLanguage }, `button[data-chart-lang="${currentLanguage}"]`);
  });

  // Edit keeps the birth, so another chart for it only needs what changed. Both steps
  // back to the form are history entries: Back returns to the chart.
  // Edit: a saved chart is corrected where it is kept, as Settings' Correct the birth
  // does, and comes back on screen corrected; any other chart's birth goes back to the
  // form, to be made anew.
  backBtn.addEventListener('click', () => {
    const saved = library.onScreen();
    leaveChart();
    if (saved) {
      history.pushState(null, '', `${formAddress()}${SAVE_ROUTE}${new URLSearchParams({ as: 'correct', chart: saved.id, back: 'chart' })}`);
      followAddress();
      return;
    }
    addressForm('pushState', { from: 'chart' });
  });

  newChartBtn.addEventListener('click', () => {
    leaveChart();
    addressForm('pushState', { from: 'chart' });
    form.reset();
    clearResolvedLocation();
    setFieldError(dateInput, dateStatus, '');
    setFieldError(timeInput, timeStatus, '');
    dateInput.focus();
  });

  // ── Hidden stems: populate, expand, collapse ──

  const populateHiddenStems = (data) => {
    const panels = document.querySelectorAll('.hidden-stems-panel');
    panels.forEach((panel) => {
      const pillarName = panel.dataset.pillar;
      const pillarData = data[pillarName];
      if (!pillarData) return;

      const list = panel.querySelector('.hidden-stems-list');
      if (!list) return;

      // Each hidden stem by its character and pinyin, then its element, as the month's
      // page names them (己 Ji · Yin Earth); a narrow card parts the line after the dot.
      list.innerHTML = pillarData.hidden_stems
        .map((hs) => {
          if (typeof hs.pinyin !== 'string' || !hs.pinyin) throw new Error(t('context_error'));
          const elementName = t('element_' + hs.element);
          const qiLabel = t('qi_' + hs.qi_type);
          return `
            <div class='hidden-stem-item' data-hidden-stem='${esc(hs.char)}'>
              <span class='hidden-stem-dot ${esc(hs.element)}'></span>
              <span class='hidden-stem-label'><span lang='zh-Hant'>${esc(hs.char)}</span> <span class='line-separator'>${i18n.pinyin(hs.pinyin, currentLanguage) ? `${esc(hs.pinyin)} ` : ''}·</span> <span class='hidden-stem-element'>${esc(i18n.polarityElement(hs.polarity, elementName, currentLanguage))}</span></span>
              <span class='hidden-stem-type'>${esc(qiLabel)}</span>
            </div>`;
        })
        .join('');
    });
  };

  // ── Ten gods: populate card backs ──

  const requiredTranslation = (key, vars = {}) => {
    if (!Object.prototype.hasOwnProperty.call(i18n.dictionaries[currentLanguage], key)) {
      throw new Error(`Missing ${currentLanguage} translation: ${key}`);
    }
    return t(key, vars);
  };

  // The page's language set from outside its own switches: by the account, or, in a
  // comparison's frame, by the comparison. The page's words follow, and so does a chart
  // on screen, asked for again in it; a chart on its way takes it before it is drawn
  // (showChart).
  const takeLanguage = (lang) => {
    currentLanguage = i18n.setLanguage(lang);
    applyLanguage();
    settingsPage.redraw();
    adminPage.redraw();
    today.setLanguage(currentLanguage);
    if (shown !== null && !chartView.classList.contains('hidden') && !pending
      && chartView.getAttribute('aria-busy') !== 'true' && shown.request.lang !== currentLanguage) {
      reshow({ lang: currentLanguage });
    }
  };

  // ── The account (account.js): charts need one, the start page does not ──
  const accountState = document.getElementById('account-state');
  if (!accountState) throw new Error('The page names no account state.');
  const account = window.EC_ACCOUNT.create({
    dialog: document.getElementById('account-dialog'),
    button: document.getElementById('account-btn'),
    state: JSON.parse(accountState.textContent),
    translate: requiredTranslation,
    language: () => currentLanguage,
    embedded,
    // Signing in, or choosing the account's language, sets the page's.
    onLanguage: takeLanguage,
    // Another account taken in this browser (signed in from another tab): nothing read
    // for the one before stays on the page, nor its library or its dialogs, and its late
    // answers are not taken. What the page draws from the account's settings is read and
    // drawn again, for this one.
    onAccountChanged: () => {
      settingsPage.forget(requiredTranslation('account_taken'));
      library.forget();
      if (saveChartDialog.open) saveChartDialog.close();
      if (location.hash.startsWith(SAVE_ROUTE)) {
        // A birth being added or corrected was the other account's: the form lets it go,
        // and the address is followed again.
        if (saving !== null) {
          stopSaving();
          form.reset();
          clearResolvedLocation();
        }
        followAddress();
      } else if (!settingsView.classList.contains('hidden')) {
        settingsPage.show(requiredTranslation('account_taken'));
      }
      // The Admin page lists the accounts again, for this one: the server says whether
      // it may.
      adminPage.forget();
      if (!adminView.classList.contains('hidden')) adminPage.show();
      today.renew();
      if (shown !== null && !chartView.classList.contains('hidden')) nameChart();
      // A landing on your chart under way lands on this account's, and the start page's
      // saved charts are this account's.
      if (landingNow) openMyChart();
      else if (!startCharts.classList.contains('hidden')) offerStart();
    },
    // Signed in from the account's own button, on the empty form: your chart opens.
    onSignedIn: ({ requested }) => {
      if (!requested && !embedded && location.hash === '' && !inputView.classList.contains('hidden')) openMyChart();
    },
    // Signed out, the page starts again, empty, as New chart leaves it.
    onSignedOut: () => {
      // Whatever was on its way is abandoned: the page starts again, empty. The chart it
      // showed is forgotten, so going back to its address asks for it, and a sign-in.
      arrivals += 1;
      shown = null;
      chartView.removeAttribute('aria-busy');
      setPending(false);
      compare.hide();
      settingsPage.forget();
      settingsPage.hide();
      adminPage.forget();
      adminPage.hide();
      library.forget();
      today.forget();
      askForChart();
      leaveChart();
      addressForm('replaceState');
      form.reset();
      clearResolvedLocation();
      setFieldError(dateInput, dateStatus, '');
      setFieldError(timeInput, timeStatus, '');
      setFormError('');
    },
  });

  // One topic is open at a time, in the panel: a relationship (or their list), the
  // Day Master context, or a pillar's changes.
  const setRelationshipsOpen = (open) => {
    relationshipsSection.classList.toggle('hidden', !open);
    relationshipsTopic.setAttribute('aria-expanded', String(open));
  };
  // A line in the panel points at what it names on the chart (spotlight.js).
  const spot = window.EC_SPOTLIGHT.create({ root: chartView, escape: esc });
  // The canon's readings, which the pages below quote (readings.js). A link in one opens
  // its topic as the palette does, and then the line it names.
  const canonReadings = window.EC_READINGS.create({
    root: chartView, escape: esc, spot,
    roleName: (name) => requiredTranslation('ten_god_' + name),
    go: (path, part) => goToReading(path, part),
  });
  const relationships = window.EC_RELATIONSHIPS.create({
    root: chartView, translate: requiredTranslation, escape: esc, spot, canon: canonReadings,
    beforeSelect: () => { dayMasterContext.clear(); pillarChanges.clear(); luck.close(); },
  });
  const dayMasterContext = window.EC_DAY_MASTER_CONTEXT.create({
    root: chartView, translate: requiredTranslation, escape: esc, spot, canon: canonReadings,
    beforeSelect: () => { relationships.clear(); pillarChanges.clear(); luck.close(); setRelationshipsOpen(false); },
  });
  const pillarChanges = window.EC_PILLAR_CHANGES.create({
    root: chartView, translate: requiredTranslation, escape: esc, canon: canonReadings,
    format: { parseWallClock, date: formatDate, time: formatTime, duration: formatDuration, mark: pillarMark },
    beforeSelect: () => { relationships.clear(); dayMasterContext.clear(); luck.close(); setRelationshipsOpen(false); },
  });
  // The luck pillars: the ribbon of decades, the chosen period as the chart's fifth
  // pillar, and its page (luck.js). Its cards, drawn anew as the choice moves, show what
  // every card shows. Hidden, the chart is natal, notices too, and focus that was on the
  // luck pillars goes to the chart's cards.
  const luck = window.EC_LUCK.create({
    root: chartView, pillars: chartView.querySelector('#pillars'), translate: requiredTranslation, escape: esc, spot, locale,
    format: { mark: pillarMark },
    beforeSelect: () => { relationships.clear(); dayMasterContext.clear(); pillarChanges.clear(); setRelationshipsOpen(false); },
    onCards: (column, focused, redrawn) => fitCards(column, focused, redrawn),
    onShown: renderNotices,
    keyCard: () => cardAt(keyCard),
    // What the luck pillar's period adds to the topics while it shows: Roots, Roles and
    // Relationships. Natal (null), nothing.
    onPeriod: (period) => {
      luckPeriod = period;
      dayMasterContext.setLuck(period);
      relationships.setLuck(period);
      showRelationshipsTopic();
    },
  });
  // The relationships topic names their count, and, while the luck pillar shows, the
  // luck pillar's that act in its phase beside it. Its icon's badge (controls.js) counts
  // them the same way, as 3, or 3+2.
  let natalRelationships = 0;
  let luckPeriod = null;
  const showRelationshipsTopic = () => {
    const [before, after] = requiredTranslation('relationships_topic', { count: natalRelationships, luck: '\u0001' }).split('\u0001');
    const count = luckPeriod === null ? 0 : luckPeriod.relationships.length;
    const word = count > 0 ? requiredTranslation('topic_luck_relationships', { count }) : '';
    relationshipsTopic.innerHTML = `${esc(before)}${word === '' ? '' : `<span class="topic-delta">${esc(word)}</span>`}${esc(after)}`;
    relationshipsTopic.dataset.controlCount = String(natalRelationships);
    if (count > 0) relationshipsTopic.dataset.controlLuck = `+${count}`;
    else delete relationshipsTopic.dataset.controlLuck;
  };
  const closePanel = () => {
    relationships.clear();
    dayMasterContext.clear();
    pillarChanges.clear();
    luck.close();
    setRelationshipsOpen(false);
  };
  relationshipsTopic.addEventListener('click', () => {
    const open = relationshipsTopic.getAttribute('aria-expanded') !== 'true';
    closePanel();
    setRelationshipsOpen(open);
  });

  // The panel is open while any of its sections is: the modules show and hide their
  // own sections, and the panel follows them.
  const panelSections = [...chartPanel.querySelectorAll(':scope > .chart-panel-body > section')];
  const syncPanel = () => {
    const open = panelSections.some((section) => !section.classList.contains('hidden'));
    motion.layout(chartView, () => {
      if (open) chartView.classList.add('has-panel');
      motion.panel(chartPanel, open);
      if (!open) chartView.classList.remove('has-panel');
    }, ':scope > .chart-column');
    // From 1200px wide the chart column moves over as the panel opens beside it.
    followCardHint();
  };
  const panelObserver = new MutationObserver(syncPanel);
  panelSections.forEach((section) => panelObserver.observe(section, { attributes: true, attributeFilter: ['class'] }));

  // Closing returns focus to the chart control whose topic was open; the luck pillar's
  // page names its own, as it opens from the ribbon or from the life grid.
  const closePanelAndReturnFocus = () => {
    const opener = luck.opener() ?? chartView.querySelector('.chart-column [aria-expanded="true"]');
    closePanel();
    if (opener) opener.focus();
  };
  chartPanel.addEventListener('click', (event) => {
    if (event.target.closest('[data-close-panel]')) closePanelAndReturnFocus();
  });
  // A module closes its own selection on Escape first; an open list closes on the next.
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (relationshipsTopic.getAttribute('aria-expanded') !== 'true') return;
    event.preventDefault();
    closePanelAndReturnFocus();
  });

  // ── Display: every card at once shows its character, its ten gods, or its hidden stems ──
  let displayMode = 'characters';
  const hiddenStemsOf = (branchCard) => branchCard.closest('.pillar-cards').querySelector('.hidden-stems-panel');
  const showsHiddenStems = (panel) => displayMode === 'hidden-stems'
    && panel.querySelector('.hidden-stems-list').children.length > 0;
  // A long press or a tap changes one card; the choice then reads 'mixed', and
  // pressing it again shows it on every card.
  const syncDisplaySwitch = () => {
    const mixed = [...pillarsContainer.querySelectorAll('.card')].some((card) =>
      card.classList.contains('is-flipped') !== (displayMode === 'ten-gods')
      || (card.classList.contains('branch')
        && hiddenStemsOf(card).classList.contains('is-expanded') !== showsHiddenStems(hiddenStemsOf(card))));
    displaySwitch.querySelectorAll('button[data-display]').forEach((button) => {
      const chosen = button.dataset.display === displayMode;
      button.setAttribute('aria-pressed', chosen ? (mixed ? 'mixed' : 'true') : 'false');
    });
  };
  const applyDisplay = (animate) => {
    pillarsContainer.querySelectorAll('.card').forEach((card) => {
      const flip = displayMode === 'ten-gods';
      if (card.classList.contains('is-flipped') === flip) return;
      if (animate) flipCard(card);
      else {
        const inner = card.querySelector('.card-inner');
        motion.cancel(inner, 'flip');
        card.classList.remove('is-turning');
        inner.style.height = ''; inner.style.transform = '';
        card.classList.toggle('is-flipped', flip);
        labelCard(card);
      }
    });
    pillarsContainer.querySelectorAll('.card.branch').forEach((branchCard) => {
      const panel = hiddenStemsOf(branchCard);
      const expand = showsHiddenStems(panel);
      if (panel.classList.contains('is-expanded') === expand) return;
      if (expand) expandPanel(panel, branchCard, animate);
      else collapsePanel(panel, branchCard);
    });
    syncDisplaySwitch();
  };
  // Cards drawn anew (the luck pillar's, for another decade) show what every card
  // shows, at once. The tab stop stays on a card that can take it, and focus that was
  // on the changed part comes back to it, or else to that card. A scope of null is a
  // column taken away (the luck pillar's, hidden).
  const fitCards = (scope, focused = null, redrawn = true) => {
    if (redrawn) {
      scope.querySelectorAll('.card').forEach((card) => {
        card.classList.toggle('is-flipped', displayMode === 'ten-gods');
        labelCard(card);
        card.setAttribute('tabindex', '-1');
      });
      scope.querySelectorAll('.card.branch').forEach((branchCard) => {
        const panel = hiddenStemsOf(branchCard);
        if (showsHiddenStems(panel)) expandPanel(panel, branchCard, false);
      });
    }
    const keyed = cardAt(keyCard);
    if (!keyed || keyed.closest('[inert]')) setKeyCard(cardAt({ pillar: 'year', component: keyCard.component }));
    else setKeyCard(keyed);
    syncDisplaySwitch();
    // The luck pillar's column, drawn or taken away, moves the chart's cards.
    followCardHint();
    if (focused === null) return;
    const target = scope === null ? null
      : focused === 'identity' ? scope.querySelector('[data-luck-identity]') : scope.querySelector(`.card.${focused}`);
    (target && !target.closest('[inert]') ? target : cardAt(keyCard)).focus({ preventScroll: true });
  };
  displaySwitch.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-display]');
    if (!button || button.getAttribute('aria-pressed') === 'true') return;
    displayMode = button.dataset.display;
    applyDisplay(!reducedMotion.matches);
  });

  const populateTenGods = (data) => {
    document.querySelectorAll('#pillars .card:not([data-pillar="luck"])').forEach((card) => {
      const pillarName = card.dataset.pillar;
      const pillarData = data[pillarName];
      if (!pillarData) {
        throw new Error(`Ten gods missing for the ${pillarName} pillar.`);
      }
      const back = card.querySelector('.card-back');

      if (card.classList.contains('stem')) {
        if (pillarData.stem.char !== card.dataset.char) {
          throw new Error(`Ten gods do not match the ${pillarName} stem.`);
        }
        back.querySelector('.ten-god-name').textContent = requiredTranslation(
          'ten_god_' + pillarData.stem.ten_god
        );
        return;
      }

      if (pillarData.branch !== card.dataset.char) {
        throw new Error(`Ten gods do not match the ${pillarName} branch.`);
      }
      back.querySelector('.ten-god-list').innerHTML = pillarData.hidden_stems
        .map((hs) => {
          const tenGodName = requiredTranslation('ten_god_' + hs.ten_god);
          const qiLabel = requiredTranslation('qi_' + hs.qi_type);
          return `
            <div class='hidden-stem-item' data-hidden-stem='${esc(hs.char)}'>
              <span class='hidden-stem-dot ${esc(hs.element)}'></span>
              <span class='hidden-stem-label'>${esc(tenGodName)}</span>
              <span class='hidden-stem-type'>${esc(qiLabel)}</span>
            </div>`;
        })
        .join('');
    });
  };

  const expandPanel = (panel, branchCard, animate = true) => {
    branchCard.classList.add('is-expanded');
    branchCard.setAttribute('aria-expanded', 'true');
    panel.classList.add('is-expanded');
    motion.disclose(panel, true, animate);
  };

  const collapsePanel = (panel, branchCard) => {
    panel.classList.remove('is-expanded');
    branchCard.classList.remove('is-expanded');
    branchCard.setAttribute('aria-expanded', 'false');
    motion.disclose(panel, false);
  };

  // ── Cards: long press flips to ten gods, quick click toggles hidden stems ──

  const pillarsContainer = document.getElementById('pillars');
  const LONG_PRESS_MS = 500;
  const LONG_PRESS_MOVE_TOLERANCE_PX = 10;
  // A press lasts until its pointer is released; its timer is null once the card flipped.
  let activePress = null;
  let suppressNextClick = false;

  const cancelPress = () => {
    if (!activePress) return;
    clearTimeout(activePress.timer);
    activePress = null;
  };

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Nothing else shows that a card turns over, so a hint says so, above the card
  // under the mouse. It stays over its card while the chart moves under it.
  const cardHint = document.createElement('div');
  cardHint.className = 'card-hint hidden';
  cardHint.setAttribute('aria-hidden', 'true');
  chartView.append(cardHint);
  let hintedCard = null;
  const placeCardHint = () => {
    const box = hintedCard.getBoundingClientRect();
    cardHint.style.left = `${box.left + box.width / 2}px`;
    cardHint.style.top = `${box.top}px`;
  };
  const hideCardHint = () => {
    hintedCard = null;
    cardHint.classList.add('hidden');
  };
  // The chart moves under the hint as the page scrolls; as the luck pillar comes or goes
  // (fitCards); as what stands above the cards changes its size, the header, the topics
  // (whose badges controls.js draws a moment later) or the ribbon; and as the panel opens
  // or closes beside the chart (syncPanel). A card taken away, the luck pillar's as it is
  // hidden, takes its hint with it.
  const followCardHint = () => {
    if (hintedCard === null) return;
    if (hintedCard.isConnected) placeCardHint();
    else hideCardHint();
  };
  const aboveCards = new ResizeObserver(followCardHint);
  motion.onFrame(followCardHint);
  ['.chart-bar', '#day-master-context', '#luck-ribbon'].forEach((selector) => aboveCards.observe(chartView.querySelector(selector)));
  aboveCards.observe(pillarsContainer);
  pillarsContainer.addEventListener('pointerover', (event) => {
    const card = event.target.closest('.card');
    if (!card || event.pointerType !== 'mouse' || activePress) return;
    hintedCard = card;
    cardHint.textContent = requiredTranslation('long_press_hint');
    placeCardHint();
    cardHint.classList.remove('hidden');
  });
  pillarsContainer.addEventListener('pointerout', (event) => {
    if (!event.relatedTarget || !event.target.closest('.card')?.contains(event.relatedTarget)) hideCardHint();
  });
  window.addEventListener('scroll', followCardHint, { passive: true });

  // A card is named by its pillar and the side it shows.
  const labelCard = (card) => {
    const component = card.classList.contains('stem') ? 'stem' : 'branch';
    const side = card.classList.contains('is-flipped') ? 'back' : 'front';
    card.setAttribute('aria-labelledby', `pillar-name-${card.dataset.pillar} card-${card.dataset.pillar}-${component}-${side}`);
  };

  // The facing side sizes the card, so a taller back grows the card as it turns.
  let cardHeightFrame = null;
  let cardHeights = new WeakMap();
  const naturalCardHeights = (now) => {
    if (Number.isFinite(now) && cardHeightFrame === now) return cardHeights;
    // Measure the complete facing-row layout without changing the live document's
    // height or scrollbar bounds. The hidden measuring tree uses the same ancestors,
    // stylesheet and current width, and exists only for this synchronous read.
    const cards = [...pillarsContainer.querySelectorAll('.card')];
    const measured = pillarsContainer.cloneNode(true);
    measured.inert = true; measured.setAttribute('aria-hidden', 'true');
    Object.assign(measured.style, { position: 'fixed', left: '-10000px', top: '0', right: 'auto', bottom: 'auto',
      width: getComputedStyle(pillarsContainer).width, height: 'auto', margin: '0', opacity: '0', pointerEvents: 'none' });
    const measuredCards = [...measured.querySelectorAll('.card')];
    for (const card of measuredCards) {
      card.classList.remove('is-turning');
      const inner = card.querySelector('.card-inner');
      inner.style.height = ''; inner.style.transform = '';
    }
    pillarsContainer.parentElement.append(measured);
    try {
      cardHeights = new WeakMap(cards.map((card, index) => [card.querySelector('.card-inner'),
        Number.parseFloat(getComputedStyle(measuredCards[index].querySelector('.card-inner')).height)]));
    } finally { measured.remove(); }
    cardHeightFrame = now;
    return cardHeights;
  };
  const flipCard = (card) => {
    const inner = card.querySelector('.card-inner');
    const from = motion.value(inner, 'flip') ?? {
      angle: card.classList.contains('is-flipped') ? 180 : 0,
      height: inner.offsetHeight,
    };
    from.height = Number.parseFloat(getComputedStyle(inner).height);
    card.classList.remove('is-turning');
    inner.style.height = '';
    const flipped = card.classList.toggle('is-flipped');
    labelCard(card);
    card.classList.add('is-turning');
    motion.spring(inner, 'flip', {
      from, to: (now) => ({ angle: flipped ? 180 : 0, height: naturalCardHeights(now).get(inner) }), rebase: true,
      write: (next) => {
        inner.style.height = `${Math.max(0, next.height)}px`;
        inner.style.transform = `rotateY(${next.angle}deg)`;
      },
      complete: () => {
        card.classList.remove('is-turning');
        inner.style.height = '';
        inner.style.transform = '';
      },
    });
  };

  pillarsContainer.addEventListener('pointerdown', (e) => {
    cancelPress();
    suppressNextClick = false;
    if (!e.isPrimary || e.button !== 0) return;
    const card = e.target.closest('.card');
    if (!card) return;
    hideCardHint();
    const press = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      timer: null,
    };
    press.timer = setTimeout(() => {
      press.timer = null;
      // The release that ends this press must not also toggle hidden stems.
      suppressNextClick = true;
      flipCard(card);
      syncDisplaySwitch();
    }, LONG_PRESS_MS);
    activePress = press;
  });

  document.addEventListener('pointermove', (e) => {
    if (!activePress || !activePress.timer || e.pointerId !== activePress.pointerId) return;
    const moved = Math.hypot(e.clientX - activePress.startX, e.clientY - activePress.startY);
    // A drag, or another button pressed during the hold, is not a long press.
    if (moved > LONG_PRESS_MOVE_TOLERANCE_PX || e.button !== -1) {
      cancelPress();
    }
  });

  ['pointerup', 'pointercancel'].forEach((type) => {
    document.addEventListener(type, (e) => {
      if (activePress && e.pointerId === activePress.pointerId) {
        cancelPress();
      }
    });
  });

  window.addEventListener('blur', cancelPress);

  pillarsContainer.addEventListener('contextmenu', (e) => {
    if (!activePress) return;
    // A mouse context menu (right click, ctrl+click) is its own gesture: let it open.
    if (activePress.pointerType === 'mouse') {
      cancelPress();
      return;
    }
    // Touch and pen open a context menu on long press; this hold belongs to the card.
    e.preventDefault();
  });

  pillarsContainer.addEventListener('click', (e) => {
    if (suppressNextClick) {
      suppressNextClick = false;
      return;
    }

    const branchCard = e.target.closest('.card.branch');
    if (!branchCard) return;

    const pillarCards = branchCard.closest('.pillar-cards');
    if (!pillarCards) return;

    const panel = pillarCards.querySelector('.hidden-stems-panel');
    if (!panel) return;

    const list = panel.querySelector('.hidden-stems-list');
    if (!list || !list.children.length) return;

    if (panel.classList.contains('is-expanded')) {
      collapsePanel(panel, branchCard);
    } else {
      expandPanel(panel, branchCard);
    }
    syncDisplaySwitch();
  });

  // ── The cards by keyboard ──
  // The eight cards take one tab stop, the card last focused (the hour stem to begin
  // with), and arrows move between them: left and right along the pillars, up and down
  // between stem and branch. Enter or Space opens a branch's hidden stems, as a click
  // does; T turns the card with focus, as a long press does. A hint above the card
  // says so when it has keyboard focus.
  const PILLAR_ORDER = ['hour', 'day', 'month', 'year'];
  const pillarOrder = () => (luck.cardsActive() ? [...PILLAR_ORDER, 'luck'] : PILLAR_ORDER);
  let keyCard = { pillar: 'hour', component: 'stem' };
  const cardAt = ({ pillar, component }) => pillarsContainer.querySelector(`.card.${component}[data-pillar="${pillar}"]`);
  const setKeyCard = (card) => {
    keyCard = { pillar: card.dataset.pillar, component: card.classList.contains('stem') ? 'stem' : 'branch' };
    pillarsContainer.querySelectorAll('.card').forEach((node) => node.setAttribute('tabindex', node === card ? '0' : '-1'));
  };
  // A topic that takes the focus comes whole into sight, in the row that scrolls sideways
  // on a phone: the browser's own scroll on focus stops once part of it shows.
  const topicRow = chartView.querySelector('#day-master-context .topic-row');
  if (!topicRow) throw new Error('The chart has no row of topics.');
  topicRow.addEventListener('focusin', (event) => {
    if (topicRow.scrollWidth > topicRow.clientWidth) event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  pillarsContainer.addEventListener('focusin', (event) => {
    const card = event.target;
    if (!card.matches('.card')) return;
    setKeyCard(card);
    if (!card.matches(':focus-visible')) return;
    hintedCard = card;
    cardHint.textContent = requiredTranslation(card.classList.contains('branch') ? 'key_hint_branch' : 'key_hint_stem');
    placeCardHint();
    cardHint.classList.remove('hidden');
    // While a pillar's reading is open, the keys turn its pages: the card's pillar
    // opens, at the card's own line, and what is open stays open.
    if (canonReadings.has() && currentTopic()?.startsWith('pillar/') && card.dataset.pillar !== 'luck') {
      const identity = chartView.querySelector(`.pillar-identity[data-pillar="${card.dataset.pillar}"]`);
      if (identity.getAttribute('aria-expanded') !== 'true') identity.click();
      canonReadings.arrive(chartPanel.querySelector('#pillar-detail'), card.classList.contains('stem') ? 'stem' : 'ground');
    }
  });
  pillarsContainer.addEventListener('focusout', (event) => {
    if (event.target === hintedCard) hideCardHint();
  });
  pillarsContainer.addEventListener('keydown', (event) => {
    const card = event.target;
    if (!card.matches('.card') || event.altKey || event.ctrlKey || event.metaKey) return;
    const pillar = card.dataset.pillar;
    const component = card.classList.contains('stem') ? 'stem' : 'branch';
    const order = pillarOrder();
    const at = order.indexOf(pillar);
    const moves = {
      ArrowLeft: at > 0 ? { pillar: order[at - 1], component } : null,
      ArrowRight: at < order.length - 1 ? { pillar: order[at + 1], component } : null,
      ArrowUp: component === 'branch' ? { pillar, component: 'stem' } : null,
      ArrowDown: component === 'stem' ? { pillar, component: 'branch' } : null,
    };
    if (Object.hasOwn(moves, event.key)) {
      // The page does not scroll under the cards.
      event.preventDefault();
      if (moves[event.key]) cardAt(moves[event.key]).focus();
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (component === 'branch' && !event.repeat) card.click();
      return;
    }
    if ((event.key === 't' || event.key === 'T') && !event.repeat) {
      event.preventDefault();
      flipCard(card);
      syncDisplaySwitch();
      return;
    }
    // R reads the card: its pillar's page, with the card's own line open. On the luck
    // pillar it opens the decade's page.
    if ((event.key === 'r' || event.key === 'R') && !event.repeat && pillar === 'luck') {
      event.preventDefault();
      goToTopic(`luck/${luck.standing()}`);
      return;
    }
    if ((event.key === 'r' || event.key === 'R') && !event.repeat && canonReadings.has()) {
      event.preventDefault();
      goToReading(`pillar/${pillar}`, component === 'stem' ? 'stem' : 'ground');
    }
  });

  languageButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const selectedLang = button.dataset.lang;
      currentLanguage = i18n.setLanguage(selectedLang);
      applyLanguage();
      // The saved charts at the top of the start page are written in it too.
      if (!startCharts.classList.contains('hidden')) offerStart();
    });
  });

  // ── The address: the chart on screen and its open topic ──
  // A chart lives in the address's fragment, which browsers never send to the server:
  // #chart?date=…&time=…&place=…&city=…&latitude=…&longitude=…&timezone=…&lang=…, then
  // gender, zi, fold, display, luck, life and topic where they differ from a new
  // chart's. A new chart, another topic, Edit and New chart add history entries; the
  // language, the Zi-hour convention, the display, the luck pillar and the life grid's
  // view replace the current one. The address never names a chart that is not on screen.
  const CHART_ROUTE = '#chart?';
  const LINK_PARTS = ['date', 'time', 'place', 'city', 'latitude', 'longitude', 'timezone', 'lang', 'gender', 'zi', 'fold', 'display', 'luck', 'life', 'topic'];
  // The period standing in the chart as its fifth pillar: before the luck pillars, or a
  // decade's phase.
  const LUCK_PATH = /^(before|\d{1,2}\/(stem|branch))$/;
  const DISPLAYS = ['characters', 'ten-gods', 'hidden-stems'];
  // The pages a topic can show. Whether this chart has the one named is known once it is drawn.
  const TOPIC_PATH = /^(day-master|season|roots|roles(\/[a-z_]+)?(\/stem\/(hour|day|month|year))?|relationships(\/[a-z_]+:\d+:[a-z-]+)?|pillar\/(hour|day|month|year)|luck\/(before|\d{1,2}\/(stem|branch)))$/;
  // A link that opens nothing says why: what is wrong with which of its parts, each part
  // named as the page would name it. A part no page takes is quoted as the link spells it.
  const linkError = (problem, part) => {
    if (problem === 'no_page') return new Error(requiredTranslation('link_no_page'));
    const named = problem === 'unknown' ? part : requiredTranslation(`link_part_${part}`);
    return new Error(requiredTranslation(`link_${problem}`, { part: named }));
  };
  const formAddress = () => `${location.pathname}${location.search}`;

  // The topic open in the panel, as the address names it, or null.
  const contextDetail = document.getElementById('context-detail');
  const currentTopic = () => {
    if (luck.topic() !== null) return luck.topic();
    if (!contextDetail.classList.contains('hidden')) return contextDetail.dataset.topic;
    if (relationshipsTopic.getAttribute('aria-expanded') === 'true') {
      const chosen = relationshipsSection.querySelector('.relationship-chip.is-active');
      return chosen ? `relationships/${chosen.dataset.relationship}` : 'relationships';
    }
    const pillar = chartView.querySelector('.pillar-identity[aria-expanded="true"]');
    return pillar ? `pillar/${pillar.dataset.pillar}` : null;
  };

  // A birth's link, as asked for: the chart's parameters without its topic or display.
  const linkParams = (request, place) => {
    const params = new URLSearchParams({
      date: request.date,
      time: request.time,
      place: place.display,
      city: place.city,
      latitude: String(request.location.latitude),
      longitude: String(request.location.longitude),
      timezone: request.location.timezone,
      lang: request.lang,
    });
    if (request.gender) params.set('gender', request.gender);
    const zi = request.conventions?.zi_convention ?? ZI_CONVENTIONS[0];
    if (zi !== ZI_CONVENTIONS[0]) params.set('zi', zi);
    if (request.location.fold !== undefined) params.set('fold', String(request.location.fold));
    return params;
  };
  const chartAddress = () => {
    const { request, place } = shown;
    const params = linkParams(request, place);
    if (displayMode !== 'characters') params.set('display', displayMode);
    const standing = luck.standing();
    if (standing !== null) params.set('luck', standing);
    if (luck.has() && luck.lifeView() === 'pillars') params.set('life', 'pillars');
    const topic = currentTopic();
    if (topic !== null) params.set('topic', topic);
    return `${formAddress()}${CHART_ROUTE}${params}`;
  };

  // What the address holds: null for the form, or the chart's open topic and display.
  let addressed = null;
  const addressChart = (method) => {
    history[embedded ? 'replaceState' : method](null, '', chartAddress());
    addressed = { topic: currentTopic(), display: displayMode, luck: luck.standing(), life: luck.lifeView() };
    if (embedded) window.parent.postMessage({ type: 'ec-chart', hash: location.hash, title: document.title }, location.origin);
  };
  // The form opened from a chart (New chart, Edit) is a history entry of its own that
  // says so: while it shows, its Close goes back to that chart.
  const formClose = document.getElementById('form-close');
  if (!formClose) throw new Error('The form has no way back.');
  const syncFormClose = () => formClose.classList.toggle('hidden', history.state?.from !== 'chart');
  formClose.addEventListener('click', () => history.back());
  const addressForm = (method, state = null) => {
    history[method](state, '', formAddress());
    addressed = null;
    syncFormClose();
  };

  // After a reader's click or key on the chart, the address follows what is open.
  const followView = () => {
    if (addressed === null || chartView.getAttribute('aria-busy') === 'true') return;
    const topic = currentTopic();
    if (topic !== addressed.topic) addressChart('pushState');
    else if (displayMode !== addressed.display || luck.standing() !== addressed.luck || luck.lifeView() !== addressed.life) {
      addressChart('replaceState');
    }
  };
  chartView.addEventListener('click', followView);
  document.addEventListener('keydown', followView);

  // A chart link's parts, each read on its own: its value, or null when it is absent or
  // wrong, and what is wrong with which part, in the order the page reads them.
  const checkChartLink = (params) => {
    const problems = [];
    const wrong = (problem, part) => {
      problems.push([problem, part]);
      return null;
    };
    for (const key of new Set(params.keys())) {
      if (!LINK_PARTS.includes(key)) wrong('unknown', key);
      else if (params.getAll(key).length > 1) wrong('repeated', key);
    }
    // A repeated part names no one value: it is wrong as repeated, and read as none.
    const one = (key) => (params.getAll(key).length > 1 ? null : params.get(key));
    const text = (key) => {
      if (params.getAll(key).length > 1) return null;
      const value = params.get(key);
      return value === null || value.trim() === '' ? wrong('missing', key) : value;
    };
    const optional = (key, valid) => {
      const value = one(key);
      return value === null || valid(value) ? value : wrong('invalid', key);
    };
    const coordinate = (key, limit) => {
      const value = text(key);
      if (value === null) return null;
      const number = Number(value);
      return Number.isFinite(number) && Math.abs(number) <= limit ? number : wrong('invalid', key);
    };
    const checked = (key, value, valid) => (value === null || valid(value) ? value : wrong('invalid', key));
    const date = checked('date', text('date'), (value) => {
      const year = Number(value.slice(0, 4));
      return /^\d{4}-\d{2}-\d{2}$/.test(value) && Boolean(parseWallClock(`${value}T00:00`))
        && year >= supportedYears[0] && year <= supportedYears[1];
    });
    // A time is read on its own date, or, when the date is wrong, on any day's clock; or
    // it is unknown, and the chart is the first chart's (first.js).
    const time = checked('time', text('time'), (value) => value === 'unknown' || (/^\d{2}:\d{2}(:\d{2})?$/.test(value)
      && Boolean(parseWallClock(`${date ?? '2000-01-01'}T${value}`))));
    // A link made in Finnish, which is no longer offered, opens in English.
    const linked = checked('lang', text('lang'), (value) => ['fi', 'en', 'zh'].includes(value));
    const lang = linked === null ? null : i18n.normalizeLanguage(linked);
    // Which pass of a time the place's clocks repeat, 0 or 1: only a saved birth names one.
    const fold = optional('fold', (value) => value === '0' || value === '1');
    const place = {
      display: text('place'),
      city: text('city'),
      latitude: coordinate('latitude', 90),
      longitude: coordinate('longitude', 180),
      timezone: text('timezone'),
    };
    const parts = {
      date,
      time,
      // Whole, or none: a chart is computed for the place's own coordinates.
      place: Object.values(place).every((value) => value !== null) ? place : null,
      lang,
      gender: optional('gender', (value) => GENDERS.includes(value)),
      zi: optional('zi', (value) => ZI_CONVENTIONS.includes(value)),
      fold: fold === null ? null : Number(fold),
      display: optional('display', (value) => DISPLAYS.includes(value)),
      // Only a chart with a gender has luck pillars to stand in it.
      luck: optional('luck', (value) => LUCK_PATH.test(value) && params.has('gender')),
      // So has its life grid, whose list of the pillars alone a link can name.
      life: optional('life', (value) => value === 'pillars' && params.has('gender')),
      topic: optional('topic', (value) => TOPIC_PATH.test(value)),
    };
    // Without its time, a chart has no pass of a time to name, nor a display, a luck
    // pillar, a life grid or a topic to open: the first chart has none.
    if (time === 'unknown') {
      for (const key of ['fold', 'display', 'luck', 'life', 'topic']) if (parts[key] !== null) wrong('invalid', key);
    }
    return { parts, problems };
  };

  // The chart a link describes, or null when it describes none. A link that describes
  // no chart throws, naming the first part that is missing or wrong.
  const readChartLink = (hash) => {
    if (hash === '' || hash === '#') return null;
    if (!hash.startsWith(CHART_ROUTE)) throw linkError('no_page');
    const { parts, problems } = checkChartLink(new URLSearchParams(hash.slice(CHART_ROUTE.length)));
    if (problems.length > 0) throw linkError(...problems[0]);
    return {
      ...parts,
      zi: parts.zi ?? ZI_CONVENTIONS[0],
      display: parts.display ?? 'characters',
      life: parts.life ?? 'grid',
    };
  };

  // A link that opens no chart leaves in the form the parts of its birth it gives
  // right, each on its own, beside the error naming the part that is wrong: the date,
  // the time, the whole place and the gender. The page keeps the reader's language, as
  // the error does. A part it gets wrong leaves its field empty, not the field's last
  // value.
  const keepLinkBirth = (params) => {
    const { parts } = checkChartLink(params);
    dateInput.value = parts.date ?? '';
    setTimeUnknown(parts.time === 'unknown');
    timeInput.value = parts.time === null || parts.time === 'unknown' ? '' : parts.time;
    setFieldError(dateInput, dateStatus, '');
    setFieldError(timeInput, timeStatus, '');
    setFormGender(parts.gender);
    if (parts.place === null) {
      locationInput.value = '';
      clearResolvedLocation();
    } else pickPlace(parts.place);
    // With its whole moment, the form holds its convention and pass too.
    formChart = parts.date === null || parts.time === null || parts.time === 'unknown' || parts.place === null ? null : chartRequest({
      ...parts, lang: currentLanguage, zi: parts.zi ?? ZI_CONVENTIONS[0],
    });
  };

  // Two charts side by side: #compare?a=<a chart link's parameters>&b=<the other's>.
  // With a alone, the form asks for the chart to compare it with.
  const COMPARE_ROUTE = '#compare?';
  const readCompareLink = (hash) => {
    const params = new URLSearchParams(hash.slice(COMPARE_ROUTE.length));
    for (const key of new Set(params.keys())) {
      if (!['a', 'b'].includes(key)) throw linkError('unknown', key);
      if (params.getAll(key).length > 1) throw linkError('repeated', key);
    }
    const side = (key) => {
      const value = params.get(key);
      if (value === null) return null;
      const link = readChartLink(`${CHART_ROUTE}${value}`);
      // Each side is a whole chart: one without its time has no frame to stand in.
      if (link.time === 'unknown') throw linkError('needs_time', key);
      return { params: value, link };
    };
    const a = side('a');
    if (a === null) throw linkError('missing', 'a');
    return { a, b: side('b') };
  };
  // The start page in a language: #start?lang=…, the bare address as a link from
  // elsewhere names it (eightchord.com's, in the language its reader chose there). Its
  // one part is checked as a chart link's are, and takes the languages the app offers: no
  // link was made in Finnish while it was offered. Gives the language.
  const START_ROUTE = '#start?';
  const readStartLink = (hash) => {
    const params = new URLSearchParams(hash.slice(START_ROUTE.length));
    for (const key of new Set(params.keys())) {
      if (key !== 'lang') throw linkError('unknown', key);
      if (params.getAll(key).length > 1) throw linkError('repeated', key);
    }
    const lang = params.get('lang');
    if (lang === null || lang.trim() === '') throw linkError('missing', 'lang');
    if (!i18n.offered.includes(lang)) throw linkError('invalid', 'lang');
    return lang;
  };
  // A birth as the page writes it: its date, its time and its city.
  const birthParts = ({ date, time, place }) => {
    const birth = parseWallClock(`${date}T${time}`);
    return [formatDate(birth), formatTime(birth, time.length > 5), place.city];
  };
  const birthLine = (birth) => birthParts(birth).join(' · ');
  // A chart's name from its link, as its own bar writes it.
  const headingOf = (params) => birthLine(readChartLink(`${CHART_ROUTE}${params}`));
  let comparingWith = null;
  const compareNote = document.getElementById('compare-note');
  const compareNoteText = document.getElementById('compare-note-text');
  const compareView = document.getElementById('compare-view');
  if (!compareNote || !compareNoteText || !compareView) throw new Error('Comparison is incomplete.');
  // Signed in, the form begins with the account's saved charts, as the library lists them
  // (docs/Standard-Settings.md), and what the list is for follows what the form is for:
  // - on the start page, the bare address, yours comes first and each opens its chart;
  //   while none is yours, each can be marked as yours, and its day then opens, as each
  //   visit will open it;
  // - asking for a comparison's second chart, each but the first opens the pair.
  // The list is offered on the bare address, on signing in there, and when a comparison
  // asks for its second chart; only the latest asking draws it, and whatever else the
  // form is asked for (a birth to save, a chart link) takes it away.
  const startCharts = document.getElementById('start-charts');
  const startNote = document.getElementById('start-charts-note');
  const startList = document.getElementById('start-charts-list');
  if (!startCharts || !startNote || !startList) throw new Error('The start page is incomplete.');
  let startAsked = 0;
  // What the list drawn is for, and the basis of the settings it was drawn from: a mark is
  // made from them.
  let startFor = null;
  let startBasis = null;
  let startMarking = null;
  const hideStart = () => {
    startAsked += 1;
    startFor = null;
    startBasis = null;
    startCharts.classList.add('hidden');
    startList.replaceChildren();
  };
  // What the list is for now: 'start', 'compare', or null while the form offers none.
  const listFor = () => {
    if (inputView.classList.contains('hidden') || saving !== null) return null;
    if (comparingWith !== null) return 'compare';
    return location.hash === '' ? 'start' : null;
  };
  const drawStart = (kept) => {
    const purpose = listFor();
    const first = purpose === 'compare' ? window.EC_LIBRARY.keyOf(readChartLink(`${CHART_ROUTE}${comparingWith}`)) : null;
    const mine = purpose === 'start' && kept.my_chart !== null ? window.EC_LIBRARY.chartWith(kept, kept.my_chart) : null;
    const charts = purpose === 'compare'
      ? kept.charts.filter((chart) => window.EC_LIBRARY.keyOf(chart) !== first)
      : mine === null ? kept.charts : [mine, ...kept.charts.filter((chart) => chart.id !== mine.id)];
    if (purpose === null || charts.length === 0) {
      hideStart();
      return;
    }
    startFor = purpose;
    startBasis = settingsPage.basis();
    const marking = purpose === 'start' && kept.my_chart === null;
    const tools = {
      translate: requiredTranslation, escape: esc, format: { parseWallClock, date: formatDate, time: formatTime, line: formatLine }, language: () => currentLanguage,
    };
    // A chart the engine no longer charts says why, and opens nothing.
    startList.innerHTML = charts.map((chart) => `<li class="start-chart">
        <button type="button" class="library-chart" data-start-chart="${esc(chart.id)}"${chart.pillars === null ? ' disabled' : ''}>
          ${window.EC_LIBRARY.row(kept, chart, tools)}
        </button>
        ${marking && chart.pillars !== null
    ? `<button type="button" class="bar-action" data-start-mine="${esc(chart.id)}">${esc(requiredTranslation('settings_mine_mark'))}</button>` : ''}
      </li>`).join('');
    startNote.classList.toggle('hidden', !marking);
    startCharts.classList.remove('hidden');
  };
  const offerStart = async () => {
    hideStart();
    const asked = startAsked;
    const purpose = listFor();
    if (embedded || !account.signedIn() || purpose === null) return;
    let kept;
    try {
      // The list is no reason to ask for a sign-in: a comparison's Compare asks, when
      // pressed.
      kept = await settingsPage.load(() => asked === startAsked && listFor() === purpose, { signIn: false });
    } catch (err) {
      if (asked !== startAsked) return;
      // A session that ended keeps no saved charts to offer.
      if (err.status === 401) return;
      console.error(err);
      showToast(err.message || t('settings_load_error'), true);
      return;
    }
    if (asked !== startAsked || listFor() !== purpose) return;
    drawStart(kept);
  };
  startList.addEventListener('click', async (event) => {
    const opening = event.target.closest('[data-start-chart]');
    const marking = event.target.closest('[data-start-mine]');
    if (!opening && !marking) return;
    const purpose = startFor;
    if (purpose === null || listFor() !== purpose) return;
    const id = opening ? opening.dataset.startChart : marking.dataset.startMine;
    const kept = settingsPage.current();
    const chart = kept === null ? null : window.EC_LIBRARY.chartWith(kept, id);
    // Removed in another tab since it was listed: said, and the list read again.
    if (chart === null) {
      showToast(t('save_chart_gone'), true);
      offerStart();
      return;
    }
    if (opening && purpose === 'compare') {
      const pair = new URLSearchParams({ a: comparingWith, b: window.EC_LIBRARY.chartParams(chart, currentLanguage) });
      history.pushState(null, '', `${formAddress()}${COMPARE_ROUTE}${pair}`);
      followAddress();
      return;
    }
    if (opening) {
      goToChart(window.EC_LIBRARY.chartParams(chart, currentLanguage));
      return;
    }
    // A mark pressed again while one is on its way is asked for once.
    if (startMarking !== null || startBasis === null) return;
    const asked = startAsked;
    startMarking = id;
    startList.setAttribute('aria-busy', 'true');
    let result;
    try {
      result = await settingsPage.markChart(id, startBasis);
    } catch (err) {
      console.error(err);
      result = { problem: err.message || t('settings_load_error'), said: null };
    } finally {
      startMarking = null;
      startList.removeAttribute('aria-busy');
    }
    if (result.problem !== null) {
      // Refused (the settings changed elsewhere, say): said, and the list drawn anew.
      showToast(result.problem, true);
      if (asked === startAsked) offerStart();
      return;
    }
    showToast(result.said, false);
    // Marked from the start page still shown: the chart's day opens, as each visit will.
    if (asked !== startAsked || listFor() !== 'start') return;
    hideStart();
    history.pushState(null, '', `${formAddress()}${TODAY_ROUTE}${window.EC_LIBRARY.chartParams(chart, currentLanguage)}`);
    followAddress();
  });

  // The form asks for a comparison's second chart, naming the first; or it is itself again.
  const askForSecond = (a) => {
    hideStart();
    comparingWith = a;
    compareNoteText.textContent = t('compare_note', { chart: headingOf(a) });
    compareNote.classList.remove('hidden');
    createChartBtn.setAttribute('data-i18n', 'compare_create');
    createChartBtn.textContent = t('compare_create');
    offerTimeUnknown(false);
    offerStart();
  };
  const askForChart = () => {
    hideStart();
    comparingWith = null;
    compareNote.classList.add('hidden');
    stopSaving();
    createChartBtn.setAttribute('data-i18n', 'create_chart');
    createChartBtn.textContent = t('create_chart');
  };
  const goToChart = (params) => {
    history.pushState(null, '', `${formAddress()}${CHART_ROUTE}${params}`);
    followAddress();
  };
  const compare = window.EC_COMPARE.create({
    view: compareView,
    translate: requiredTranslation,
    heading: headingOf,
    // A side's saved name, as the chart's page names it, once the saved charts are read.
    nameOf: (params) => {
      const kept = settingsPage.current();
      return kept === null ? null : window.EC_LIBRARY.savedOf(kept, readChartLink(`${CHART_ROUTE}${params}`))?.name ?? null;
    },
    onAddress: (hash) => history.replaceState(null, '', `${formAddress()}${hash}`),
    onLanguage: (lang) => {
      currentLanguage = i18n.setLanguage(lang);
      applyLanguage();
    },
    onClose: goToChart,
    toast: (text, isError) => showToast(text, isError),
    // Before the frames ask for their charts again (in another language, or with the
    // sides swapped), the page makes sure of the session, as before it first showed
    // them: the frames cannot ask for a sign-in themselves. Answers with the page's
    // language, which a sign-in here may have set, or null if the comparison is left
    // or no session is had.
    ready: async () => {
      const arrival = arrivals;
      try {
        const holds = await account.stillSignedIn(() => arrival === arrivals);
        if (arrival !== arrivals) return null;
        if (!holds) await account.signIn();
        return arrival === arrivals ? currentLanguage : null;
      } catch (err) {
        if (arrival !== arrivals) return null;
        console.error(err);
        showToast(err.message, true);
        return null;
      }
    },
  });

  // The comparison's account, at the end of its bar as of every page's.
  const compareAccountBtn = document.getElementById('compare-account');
  if (!compareAccountBtn) throw new Error('Comparison is incomplete.');
  compareAccountBtn.addEventListener('click', () => account.open());

  // What the account keeps (settings.js), on two pages of one view: the saved charts at
  // #charts (your chart, the couples, the charts), and Settings at #settings (where you
  // are, the schools, the toolbar). Close goes back to the page either was opened from,
  // or to the form.
  const SETTINGS_ROUTE = '#settings';
  const CHARTS_ROUTE = '#charts';
  const PARTS = { [SETTINGS_ROUTE]: 'settings', [CHARTS_ROUTE]: 'charts' };
  const settingsView = document.getElementById('settings-view');
  const accountSettingsBtn = document.getElementById('account-settings');
  const accountChartsBtn = document.getElementById('account-charts');
  const accountDialog = document.getElementById('account-dialog');
  if (!settingsView || !accountSettingsBtn || !accountChartsBtn || !accountDialog) throw new Error('Settings are incomplete.');
  let settingsReturn = null;
  const settingsPage = window.EC_SETTINGS.create({
    view: settingsView,
    translate: requiredTranslation,
    escape: esc,
    format: { parseWallClock, date: formatDate, time: formatTime, line: formatLine, coordinates: formatCoordinates },
    language: () => currentLanguage,
    account,
    onOpenChart: (params) => goToChart(params),
    onAddBirth: (mode) => {
      const params = new URLSearchParams({ as: mode.as });
      if (mode.with) params.set('with', mode.with);
      if (mode.chart) params.set('chart', mode.chart);
      history.pushState(null, '', `${formAddress()}${SAVE_ROUTE}${params}`);
      followAddress();
    },
    onClose: () => {
      const back = settingsReturn;
      settingsReturn = null;
      history.pushState(null, '', back ?? formAddress());
      followAddress();
    },
    // The chart's heading names the chart on screen as the settings now say.
    onChanged: () => library.sayName(),
    toast: (text, isError) => showToast(text, isError),
  });
  // Opens Settings (`route` SETTINGS_ROUTE) or the saved charts (CHARTS_ROUTE); from one
  // to the other, Close still goes back to the page the first was opened from.
  const openSettings = (route = SETTINGS_ROUTE) => {
    if (!Object.hasOwn(PARTS, route)) throw new Error(`No such page: ${route}.`);
    if (!Object.hasOwn(PARTS, location.hash)) settingsReturn = `${formAddress()}${location.hash}`;
    history.pushState(null, '', `${formAddress()}${route}`);
    followAddress();
  };
  accountSettingsBtn.addEventListener('click', () => {
    accountDialog.close();
    openSettings(SETTINGS_ROUTE);
  });
  accountChartsBtn.addEventListener('click', () => {
    accountDialog.close();
    openSettings(CHARTS_ROUTE);
  });

  // The site's admins' own page (admin.js), at #admin, from the account's window: every
  // account, and adding one, which sends it the welcome email. Close goes back to the
  // page it was opened from, or to the form.
  const ADMIN_ROUTE = '#admin';
  const adminView = document.getElementById('admin-view');
  const accountAdminBtn = document.getElementById('account-admin');
  if (!adminView || !accountAdminBtn) throw new Error('Admin is incomplete.');
  let adminReturn = null;
  const adminPage = window.EC_ADMIN.create({
    view: adminView,
    translate: requiredTranslation,
    escape: esc,
    format: { date: formatDate, line: formatLine },
    account,
    onClose: () => {
      const back = adminReturn;
      adminReturn = null;
      history.pushState(null, '', back ?? formAddress());
      followAddress();
    },
  });
  accountAdminBtn.addEventListener('click', () => {
    accountDialog.close();
    if (location.hash !== ADMIN_ROUTE) adminReturn = `${formAddress()}${location.hash}`;
    history.pushState(null, '', `${formAddress()}${ADMIN_ROUTE}`);
    followAddress();
  });

  // Today: the chart's day (today.js), at #today? with the chart's link parts, the day
  // (day), whose day (who=partner), the partner in view (partner, a saved chart's id)
  // and the open topic. Chart · Today in the chart's bar
  // opens it for the chart on screen, on today's date where you are.
  const TODAY_ROUTE = '#today?';
  const todayView = document.getElementById('today-view');
  const pageSwitch = document.getElementById('page-switch');
  if (!todayView || !pageSwitch) throw new Error('Today is incomplete.');
  // The date on the clock in a time zone (where you are, or without a place, here), as
  // YYYY-MM-DD. It is built from the date's named parts: a locale's written pattern is
  // for reading, not a format, and en-CA's is M/D/YYYY in some runtimes (#100).
  const dateIn = (zone) => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, calendar: 'gregory', numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date());
    const part = (type) => parts.find((found) => found.type === type)?.value;
    const day = `${part('year')}-${part('month')}-${part('day')}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`The date on the clock in ${zone} could not be read: ${day}.`);
    return day;
  };
  const readTodayLink = (hash) => {
    const params = new URLSearchParams(hash.slice(TODAY_ROUTE.length));
    const own = {};
    for (const key of ['day', 'who', 'partner', 'topic']) {
      if (params.getAll(key).length > 1) throw linkError('repeated', key);
      own[key] = params.get(key);
      params.delete(key);
    }
    // A chart's display, luck pillar and life grid are the chart page's, not the day's.
    for (const key of ['display', 'luck', 'life']) if (params.has(key)) throw linkError('chart_only', key);
    const chart = readChartLink(`${CHART_ROUTE}${params}`);
    if (chart.time === 'unknown') throw linkError('needs_time', 'day');
    // Without its day, the link opens today, where you are (followAddress).
    if (own.day !== null && (!window.EC_TODAY.DAY_PATH.test(own.day) || !parseWallClock(`${own.day}T12:00`))) {
      throw linkError('invalid', 'day');
    }
    if (own.who !== null && own.who !== 'partner') throw linkError('invalid', 'who');
    if (own.partner !== null && !/^[0-9a-f]{32}$/.test(own.partner)) throw linkError('invalid', 'partner');
    if (own.topic !== null && !window.EC_TODAY.TOPIC_PATH.test(own.topic)) throw linkError('invalid', 'topic');
    return { chart, chartParams: params.toString(), lang: chart.lang, day: own.day, who: own.who ?? 'self', partner: own.partner, topic: own.topic };
  };
  const today = window.EC_TODAY.create({
    view: todayView,
    translate: requiredTranslation,
    escape: esc,
    locale,
    settings: settingsPage,
    format: { parseWallClock, date: formatDate, time: formatTime, line: formatLine, dateIn, coordinates: formatCoordinates },
    account,
    go: (hash, method) => history[method](null, '', `${formAddress()}${hash}`),
    // Today's Chart hands its focus to the chart's own, so the chart's keys act at once.
    onChart: async (params) => {
      history.pushState(null, '', `${formAddress()}${CHART_ROUTE}${params}`);
      await followAddress();
      if (!chartView.classList.contains('hidden')) pageSwitch.querySelector('[data-page="chart"]').focus();
    },
    onSettings: () => openSettings(SETTINGS_ROUTE),
    onCharts: () => openSettings(CHARTS_ROUTE),
    onEdit: (params) => goToChart(params),
    onLanguage: (lang) => {
      currentLanguage = i18n.setLanguage(lang);
      applyLanguage();
      settingsPage.redraw();
    },
    // The day's library button names its chart as the settings the day read say.
    onBar: () => library.sayName(),
    toast: (text, isError) => showToast(text, isError),
  });
  // The first chart (first.js): Edit finds the birth in the form, New chart an empty
  // form, and its offer signs up, after which the address opens the whole chart. Closed
  // without signing up, the dialog leaves the first chart as it was.
  const firstView = document.getElementById('first-view');
  if (!firstView) throw new Error('The first chart is incomplete.');
  const toForm = () => {
    first.hide();
    inputView.classList.remove('hidden');
    document.title = t('page_title');
    addressForm('pushState');
  };
  const first = window.EC_FIRST.create({
    view: firstView,
    translate: requiredTranslation,
    escape: esc,
    onEdit: () => {
      toForm();
      dateInput.focus();
    },
    onNew: () => {
      toForm();
      form.reset();
      clearResolvedLocation();
      setFieldError(dateInput, dateStatus, '');
      setFieldError(timeInput, timeStatus, '');
      dateInput.focus();
    },
    onAccount: () => {
      account.signIn().then(async () => {
        // Signing in set the page to the account's language: the whole chart is asked
        // for in it, and its address says so. Where a topic opens as a sheet over the
        // chart (a narrow screen: the panel's own style says so), the chart signed up
        // for opens whole, its topic one press away on its line, not over its cards.
        const params = new URLSearchParams(location.hash.slice(CHART_ROUTE.length));
        if (location.hash.startsWith(CHART_ROUTE)) {
          const before = params.toString();
          params.set('lang', currentLanguage);
          if (getComputedStyle(chartPanel).position === 'fixed') params.delete('topic');
          if (params.toString() !== before) history.replaceState(null, '', `${formAddress()}${CHART_ROUTE}${params}`);
        }
        await followAddress();
        // The whole chart a visitor signed up for is offered to be kept as theirs, with
        // the gender asked for when the link gave none: an account with a chart of its
        // own is offered nothing.
        await openSaveChart({ own: true });
      }, (err) => {
        if (account.signedIn() || account.isOpen()) throw err;
      });
    },
  });
  const openToday = async () => {
    const chosen = shown;
    let kept;
    try {
      kept = await settingsPage.load(() => shown === chosen);
    } catch (err) {
      console.error(err);
      showToast(err.message, true);
      return;
    }
    // Only from the chart still on screen.
    if (shown !== chosen || chosen === null || chartView.classList.contains('hidden')) return;
    const day = dateIn(kept.place?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
    const params = linkParams(chosen.request, chosen.place);
    params.set('day', day);
    history.pushState(null, '', `${formAddress()}${TODAY_ROUTE}${params}`);
    await followAddress();
    // The chart's Today hands its focus to the day's own, so the day's keys act at once.
    if (today.isShown()) todayView.querySelector('#today-page-switch [data-page="today"]').focus();
  };
  pageSwitch.addEventListener('click', (event) => {
    if (event.target.closest('button[data-page="today"]')) openToday();
  });

  // A drawn chart's birth, as the library tells births apart (library.js).
  const birthOfChart = ({ request, place }) => ({
    date: request.date,
    time: request.time,
    place: {
      name: place.display,
      city: place.city,
      timezone: request.location.timezone,
      latitude: request.location.latitude,
      longitude: request.location.longitude,
    },
    fold: request.location.fold ?? null,
    gender: request.gender ?? null,
    zi: request.conventions?.zi_convention ?? ZI_CONVENTIONS[0],
  });
  // The birth on screen, or null when no chart is drawn.
  const screenBirth = () => (shown === null ? null : birthOfChart(shown));

  // Save the chart on screen: kept in the library (settings.js), with a name if one is
  // given, and as your own chart when so chosen. The day needs the luck pillars, and so
  // a gender: a chart without one is given it here, and the chart on screen takes it.
  const saveChartDialog = document.getElementById('save-chart-dialog');
  const saveChartForm = document.getElementById('save-chart-form');
  const saveChartChart = document.getElementById('save-chart-chart');
  const saveChartName = document.getElementById('save-chart-name');
  const saveChartStatus = document.getElementById('save-chart-status');
  const saveChartClose = document.getElementById('save-chart-close');
  const saveChartGender = document.getElementById('save-chart-gender');
  const saveChartGenderStatus = document.getElementById('save-chart-gender-status');
  const saveChartMine = document.getElementById('save-chart-mine');
  const saveChartMineNote = document.getElementById('save-chart-mine-note');
  if (!saveChartDialog || !saveChartForm || !saveChartChart || !saveChartName || !saveChartStatus || !saveChartClose
    || !saveChartGender || !saveChartGenderStatus || !saveChartMine || !saveChartMineNote) {
    throw new Error('Saving a chart is incomplete.');
  }
  const savedGender = () => saveChartGender.querySelector('input[name="save-chart-gender"]:checked')?.value ?? null;
  saveChartGender.addEventListener('change', () => {
    saveChartGenderStatus.textContent = '';
  });
  // What My own chart does is said once it is chosen.
  const sayMine = () => saveChartMineNote.classList.toggle('hidden', !saveChartMine.checked);
  saveChartMine.addEventListener('change', sayMine);
  // The chart the dialog saves, taken when it opened, and the basis of the settings it
  // read then: a save is made from them.
  let chartToSave = null;
  let chartBasis = null;
  // Each opening of the dialog, and the opening whose save is on its way: a second press
  // saves nothing more, and a save outlived by its opening (closed, or the dialog opened
  // again, for another account say) is said, and changes nothing of the dialog shown.
  let chartOpening = null;
  let chartSaving = null;
  // A name is one line of printable text, up to 80 characters, or none.
  const nameProblem = (name) => (name.length > 80 || /\p{Cc}/u.test(name) ? requiredTranslation('save_chart_name_error') : null);
  // `own`: offered as the visitor's own chart, once signed up from its first chart: then
  // only to an account without a chart of its own, for a chart not saved yet, and with
  // "My own chart" chosen; otherwise nothing is said.
  const openSaveChart = async ({ own = false } = {}) => {
    if (shown === null || chartView.classList.contains('hidden') || saveChartDialog.open) return;
    const chosen = shown;
    let current;
    try {
      current = await settingsPage.load(() => shown === chosen);
    } catch (err) {
      console.error(err);
      showToast(err.message, true);
      return;
    }
    // Only for the chart still on screen, and once.
    if (shown !== chosen || chartView.classList.contains('hidden') || saveChartDialog.open) return;
    const saved = window.EC_LIBRARY.savedOf(current, screenBirth());
    if (own && (saved !== null || current.my_chart !== null)) return;
    if (saved !== null) {
      showToast(requiredTranslation('save_chart_saved_already', { name: settingsPage.chartName(saved) }), false);
      library.sayName();
      return;
    }
    if (current.chart_limit !== null && current.charts.length >= current.chart_limit) {
      if (!own) showToast(requiredTranslation('library_full', { limit: current.chart_limit }), true);
      return;
    }
    chartToSave = chosen;
    chartBasis = settingsPage.basis();
    saveChartChart.textContent = chosen.heading;
    saveChartName.value = '';
    saveChartStatus.textContent = '';
    // A chart without a gender is given one here; none is chosen for the reader.
    saveChartGender.classList.toggle('hidden', Boolean(chosen.request.gender));
    saveChartGender.querySelectorAll('input').forEach((radio) => { radio.checked = false; });
    saveChartGenderStatus.textContent = '';
    // Your own chart: each visit then opens its day; another marked as yours gives way.
    const mine = current.my_chart === null ? null : window.EC_LIBRARY.chartWith(current, current.my_chart);
    saveChartMine.checked = own;
    saveChartMineNote.textContent = mine === null
      ? requiredTranslation('save_chart_mine_note')
      : requiredTranslation('save_chart_mine_instead', { name: settingsPage.chartName(mine) });
    sayMine();
    chartOpening = {};
    saveChartDialog.showModal();
    saveChartName.focus();
  };
  saveChartClose.addEventListener('click', () => saveChartDialog.close());
  saveChartDialog.addEventListener('close', () => {
    chartToSave = null;
    chartBasis = null;
    chartOpening = null;
  });
  saveChartForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const opening = chartOpening;
    if (chartToSave === null || opening === null || chartSaving === opening) return;
    const name = saveChartName.value.trim();
    const problemWithName = nameProblem(name);
    if (problemWithName !== null) {
      saveChartStatus.textContent = problemWithName;
      saveChartName.focus();
      return;
    }
    // The chart the dialog named when it opened, whatever is on screen now, with the
    // gender given here when it had none.
    const saving = chartToSave;
    const given = saving.request.gender ? null : savedGender();
    if (!saving.request.gender && given === null) {
      saveChartGenderStatus.textContent = requiredTranslation('save_chart_choose_gender');
      saveChartGender.querySelector('input').focus();
      return;
    }
    const birth = { ...birthOfChart(saving), ...(given === null ? {} : { gender: given }), ...(name ? { name } : {}) };
    const mine = saveChartMine.checked;
    // A birth is saved once, and a gender makes another chart: one saved already is
    // said here, in the page's language, and the API is not asked.
    const kept = settingsPage.current();
    const already = kept === null ? null : window.EC_LIBRARY.savedOf(kept, birth);
    if (already !== null) {
      saveChartStatus.textContent = requiredTranslation('save_chart_saved_already', { name: settingsPage.chartName(already) });
      return;
    }
    let problem;
    chartSaving = opening;
    try {
      problem = await settingsPage.saveChart(birth, { mine }, chartBasis);
    } catch (err) {
      console.error(err);
      problem = err.message;
    } finally {
      if (chartSaving === opening) chartSaving = null;
    }
    const said = requiredTranslation(mine ? 'save_chart_saved_mine' : 'save_chart_saved');
    if (opening !== chartOpening) {
      showToast(problem ?? said, problem !== null);
      return;
    }
    if (problem === null) {
      saveChartDialog.close();
      showToast(said, false);
      // Given its gender here, the chart on screen is the one saved: its link takes the
      // gender, as the day's question gives it, and the chart is drawn with its luck.
      if (given !== null && shown === saving && !chartView.classList.contains('hidden') && location.hash.startsWith(CHART_ROUTE)) {
        const params = new URLSearchParams(location.hash.slice(CHART_ROUTE.length));
        params.set('gender', given);
        history.replaceState(null, '', `${formAddress()}${CHART_ROUTE}${params}`);
        followAddress();
      }
    } else {
      // Refused, the settings may have been read again: the next save is made from them.
      saveChartStatus.textContent = problem;
      chartBasis = settingsPage.basis();
    }
  });

  // The library, from the chart's heading and the day's (library.js). A chart chosen from
  // the day's opens its day, on the date shown; from the chart's, its chart.
  const libraryBtn = document.getElementById('library-btn');
  const todayLibraryBtn = document.getElementById('today-library-btn');
  const libraryDialog = document.getElementById('library-dialog');
  if (!libraryBtn || !todayLibraryBtn || !libraryDialog) throw new Error('The library is incomplete.');
  const library = window.EC_LIBRARY.create({
    dialog: libraryDialog,
    pages: [
      { page: 'chart', button: libraryBtn, screenBirth, canSave: true },
      { page: 'today', button: todayLibraryBtn, screenBirth: () => today.screenBirth(), canSave: false },
    ],
    translate: requiredTranslation,
    escape: esc,
    format: { parseWallClock, date: formatDate, time: formatTime, line: formatLine },
    settings: settingsPage,
    language: () => currentLanguage,
    onOpen: (params, page) => {
      if (page !== 'today') {
        goToChart(params);
        return;
      }
      const shownDay = today.state();
      if (shownDay === null) throw new Error('The day is not shown.');
      const next = new URLSearchParams(params);
      next.set('day', shownDay.day);
      history.pushState(null, '', `${formAddress()}${TODAY_ROUTE}${next}`);
      followAddress();
    },
    onSave: () => openSaveChart(),
    onManage: () => openSettings(CHARTS_ROUTE),
  });

  // A birth added or corrected from Settings: #save?as=new (anyone's), #save?as=mine,
  // #save?as=partner&with=<a saved chart's id>, or #save?as=correct&chart=<id>. The form says what it saves and
  // asks for a name; Save keeps the birth, and Cancel goes back to Settings.
  const SAVE_ROUTE = '#save?';
  const saveNote = document.getElementById('save-note');
  const saveNoteText = document.getElementById('save-note-text');
  const saveCancel = document.getElementById('save-cancel');
  const saveNameGroup = document.getElementById('save-name-group');
  const saveNameInput = document.getElementById('save-name');
  const saveNameStatus = document.getElementById('save-name-status');
  const genderLegend = form.querySelector('.gender-group legend');
  // "Not given": a chart's choice, never a saved birth's.
  const noGender = form.querySelector('input[name="gender"][value=""]');
  const noGenderOption = noGender?.closest('.gender-option');
  if (!saveNote || !saveNoteText || !saveCancel || !saveNameGroup || !saveNameInput || !saveNameStatus || !genderLegend
    || !noGenderOption) {
    throw new Error('Saving a birth is incomplete.');
  }
  const readSaveLink = (hash) => {
    const params = new URLSearchParams(hash.slice(SAVE_ROUTE.length));
    const as = params.get('as');
    // A correction begun from the chart's Edit goes back to the chart (back=chart).
    const wanted = { new: ['as'], mine: ['as'], partner: ['as', 'with'], correct: ['as', 'chart', 'back'] }[as];
    if (!wanted) throw linkError(as === null ? 'missing' : 'invalid', 'as');
    for (const key of new Set(params.keys())) {
      if (!wanted.includes(key)) throw linkError('unknown', key);
      if (params.getAll(key).length > 1) throw linkError('repeated', key);
    }
    const id = (key) => {
      const value = params.get(key);
      if (value === null) throw linkError('missing', key);
      if (!/^[0-9a-f]{32}$/.test(value)) throw linkError('invalid', key);
      return value;
    };
    const back = params.get('back');
    if (back !== null && back !== 'chart') throw linkError('invalid', 'back');
    return { as, with: as === 'partner' ? id('with') : null, chart: as === 'correct' ? id('chart') : null, back };
  };
  // What the form saves, with the basis of the settings it read; null when it draws.
  let saving = null;
  const askToSave = (mode, kept) => {
    const chartNamed = (id) => {
      const chart = window.EC_LIBRARY.chartWith(kept, id);
      if (chart === null) throw new Error(requiredTranslation('save_chart_gone'));
      return chart;
    };
    const correcting = mode.as === 'correct' ? chartNamed(mode.chart) : null;
    const text = mode.as === 'new'
      ? requiredTranslation('save_note_new')
      : mode.as === 'mine'
      ? requiredTranslation('save_note_mine')
      : mode.as === 'partner'
        ? requiredTranslation('save_note_partner', { name: settingsPage.chartName(chartNamed(mode.with)) })
        : requiredTranslation('save_note_correct', { name: settingsPage.chartName(correcting) });
    form.reset();
    offerTimeUnknown(false);
    clearResolvedLocation();
    setFieldError(dateInput, dateStatus, '');
    setFieldError(timeInput, timeStatus, '');
    saving = { ...mode, basis: settingsPage.basis(), fold: correcting?.fold ?? null, zi: correcting?.zi ?? ZI_CONVENTIONS[0] };
    saveNoteText.textContent = text;
    saveNote.classList.remove('hidden');
    saveNameGroup.classList.remove('hidden');
    saveNameInput.value = correcting?.name ?? '';
    saveNameStatus.textContent = '';
    // A saved birth needs a gender: the day needs its luck pillars. "Not given" is no
    // choice here, and none is made for the reader.
    genderLegend.dataset.i18n = 'save_gender';
    genderLegend.textContent = t('save_gender');
    noGenderOption.hidden = true;
    noGender.checked = false;
    createChartBtn.setAttribute('data-i18n', 'save_create');
    createChartBtn.textContent = t('save_create');
    if (correcting !== null) {
      dateInput.value = correcting.date;
      timeInput.value = correcting.time;
      setFormGender(correcting.gender);
      pickPlace({ ...correcting.place, display: correcting.place.name });
    }
    document.title = requiredTranslation('charts_page_title');
    (correcting === null ? saveNameInput : dateInput).focus();
  };
  const stopSaving = () => {
    saving = null;
    offerTimeUnknown(comparingWith === null);
    saveNote.classList.add('hidden');
    saveNameGroup.classList.add('hidden');
    saveNameInput.value = '';
    saveNameStatus.textContent = '';
    if (genderLegend.dataset.i18n !== 'label_gender') {
      genderLegend.dataset.i18n = 'label_gender';
      genderLegend.textContent = t('label_gender');
    }
    // A chart may go without a gender again, and does when none was chosen.
    noGenderOption.hidden = false;
    if (formGender() === null) noGender.checked = true;
  };
  const backToCharts = (method) => {
    stopSaving();
    history[method](null, '', `${formAddress()}${CHARTS_ROUTE}`);
    followAddress();
  };
  // Done or cancelled, the form goes back where it came from: the corrected chart when the
  // chart's Edit began the correction, the saved charts' page otherwise.
  const leaveSaving = (mode, method) => {
    if (mode.back !== 'chart') {
      backToCharts(method);
      return;
    }
    const chart = window.EC_LIBRARY.chartWith(settingsPage.current(), mode.chart);
    if (chart === null) throw new Error(requiredTranslation('save_chart_gone'));
    stopSaving();
    history[method](null, '', `${formAddress()}${CHART_ROUTE}${window.EC_LIBRARY.chartParams(chart, currentLanguage)}`);
    followAddress();
  };
  saveCancel.addEventListener('click', () => leaveSaving(saving, 'replaceState'));
  // The form's birth, kept as the mode says: null once kept, or why not.
  const saveBirth = async (mode, request, place) => {
    const name = saveNameInput.value.trim();
    const problemWithName = nameProblem(name);
    if (problemWithName !== null) {
      saveNameStatus.textContent = problemWithName;
      saveNameInput.focus();
      return problemWithName;
    }
    if (!request.gender) return requiredTranslation('save_chart_needs_gender');
    const kept = settingsPage.current();
    if (mode.as !== 'correct' && kept !== null && kept.chart_limit !== null && kept.charts.length >= kept.chart_limit) {
      return requiredTranslation('library_full', { limit: kept.chart_limit });
    }
    // A pass chosen on the form, of a time the place's clocks repeated, is the birth's. A
    // corrected birth keeps its Zi-hour convention, and otherwise its pass while its day,
    // time and zone stay as they were.
    const chosen = request.location.fold ?? null;
    const sameMoment = chosen === null && mode.as === 'correct' && mode.fold !== null;
    const birth = {
      ...(name ? { name } : {}),
      date: request.date,
      time: request.time,
      place: {
        name: place.display,
        city: place.city,
        timezone: request.location.timezone,
        latitude: request.location.latitude,
        longitude: request.location.longitude,
      },
      fold: chosen,
      gender: request.gender,
      zi: mode.zi,
    };
    if (sameMoment) {
      // The same moment, to the second, in the same zone.
      const before = window.EC_LIBRARY.chartWith(settingsPage.current(), mode.chart);
      if (before !== null && before.date === birth.date && sameClock(before.time, birth.time)
        && before.place.timezone === birth.place.timezone) birth.fold = mode.fold;
    }
    // A birth is saved once: one saved already, as another chart, is said here, in the
    // page's language, and the API is not asked.
    const already = kept === null ? null : window.EC_LIBRARY.savedOf(kept, birth);
    if (already !== null && already.id !== mode.chart) {
      return requiredTranslation('save_chart_saved_already', { name: settingsPage.chartName(already) });
    }
    if (mode.as === 'correct') return settingsPage.correctChart(mode.chart, birth, mode.basis);
    return settingsPage.saveChart(birth, { mine: mode.as === 'mine', coupleWith: mode.with }, mode.basis);
  };

  // Signed in, the bare address opens your chart's day, today where you are: what each
  // visit is for. With none marked, the start page begins with the saved charts. The
  // address is replaced, so Back does not come here again. Each landing is numbered: a
  // later one, for another account taken meanwhile, supersedes it.
  let landing = 0;
  let landingNow = false;
  const openMyChart = async () => {
    const arrival = arrivals;
    const asked = ++landing;
    landingNow = true;
    const still = () => asked === landing && arrival === arrivals && location.hash === '' && saving === null && comparingWith === null && !pending;
    let kept;
    try {
      kept = await settingsPage.load(still);
    } catch (err) {
      if (!still()) return;
      console.error(err);
      setFormError(err.message || t('settings_load_error'));
      return;
    } finally {
      if (asked === landing) landingNow = false;
    }
    if (!still()) return;
    hideStart();
    if (kept.my_chart === null) {
      drawStart(kept);
      return;
    }
    const mine = window.EC_LIBRARY.chartWith(kept, kept.my_chart);
    if (mine.pillars === null) {
      setFormError(requiredTranslation('my_chart_problem', { problem: window.EC_LIBRARY.problemOf(mine, requiredTranslation) }));
      drawStart(kept);
      return;
    }
    history.replaceState(null, '', `${formAddress()}${TODAY_ROUTE}${window.EC_LIBRARY.chartParams(mine, currentLanguage)}`);
    followAddress();
  };

  const sameChart = (link) => {
    if (shown === null) return false;
    const { request, place } = shown;
    return place.display === link.place.display && place.city === link.place.city
      && request.date === link.date && request.time === link.time && request.lang === link.lang
      && request.location.latitude === link.place.latitude && request.location.longitude === link.place.longitude
      && request.location.timezone === link.place.timezone
      && (request.conventions?.zi_convention ?? ZI_CONVENTIONS[0]) === link.zi
      && (request.location.fold ?? null) === link.fold
      && (request.gender ?? null) === link.gender;
  };

  // Opens the topic a link names, as a reader would, and checks that it is the one open.
  const openTopic = (topic) => {
    const need = (element) => {
      if (!element) throw linkError('invalid', 'topic');
      return element;
    };
    const [first, ...rest] = topic.split('/');
    if (first === 'relationships') {
      relationshipsTopic.click();
      if (rest.length) {
        need([...relationshipsSection.querySelectorAll('.relationship-chip')]
          .find((chip) => chip.dataset.relationship === rest[0])).click();
      }
    } else if (first === 'pillar') {
      need(chartView.querySelector(`.pillar-identity[data-pillar="${rest[0]}"]`)).click();
    } else if (first === 'luck') {
      if (!luck.select(rest.join('/'))) throw linkError('invalid', 'topic');
    } else {
      need(chartView.querySelector(`#day-master-context button[data-context="${first}"]`)).click();
      // roles/<role>, roles/stem/<pillar>, or roles/<role>/stem/<pillar>
      const role = rest[0] === 'stem' ? '' : rest.shift();
      if (role) need(contextDetail.querySelector(`button[data-role="${role}"]`)).click();
      if (rest[0] === 'stem') {
        need(contextDetail.querySelector(`button[data-root-pillar="${rest[1]}"][data-from-role="${role}"]`)).click();
      }
    }
    if (currentTopic() !== topic) throw linkError('invalid', 'topic');
  };

  // Shows what the address names, the form or a chart with its topic and display,
  // without adding to the history. The birth goes into the form, for Edit. An address
  // that names no chart gives way to the form's, with the reason.
  let arrivals = 0;
  const followAddress = async () => {
    const arrival = ++arrivals;
    dropErrorToast();
    syncFormClose();
    // Until the address is followed, opening its topic is not a reader's step.
    addressed = null;
    // An earlier arrival or a creation still under way is superseded, and so is its wait.
    chartView.removeAttribute('aria-busy');
    setPending(false);
    setFormError('');
    compare.hide();
    settingsPage.hide();
    adminPage.hide();
    today.hide();
    first.hide();
    if (location.hash === '#plan') {
      // Checkout's return: the account opens at Plan (or asks for a sign-in first) over
      // what the bare address shows on arrival, the start page or, signed in, your
      // chart's day; and the address becomes the bare one, as a start link's does, so a
      // reload, Back or Close lands on that page and not in Plan again.
      askForChart();
      leaveChart();
      addressForm('replaceState');
      if (!embedded && account.signedIn()) openMyChart();
      else offerStart();
      account.openPlan();
      return;
    }
    if (location.hash.startsWith(SAVE_ROUTE)) {
      // A birth added or corrected from Settings: the settings are the account's, so a
      // session that ended asks for a sign-in first.
      askForChart();
      leaveChart();
      let mode;
      try {
        mode = readSaveLink(location.hash);
      } catch (err) {
        console.error(err);
        setFormError(err.message);
        addressForm('replaceState');
        return;
      }
      inputView.classList.add('hidden');
      let kept;
      try {
        const holds = await account.stillSignedIn(() => arrival === arrivals);
        if (arrival !== arrivals) return;
        if (!holds) await account.signIn();
        kept = await settingsPage.load(() => arrival === arrivals);
        if (arrival !== arrivals) return;
        inputView.classList.remove('hidden');
        askToSave(mode, kept);
      } catch (err) {
        if (arrival !== arrivals) return;
        console.error(err);
        stopSaving();
        inputView.classList.remove('hidden');
        setFormError(err.message);
        addressForm('replaceState');
      }
      return;
    }
    if (location.hash.startsWith(TODAY_ROUTE)) {
      let next;
      try {
        next = readTodayLink(location.hash);
      } catch (err) {
        console.error(err);
        askForChart();
        leaveChart();
        const birth = new URLSearchParams(location.hash.slice(TODAY_ROUTE.length));
        for (const key of ['day', 'who', 'partner', 'topic']) birth.delete(key);
        keepLinkBirth(birth);
        setFormError(err.message);
        addressForm('replaceState');
        return;
      }
      if (next.lang !== currentLanguage) {
        currentLanguage = i18n.setLanguage(next.lang);
        applyLanguage();
      }
      // The day is the account's too: a session that ended asks for a sign-in first.
      askForChart();
      leaveChart();
      inputView.classList.add('hidden');
      try {
        const holds = await account.stillSignedIn(() => arrival === arrivals);
        if (arrival !== arrivals) return;
        if (!holds) await account.signIn();
      } catch (err) {
        if (arrival !== arrivals) return;
        console.error(err);
        inputView.classList.remove('hidden');
        setFormError(err.message);
        addressForm('replaceState');
        return;
      }
      if (arrival !== arrivals) return;
      if (currentLanguage !== next.lang) {
        // Signing in here, or another tab's account taken by the check, set the page to
        // the account's language: the day is shown in it, and its address says so.
        next = { ...next, lang: currentLanguage };
        history.replaceState(null, '', `${formAddress()}${window.EC_TODAY.address(next)}`);
      }
      if (next.day === null) {
        // A day's link without its day opens today where you are, as Chart · Day does,
        // and its address names the day.
        let kept;
        try {
          kept = await settingsPage.load(() => arrival === arrivals);
        } catch (err) {
          if (arrival !== arrivals) return;
          console.error(err);
          inputView.classList.remove('hidden');
          setFormError(err.message);
          addressForm('replaceState');
          return;
        }
        if (arrival !== arrivals) return;
        next = { ...next, day: dateIn(kept.place?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone) };
        history.replaceState(null, '', `${formAddress()}${window.EC_TODAY.address(next)}`);
      }
      today.show(next);
      return;
    }
    if (location.hash === ADMIN_ROUTE) {
      // The Admin page is an account's too: a session that ended since the page was
      // served asks for a sign-in first. The server decides who may see it.
      askForChart();
      leaveChart();
      inputView.classList.add('hidden');
      document.title = requiredTranslation('admin_page_title');
      try {
        const holds = await account.stillSignedIn(() => arrival === arrivals);
        if (arrival !== arrivals) return;
        if (!holds) await account.signIn();
      } catch (err) {
        if (arrival !== arrivals) return;
        console.error(err);
        inputView.classList.remove('hidden');
        setFormError(err.message);
        addressForm('replaceState');
        return;
      }
      if (arrival !== arrivals) return;
      await adminPage.show();
      return;
    }
    if (Object.hasOwn(PARTS, location.hash)) {
      // Settings and the saved charts are the account's: a session that ended since the
      // page was served asks for a sign-in first.
      const part = PARTS[location.hash];
      askForChart();
      leaveChart();
      inputView.classList.add('hidden');
      document.title = requiredTranslation(part === 'charts' ? 'charts_page_title' : 'settings_page_title');
      try {
        const holds = await account.stillSignedIn(() => arrival === arrivals);
        if (arrival !== arrivals) return;
        if (!holds) await account.signIn();
      } catch (err) {
        if (arrival !== arrivals) return;
        console.error(err);
        inputView.classList.remove('hidden');
        setFormError(err.message);
        addressForm('replaceState');
        return;
      }
      if (arrival !== arrivals) return;
      await settingsPage.show('', part);
      return;
    }
    if (location.hash.startsWith(COMPARE_ROUTE)) {
      let pair;
      try {
        pair = readCompareLink(location.hash);
      } catch (err) {
        console.error(err);
        askForChart();
        leaveChart();
        setFormError(err.message);
        addressForm('replaceState');
        return;
      }
      if (pair.a.link.lang !== currentLanguage) {
        currentLanguage = i18n.setLanguage(pair.a.link.lang);
        applyLanguage();
      }
      leaveChart();
      if (pair.b === null) {
        // The second chart is a new birth.
        form.reset();
        clearResolvedLocation();
        askForSecond(pair.a.params);
        return;
      }
      askForChart();
      // The frames cannot ask for a sign-in themselves, so the page makes sure of the
      // session first, with the server: one that ended since the page was served asks
      // here, before the frames ask for their charts. Signing in here, or another tab's
      // account taken by the check, sets the page to the account's language.
      const languageBefore = currentLanguage;
      let signedInHere = false;
      try {
        const holds = await account.stillSignedIn(() => arrival === arrivals);
        if (arrival !== arrivals) return;
        if (!holds) {
          await account.signIn();
          signedInHere = true;
        }
      } catch (err) {
        if (arrival !== arrivals) return;
        console.error(err);
        setFormError(err.message);
        addressForm('replaceState');
        return;
      }
      if (arrival !== arrivals) return;
      if (signedInHere || currentLanguage !== languageBefore) {
        // The account's language, set by signing in or by the account taken, is both
        // charts'.
        const inLanguage = (params) => {
          const next = new URLSearchParams(params);
          next.set('lang', currentLanguage);
          return next.toString();
        };
        pair = { a: { params: inLanguage(pair.a.params) }, b: { params: inLanguage(pair.b.params) } };
        history.replaceState(null, '',
          `${formAddress()}${COMPARE_ROUTE}${new URLSearchParams({ a: pair.a.params, b: pair.b.params })}`);
      }
      inputView.classList.add('hidden');
      compare.show(pair.a.params, pair.b.params, currentLanguage);
      // The sides are named by the saved charts, as the chart's page names its chart.
      settingsPage.load(() => arrival === arrivals, { signIn: false }).then(() => compare.rename(), (err) => console.error(err));
      return;
    }
    if (location.hash.startsWith(START_ROUTE)) {
      // The page takes the link's language, as a chart link's, and the address becomes
      // the bare one: the page is then what the bare address shows on arrival, the start
      // page or, signed in, your chart's day. A link that names no language leaves the
      // page's, and says why.
      askForChart();
      leaveChart();
      let lang;
      try {
        lang = readStartLink(location.hash);
      } catch (err) {
        console.error(err);
        setFormError(err.message);
        addressForm('replaceState');
        return;
      }
      if (lang !== currentLanguage) {
        currentLanguage = i18n.setLanguage(lang);
        applyLanguage();
      }
      addressForm('replaceState');
      if (!embedded && account.signedIn()) openMyChart();
      else offerStart();
      return;
    }
    askForChart();
    let link;
    try {
      link = readChartLink(location.hash);
    } catch (err) {
      console.error(err);
      leaveChart();
      if (location.hash.startsWith(CHART_ROUTE)) keepLinkBirth(new URLSearchParams(location.hash.slice(CHART_ROUTE.length)));
      setFormError(err.message);
      addressForm('replaceState');
      return;
    }
    if (link === null) {
      leaveChart();
      offerStart();
      return;
    }
    if (link.lang !== currentLanguage) {
      currentLanguage = i18n.setLanguage(link.lang);
      applyLanguage();
    }
    dateInput.value = link.date;
    setFormGender(link.gender);
    setTimeUnknown(link.time === 'unknown');
    if (link.time !== 'unknown') timeInput.value = link.time;
    setFieldError(dateInput, dateStatus, '');
    setFieldError(timeInput, timeStatus, '');
    pickPlace(link.place);
    // The form holds the link's birth now, drawn or not, with its own convention and pass:
    // made again from the form (Edit, then Create chart), the chart keeps them.
    formChart = chartRequest(link);
    // Without its time, or without an account, the birth opens as the first chart: what
    // it settles (first.js). Its Edit finds the birth in the form.
    if (link.time === 'unknown' || (!embedded && !account.signedIn())) {
      leaveChart();
      const titleParts = link.time === 'unknown'
        ? [formatDate(parseWallClock(`${link.date}T12:00`)), t('first_time_unknown'), link.place.city]
        : birthParts(link);
      document.title = t('chart_page_title', { chart: titleParts.join(' · ') });
      // Meanwhile the form says it is creating the chart, as for the whole chart.
      setPending(true);
      try {
        await first.show(link, { title: formatLine(titleParts), visitor: !embedded && !account.signedIn() });
        if (arrival === arrivals) inputView.classList.add('hidden');
      } catch (err) {
        if (arrival !== arrivals) return;
        console.error(err);
        first.hide();
        document.title = t('page_title');
        setFormError(err.message || t('first_error'), err.clock, chartRequest(link));
        addressForm('replaceState');
      } finally {
        if (arrival === arrivals) setPending(false);
      }
      return;
    }
    // A chart that cannot be drawn leaves its birth in the form, to be corrected.
    // Meanwhile a chart on screen takes no clicks, and the form says it is creating one.
    const onChart = !chartView.classList.contains('hidden');
    try {
      if (sameChart(link)) {
        closePanel();
        displayMode = link.display;
        applyDisplay(false);
        revealChart();
      } else {
        if (onChart) chartView.setAttribute('aria-busy', 'true');
        else setPending(true);
        displayMode = link.display;
        const drawn = await showChart(chartRequest(link), link.place)
          .finally(() => {
            if (arrival !== arrivals) return;
            chartView.removeAttribute('aria-busy');
            setPending(false);
          });
        if (!drawn) return;
      }
      if (link.luck === null) luck.setShown(false);
      else if (!luck.stand(link.luck)) throw linkError('invalid', 'luck');
      if (luck.has()) luck.setLifeView(link.life);
      if (link.topic !== null) openTopic(link.topic);
      // A decade's page shows the period standing in the chart.
      if (link.luck !== null && link.topic?.startsWith('luck/') && link.topic !== `luck/${link.luck}`) throw linkError('invalid', 'topic');
      addressChart('replaceState');
    } catch (err) {
      console.error(err);
      leaveChart();
      setFormError(err.message || t('chart_create_error'), err.clock, chartRequest(link));
      addressForm('replaceState');
    }
  };
  // Back, Forward or a typed address is the reader's own move to another page: the
  // account's window, open over the page left, closes with it (a sign-in it asked for
  // is then no longer wanted, as the page that wanted it is gone).
  window.addEventListener('popstate', () => {
    if (account.isOpen()) accountDialog.close();
    followAddress();
  });
  // The comparison sets both its charts' language, as the account sets the page's: a
  // chart on its way takes it too, and a frame that shows no chart (its form, saying
  // why) asks for none.
  if (embedded) {
    window.addEventListener('message', (event) => {
      if (event.origin !== location.origin || event.source !== window.parent || event.data?.type !== 'ec-language') return;
      if (!chartLanguage.querySelector(`button[data-chart-lang="${event.data.lang}"]`)) {
        throw new Error(`Unknown language: ${event.data.lang}`);
      }
      takeLanguage(event.data.lang);
    });
  }

  // Compare starts from this chart: the form asks for the other. Cancel goes back to it.
  const compareBtn = document.getElementById('compare-btn');
  const compareCancel = document.getElementById('compare-cancel');
  if (!compareBtn || !compareCancel) throw new Error('Comparison is incomplete.');
  compareBtn.addEventListener('click', () => {
    const a = chartAddress().split(CHART_ROUTE)[1];
    history.pushState(null, '', `${formAddress()}${COMPARE_ROUTE}${new URLSearchParams({ a })}`);
    followAddress();
  });
  compareCancel.addEventListener('click', () => goToChart(comparingWith));

  // ── Copy link: the address names this chart and its open topic. Copy as text: the
  // chart itself, for notes and messages ──
  const copyLinkBtn = document.getElementById('copy-link-btn');
  const copyTextBtn = document.getElementById('copy-text-btn');
  if (!copyLinkBtn || !copyTextBtn) throw new Error('Chart bar is incomplete.');
  // What a bar action did, said briefly over the foot of the page and read out. It is
  // the page's, not the chart view's, so that it shows over a comparison too, which
  // hides the chart view.
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.setAttribute('role', 'status');
  document.body.append(toast);
  let toastTimer = null;
  // The toast enters, or leaves keeping its words until it has left (docs/Natural-Flow.md).
  const fadeToast = (visible, from) => motion.spring(toast, 'toast', {
    from: { progress: from }, to: { progress: visible ? 1 : 0 },
    write: ({ progress }) => {
      toast.style.opacity = String(Math.max(0, Math.min(1, progress)));
      toast.style.transform = `translate(-50%, ${(1 - progress) * 8}px)`;
    },
    complete: () => { if (!visible) { toast.classList.remove('is-shown'); toast.textContent = ''; } },
  });
  const hideToast = () => {
    clearTimeout(toastTimer);
    fadeToast(false, Number(getComputedStyle(toast).opacity));
  };
  // An error said about a page leaves when another page is followed to: it would read as
  // the new page's. A confirmation stays its time, as one said just before a page opens.
  const dropErrorToast = () => {
    if (toast.classList.contains('is-error') && toast.classList.contains('is-shown')) hideToast();
  };
  const showToast = (text, isError) => {
    clearTimeout(toastTimer);
    const initialOpacity = Number(getComputedStyle(toast).opacity);
    toast.textContent = text;
    toast.classList.toggle('is-error', isError);
    toast.classList.add('is-shown');
    fadeToast(true, initialOpacity);
    toastTimer = setTimeout(hideToast, isError ? 6000 : 3000);
  };
  copyLinkBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      showToast(requiredTranslation('link_copied'), false);
    } catch (err) {
      console.error(err);
      showToast(requiredTranslation('link_copy_error'), true);
    }
  });
  copyTextBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(shown.text);
      showToast(requiredTranslation('text_copied'), false);
    } catch (err) {
      console.error(err);
      showToast(requiredTranslation('text_copy_error'), true);
    }
  });
  // Print, as the day's menu has it: the page's own print, whose stylesheet prints the
  // chart and its open topic. The account, at the end of the bar, opens its window, which
  // holds the saved charts and Settings.
  const printBtn = document.getElementById('print-btn');
  const chartAccountBtn = document.getElementById('chart-account');
  if (!printBtn || !chartAccountBtn) throw new Error('Chart bar is incomplete.');
  printBtn.addEventListener('click', () => window.print());
  chartAccountBtn.addEventListener('click', () => account.open());

  // ── The keys, and the commands ──
  // ? lists the keys while the chart has focus: a character key acts only then (WCAG
  // 2.1.4). ⌘K or Ctrl+K opens the commands wherever focus is, while a chart is shown.
  const keysDialog = document.getElementById('keys-dialog');
  const paletteDialog = document.getElementById('command-palette');
  if (!keysDialog || !paletteDialog) throw new Error('Chart dialogs are incomplete.');
  // The luck pillar's keys, listed while the chart has luck pillars.
  const luckKeys = [...keysDialog.querySelectorAll('.key-row-luck')];
  const palette = window.EC_PALETTE.create({ dialog: paletteDialog, escape: esc });
  // Escape in a dialog closes it and nothing else: an open topic stays open. A closing
  // dialog gives focus back to where it was, as the browser does it.
  [keysDialog, paletteDialog].forEach((dialog) => dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') event.stopPropagation();
  }));
  // The keys of the page shown: a chart's, with its luck pillar's where it has them, or
  // the day's.
  const chartKeys = [...keysDialog.querySelectorAll('.key-row-chart')];
  const todayKeys = [...keysDialog.querySelectorAll('.key-row-today')];
  const readKey = keysDialog.querySelector('#key-read');
  const keyNote = keysDialog.querySelector('.key-note');
  if (!readKey || !keyNote || !chartKeys.length || !todayKeys.length) throw new Error('The keys dialog is incomplete.');
  const openKeys = () => {
    const onToday = today.isShown();
    chartKeys.forEach((row) => row.classList.toggle('hidden', onToday));
    readKey.classList.toggle('hidden', onToday || !hasReadings(currentLanguage));
    luckKeys.forEach((row) => row.classList.toggle('hidden', onToday || !luck.has()));
    todayKeys.forEach((row) => row.classList.toggle('hidden', !onToday));
    const note = onToday ? 'key_note_today' : 'key_note';
    keyNote.setAttribute('data-i18n', note);
    keyNote.textContent = requiredTranslation(note);
    keysDialog.showModal();
  };
  keysDialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-close-dialog]')) keysDialog.close();
  });

  // A topic from the palette opens as a link's does, in one step of the history.
  const goToTopic = (path) => {
    if (currentTopic() === path) return;
    const before = addressed;
    addressed = null;
    try {
      closePanel();
      openTopic(path);
    } finally {
      addressed = before;
    }
    followView();
  };
  // A reading's link opens its topic, and then its line: on the page's own section, the
  // last one shown (a chosen relationship's page shows below the list). The panel follows
  // its sections a moment later (syncPanel, from its observer), and the line is measured as
  // it opens, so a closed panel opens first, as it was about to (R reads a card from it).
  const goToReading = (path, part) => {
    goToTopic(path);
    if (!part) return;
    if (panelObserver.takeRecords().length > 0) syncPanel();
    const section = [...chartPanel.querySelectorAll(':scope > .chart-panel-body > section:not(.hidden)')].at(-1);
    if (!section || !canonReadings.arrive(section, part, true)) throw linkError('invalid', 'topic');
  };
  const ROLES = ['friend', 'rob_wealth', 'eating_god', 'hurting_officer', 'indirect_wealth', 'direct_wealth',
    'seven_killings', 'direct_officer', 'indirect_resource', 'direct_resource'];
  // What the chart offers now, named as its controls name it.
  const chartCommands = () => {
    const commands = [];
    const add = (group, label, run, icon = 'chevron-right') => commands.push({ group, label: label.replace(/\s+/g, ' ').trim(), run, icon });
    const topics = requiredTranslation('palette_topics');
    chartView.querySelectorAll('#day-master-context button[data-context]').forEach((button) => {
      add(topics, button.textContent, () => goToTopic(button.dataset.context), window.EC_CONTROLS.icon(button));
    });
    add(topics, relationshipsTopic.textContent, () => goToTopic('relationships'), 'waypoints');
    // A relationship by its name, as the list names it: in English a chip also reads the
    // canon's first sentence for it.
    relationshipsSection.querySelectorAll('.relationship-chip').forEach((chip) => {
      const id = chip.dataset.relationship;
      add(requiredTranslation('relationships'), relationships.labelOf(id), () => goToTopic(`relationships/${id}`));
    });
    ROLES.forEach((role) => {
      add(requiredTranslation('roles_title'), requiredTranslation('ten_god_' + role), () => goToTopic(`roles/${role}`));
    });
    chartView.querySelectorAll('.pillar-identity').forEach((button) => {
      add(requiredTranslation('palette_pillars'),
        `${requiredTranslation('pillar_' + button.dataset.pillar)} · ${button.textContent}`,
        () => goToTopic(`pillar/${button.dataset.pillar}`), 'chevron-down');
    });
    // A chart with luck pillars: the period before them and each decade, as the ribbon
    // names them.
    luck.choices().forEach(({ label, topic }) => {
      add(requiredTranslation('luck_ribbon_label'), label, () => goToTopic(topic), 'calendar-range');
    });
    displaySwitch.querySelectorAll('button[data-display]').forEach((button) => {
      add(requiredTranslation('display_label'), button.textContent, () => button.click(), window.EC_CONTROLS.icon(button));
    });
    if (luck.has()) {
      chartView.querySelectorAll('#luck-switch button[aria-pressed="false"]').forEach((button) => {
        add(requiredTranslation('luck_switch_label'), button.textContent, () => button.click(), window.EC_CONTROLS.icon(button));
      });
    }
    // Embedded, the comparison's page holds the language and the chart's other actions.
    if (!embedded) {
      chartLanguage.querySelectorAll('button[data-chart-lang][aria-pressed="false"]').forEach((button) => {
        add(requiredTranslation('language_label'), button.textContent, () => button.click(), null);
      });
    }
    const chart = requiredTranslation('palette_chart');
    (embedded ? [copyTextBtn] : [copyLinkBtn, copyTextBtn, backBtn, newChartBtn, compareBtn])
      .forEach((button) => add(chart, button.textContent, () => button.click(), window.EC_CONTROLS.icon(button)));
    if (!embedded) add(chart, requiredTranslation('library_title'), () => library.open(), 'library');
    // The page's own print, whose stylesheet prints the chart and its open topic.
    add(chart, requiredTranslation('print'), () => window.print(), 'printer');
    if (currentTopic() !== null) add(chart, requiredTranslation('panel_close'), closePanelAndReturnFocus, 'x');
    add(chart, requiredTranslation('keys_title'), openKeys, 'keyboard');
    if (!embedded) add(chart, requiredTranslation('settings_open'), openSettings, 'settings');
    if (!embedded) add(chart, requiredTranslation(account.signedIn() ? 'account_title' : 'account_sign_in'), account.open);
    return commands;
  };

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || chartView.classList.contains('hidden') || keysDialog.open || paletteDialog.open
      || account.isOpen() || libraryDialog.open || saveChartDialog.open) return;
    if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
      event.preventDefault();
      palette.open(chartCommands());
      return;
    }
    const focus = document.activeElement;
    const onChart = chartView.contains(focus) && !focus.closest('input, textarea, select, [contenteditable="true"]');
    if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey && onChart) {
      event.preventDefault();
      openKeys();
      return;
    }
    // The luck pillar's keys: L shows and hides it, N goes to now, [ and ] step a phase,
    // { and } a decade. Brackets are typed with Alt or AltGr on many keyboards.
    if (!luck.has() || !onChart || event.metaKey || (event.ctrlKey && !event.altKey)) return;
    const plain = !event.ctrlKey && !event.altKey;
    const steps = { '[': () => luck.step(-1), ']': () => luck.step(1), '{': () => luck.stepDecade(-1), '}': () => luck.stepDecade(1) };
    if (plain && !event.repeat && event.key.toLowerCase() === 'l') luck.toggle();
    else if (plain && !event.repeat && event.key.toLowerCase() === 'n') luck.toToday();
    else if (Object.hasOwn(steps, event.key)) steps[event.key]();
    else return;
    event.preventDefault();
    followView();
  });

  // Today's keys, while its page has focus and no field does, and its commands.
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || !today.isShown() || keysDialog.open || paletteDialog.open || account.isOpen()
      || libraryDialog.open || saveChartDialog.open) return;
    if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
      event.preventDefault();
      palette.open(today.commands().map((command) => ({ group: requiredTranslation('page_today'), ...command })));
      return;
    }
    const focus = document.activeElement;
    if (!todayView.contains(focus) || focus.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      openKeys();
      return;
    }
    if (today.keydown(event)) event.preventDefault();
  });

  applyLanguage();
  if (location.hash) followAddress();
  else if (!embedded && account.signedIn()) openMyChart();
});


// `plainNames` are the pillars' plain names in the page language; the chart's own
// labels are their poetic names.
function renderChart(data, plainNames, enter = false) {
  const container = document.getElementById('pillars');
  container.innerHTML = '';

  const pillarKeys = ['hour', 'day', 'month', 'year'];
  const expandHint = `<svg class='branch-expand-hint' aria-hidden='true' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><polyline points='6 9 12 15 18 9'></polyline></svg>`;

  data.pillars.forEach((p, i) => {
    const pillar = document.createElement('div');
    pillar.className = 'pillar';
    pillar.dataset.pillar = pillarKeys[i];

    // Each card is named by its pillar and its facing side (see labelCard). A branch is
    // a button: it opens its hidden stems.
    const key = pillarKeys[i];
    pillar.innerHTML = `
      <div class='pillar-header'>
        <div class='pillar-label'>
          <span class='pillar-plain' id='pillar-name-${key}'>${esc(plainNames[pillarKeys[i]])}</span>
          <span class='pillar-poetic'>${esc(p.label)}</span>
        </div>
        <button type='button' class='pillar-identity' data-pillar='${pillarKeys[i]}'
          aria-expanded='false' aria-controls='pillar-detail'>
          <span class='pillar-chars' lang='zh-Hant'>${esc(p.stem.char + p.branch.char)}</span>
          ${window.EC_I18N.pinyin(p.stem.pinyin) ? `<span class='pillar-pinyin'>${esc(`${p.stem.pinyin} ${p.branch.pinyin}`)}</span>` : ''}
        </button>
        <p class='pillar-mark'></p>
      </div>
      <div class='pillar-cards'>
        <div class='card ${p.stem.element} stem' data-pillar='${pillarKeys[i]}' data-char='${esc(p.stem.char)}'
          role='group' tabindex='-1' aria-keyshortcuts='T' aria-labelledby='pillar-name-${key} card-${key}-stem-front'>
          <div class='card-inner'>
            <div class='card-face card-front' id='card-${key}-stem-front'>
              <div class='glyph' lang='zh-Hant'>${esc(p.stem.char)}</div>
              <div class='gua'>${renderLines(p.stem.lines)}</div>
              <div class='element-name'>${esc(p.stem.label)}</div>
            </div>
            <div class='card-face card-back' id='card-${key}-stem-back'>
              <div class='ten-god-name'></div>
            </div>
          </div>
        </div>
        <div class='card ${p.branch.element} branch' data-pillar='${pillarKeys[i]}' data-char='${esc(p.branch.char)}'
          role='button' tabindex='-1' aria-expanded='false' aria-controls='hidden-stems-${key}' aria-keyshortcuts='Enter Space T'
          aria-labelledby='pillar-name-${key} card-${key}-branch-front'>
          <div class='card-inner'>
            <div class='card-face card-front' id='card-${key}-branch-front'>
              <div class='glyph' lang='zh-Hant'>${esc(p.branch.char)}</div>
              <div class='gua'>${renderLines(p.branch.lines)}</div>
              <div class='animal-name'>${esc(p.branch.animal_fi)}</div>
              <div class='animal-element'>${esc(p.branch.element_label)}</div>
              ${expandHint}
            </div>
            <div class='card-face card-back' id='card-${key}-branch-back'>
              <div class='ten-god-list'></div>
              ${expandHint}
            </div>
          </div>
        </div>
        <div class='hidden-stems-panel ${p.branch.element}' data-pillar='${pillarKeys[i]}' id='hidden-stems-${key}'>
          <div class='hidden-stems-list'></div>
        </div>
      </div>
    `;

    container.appendChild(pillar);
    if (enter) window.EC_MOTION.reveal(pillar, { delay: i * 22 });
  });
}


function renderLines(lines) {
  return lines.map((lineCode) => `<div class='${lineCode}'></div>`).join('');
}


function esc(str) {
  const el = document.createElement('span');
  el.textContent = String(str ?? '');
  return el.innerHTML;
}


// Two decimals is about a kilometre, or under 3 seconds of solar time. The page's
// language names the hemispheres: 39.91° N, or 北纬 39.91°.
function formatCoordinates(latitude, longitude) {
  const { t } = window.EC_I18N;
  const latitudeText = t(latitude < 0 ? 'latitude_south' : 'latitude_north', { value: Math.abs(latitude).toFixed(2) });
  const longitudeText = t(longitude < 0 ? 'longitude_west' : 'longitude_east', { value: Math.abs(longitude).toFixed(2) });
  return t('coordinates', { latitude: latitudeText, longitude: longitudeText });
}
