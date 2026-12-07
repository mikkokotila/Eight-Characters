// Run with Node's built-in test runner and an explicitly selected Playwright install.
// Admin: the site's admins' own page (docs/Account.md, Admin), at #admin, from the
// account's window. Every account, the newest first; Add an account, which makes one in
// the language chosen for it and sends it the welcome email; Send the welcome again; and
// Remove, which asks once more on its button. The app under test names its admins in
// EC_ADMIN_EMAILS, and tests/run_checks.py tells the suite who they are.
import {
  assert, describe, it, engineName, profiles, settled, withPage, playwright,
} from './chart-helpers.mjs';
import { newAccount, newAddress, newSession, readMail, signInPage, asAccount } from './account-helpers.mjs';

const ADMIN = process.env.EC_ADMIN_EMAILS?.split(',')[0].trim();
assert.ok(ADMIN, 'Set EC_ADMIN_EMAILS as the app under test has it: the suite signs in as its first admin.');

const text = async (page, selector) => (await page.locator(selector).textContent()).trim();
// The page is drawn once no change is under way.
const idle = (page) => page.waitForFunction(() => !document.getElementById('admin-view').hasAttribute('aria-busy'));
// The Admin page, as an address opens it, with every account listed (or its refusal said).
async function openAdmin(page) {
  await page.goto(new URL('/#admin', process.env.EC_BASE_URL).href);
  await page.locator('#admin-view').waitFor({ state: 'visible' });
  await page.waitForFunction(() => document.querySelector('#admin-list .admin-item')
    || !document.getElementById('admin-status').classList.contains('hidden'));
  await settled(page);
}
const row = (page, email) => page.locator('#admin-list .admin-item').filter({
  has: page.locator('.saved-name', { hasText: new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }),
});
const emailsListed = (page) => page.locator('#admin-list .saved-name').allTextContents();
// An account made by the admin, through the API, as Add makes one.
async function addedByAdmin(admin, email, language = 'en') {
  return asAccount(playwright, admin, async (request) => {
    const added = await request.post('/api/admin/accounts', { data: { key: admin.key, email, language } });
    assert.equal(added.status(), 201, `Adding ${email}: ${await added.text()}`);
    return added.json();
  });
}

for (const profile of profiles) {
  describe(`${engineName} / ${profile.name} / admin`, { concurrency: false }, () => {
    let admin;
    const check = (name, run) => it(name, { timeout: 120000 }, () => withPage(profile, async (page) => {
      admin ??= await newAccount(playwright, { email: ADMIN });
      await signInPage(page, admin);
      await run(page);
    }, { signedIn: false }));

    check('an admin opens Admin from the account window, and the list names the admin as such', async (page) => {
      await page.goto(new URL('/', process.env.EC_BASE_URL).href);
      await page.locator('#input-view').waitFor({ state: 'visible' });
      await page.locator('#account-btn').click();
      await page.locator('#account-admin').waitFor({ state: 'visible' });
      assert.equal(await text(page, '#account-admin'), 'Admin');
      await page.locator('#account-admin').click();
      await page.locator('#admin-view').waitFor({ state: 'visible' });
      await page.locator('#admin-list .admin-item').first().waitFor();
      assert.equal(await page.evaluate(() => location.hash), '#admin');
      assert.equal(await page.evaluate(() => document.title), 'Admin — Eightchord');
      assert.equal(await page.locator('#admin-view h1').innerText(), 'Admin');
      assert.equal(await page.locator('#account-dialog').evaluate((dialog) => dialog.open), false);
      const own = row(page, ADMIN);
      assert.deepEqual(await own.locator('.saved-mark').allTextContents(), ['You', 'Admin']);
      // An admin's account is left to its owner: it has no Remove here.
      assert.equal(await own.locator('[data-admin-action="remove"]').count(), 0);
      assert.match(await text(page, '#admin-count'), /^\d+ accounts?$/);
      // Close goes back to the page it was opened from.
      await page.locator('#admin-close').click();
      await page.locator('#input-view').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#admin-view').isVisible(), false);
    });

    check('an account that is not an admin has no Admin, and the page refuses it', async (page) => {
      const reader = await newAccount(playwright, { label: 'not-admin' });
      await page.context().clearCookies();
      await signInPage(page, reader);
      await page.goto(new URL('/', process.env.EC_BASE_URL).href);
      await page.locator('#account-btn').click();
      await page.locator('#account-menu').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#account-admin').isVisible(), false);
      await openAdmin(page);
      assert.equal(await text(page, '#admin-status'), 'Only the site’s admins can do this.');
      assert.equal(await page.locator('#admin-add-form').isVisible(), false);
      assert.equal(await page.locator('#admin-list .admin-item').count(), 0);
    });

    check('Add asks for the language, makes the account, lists it first and welcomes it in its language', async (page) => {
      await openAdmin(page);
      const email = newAddress('added');
      await page.locator('#admin-email').fill(email.toUpperCase());
      await page.locator('#admin-add-send').click();
      assert.equal(await text(page, '#admin-language-status'), 'Choose the account’s language.');
      await page.locator('#admin-language input[value="zh"]').check();
      assert.equal(await text(page, '#admin-language-status'), '');
      await page.locator('#admin-add-send').click();
      await page.locator('#admin-status:not(.hidden)').waitFor();
      await idle(page);
      assert.equal(await text(page, '#admin-status'), `${email} is added, and its welcome email is on its way.`);
      assert.equal((await emailsListed(page))[0], email);
      assert.match(await row(page, email).locator('.saved-birth').innerText(), /^中文 · Free · Joined /);
      // The form is ready for the next.
      assert.equal(await page.locator('#admin-email').inputValue(), '');
      assert.equal(await page.locator('#admin-language input:checked').count(), 0);
      const mail = await readMail(email);
      assert.equal(mail.subject, '欢迎来到 Eightchord');
      assert.equal(mail.code, null);
      // An address with an account is said, not added again.
      await page.locator('#admin-email').fill(email);
      await page.locator('#admin-language input[value="en"]').check();
      await page.locator('#admin-add-send').click();
      await page.locator('#admin-status.is-error').waitFor();
      assert.equal(await text(page, '#admin-status'), 'That address has an account already.');
      assert.equal((await emailsListed(page)).filter((listed) => listed === email).length, 1);
    });

    check('in Chinese, Admin says the API’s refusals in its own words', async (page) => {
      await page.addInitScript(() => localStorage.setItem('eight_characters_lang', 'zh'));
      await openAdmin(page);
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'zh-Hans');
      // An address with an account already, and one the browser takes but the API does not.
      for (const [email, said] of [[ADMIN, '这个地址已经有账户了。'], ['reader@localhost', '请检查邮箱地址。']]) {
        await page.locator('#admin-email').fill(email);
        await page.locator('#admin-language input[value="en"]').check();
        await page.locator('#admin-add-send').click();
        await page.waitForFunction((words) => document.getElementById('admin-status').textContent.trim() === words, said);
        await idle(page);
        assert.equal(await page.locator('#admin-status').evaluate((status) => status.classList.contains('is-error')), true);
      }
    });

    check('Send the welcome again sends it to the account', async (page) => {
      const email = newAddress('welcomed');
      await addedByAdmin(admin, email, 'en');
      await openAdmin(page);
      await row(page, email).locator('[data-admin-action="welcome"]').click();
      await page.locator('#admin-status:not(.hidden)').waitFor();
      await idle(page);
      assert.equal(await text(page, '#admin-status'), `The welcome email is on its way to ${email}.`);
      assert.equal((await readMail(email)).subject, 'Welcome to Eightchord');
    });

    check('Remove asks once more on its button, lets go when the focus leaves, then removes the account everywhere', async (page) => {
      const email = newAddress('removed');
      await addedByAdmin(admin, email, 'en');
      const removed = await newSession(playwright, { email });
      await openAdmin(page);
      const remove = row(page, email).locator('[data-admin-action="remove"]');
      assert.equal(await remove.innerText(), 'Remove');
      // Pressed from the keys, it keeps its focus; leaving it is a second thought.
      await remove.focus();
      await page.keyboard.press('Enter');
      assert.equal(await remove.innerText(), `Remove ${email}?`);
      await page.locator('#admin-email').focus();
      assert.equal(await remove.innerText(), 'Remove');
      await remove.click();
      assert.equal(await remove.innerText(), `Remove ${email}?`);
      assert.deepEqual((await emailsListed(page)).includes(email), true);
      await remove.click();
      await page.locator('#admin-status:not(.hidden)').waitFor();
      await idle(page);
      assert.equal(await text(page, '#admin-status'), `${email} is removed.`);
      assert.equal((await emailsListed(page)).includes(email), false);
      // Its session went with it.
      const status = await asAccount(playwright, removed, async (request) => (await request.get('/api/account')).status());
      assert.equal(status, 401);
    });

    check('a list that cannot be read again after a refusal is said on the page, not left unhandled', async (page) => {
      // The first read is refused (404), so the page reads the list again; that read
      // cannot reach the server. The page says so, and nothing is left uncaught (#186).
      let reads = 0;
      await page.route('**/api/admin/accounts', (route) => {
        if (route.request().method() !== 'GET') return route.fallback();
        reads += 1;
        if (reads === 1) return route.fulfill({ status: 404, json: { detail: 'Not found.' } });
        return route.abort('internetdisconnected');
      });
      await page.goto(new URL('/#admin', process.env.EC_BASE_URL).href);
      await page.locator('#admin-view').waitFor({ state: 'visible' });
      await page.locator('#admin-status.is-error').waitFor();
      assert.equal(await text(page, '#admin-status'), 'The server could not be reached. Try again.');
      assert.equal(reads, 2);
      assert.equal(await page.locator('#admin-list .admin-item').count(), 0);
    });
  });
}
