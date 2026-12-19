// Settings: what the account keeps (docs/Standard-Settings.md): its saved charts, which
// of them is the person's own, the couples they form, where you are, and the schools
// the day follows. What they hold comes from the API (GET /api/account/settings, GET
// /api/schools). Every change names the account by its key and the settings it was
// made from by their `updated_at`, so a change made in another tab is refused (412)
// rather than silently undone.
(() => {
  const SETTINGS = ['favourable', 'season', 'transits'];
  const PILLARS = ['hour', 'day', 'month', 'year'];

  // A request the API refused, with its status, its own words and the kind of a refused
  // clock time ('skipped' or 'repeated', or null: request.js).
  class Refused extends Error {
    constructor(status, message, clock) {
      super(message);
      this.status = status;
      this.clock = clock;
    }
  }

  const create = ({ view, translate: t, escape: esc, format, language, account, onOpenChart, onAddBirth, onClose, onChanged, toast }) => {
    if (!window.EC_LIBRARY) throw new Error('Settings need the library.');
    const library = window.EC_LIBRARY;
    const notice = view.querySelector('#settings-notice');
    const statusLine = view.querySelector('#settings-status');
    // Offered when the page could not be read: it is read again, as the day's Try again.
    const retry = view.querySelector('#settings-retry');
    const chartsBody = view.querySelector('#settings-charts-body');
    // Invite your partner: shown while your chart has a partner you may invite.
    const partnerSection = view.querySelector('#settings-partner');
    const partnerBody = view.querySelector('#settings-partner-body');
    const placeNow = view.querySelector('#settings-place-now');
    const placeForm = view.querySelector('#settings-place-form');
    const placeInput = view.querySelector('#settings-location');
    const suggestionList = view.querySelector('#settings-location-suggestions');
    const placeStatus = view.querySelector('#settings-location-status');
    const placeRemove = view.querySelector('#settings-place-remove');
    const schoolsBody = view.querySelector('#settings-schools-body');
    const toolbarChoice = view.querySelector('#settings-toolbar-choice');
    const closeButton = view.querySelector('#settings-close');
    const accountButton = view.querySelector('#settings-account');
    if (!statusLine || !chartsBody || !partnerSection || !partnerBody || !placeNow || !placeForm || !placeInput || !suggestionList || !placeStatus
      || !placeRemove || !schoolsBody || !toolbarChoice || !closeButton || !accountButton) throw new Error('Settings view is incomplete.');
    if (!window.EC_TOOLBAR) throw new Error('Settings need the toolbar.');

    // The settings as the API last gave them, and the schools it lists.
    let settings = null;
    let catalog = null;
    // Reads and changes run one at a time, in the order they were made: a change waits
    // for the ones made before it and is made from the settings they left, so changes in
    // quick succession (arrowing through a school's presets) follow one another.
    let queue = Promise.resolve();
    const inTurn = (task) => {
      const turn = queue.then(task);
      queue = turn.catch(() => {});
      return turn;
    };
    // A change is made from the settings on screen. Once they are replaced by settings
    // this page did not make (changed elsewhere, another account's, a sign-in), the
    // changes still waiting were made from the old ones, and are not made: `basis`
    // counts the replacements, and `replaced` says why the last one happened. A sign-out,
    // or another account taken, starts a new `generation`: a read or a change answered
    // after it is not taken, and `ended` says why.
    let basis = 0;
    let replaced = '';
    let generation = 0;
    let ended = '';
    // The basis of the settings last drawn here: a change from this page's controls is
    // made from them, so settings read meanwhile by Today or the library (a chart saved
    // elsewhere, say) replace them, and the change is not made.
    let drawnBasis = -1;
    // The settings last drawn here, which this page's controls show.
    let drawn = null;
    // Changes still waiting: the page is drawn once the last of them has its answer.
    let waiting = 0;

    const call = async (method, path, body) => {
      const response = await window.EC_REQUEST.send(path, {
        method,
        headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const unread = t('settings_answer_error', { status: response.status });
      const value = await window.EC_REQUEST.read(response, unread);
      if (!response.ok) {
        throw new Refused(response.status, window.EC_REQUEST.said(response, value, unread), window.EC_REQUEST.clockOf(response, value));
      }
      return value;
    };
    // The answer must be the settings: a malformed one is said, never drawn. Every
    // reference names a saved chart.
    const isId = (value) => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
    const CLOCK_PROBLEMS = ['skipped', 'repeated'];
    const checked = (value) => {
      const charts = Array.isArray(value?.charts) ? value.charts : null;
      const ids = new Set(charts?.map((chart) => chart?.id));
      const ok = value && typeof value === 'object' && typeof value.key === 'string'
        && (value.updated_at === null || typeof value.updated_at === 'string')
        && SETTINGS.every((name) => typeof value.schools?.[name] === 'string' && Object.hasOwn(value.chosen ?? {}, name))
        && charts !== null && charts.every((chart) => isId(chart?.id) && typeof chart.date === 'string'
          && typeof chart.time === 'string' && typeof chart.place === 'object' && chart.place !== null
          && (chart.pillars === null ? typeof chart.problem === 'string' : typeof chart.pillars === 'object')
          // A chart the engine no longer charts names a clock time's kind, if it is one.
          && (chart.problem_clock === null || (chart.pillars === null && CLOCK_PROBLEMS.includes(chart.problem_clock))))
        && ids.size === charts.length
        && (value.my_chart === null || ids.has(value.my_chart))
        && (value.pending_partner === null || ids.has(value.pending_partner))
        && Array.isArray(value.couples) && value.couples.every((couple) => isId(couple?.id)
          && Array.isArray(couple.charts) && couple.charts.length === 2 && couple.charts.every((id) => ids.has(id))
          && couple.charts[0] !== couple.charts[1])
        // A chart can be in any number of couples (#98), each pair once.
        && new Set(value.couples.map((couple) => [...couple.charts].sort().join(' '))).size === value.couples.length
        && (value.invitations === undefined || (Array.isArray(value.invitations)
          && value.invitations.every((invite) => isId(invite?.id) && typeof invite.from === 'string')))
        // The partners of your chart you may invite, each in a couple of your chart.
        && (value.partner_invites === undefined || (Array.isArray(value.partner_invites)
          && value.partner_invites.every((invite) => {
            const couple = value.couples.find((one) => one.id === invite?.couple);
            return couple !== undefined && couple.charts.includes(value.my_chart) && couple.charts.includes(invite.partner)
              && invite.partner !== value.my_chart
              && (invite.sent === null || (typeof invite.sent?.email === 'string' && typeof invite.sent.expires_at === 'string'));
          })))
        // A future unlimited allowance is null; an omitted or malformed limit is not.
        && (value.chart_limit === null || (Number.isInteger(value.chart_limit) && value.chart_limit > 0))
        // How many couples one chart may be in on the account's plan; null for no cap.
        && (value.couples_per_chart === null || (Number.isInteger(value.couples_per_chart) && value.couples_per_chart > 0))
        && (value.billing === undefined || (value.billing && ['free', 'basic', 'plus', 'pro'].includes(value.billing.tier)
          && ['free', 'paid', 'pending', 'held', 'expired', 'deleting', 'deleted'].includes(value.billing.status)
          && (value.billing.paid_through === null || Number.isSafeInteger(value.billing.paid_through))))
        && (value.place === null || typeof value.place === 'object');
      if (!ok) throw new Error(t('settings_answer_error', { status: 200 }));
      return value;
    };

    // The settings, read from the API. Settings other than those on screen replace the
    // basis of the changes still waiting, for the reason given.
    const read = async (why = t('settings_changed_elsewhere')) => {
      const at = generation;
      const value = checked(await call('GET', '/api/account/settings'));
      if (at !== generation) throw new Error(ended);
      if (settings === null || value.key !== settings.key || value.updated_at !== settings.updated_at) {
        basis += 1;
        replaced = why;
      }
      settings = value;
      return value;
    };
    // The settings, read anew in their turn. A session that ended meanwhile asks for a
    // sign-in first, while `wanted` holds: the page may still hold the account whose
    // session ended, so the server is asked before the sign-in is. The settings are
    // then those of the account signed in. With `signIn` false, nothing asks for one:
    // the refusal is the caller's.
    const load = (wanted = () => true, { signIn = true } = {}) => inTurn(async () => {
      try {
        return await read();
      } catch (err) {
        if (!(err instanceof Refused) || err.status !== 401 || !signIn || !wanted()) throw err;
        if (!(await account.recheck(wanted))) {
          if (!wanted()) throw err;
          await account.signIn();
        }
        return read(t('settings_signed_in_again'));
      }
    });
    const loadCatalog = async () => {
      if (catalog === null) {
        const value = await call('GET', '/api/schools');
        if (!Array.isArray(value?.settings) || value.settings.map((s) => s.id).join() !== SETTINGS.join()) {
          throw new Error(t('settings_answer_error', { status: 200 }));
        }
        catalog = value;
      }
      return catalog;
    };

    const say = (text, isError = false) => {
      statusLine.textContent = text;
      statusLine.classList.toggle('is-error', isError);
      statusLine.classList.toggle('hidden', text === '');
      notice.classList.toggle('hidden', text === '');
    };

    // Refused for settings it was not made from: the settings are read again and shown,
    // and the changes still waiting, made from the old ones, are not made either.
    const reread = async (why) => {
      basis += 1;
      replaced = why;
      await read(why);
      onChanged(settings);
      return why;
    };
    // A change, made from the settings of basis `from`: null once the API has made it, or
    // why it was not made. Refused because the settings changed elsewhere, because the
    // session ended or because another account is signed in now, the settings are read
    // again and drawn, and the change is not repeated: the reader decides again. A birth
    // refused for its clock time (one the place's clocks skipped or repeated) rejects
    // instead, with its kind: the form that asked answers it, and asks which pass of a
    // repeated time it was. `made`, given the settings the change was made from and the
    // ones it left, once the API has made it: in turn, before any later change.
    const write = (method, path, body, from, made = null) => {
      waiting += 1;
      return inTurn(async () => {
        // A sign-out while the change is on its way: its answer is the account's before,
        // and is neither taken nor drawn, and a refusal asks for no sign-in.
        const at = generation;
        try {
          // No settings read and drawn, none shown: nothing is changed from controls left
          // over, nor from a page that could not read them.
          if (settings === null || from < 0) return t('settings_load_error');
          if (from !== basis) return replaced;
          const was = settings;
          const value = checked(await call(method, path, { ...body, key: settings.key, updated_at: settings.updated_at }));
          if (at !== generation) return ended;
          settings = value;
          onChanged(settings);
          made?.(was, value);
          return null;
        } catch (err) {
          if (at !== generation) return ended;
          // A change not made, for whatever reason, stops the changes waiting behind it:
          // they were made from the settings it was to leave.
          basis += 1;
          replaced = err.message || t('settings_load_error');
          if (!(err instanceof Refused) || err.clock !== null) throw err;
          // Awaited here, so that the drawing below shows the settings read again.
          if (err.status === 412) return await reread(t('settings_changed_elsewhere'));
          if (settings?.billing && (err.status === 400 || err.status === 503)) return await reread(err.message);
          if (err.status === 401) {
            // Signed out elsewhere: the server is asked first, since the page may still
            // hold the account; then a sign-in, and the settings of the account signed in.
            replaced = t('account_session_ended');
            if (!(await account.recheck(() => true))) await account.signIn();
            return await reread(t('settings_signed_in_again'));
          }
          if (err.status === 409) {
            // Another account is signed in in this browser now: its settings are shown,
            // and the page says so in its own words.
            await account.stillSignedIn(() => true);
            return await reread(t('account_taken'));
          }
          return err.message;
        } finally {
          waiting -= 1;
          if (waiting === 0 && at === generation) draw();
        }
      });
    };
    // A change from this page: done, it is said briefly (`done`, or what it says of the
    // settings it left and the ones it was made from, which changes made before it may
    // have changed since it was asked for); refused, its reason stays here.
    const change = async (method, path, body, done) => {
      let problem;
      let said = typeof done === 'function' ? null : done;
      try {
        problem = await write(method, path, body, drawnBasis, (was, now) => {
          if (typeof done === 'function') said = done(now, was);
        });
      } catch (err) {
        console.error(err);
        problem = err.message || t('settings_load_error');
      }
      if (problem === null) {
        say('');
        toast(said, false);
        return true;
      }
      say(problem, true);
      return false;
    };

    // ── The saved charts: one list, as the library, the start page and a comparison list
    // them, yours first; each chart opens its chart, and what can be done with it stands
    // under it: no lists to choose from ──
    const birthHeading = (birth) => {
      const reading = format.parseWallClock(`${birth.date}T${birth.time}`);
      if (!reading) throw new Error(t('settings_answer_error', { status: 200 }));
      return [format.date(reading), format.time(reading, birth.time.length > 5), birth.place.city].join(' · ');
    };
    const chartName = (chart) => chart.name ?? t('library_unnamed');
    // A chart's partners as one list, in the order formed, past three "and N more"; an
    // unnamed one by its birth date.
    const listName = (chart) => chart.name ?? t('library_unnamed_born', {
      date: format.date(format.parseWallClock(`${chart.date}T${chart.time}`)),
    });
    const names = (charts) => library.partnerList(charts, {
      lang: language(), nameOf: listName, more: (count) => t('names_more', { count }),
    });
    // A chart offered as a partner, by its name; an unnamed one by its birth, so that two
    // can be told apart.
    const choiceName = (chart) => chart.name ?? `${t('library_unnamed')} · ${birthHeading(chart)}`;
    const action = (name, chart, label, extra = '') => `<button type="button" class="bar-action" data-settings-action="${name}"
        ${chart === null ? '' : `data-chart="${esc(chart.id)}"`} ${extra}>${esc(label)}</button>`;

    // A chart can take one more couple: any chart, as many as the account's plan allows
    // (couples_per_chart, null for no cap).
    const underCap = (kept, chart) => kept.couples_per_chart === null
      || library.couplesOf(kept, chart.id).length < kept.couples_per_chart;
    // The charts a chart can pair with now: under the cap, neither itself nor one of its
    // partners.
    const pairable = (kept, chart) => kept.charts.filter((other) => other.id !== chart.id
      && underCap(kept, other) && library.coupleBetween(kept, chart.id, other.id) === null);

    // A rename is asked for in place, on the chart's own row, and so is a pairing: Pair
    // with… opens the charts it can pair with, and a new birth, under it.
    let renaming = null;
    let pairing = null;
    const pairChoices = (chart) => {
      const others = pairable(settings, chart);
      return `<div class="settings-pair-choices" role="group" aria-labelledby="settings-pair-${esc(chart.id)}">
          <p class="settings-note" id="settings-pair-${esc(chart.id)}">${esc(t(others.length === 0 ? 'settings_pair_none_for' : 'settings_pair_choose', { name: choiceName(chart) }))}</p>
          <div class="settings-actions">
            ${others.map((other) => `<button type="button" class="bar-action" data-settings-action="pair" data-chart="${esc(chart.id)}" data-with="${esc(other.id)}">${esc(choiceName(other))}</button>`).join('')}
            ${action('add-partner', chart, t('settings_pair_new_birth'))}
            ${action('pair-cancel', chart, t('cancel'))}
          </div>
        </div>`;
    };
    const actionsOf = (chart) => {
      if (renaming === chart.id) {
        return `<form class="settings-rename" data-chart="${esc(chart.id)}" novalidate>
            <label for="settings-rename-${esc(chart.id)}">${esc(t('settings_rename_label'))}</label>
            <input type="text" id="settings-rename-${esc(chart.id)}" maxlength="80" autocomplete="off" spellcheck="false">
            <button type="submit" class="bar-action" data-settings-action="rename-save" data-chart="${esc(chart.id)}">${esc(t('settings_rename_save'))}</button>
            <button type="button" class="bar-action" data-settings-action="rename-cancel" data-chart="${esc(chart.id)}">${esc(t('cancel'))}</button>
          </form>`;
      }
      return `<div class="settings-actions">
          ${chart.id === settings.my_chart ? action('unmark', chart, t('settings_mine_clear')) : action('mark', chart, t('settings_mine_mark'))}
          ${underCap(settings, chart) ? action('pair-start', chart, t('settings_pair_with'), `aria-expanded="${pairing === chart.id}"`) : ''}
          ${action('rename', chart, t('settings_chart_rename'))}${action('correct', chart, t('settings_chart_correct'))}${action('remove', chart, t('settings_chart_remove'))}
        </div>
        ${pairing === chart.id ? pairChoices(chart) : ''}`;
    };
    const invitations = () => (settings.invitations ?? []).map((invite) => `
      <div class="settings-pair-choices" role="group" aria-labelledby="invitation-${esc(invite.id)}">
        <p class="settings-note" id="invitation-${esc(invite.id)}">${esc(t('settings_invitation', { email: invite.from }))}</p>
        <div class="settings-actions">
          ${action('accept', null, t('settings_invite_accept'), `data-invitation="${esc(invite.id)}"`)}
          ${action('decline', null, t('settings_invite_decline'), `data-invitation="${esc(invite.id)}"`)}
        </div>
      </div>`).join('');
    // Each couple the chart is in, in the order paired, on a line of its own: with whom,
    // as text that wraps however long the name, and End the couple, which ends that
    // couple alone and keeps both charts. Its End names the partner to a screen reader.
    const couplesIn = (chart) => {
      const couples = library.couplesOf(settings, chart.id);
      if (couples.length === 0) return '';
      return `<ul class="saved-couples">${couples.map((couple) => {
        const name = listName(library.chartWith(settings, couple.charts.find((id) => id !== chart.id)));
        return `<li class="saved-couple">
            <span class="saved-couple-with">${esc(t('library_with', { names: name }))}</span>
            ${action('end', chart, t('settings_couple_end'), `data-couple="${esc(couple.id)}" aria-label="${esc(t('settings_couple_end_with', { name }))}"`)}
          </li>`;
      }).join('')}</ul>`;
    };
    const drawCharts = () => {
      const mine = settings.my_chart === null ? null : library.chartWith(settings, settings.my_chart);
      const charts = mine === null ? settings.charts : [mine, ...settings.charts.filter((chart) => chart.id !== mine.id)];
      const pending = settings.pending_partner === null ? null : library.chartWith(settings, settings.pending_partner);
      // Under a plan's cap, a chart in as many couples as it allows is offered no pairing:
      // the page says why. With two charts or more, the page says so when no pair is left.
      const open = settings.charts.filter((chart) => underCap(settings, chart));
      const capped = settings.couples_per_chart !== null && open.length < settings.charts.length;
      const cap = () => (settings.couples_per_chart === 1 ? t('settings_couple_cap_one')
        : t('settings_couple_cap', { count: settings.couples_per_chart }));
      const noPairLeft = settings.charts.length >= 2 && !open.some((chart) => pairable(settings, chart).length > 0);
      const notes = [
        settings.charts.length > 0 && mine === null ? t('start_mine_choose') : null,
        pending === null ? null : t('settings_pending', { name: chartName(pending) }),
        capped ? cap() : null,
        // While a chart still offers Pair with…, it pairs with a new birth: the note says so.
        noPairLeft ? t(open.length > 0 ? 'settings_pair_none_new' : 'settings_pair_none') : null,
      ].filter((note) => note !== null);
      const tools = { translate: t, escape: esc, format, language };
      chartsBody.innerHTML = `
        ${invitations()}
        <div class="settings-actions">${action('add-new', null, t('settings_chart_new_birth'))}${mine === null ? action('add-mine', null, t('settings_mine_new_birth')) : ''}</div>
        ${notes.map((note) => `<p class="settings-note">${esc(note)}</p>`).join('')}
        ${settings.charts.length === 0 ? `<p class="settings-note">${esc(t('settings_charts_none'))}</p>` : `<ul class="saved-list">${charts.map((chart) => `
          <li class="saved-item" data-chart="${esc(chart.id)}">
            <button type="button" class="library-chart" data-settings-action="open" data-chart="${esc(chart.id)}"${chart.pillars === null ? ' disabled' : ''}>
              ${library.row(settings, chart, { ...tools, withPartners: false, waiting: chart.id === settings.pending_partner })}
            </button>
            ${couplesIn(chart)}
            ${actionsOf(chart)}
          </li>`).join('')}</ul>`}`;
      // The name being changed goes in as the field's value, never into the markup: a
      // name is text, quotes and all.
      if (renaming !== null) {
        const field = chartsBody.querySelector(`#settings-rename-${CSS.escape(renaming)}`);
        const chart = library.chartWith(settings, renaming);
        if (field && chart) field.value = chart.name ?? '';
      }
      if (settings.billing) {
        const billing = settings.billing;
        const summary = t('billing_summary', { tier: t(`billing_tier_${billing.tier}`), status: t(`billing_state_${billing.status}`) });
        const through = billing.paid_through === null ? '' : t('billing_paid_through', {
          date: new Intl.DateTimeFormat(language(), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(billing.paid_through * 1000)),
        });
        chartsBody.insertAdjacentHTML('afterbegin', `<p class="settings-note" data-billing-status role="status">${esc(summary)}${through ? ` · ${esc(through)}` : ''}</p>`);
      }
      chartsBody.insertAdjacentHTML('beforeend', `<p class="settings-note">${esc(t('settings_consent'))}</p>`);
    };

    // What a change from these parts asks the API, made from the settings drawn here.
    // A full library takes no new birth: said here, in the page's language.
    const full = () => {
      if (drawn.chart_limit === null || drawn.charts.length < drawn.chart_limit) return false;
      say(t('library_full', { limit: drawn.chart_limit }), true);
      return true;
    };
    // A change asked for again, with nothing asked for since, while it is on its way is
    // not asked for twice: a second press on Pair, say, adds nothing to the first. Asked
    // for again after another change (Mark, Unmark, Mark), it is asked for in its turn.
    let latest = null;
    const once = async (what, run) => {
      if (latest !== null && latest.what === what) return;
      const mine = { what };
      latest = mine;
      try {
        await run();
      } finally {
        if (latest === mine) latest = null;
      }
    };
    // What marking chart `chosen` as yours says, given the settings it left and the ones it
    // was made from. A partner kept from before charts pairs with the chart marked: said,
    // by name. When the chart is at its plan's cap the partner does not, waits no longer,
    // and the page says why. Both are read from the settings the mark was made from, not
    // those drawn when it was asked for: changes before it may have paired the partner
    // already.
    const markedSaying = (chosen) => (now, was) => {
      const partner = library.pairedSince(was, now, chosen);
      if (partner !== null) return t('settings_mine_marked_paired', { name: chartName(partner) });
      const waiting = was.pending_partner === null || was.pending_partner === chosen ? null : library.chartWith(now, was.pending_partner);
      const atCap = now.couples_per_chart !== null && library.couplesOf(now, chosen).length >= now.couples_per_chart;
      return waiting !== null && atCap && now.pending_partner === null
        ? t('settings_mine_marked_unpaired', { name: chartName(waiting) })
        : t('settings_mine_marked');
    };
    // Removing a chart says first what else it ends: being your chart, each of its
    // couples, or its wait to pair with your chart.
    const removing = (chart) => {
      const name = chartName(chart);
      const partners = library.partnersOf(drawn, chart.id);
      const ends = partners.length === 0 ? null
        : partners.length === 1 ? { key: 'couple', vars: { partner: chartName(partners[0]) } }
          : { key: 'couples', vars: { partners: names(partners) } };
      if (chart.id === drawn.my_chart) {
        return ends === null
          ? t('settings_chart_remove_confirm_mine', { name })
          : t(`settings_chart_remove_confirm_mine_${ends.key}`, { name, ...ends.vars });
      }
      if (ends !== null) return t(`settings_chart_remove_confirm_${ends.key}`, { name, ...ends.vars });
      if (chart.id === drawn.pending_partner) return t('settings_chart_remove_confirm_pending', { name });
      return t('settings_chart_remove_confirm', { name });
    };
    const onLibrary = async (event) => {
      const button = event.target.closest('[data-settings-action]');
      if (!button || drawn === null) return;
      const id = button.dataset.chart ?? null;
      const chart = id === null ? null : library.chartWith(drawn, id);
      switch (button.dataset.settingsAction) {
        case 'open':
          if (chart !== null && chart.pillars !== null) onOpenChart(library.chartParams(chart, language()));
          break;
        case 'mark':
          if (chart === null) break;
          await once(`mark ${chart.id}`, () => change('PUT', '/api/account/my-chart', { chart: chart.id }, markedSaying(chart.id)));
          break;
        case 'unmark':
          await once('unmark', () => change('DELETE', '/api/account/my-chart', {}, t('settings_mine_cleared')));
          break;
        case 'add-new':
          if (full()) break;
          onAddBirth({ as: 'new' });
          break;
        case 'add-mine':
          if (full()) break;
          onAddBirth({ as: 'mine' });
          break;
        case 'pair-start':
          // One chart's partners are chosen at a time; pressed again, the choice closes.
          // Opened, the choices take the focus; closed, it goes back to Pair with… (draw).
          pairing = pairing === id ? null : id;
          draw();
          if (pairing !== null) chartsBody.querySelector(`.saved-item[data-chart="${CSS.escape(id)}"] .settings-pair-choices button`)?.focus();
          break;
        case 'pair-cancel':
          pairing = null;
          draw();
          break;
        case 'pair': {
          const first = id;
          const second = button.dataset.with ?? null;
          if (first === null || second === null) break;
          if (first === second) {
            say(t('settings_pair_same'), true);
            break;
          }
          // A choice left over from settings changed since (another tab's pairing, say)
          // is refused here, in the page's language, before the API is asked.
          if (library.coupleBetween(drawn, first, second) !== null) {
            say(t('settings_pair_twice'), true);
            break;
          }
          let paired = false;
          // A couple is the same whichever chart is chosen first.
          await once(`pair ${[first, second].sort().join(' ')}`, async () => {
            paired = await change('POST', '/api/account/couples', { charts: [first, second] }, t('settings_paired'));
          });
          // Paired, the choice closes, and the focus goes back to Pair with… (draw).
          if (paired && pairing === first) {
            pairing = null;
            draw();
          }
          break;
        }
        case 'add-partner':
          if (chart === null || full()) break;
          pairing = null;
          onAddBirth({ as: 'partner', with: chart.id });
          break;
        case 'accept':
        case 'decline': {
          const invite = button.dataset.invitation;
          const accept = button.dataset.settingsAction === 'accept';
          await once(`answer ${invite}`, () => change('POST', `/api/account/invitations/${encodeURIComponent(invite)}`,
            { accept }, t(accept ? 'settings_invite_accepted' : 'settings_invite_declined')));
          break;
        }
        case 'end': {
          const couple = button.dataset.couple;
          await once(`end ${couple}`, () => change('DELETE', `/api/account/couples/${encodeURIComponent(couple)}`, {}, t('settings_couple_ended')));
          break;
        }
        case 'rename':
          renaming = id;
          draw();
          view.querySelector(`#settings-rename-${CSS.escape(id)}`)?.focus();
          break;
        case 'rename-cancel':
          renaming = null;
          draw();
          view.querySelector(`[data-settings-action="rename"][data-chart="${CSS.escape(id)}"]`)?.focus();
          break;
        case 'correct':
          if (chart !== null) onAddBirth({ as: 'correct', chart: chart.id });
          break;
        case 'remove':
          if (chart === null) break;
          // Asked once more on the button itself: a second press removes.
          if (button.dataset.confirming !== 'true') {
            button.dataset.confirming = 'true';
            button.textContent = removing(chart);
            break;
          }
          await once(`remove ${chart.id}`, () => change('DELETE', `/api/account/charts/${encodeURIComponent(chart.id)}`, {}, t('settings_chart_removed')));
          break;
        default:
          break;
      }
    };
    chartsBody.addEventListener('click', (event) => {
      if (event.target.closest('button[type="submit"]')) return;
      onLibrary(event).catch((err) => {
        console.error(err);
        say(err.message || t('settings_load_error'), true);
      });
    });
    chartsBody.addEventListener('submit', async (event) => {
      event.preventDefault();
      const formNode = event.target.closest('.settings-rename');
      if (!formNode) return;
      const id = formNode.dataset.chart;
      const name = formNode.querySelector('input').value.trim();
      // A name is one line of printable text, up to 80 characters, or none.
      if (name.length > 80 || /\p{Cc}/u.test(name)) {
        say(t('save_chart_name_error'), true);
        return;
      }
      if (await change('PUT', `/api/account/charts/${encodeURIComponent(id)}/name`, { name: name === '' ? null : name }, t('settings_chart_renamed'))) {
        renaming = null;
        draw();
        view.querySelector(`[data-settings-action="rename"][data-chart="${CSS.escape(id)}"]`)?.focus();
      }
    });

    // ── Invite your partner: each partner of your own chart, by email, until one of you
    // has accepted the other's invitation (the couple is joined then, in both accounts,
    // and neither is offered this again). A partner who has invited you is answered in
    // Saved charts instead. ──
    const expiry = (at) => new Intl.DateTimeFormat(language(), { dateStyle: 'long' }).format(new Date(at));
    const drawPartner = () => {
      const invites = settings.partner_invites ?? [];
      // What was typed stays typed when the page is drawn again.
      const typed = new Map([...partnerBody.querySelectorAll('.settings-invite')]
        .map((form) => [form.dataset.couple, form.querySelector('input').value]));
      partnerSection.classList.toggle('hidden', invites.length === 0);
      partnerBody.innerHTML = invites.map((invite) => {
        const couple = esc(invite.couple);
        const name = listName(library.chartWith(settings, invite.partner));
        return `<form class="settings-invite" data-couple="${couple}" novalidate>
            ${invite.sent === null ? '' : `<p class="settings-note" id="invite-waiting-${couple}" data-invite-waiting>${esc(t('settings_invite_waiting', { email: invite.sent.email, date: expiry(invite.sent.expires_at) }))}</p>`}
            <label for="invite-${couple}">${esc(t('settings_invite_email', { name }))}</label>
            <p class="settings-note" id="invite-note-${couple}">${esc(t('settings_invite_note'))}</p>
            <input type="email" required autocomplete="off" spellcheck="false" id="invite-${couple}"
              aria-describedby="${invite.sent === null ? '' : `invite-waiting-${couple} `}invite-note-${couple}">
            <button type="submit" class="bar-action" id="invite-send-${couple}">${esc(t(invite.sent === null ? 'settings_invite_send' : 'settings_invite_again'))}</button>
          </form>`;
      }).join('');
      for (const [couple, value] of typed) {
        const field = partnerBody.querySelector(`#invite-${CSS.escape(couple)}`);
        if (field) field.value = value;
      }
    };
    partnerBody.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.target.closest('.settings-invite');
      if (!form || drawn === null) return;
      const field = form.querySelector('input');
      if (!field.validity.valid) {
        say(t('account_bad_email'), true);
        field.focus();
        return;
      }
      const couple = form.dataset.couple;
      const email = field.value.trim();
      await once(`invite ${couple}`, async () => {
        // Sent, the page says the invitation waits, and the field is emptied: drawn
        // again by then, it is the one in the form drawn now.
        if (await change('POST', `/api/account/couples/${encodeURIComponent(couple)}/invite`, { email }, t('settings_invite_sent', { email }))) {
          const sent = partnerBody.querySelector(`#invite-${CSS.escape(couple)}`);
          if (sent) sent.value = '';
        }
      });
    });

    // ── Where you are: the place search, as the form's. A place picked is the place kept,
    // as Today keeps the one it asks for: nothing to press after it. ──
    let placing = 0;
    const search = window.EC_PLACE_SEARCH.create({
      input: placeInput, list: suggestionList, status: placeStatus, optionId: 'settings-location-option',
      translate: t, escape: esc, format,
      onType: () => {},
      onPick: async (picked) => {
        const mine = ++placing;
        placeInput.readOnly = true;
        search.setStatus(t('settings_place_saving', { city: picked.city }));
        const place = {
          name: picked.display,
          city: picked.city,
          timezone: picked.timezone,
          latitude: picked.latitude,
          longitude: picked.longitude,
        };
        let kept;
        try {
          kept = await change('PUT', '/api/account/place', { place }, t('settings_place_saved'));
        } finally {
          if (mine === placing) placeInput.readOnly = false;
        }
        // A later pick speaks for itself. Kept, the search is cleared; not, the page's
        // status line says why, and the place picked waits in the search to be picked again.
        if (mine !== placing) return;
        if (kept) placeInput.value = '';
        search.setStatus('');
      },
    });
    const drawPlace = () => {
      const place = settings.place;
      placeNow.textContent = place === null
        ? t('settings_place_none')
        : t('settings_place_now', { place: place.name, where: search.coordinates(place) });
      placeRemove.classList.toggle('hidden', place === null);
    };
    placeRemove.addEventListener('click', async () => {
      await change('DELETE', '/api/account/place', {}, t('settings_place_removed'));
    });

    // ── The schools: each setting's presets, the default marked in words ──
    const text = (pair) => pair[language()];
    const drawSchools = () => {
      schoolsBody.innerHTML = catalog.settings.map((setting) => {
        const chosen = settings.schools[setting.id];
        return `
          <div class="settings-school-box"><fieldset class="settings-school" data-setting="${esc(setting.id)}">
            <legend class="settings-school-name">${esc(text(setting.name))}</legend>
            <p class="settings-note">${esc(text(setting.question))}</p>
            ${setting.presets.map((preset) => {
              const id = `settings-${setting.id}-${preset.id}`;
              // In Chinese a school's name is its characters already. The default
              // mark brings its own space, where its language wants one: （默认） none.
              const han = preset.han === null || window.EC_I18N.isChinese(language()) ? '' : ` <span class="settings-han"><span lang="zh-Hant">${esc(preset.han.chinese)}</span> ${esc(preset.han.pinyin)}</span>`;
              return `
                <div class="settings-preset">
                  <input type="radio" id="${id}" name="settings-${esc(setting.id)}" value="${esc(preset.id)}"${preset.id === chosen ? ' checked' : ''}
                    data-default="${preset.default}" aria-describedby="${id}-summary">
                  <label for="${id}"><span class="settings-preset-name">${esc(text(preset.name))}</span>${han}${preset.default ? `<span class="settings-default">${esc(t('settings_school_default'))}</span>` : ''}</label>
                  <p class="settings-summary" id="${id}-summary">${esc(text(preset.summary))}</p>
                  <p class="settings-sources">${esc(t('settings_sources', { sources: preset.sources[language()].join(window.EC_I18N.isChinese(language()) ? '；' : '; ') }))}</p>
                </div>`;
            }).join('')}
          </fieldset></div>`;
      }).join('') + (language() === 'fi' && catalog.finnish_provisional ? `<p class="settings-note">${esc(t('settings_finnish_provisional'))}</p>` : '');
    };
    // ── The toolbar: this browser's own, taken at once (toolbar.js) ──
    const drawToolbar = () => {
      toolbarChoice.querySelectorAll('input[name="settings-toolbar"]').forEach((radio) => {
        radio.checked = radio.value === window.EC_TOOLBAR.way();
      });
    };
    toolbarChoice.addEventListener('change', (event) => {
      const radio = event.target.closest('input[name="settings-toolbar"]');
      if (radio?.checked) window.EC_TOOLBAR.choose(radio.value);
    });
    // Chosen in another tab meanwhile: the choice shown follows, so either can be chosen.
    window.EC_TOOLBAR.watch(drawToolbar);
    schoolsBody.addEventListener('change', async (event) => {
      const radio = event.target.closest('input[type="radio"]');
      if (!radio) return;
      const setting = radio.closest('[data-setting]').dataset.setting;
      // The default is followed, not chosen, so a later change of default applies too.
      const choice = radio.dataset.default === 'true' ? null : radio.value;
      await change('PATCH', '/api/account/schools', { [setting]: choice }, t('settings_school_saved'));
    });

    // Drawing replaces the controls: the one that had focus hands it to its counterpart
    // (the same preset or action), or, gone, to the first control of its part, so the
    // keyboard stays where it was. A control hidden or disabled has lost focus too.
    // A control gone from a chart's row hands it to the one in its place there (Mark's to
    // Unmark and back; a choice of partner's, or an ended couple's, to Pair with…), or
    // else to the chart itself.
    const focusable = (node) => node.isConnected && !node.closest('.hidden') && !node.disabled;
    const IN_PLACE_OF = {
      mark: 'unmark', unmark: 'mark', pair: 'pair-start', 'pair-cancel': 'pair-start', 'add-partner': 'pair-start', end: 'pair-start',
    };
    const draw = () => {
      if (settings === null) return;
      const focused = view.contains(document.activeElement) ? document.activeElement : null;
      const part = focused?.closest('#settings-charts-body, #settings-partner-body, #settings-schools-body') ?? null;
      const row = focused?.closest('.saved-item')?.dataset.chart ?? null;
      const instead = row === null ? null : IN_PLACE_OF[focused.dataset.settingsAction] ?? null;
      let counterpart = null;
      if (focused?.id) counterpart = `#${CSS.escape(focused.id)}`;
      else if (focused?.dataset.settingsAction) {
        counterpart = `[data-settings-action="${CSS.escape(focused.dataset.settingsAction)}"]`
          + (focused.dataset.chart ? `[data-chart="${CSS.escape(focused.dataset.chart)}"]` : '')
          + (focused.dataset.couple ? `[data-couple="${CSS.escape(focused.dataset.couple)}"]` : '')
          + (focused.dataset.with ? `[data-with="${CSS.escape(focused.dataset.with)}"]` : '');
      }
      // A chart renamed or removed elsewhere ends its rename here, and its pairing; so
      // does reaching its plan's cap (paired elsewhere, say): it takes no more couples.
      if (renaming !== null && library.chartWith(settings, renaming) === null) renaming = null;
      if (pairing !== null) {
        const chart = library.chartWith(settings, pairing);
        if (chart === null || !underCap(settings, chart)) pairing = null;
      }
      drawCharts();
      drawPartner();
      drawPlace();
      if (catalog !== null) drawSchools();
      drawn = settings;
      drawnBasis = basis;
      if (focused === null || focusable(focused)) return;
      const found = counterpart === null ? null : view.querySelector(counterpart);
      const item = row === null ? null : chartsBody.querySelector(`.saved-item[data-chart="${CSS.escape(row)}"]`);
      const near = item === null ? [] : [
        instead === null ? null : item.querySelector(`[data-settings-action="${instead}"]`),
        item.querySelector('[data-settings-action="open"]'),
      ];
      const next = [found, ...near].find((node) => node !== null && focusable(node))
        ?? [...(part?.querySelectorAll('button, input, select') ?? [])].find(focusable);
      // The place's Remove, gone with the place, hands focus to the place's search.
      (next ?? placeInput).focus();
    };

    // Shows the settings, read anew: whatever another tab changed meanwhile is shown,
    // and `note` says why they are shown again, if they are. Each showing is numbered:
    // only the latest draws or says anything, so one that ends late changes nothing of a
    // later one, its failure included. `part` is the page shown: 'charts' (your chart,
    // the couples, the saved charts) or 'settings' (your partner to invite, where you
    // are, the schools, the toolbar); shown again without one, the page stays the one
    // it was.
    let showing = 0;
    const show = async (note = '', part = view.dataset.part) => {
      if (part !== 'charts' && part !== 'settings') throw new Error(`Settings have no part ${part}.`);
      const mine = ++showing;
      say('');
      retry.classList.add('hidden');
      drawToolbar();
      view.dataset.part = part;
      view.classList.remove('hidden');
      view.setAttribute('aria-busy', 'true');
      try {
        await Promise.all([load(() => mine === showing), loadCatalog()]);
        if (mine !== showing) return;
        draw();
        say(note);
      } catch (err) {
        if (mine !== showing) return;
        console.error(err);
        say(err.message || t('settings_load_error'), true);
        retry.classList.remove('hidden');
      } finally {
        if (mine === showing) view.removeAttribute('aria-busy');
      }
    };
    retry.addEventListener('click', () => show());
    const hide = () => {
      showing += 1;
      view.classList.add('hidden');
      view.removeAttribute('aria-busy');
      search.close();
    };
    closeButton.addEventListener('click', () => onClose());
    // The account's own window, as the chart's and the day's menus open it.
    accountButton.addEventListener('click', () => account.open());

    // Keeps a birth in the library, as the library's Save and the form's save mode ask
    // (app.js): null once kept, or why not. `mine` and `couple_with` mark it as the
    // person's own, or pair it, in the same write. Each change is made from the settings
    // its dialog or form read, by the basis they had then (basis()).
    const saveChart = async (birth, { mine = false, coupleWith = null } = {}, from) => write(
      'POST', '/api/account/charts', { ...birth, mine, ...(coupleWith === null ? {} : { couple_with: coupleWith }) }, from,
    );
    // Corrects a saved chart's birth: it keeps its id, its mark and its couple.
    const correctChart = async (id, birth, from) => write('PUT', `/api/account/charts/${encodeURIComponent(id)}`, birth, from);
    // Marks a saved chart as yours, as the start page asks (app.js), from the settings it
    // read: `problem` is null once marked, or why not; `said` is what marking it says.
    const markChart = async (id, from) => {
      let said = null;
      const problem = await write('PUT', '/api/account/my-chart', { chart: id }, from, (was, now) => {
        said = markedSaying(id)(now, was);
      });
      return { problem, said };
    };
    // Sets where you are, as Today asks for it when none is set (today.js), from the
    // settings it read: null once set, or why not.
    const setPlace = async (place, from) => write('PUT', '/api/account/place', { place }, from);

    return {
      show,
      hide,
      load,
      // The schools as Settings names them (GET /api/schools), for Today to name the ones
      // it follows.
      catalog: loadCatalog,
      current: () => settings,
      basis: () => basis,
      saveChart,
      correctChart,
      markChart,
      setPlace,
      chartName,
      // A sign-out, or another account taken (`why` says which), forgets what was read for
      // the account and leaves nothing of it on the page, and the changes still waiting
      // are not made.
      forget: (why = t('account_session_ended')) => {
        settings = null;
        drawn = null;
        generation += 1;
        basis += 1;
        replaced = why;
        ended = why;
        latest = null;
        renaming = null;
        pairing = null;
        chartsBody.innerHTML = '';
        partnerBody.innerHTML = '';
        partnerSection.classList.add('hidden');
        placeNow.textContent = '';
        placeRemove.classList.add('hidden');
        schoolsBody.innerHTML = '';
        search.reset();
        placing += 1;
        placeInput.readOnly = false;
        say('');
      },
      // The page's language changed: the schools are written in it.
      redraw: () => {
        if (!view.classList.contains('hidden')) draw();
      },
    };
  };
  window.EC_SETTINGS = { create, Refused };
})();
