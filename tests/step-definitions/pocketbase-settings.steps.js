'use strict';

// Settings step definitions: a collection's settings read only (its fields and their kinds, its API rules), the test
// mail of the mail settings, and the logs of the requests. A suite never changes a collection's schema or the site's
// settings.

const { When, Then } = require('@cucumber/cucumber');
const h = require('./pocketbase-helpers');

/** The rules of a collection, by the name the dashboard gives them, and the key of each in the site's API. */
const RULES = { 'list/search': 'listRule', list: 'listRule', search: 'listRule', view: 'viewRule', create: 'createRule', update: 'updateRule', delete: 'deleteRule' };

/**
 * Open the settings panel of a collection (its fields and its API rules), read only: the scenario closes it without
 * saving.
 *
 * Example #1: When I open the settings of the collection "posts"
 * Example #2: When I open the settings of the collection "categories"
 * Example #3: And I open the settings of the collection "users"
 * Example #4: When we open the settings of the collection "posts"
 * Example #5: When open the settings of the collection "categories"
 *
 * Fails with: The page of the collection "posts" has no "Collection settings" button.
 * Hint: The button is the cog next to the collection's name above its records.
 */
When(/^(I |we )*open the settings of the collection "([^"]*)"$/, async function (pronounCase, name) {
  const page = this.page;
  await h.dashboardReady(this);
  if (!new RegExp(`[?&]collection=${encodeURIComponent(name)}(&|$)`).test(page.url())) {
    await h.go(page, h.dashboard(this, `collections?collection=${encodeURIComponent(name)}`));
  }
  await h.tableReady(page);
  const button = page.getByRole('button', { name: 'Collection settings', exact: true }).first();
  if (!(await button.isVisible().catch(() => false))) throw h.failure(page, `The page of the collection "${name}" has no "Collection settings" button.`, { hint: 'The button is the cog next to the collection\'s name above its records.' });
  await button.click();
  await h.needPanel(page);
  await h.settle(page);
});

/**
 * Assert that the collection of the open settings panel has a field of that name, and of that kind (text, number,
 * bool, email, url, editor, date, autodate, select, file, relation, json, geoPoint, password).
 *
 * Example #1: Then the collection should have the field "title" of the kind "text"
 * Example #2: Then the collection should have the field "status" of the kind "select"
 * Example #3: And the collection should have the field "category" of the kind "relation"
 * Example #4: Then the collection should have the field "featured" of the kind "bool"
 * Example #5: Then the collection should have the field "cover" of the kind "file"
 *
 * Fails with: The collection has no field "headline"; it has "id", "title", "status", ….
 * Hint: Open the settings of the collection first.
 */
Then(/^the collection should have the field "([^"]*)" of the kind "([^"]*)"$/, async function (name, kind) {
  const page = this.page;
  const panel = await h.needPanel(page);
  const tab = panel.locator('.tabs-header .tab-item, [role="tab"]').filter({ hasText: h.exactly('Fields') }).first();
  if (await tab.isVisible().catch(() => false)) await tab.click();
  const fields = await h.until(async () => {
    const list = await panel.locator('details.record-field-settings').evaluateAll((ds) => ds.map((d) => ({
      name: (d.querySelector('input[name$=".name"]') || {}).value || '',
      kind: ((d.className.match(/field-type-([A-Za-z0-9]+)/) || [])[1]) || '',
    })));
    return list.length ? list : null;
  }, h.WAIT.element);
  if (!fields) throw h.failure(page, 'The open panel lists no fields of a collection.', { hint: 'Open the settings of the collection first.' });
  const found = fields.find((f) => f.name === name);
  if (!found) throw h.failure(page, `The collection has no field "${name}"; it has ${h.quoted(fields.map((f) => f.name))}.`, { hint: 'Open the settings of the collection first.' });
  if (!h.same(found.kind, kind)) throw h.failure(page, `The field "${name}" is of the kind "${found.kind}", not "${kind}".`, { hint: 'The kind is the one the collection\'s settings show for the field.' });
});

/**
 * Assert an API rule of the collection of the open settings panel ("List/Search", "View", "Create", "Update",
 * "Delete"), as its "API rules" tab shows it: the rule's filter, "superusers only" when it is locked, or "everyone"
 * when it is empty.
 *
 * Example #1: Then the "List/Search" rule should be "status = 'published' || @request.auth.id != ''"
 * Example #2: Then the "Update" rule should be "superusers only"
 * Example #3: And the "Create" rule should be "@request.auth.collectionName = 'users'"
 * Example #4: Then the "View" rule should be "everyone"
 * Example #5: Then the "Delete" rule should be "superusers only"
 *
 * Fails with: The "Update" rule is "@request.auth.id != ''", not "superusers only".
 * Hint: Open the settings of the collection first; the rules are on its "API rules" tab.
 */
Then(/^the "([^"]*)" rule should be "([^"]*)"$/, async function (rule, value) {
  const page = this.page;
  const panel = await h.needPanel(page);
  const key = RULES[rule.toLowerCase()];
  if (!key) throw h.friendly({ message: `No API rule "${rule}".`, hint: 'The rules are "List/Search", "View", "Create", "Update" and "Delete".' });
  const tab = panel.locator('.tabs-header .tab-item, [role="tab"], .tab-item').filter({ hasText: /^\s*API rules\s*$/i }).first();
  if (!(await tab.isVisible().catch(() => false))) throw h.failure(page, 'The open panel has no "API rules" tab.', { hint: 'Open the settings of the collection first; the rules are on its "API rules" tab.' });
  await tab.click();
  const label = { listRule: 'List/Search rule', viewRule: 'View rule', createRule: 'Create rule', updateRule: 'Update rule', deleteRule: 'Delete rule' }[key];
  const read = async () => panel.evaluate((root, wanted) => {
    const labels = [...root.querySelectorAll('label, .rule-label, .field label, .txt')].filter((l) => (l.textContent || '').replace(/\s+/g, ' ').trim().startsWith(wanted));
    for (const l of labels) {
      const box = l.closest('.field, .rule-field, .fields, .rule') || l.parentElement;
      if (!box) continue;
      const text = (box.innerText || '').replace(/\s+/g, ' ').trim();
      if (/Superusers only/i.test(text) && /Unlock and set custom rule/i.test(text)) return 'superusers only';
      const editor = box.querySelector('.code-editor-content, textarea, input');
      if (editor) {
        const v = ('value' in editor && editor.tagName !== 'DIV' ? editor.value : editor.textContent) || '';
        return v.replace(/\s+/g, ' ').trim() || 'everyone';
      }
    }
    return null;
  }, label);
  const ok = await h.until(async () => { const v = await read(); return v !== null && h.same(v, value); }, h.WAIT.element);
  if (!ok) {
    const now = await read();
    throw h.failure(page, now === null ? `The "API rules" tab shows no "${label}".` : `The "${rule}" rule is "${now}", not "${value}".`, { hint: 'Open the settings of the collection first; the rules are on its "API rules" tab.' });
  }
});

/**
 * Send a test mail from the mail settings ("Send test email"): the template by its name ("Verification", "Password
 * reset", "Confirm email change", "OTP", "Login alert") to an address, and wait for the site's answer.
 *
 * Example #1: When I send the test email "Password reset" to "tester@example.com"
 * Example #2: When I send the test email "Verification" to "tester@example.com"
 * Example #3: And I send the test email "Login alert" to "tester@example.org"
 * Example #4: When we send the test email "OTP" to "tester@example.com"
 * Example #5: When send the test email "Confirm email change" to "tester@example.com"
 *
 * Fails with: The test mail has no template "Welcome"; it has "Verification", "Password reset", ….
 * Hint: The templates are those of an auth collection.
 */
When(/^(I |we )*send the test email "([^"]*)" to "([^"]*)"$/, async function (pronounCase, template, address) {
  const page = this.page;
  await h.dashboardReady(this);
  if (!/#\/settings\/mail/.test(page.url())) await h.go(page, h.dashboard(this, 'settings/mail'));
  const open = page.getByRole('button', { name: /Send test email/ }).first();
  if (!(await h.until(() => open.isVisible(), h.WAIT.page))) throw h.failure(page, 'The mail settings show no "Send test email" button.', { hint: 'Log in as a superuser first.' });
  await open.click();
  const panel = await h.needPanel(page);
  const radios = panel.locator('input[type="radio"][name="template"]');
  await h.until(async () => (await radios.count()) > 0, h.WAIT.element);
  const choice = panel.getByLabel(template, { exact: true });
  if (!(await choice.count())) {
    const names = await panel.locator('input[type="radio"][name="template"] + label').allInnerTexts();
    await panel.locator('.modal-footer button', { hasText: 'Close' }).click();
    throw h.failure(page, `The test mail has no template "${template}"; it has ${h.quoted(names)}.`, { hint: 'The templates are those of an auth collection.' });
  }
  await choice.check();
  await panel.locator('input[type="email"], input[name="email"]').first().fill(address);
  this.amMailsSince = Date.now() - 2000;
  this.amNotesAt = (await h.notes(page)).length;
  await h.clickAndAwait(page, panel.locator('.modal-footer button', { hasText: h.exactly('Send') }), h.WAIT.request, (r) => /\/api\/settings\/test\/email/.test(r.url()));
});

/**
 * Assert that the logs (the dashboard's "Logs" page) list a request whose message holds the text, such as "GET
 * /api/collections/posts/records". The step opens the logs and asks them to include the superusers' own requests.
 *
 * Example #1: Then the logs should list a request "GET /api/collections/posts/records"
 * Example #2: Then the logs should list a request "POST /api/collections/_superusers/auth-with-password"
 * Example #3: And the logs should list a request "/api/health"
 * Example #4: Then the logs should list a request "DELETE /api/collections/posts/records"
 * Example #5: Then the logs should list a request "POST /api/settings/test/email"
 *
 * Fails with: The logs list no request "GET /api/nothing"; the newest are "GET /api/collections/posts/records", ….
 * Hint: The logs keep the requests of the last days; a request shows a little after it is made.
 */
Then(/^the logs should list a request "([^"]*)"$/, async function (text) {
  const page = this.page;
  await h.dashboardReady(this);
  await h.go(page, h.dashboard(this, 'logs'));
  const include = page.getByLabel('Include requests by superusers');
  if (await include.count() && !(await include.isChecked().catch(() => true))) {
    await include.check().catch(async () => page.getByText('Include requests by superusers').click());
  }
  const messages = async () => page.locator('table td.col-field-name-message, table td.col-type-message, table tbody td:nth-child(3)').allInnerTexts().then((t) => t.map(h.fold)).catch(() => []);
  const found = await h.until(async () => {
    const list = await messages();
    if (list.some((m) => h.holds(m, text))) return true;
    await page.getByRole('button', { name: 'Refresh' }).first().click().catch(() => {});
    await h.settle(page);
    return false;
  }, h.WAIT.request);
  if (!found) {
    const list = (await messages()).slice(0, 5).map((m) => m.split(' status:')[0]);
    throw h.failure(page, `The logs list no request "${text}"; the newest are ${h.quoted(list)}.`, { hint: 'The logs keep the requests of the last days; a request shows a little after it is made.' });
  }
});
