// Admin: the site's admins' own page, at #admin (docs/Account.md, Admin). Every account,
// the newest first; Add an account, which makes one for an address, in the language
// chosen for it, and sends it the welcome email; and for each account, Send the welcome
// again, and Remove, which asks once more on the button itself. The page asks
// /api/admin, which answers an admin's session alone. Each change names the admin's own
// account by its key, so a change made after another account signed in, in another
// tab, is refused (409) and changes nothing.
(() => {
  // Each language an account can be in by its own name, as the account window offers them
  // (Finnish is kept, though no longer offered).
  const LANGUAGES = { fi: 'Suomi', en: 'English', zh: '中文' };
  const KEY = /^[0-9a-f]{64}$/;
  const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

  // A request the API refused, with its status and its own words.
  class Refused extends Error {
    constructor(status, message) {
      super(message);
      this.status = status;
    }
  }

  // An account as the list gives it; anything else is said, never drawn.
  const isAccount = (entry) => entry !== null && typeof entry === 'object'
    && typeof entry.key === 'string' && KEY.test(entry.key)
    && typeof entry.email === 'string' && entry.email !== ''
    && Object.hasOwn(LANGUAGES, entry.language) && typeof entry.plan === 'string'
    && typeof entry.created_at === 'string' && MOMENT.test(entry.created_at)
    && typeof entry.admin === 'boolean';

  const create = ({ view, translate: t, escape: esc, format, account, onClose }) => {
    const part = (id) => {
      const element = view.querySelector(`#${id}`);
      if (!element) throw new Error(`The Admin page has no #${id}.`);
      return element;
    };
    const statusLine = part('admin-status');
    const form = part('admin-add-form');
    const email = part('admin-email');
    const emailStatus = part('admin-email-status');
    const languages = part('admin-language');
    const languageStatus = part('admin-language-status');
    const send = part('admin-add-send');
    const count = part('admin-count');
    const list = part('admin-list');
    part('admin-close').addEventListener('click', () => onClose());
    part('admin-account').addEventListener('click', () => account.open());

    // What the API last listed: the admin's own key, and every account.
    let listed = null;
    // A sign-out, or another account taken, starts a new generation: an answer to a
    // request made before it is not taken.
    let generation = 0;
    // One change at a time; the controls say which is under way.
    let busy = false;
    // The account whose Remove was pressed once: its next press removes it.
    let confirming = null;

    // The answer's body, or null for one without; a refusal throws its own words.
    const call = async (method, path, body) => {
      let response;
      try {
        response = await fetch(path, {
          method,
          headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      } catch (err) {
        throw new Error(t('account_offline'), { cause: err });
      }
      // A removal answers with no body (204, or 202 while its payments are settled).
      let value = null;
      try {
        const text = await response.text();
        if (text !== '') value = JSON.parse(text);
      } catch (err) {
        throw new Error(t('admin_answer_error', { status: response.status }), { cause: err });
      }
      if (!response.ok) throw new Refused(response.status, refusal(response.status, value));
      return { status: response.status, value };
    };
    // What a refusal says, in the page's words. The API names the two an address to add
    // can meet (`refusal`); every other status has one meaning on this page. A status
    // this page does not expect keeps the API's own words.
    const REFUSALS = { account_exists: 'admin_account_exists', bad_email: 'account_bad_email' };
    const STATUSES = { 403: 'admin_only', 404: 'admin_no_such_account', 409: 'account_taken', 502: 'account_mail_failed' };
    const refusal = (status, value) => {
      if (Object.hasOwn(REFUSALS, value?.refusal ?? '')) return t(REFUSALS[value.refusal]);
      if (Object.hasOwn(STATUSES, status)) return t(STATUSES[status]);
      return value && typeof value.detail === 'string' ? value.detail : t('account_server_error', { status });
    };

    const say = (text, isError = false) => {
      statusLine.textContent = text;
      statusLine.classList.toggle('is-error', isError && Boolean(text));
      statusLine.classList.toggle('hidden', text === '');
    };
    const setField = (status, text) => {
      status.textContent = text;
      status.classList.toggle('is-error', Boolean(text));
    };

    const entryOf = (key) => listed?.accounts.find((entry) => entry.key === key) ?? null;
    const draw = () => {
      form.classList.toggle('hidden', listed === null);
      if (listed === null) {
        count.textContent = '';
        list.innerHTML = '';
        return;
      }
      const { accounts } = listed;
      count.textContent = t(accounts.length === 1 ? 'admin_count_one' : 'admin_count', { count: accounts.length });
      list.innerHTML = accounts.map((entry) => {
        const marks = [
          entry.key === listed.key ? `<span class="saved-mark is-mine">${esc(t('admin_you'))}</span>` : '',
          entry.admin ? `<span class="saved-mark">${esc(t('admin_mark'))}</span>` : '',
        ].join('');
        const line = format.line([
          LANGUAGES[entry.language],
          t(`plan_${entry.plan}`),
          t('admin_since', { date: format.date(new Date(entry.created_at)) }),
        ]);
        // An admin's account is left to its owner: the site's settings name its admins.
        const remove = entry.admin ? '' : `<button type="button" class="bar-action is-danger" data-admin-action="remove"
            data-account="${esc(entry.key)}">${esc(confirming === entry.key ? t('admin_remove_confirm', { email: entry.email }) : t('admin_remove'))}</button>`;
        return `<li class="saved-item admin-item" data-account="${esc(entry.key)}">
            <span class="saved-head"><span class="saved-name">${esc(entry.email)}</span>${marks}</span>
            <span class="saved-birth">${line}</span>
            <div class="settings-actions">
              <button type="button" class="bar-action" data-admin-action="welcome" data-account="${esc(entry.key)}">${esc(t('admin_welcome_again'))}</button>
              ${remove}
            </div>
          </li>`;
      }).join('');
    };

    // Every account, read anew; false when a sign-out or another account came first.
    const load = async () => {
      const at = generation;
      const { value } = await call('GET', '/api/admin/accounts');
      if (at !== generation) return false;
      if (value === null || typeof value !== 'object' || typeof value.key !== 'string' || !KEY.test(value.key)
        || !Array.isArray(value.accounts) || !value.accounts.every(isAccount)) {
        throw new Error(t('admin_answer_error', { status: 200 }));
      }
      listed = value;
      if (confirming !== null && entryOf(confirming) === null) confirming = null;
      draw();
      return true;
    };

    // A refusal, said here; what it means for the session is the account's to settle.
    const refused = async (err, at) => {
      if (at !== generation) return;
      if (!(err instanceof Refused)) {
        console.error(err);
        say(err.message, true);
        return;
      }
      if (err.status === 401) {
        // The session ended: the server is asked first, since the page may still hold
        // the account; then a sign-in, and the list of the account signed in.
        if (!(await account.recheck(() => at === generation))) {
          if (at !== generation) return;
          await account.signIn();
        }
        if (at !== generation) return;
        await load();
        say(t('admin_signed_in_again'));
        return;
      }
      if (err.status === 403) {
        // Not one of the site's admins (another account signed in, say): no list.
        listed = null;
        draw();
      } else if (err.status === 409) {
        // Another account is signed in in this browser now: the page takes it.
        await account.stillSignedIn(() => at === generation);
      } else if (err.status === 404) {
        // Removed meanwhile: the list as it is now.
        await load();
      }
      say(err.message, true);
    };
    // A refusal settled, or, if settling it fails in turn (the list read again after a
    // sign-in, say), that failure said: nothing is left unhandled, and the page says why.
    const settle = async (err, at) => {
      try {
        await refused(err, at);
      } catch (again) {
        console.error(again);
        say(again.message, true);
      }
    };

    // A change, one at a time, its control saying so while it is under way.
    const act = async (control, pendingKey, task) => {
      if (busy) return;
      busy = true;
      const at = generation;
      const was = control.textContent;
      control.disabled = true;
      control.classList.add('is-pending');
      control.textContent = t(pendingKey);
      view.setAttribute('aria-busy', 'true');
      try {
        await task(at);
      } catch (err) {
        await settle(err, at);
      } finally {
        busy = false;
        view.removeAttribute('aria-busy');
        if (control.isConnected) {
          control.disabled = false;
          control.classList.remove('is-pending');
          control.textContent = was;
        }
      }
    };

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (busy || listed === null) return;
      const address = email.value.trim();
      const chosen = languages.querySelector('input[type="radio"]:checked')?.value ?? null;
      const emailProblem = address === '' ? t('account_need_email')
        : (email.validity.typeMismatch ? t('account_bad_email') : '');
      setField(emailStatus, emailProblem);
      setField(languageStatus, chosen === null ? t('account_need_language') : '');
      email.setAttribute('aria-invalid', String(Boolean(emailProblem)));
      if (emailProblem) {
        email.focus();
        return;
      }
      if (chosen === null) {
        languages.querySelector('input[type="radio"]')?.focus();
        return;
      }
      say('');
      act(send, 'admin_adding', async (at) => {
        const { value } = await call('POST', '/api/admin/accounts', { key: listed.key, email: address, language: chosen });
        if (at !== generation) return;
        if (!isAccount(value?.account) || typeof value.welcomed !== 'boolean') {
          throw new Error(t('admin_answer_error', { status: 201 }));
        }
        form.reset();
        await load();
        if (at !== generation) return;
        say(t(value.welcomed ? 'admin_added' : 'admin_added_unwelcomed', { email: value.account.email }), !value.welcomed);
        list.querySelector(`.admin-item[data-account="${CSS.escape(value.account.key)}"] [data-admin-action]`)?.focus();
      });
    });
    email.addEventListener('input', () => {
      setField(emailStatus, '');
      email.removeAttribute('aria-invalid');
    });
    languages.addEventListener('change', () => setField(languageStatus, ''));

    list.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-admin-action]');
      if (!button || busy || listed === null) return;
      const entry = entryOf(button.dataset.account);
      if (entry === null) return;
      const { key } = listed;
      if (button.dataset.adminAction === 'welcome') {
        say('');
        act(button, 'admin_sending', async (at) => {
          await call('POST', '/api/admin/accounts/welcome', { key, account: entry.key });
          if (at === generation) say(t('admin_welcomed', { email: entry.email }));
        });
        return;
      }
      if (button.dataset.adminAction === 'remove') {
        if (confirming !== entry.key) {
          // Asked once more on the button itself, which keeps its place and its focus:
          // a second press removes.
          confirming = entry.key;
          button.textContent = t('admin_remove_confirm', { email: entry.email });
          return;
        }
        say('');
        act(button, 'admin_removing', async (at) => {
          const { status } = await call('DELETE', '/api/admin/accounts', { key, account: entry.key });
          if (at !== generation) return;
          confirming = null;
          await load();
          if (at !== generation) return;
          // A removal with payments to settle goes on after the answer (202).
          say(t(status === 202 ? 'admin_removing_later' : 'admin_removed', { email: entry.email }));
          count.focus();
        });
      }
    });
    // A Remove pressed once is let go when the focus moves elsewhere on the page, as a
    // second thought. A button the list drew anew left the page with its focus: that
    // is no second thought.
    list.addEventListener('focusout', (event) => {
      if (confirming === null || busy) return;
      const leaving = event.target.closest?.('[data-admin-action="remove"]');
      if (!leaving || !leaving.isConnected || leaving.contains(event.relatedTarget)) return;
      if (leaving.dataset.account !== confirming) return;
      confirming = null;
      leaving.textContent = t('admin_remove');
    });

    return {
      // The page, with every account: the session was checked before it was opened.
      show: async () => {
        view.classList.remove('hidden');
        const at = generation;
        say('');
        try {
          await load();
        } catch (err) {
          await settle(err, at);
        }
      },
      hide: () => view.classList.add('hidden'),
      // Signed out, or another account taken: nothing read for the one before stays,
      // and answers still on their way are not taken.
      forget: () => {
        generation += 1;
        listed = null;
        confirming = null;
        form.reset();
        setField(emailStatus, '');
        setField(languageStatus, '');
        say('');
        draw();
      },
      // The page's words in its language now.
      redraw: () => draw(),
    };
  };

  window.EC_ADMIN = { create };
})();
