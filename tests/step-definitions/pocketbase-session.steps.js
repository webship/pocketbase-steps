'use strict';

// Session step definitions: logging in to the dashboard with the users registry, the login form and its refusals, the
// password reset mail, logging out, and who the session is.
//
// The other step files: pocketbase-records.steps.js (the menus, the collections and their records, the record panel,
// the messages and the confirmations), pocketbase-settings.steps.js (a collection's fields and API rules, the settings,
// the test mail, the logs) and pocketbase-api.steps.js (what the collections' API rules let a visitor or an account do).

const { Given, When, Then } = require('@cucumber/cucumber');
const h = require('./pocketbase-helpers');

/**
 * Log in to the dashboard with an account of the users registry in cucumber.js (`worldParameters.users`), by its
 * handle, and make sure the session is that account's. The first time in a run the account goes through the login
 * form; after that its session is put back. The dashboard is for superusers only.
 *
 * Example #1: Given I am a logged in user with the "administrator" user
 * Example #2: Given we are a logged in user with the "administrator" user
 * Example #3: And I am a logged in user with the "administrator" user
 * Example #4: When I am a logged in user with the "administrator" user
 * Example #5: Given I am a logged in user with the "owner" user
 *
 * Fails with: The "administrator" user could not log in: Invalid login credentials.
 * Hint: Check its email and password in worldParameters.users; the build of the site makes the account "administrator@example.com".
 */
Given(/^(I am|we are) a logged in user with the "([^"]*)" user$/, async function (pronounCase, handle) {
  await h.signInAs(this, handle);
});

/**
 * Log in through the dashboard's login form with the email address and the password of an account of the users
 * registry, and assert nothing: the step to use when the scenario is about the login itself (an account of the app's
 * own users is refused there).
 *
 * Example #1: When I log in with the "administrator" user
 * Example #2: When I log in with the "member" user
 * Example #3: When we log in with the "administrator" user
 * Example #4: And I log in with the "member" user
 * Example #5: When log in with the "administrator" user
 *
 */
When(/^(I |we )*log in with the "([^"]*)" user$/, async function (pronounCase, handle) {
  const user = h.resolveUser(this, handle);
  await h.dropSession(this);
  await h.submitLogin(this, user.email, user.password);
});

/**
 * Fill in the login form with an email address and a password as typed in the step, and send it. It asserts nothing.
 *
 * Example #1: When I log in as "nobody@example.com" with the password "not-the-right-one"
 * Example #2: When I log in as "administrator@example.com" with the password "wrong-password"
 * Example #3: When we log in as "member@example.com" with the password "whatever123"
 * Example #4: And I log in as "someone@example.org" with the password "nope12345"
 * Example #5: When log in as "nobody@example.org" with the password "not-it-either"
 *
 */
When(/^(I |we )*log in as "([^"]*)" with the password "([^"]*)"$/, async function (pronounCase, email, password) {
  if (password && !this.amSecrets.includes(password)) this.amSecrets.push(password);
  await h.dropSession(this);
  await h.submitLogin(this, email, password);
});

/**
 * Forget the dashboard's session in the browser (its key of the site's local storage, nothing else): a visitor.
 *
 * Example #1: Given I am not logged in
 * Example #2: Given we are not logged in
 * Example #3: And I am not logged in
 * Example #4: When I am not logged in
 * Example #5: But I am not logged in
 *
 */
Given(/^(I am|we are) not logged in$/, async function (pronounCase) {
  await h.dropSession(this);
});

/**
 * Assert that the dashboard's session is the account of the users registry (by its handle), asked from the site's own
 * API with the session's token, not read from the page.
 *
 * Example #1: Then I should be logged in as "administrator"
 * Example #2: Then we should be logged in as "administrator"
 * Example #3: And I should be logged in as "administrator"
 * Example #4: Then should be logged in as "administrator"
 * Example #5: But I should be logged in as "administrator"
 *
 * Fails with: The session is not the "administrator" account's: the dashboard has no session.
 * Hint: Log in as "administrator" first, or check the account's email in worldParameters.users.
 */
Then(/^(I |we )*should be logged in as "([^"]*)"$/, async function (pronounCase, handle) {
  const user = h.resolveUser(this, handle);
  const me = await h.until(async () => { const m = await h.currentUser(this); return m && h.same(m.email, user.email) ? m : null; }, h.WAIT.element);
  if (!me) {
    const now = await h.currentUser(this);
    throw h.failure(this.page, `The session is not the "${handle}" account's: ${now ? `the site knows it as ${now.email}` : 'the dashboard has no session'}.`, { hint: `Log in as "${handle}" first, or check the account's email in worldParameters.users.` });
  }
});

/**
 * Assert that the dashboard has no session the site accepts (a visitor).
 *
 * Example #1: Then I should not be logged in
 * Example #2: Then we should not be logged in
 * Example #3: And I should not be logged in
 * Example #4: But I should not be logged in
 * Example #5: Then should not be logged in
 *
 * Fails with: The site still knows the session as administrator@example.com.
 * Hint: Log out first, or check that the login was refused.
 */
Then(/^(I |we )*should not be logged in$/, async function (pronounCase) {
  const gone = await h.until(async () => !(await h.currentUser(this)), h.WAIT.element);
  if (!gone) {
    const me = await h.currentUser(this);
    throw h.failure(this.page, `The site still knows the session as ${me ? me.email : 'an account'}.`, { hint: 'Log out first, or check that the login was refused.' });
  }
});

/**
 * Log out through the account's menu of the top bar ("Logout"), and wait for the login page.
 *
 * Example #1: When I log out
 * Example #2: When we log out
 * Example #3: And I log out
 * Example #4: Then I log out
 * Example #5: When log out
 *
 * Fails with: The top bar has no account menu to log out from.
 * Hint: Log in first; the account's menu is the account's email address at the right of the top bar.
 */
When(/^(I |we )*log out$/, async function (pronounCase) {
  const page = this.page;
  await h.dashboardReady(this);
  const trigger = page.locator('.app-header .logged-user').first();
  if (!(await h.until(() => trigger.isVisible(), h.WAIT.element))) throw h.failure(page, 'The top bar has no account menu to log out from.', { hint: 'Log in first; the account\'s menu is the account\'s email address at the right of the top bar.' });
  await trigger.click();
  const item = page.locator('.logged-user-dropdown .dropdown-item-logout');
  await item.waitFor({ state: 'visible', timeout: h.WAIT.element });
  await item.click();
  await h.until(() => /#\/login/.test(page.url()), h.WAIT.page);
  await h.settle(page);
  this.amSignedIn = '';
});

/**
 * Assert that the login form refused what it was sent, with a message that holds the text (letter case aside), and
 * that no session was made.
 *
 * Example #1: Then the login should be refused with "Invalid login credentials."
 * Example #2: Then the login should be refused with "Invalid login credentials"
 * Example #3: And the login should be refused with "invalid login"
 * Example #4: But the login should be refused with "credentials"
 * Example #5: Then the login should be refused with "Invalid"
 *
 * Fails with: The login was not refused with "Invalid login credentials.": the site knows the session as administrator@example.com.
 * Hint: The account may exist with that password; a refusal shows a message on the login page.
 */
Then(/^the login should be refused with "([^"]*)"$/, async function (text) {
  const page = this.page;
  const said = await h.until(async () => {
    const r = await h.refusal(page, this.amNotesAt);
    return r && h.holds(r, text) ? r : '';
  }, h.WAIT.element);
  if (!said) {
    const me = await h.currentUser(this);
    const shown = await h.refusal(page, this.amNotesAt);
    throw h.failure(page, `The login was not refused with "${text}": ${me ? `the site knows the session as ${me.email}` : shown ? `the page says "${shown}"` : 'the page shows no message'}.`, { hint: 'The account may exist with that password; a refusal shows a message on the login page.' });
  }
  if (await h.currentUser(this)) throw h.failure(page, `The page says "${said}", but the dashboard made a session anyway.`, { hint: 'Read the logs of the dashboard (Logs).' });
});

/**
 * Assert that the page shows the dashboard's login form, or that it does not (a logged-in page).
 *
 * Example #1: Then I should see the login form
 * Example #2: Then I should not see the login form
 * Example #3: And we should see the login form
 * Example #4: But I should not see the login form
 * Example #5: Then should see the login form
 *
 * Fails with: The page shows no login form.
 * Hint: Open the dashboard as a visitor ("Given I am not logged in", then "When I go to the dashboard").
 */
Then(/^(I |we )*should( not)* see the login form$/, async function (pronounCase, notCase) {
  const page = this.page;
  const form = h.loginForm(page);
  if (notCase) {
    const gone = await h.until(async () => !(await form.email.isVisible().catch(() => false)), h.WAIT.element);
    if (!gone) throw h.failure(page, 'The page shows the login form.', { hint: 'Log in first.' });
    return;
  }
  const shown = await h.until(() => form.email.isVisible().catch(() => false), h.WAIT.page);
  if (!shown) throw h.failure(page, 'The page shows no login form.', { hint: 'Open the dashboard as a visitor ("Given I am not logged in", then "When I go to the dashboard").' });
});

/**
 * Open the dashboard (/_/ of the site) and wait for its page: the login form for a visitor, its collections for a
 * superuser.
 *
 * Example #1: When I go to the dashboard
 * Example #2: Given I go to the dashboard
 * Example #3: And we go to the dashboard
 * Example #4: When go to the dashboard
 * Example #5: Then I go to the dashboard
 *
 */
When(/^(I |we )*go to the dashboard$/, async function (pronounCase) {
  await h.go(this.page, h.dashboard(this, ''));
});

/**
 * Ask for a password reset link through the "Forgotten password" form of the login page. The password does not
 * change: the site only sends a mail with a link. The site sends one link per account every two minutes and answers
 * the same in between, so a link it sent in the two minutes before counts for the mail step that follows.
 *
 * Example #1: When I ask for a password reset link for "administrator@example.com"
 * Example #2: When we ask for a password reset link for "administrator@example.com"
 * Example #3: And I ask for a password reset link for "administrator@example.com"
 * Example #4: When I ask for a password reset link for "nobody@example.com"
 * Example #5: When ask for a password reset link for "administrator@example.com"
 *
 * Fails with: The "Forgotten password" form did not say it sent the link: no answer.
 * Hint: Open the login page's "Forgotten password" link in a browser.
 */
When(/^(I |we )*ask for a password reset link for "([^"]*)"$/, async function (pronounCase, email) {
  const page = this.page;
  if (h.onDashboard(this) && !/#\/(login|request-password-reset)/.test(page.url())) await h.dropSession(this);
  await h.go(page, h.dashboard(this, 'request-password-reset'));
  const field = page.locator('main form input[type="email"], main form input[name="email"]').first();
  if (!(await h.until(() => field.isVisible(), h.WAIT.page))) throw h.failure(page, 'The page shows no "Forgotten password" form.', { hint: 'Log out first: the form is a visitor\'s.' });
  // The site sends one reset link per account every two minutes (a guard of its own, kept in memory): a link sent
  // in that window is the one this request gets, so the mail step counts it.
  this.amMailsSince = Date.now() - 125000;
  await field.fill(email);
  const response = await h.clickAndAwait(page, page.locator('main form button:not([type="button"])').last(), h.WAIT.request, (r) => /request-password-reset/.test(r.url()));
  const said = await h.until(async () => {
    const t = await page.locator('main').innerText().catch(() => '');
    return /check .* for the recovery link/i.test(h.fold(t)) ? t : '';
  }, h.WAIT.element);
  if (!said) throw h.failure(page, `The "Forgotten password" form did not say it sent the link: ${response ? `the site answered ${response.status()}` : 'no answer'}.`, { hint: 'Open the login page\'s "Forgotten password" link in a browser.' });
});

/**
 * Assert that a mail whose subject holds the text reached the address since the scenario began (or since the step
 * that asked for it), read from the mail catcher's API (Mailpit, worldParameters.mailUrl). Mail leaves the site in the
 * background, so the step waits for it.
 *
 * Example #1: Then a mail "Reset your" should reach "administrator@example.com"
 * Example #2: Then a mail "password" should reach "administrator@example.com"
 * Example #3: And a mail "Reset your Webship test app password" should reach "tester@example.com"
 * Example #4: Then a mail "Login from a new location" should reach "administrator@example.com"
 * Example #5: But a mail "Reset" should reach "tester@example.com"
 *
 * Fails with: No mail "Reset your" reached administrator@example.com during the scenario; it got none.
 * Hint: The site sends its mail to the mail catcher of its project (the build's mail settings); check worldParameters.mailUrl.
 */
Then(/^a mail "([^"]*)" should reach "([^"]*)"$/, async function (subject, address) {
  const since = this.amMailsSince || this.amStarted;
  const found = await h.until(async () => {
    const list = await h.mails(this, address);
    return list.find((m) => m.created >= since - 1000 && h.holds(m.subject, subject));
  }, h.WAIT.request);
  if (!found) {
    const list = (await h.mails(this, address).catch(() => [])).filter((m) => m.created >= since - 1000);
    throw h.failure(this.page, `No mail "${subject}" reached ${address} during the scenario; it got ${h.quoted(list.map((m) => m.subject))}.`, { hint: 'The site sends its mail to the mail catcher of its project (the build\'s mail settings); check worldParameters.mailUrl.' });
  }
});
