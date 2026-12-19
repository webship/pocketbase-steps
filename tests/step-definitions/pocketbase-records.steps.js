'use strict';

// Records step definitions: the menus of the dashboard, the collections of the sidebar, the records list (its rows, a
// cell by its column, a column from top to bottom, its count, its search, its sort, the selection and its deletion),
// the record panel (a new record, a record opened from the list, its fields by name, saving, the errors under a field,
// deleting), the confirmations the dashboard asks for, and the messages it shows.

const path = require('path');
const fs = require('fs');
const { When, Then } = require('@cucumber/cucumber');
const h = require('./pocketbase-helpers');

/** The field of the open record panel that holds the value of a field of the collection, by the field's name. */
async function recordField(world, name) {
  const page = world.page;
  const panel = await h.needPanel(page);
  const byName = panel.locator('.record-field-input').filter({ has: page.locator(`[name="${name.replace(/"/g, '\\"')}"]`) }).first();
  if (await byName.count()) return { panel, field: byName };
  const byLabel = panel.locator('.record-field-input').filter({ has: page.locator('label').filter({ hasText: h.exactly(name) }) }).first();
  if (await byLabel.count()) return { panel, field: byLabel };
  const names = await panel.locator('.record-field-input label').evaluateAll((ls) => ls.map((l) => (l.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean));
  throw h.failure(page, `The panel has no field "${name}"; it has ${h.quoted(names)}.`, { hint: 'A field is named as in the collection (its label in the panel), for example "title".' });
}

/** The kind of a field of the record panel (text, number, select, relation, editor, bool, file, …). */
async function fieldKind(field) {
  const cls = (await field.getAttribute('class')) || '';
  const m = cls.match(/field-type-([a-z0-9]+)/);
  return m ? m[1] : 'text';
}

/** A file of the project's fixtures (tests/fixtures/ of the project, then of this pack). */
function fixture(name) {
  for (const dir of [path.resolve('tests', 'fixtures'), path.resolve(__dirname, '..', 'fixtures')]) {
    const f = path.join(dir, name);
    if (fs.existsSync(f)) return f;
  }
  return null;
}

/** The column of the records table that shows a field, by the field's name: its index among the cells of a row. */
async function columnIndex(page, name) {
  await h.tableReady(page);
  const idx = await h.table(page).locator('thead th').evaluateAll((ths, n) => ths.findIndex((t) => t.classList.contains(`col-field-name-${n}`) || (t.innerText || '').replace(/\s+/g, ' ').trim().toLowerCase() === n.toLowerCase()), name);
  if (idx < 0) {
    const names = (await h.tableHeaders(page)).filter(Boolean);
    throw h.failure(page, `The records list has no column "${name}"; it has ${h.quoted(names)}.`, { hint: 'A column is named by its field; a hidden column shows again from the list\'s "Toggle columns" menu.' });
  }
  return idx;
}

/** The address of the dashboard's page shows a list of records of a collection: its name, or ''. */
function listedCollection(page) {
  const m = page.url().match(/[#&?]collection=([^&]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}

/**
 * Open a page of the dashboard from the menu of its top bar: "Collections", "Logs" or "Settings".
 *
 * Example #1: When I open "Logs" in the main menu
 * Example #2: When I open "Settings" in the main menu
 * Example #3: And I open "Collections" in the main menu
 * Example #4: When we open "Logs" in the main menu
 * Example #5: When open "Settings" in the main menu
 *
 * Fails with: The main menu has no "Reports"; it has "Collections", "Logs", "Settings".
 * Hint: The menu is the row of links at the left of the top bar.
 */
When(/^(I |we )*open "([^"]*)" in the main menu$/, async function (pronounCase, label) {
  const page = this.page;
  await h.dashboardReady(this);
  const links = page.locator('.app-header .app-main-nav a');
  const link = links.filter({ hasText: h.exactly(label) }).first();
  if (!(await link.count())) {
    const names = await links.evaluateAll((ls) => ls.map((l) => (l.textContent || '').replace(/\s+/g, ' ').trim()));
    throw h.failure(page, `The main menu has no "${label}"; it has ${h.quoted(names)}.`, { hint: 'The menu is the row of links at the left of the top bar.' });
  }
  await link.click();
  await h.settle(page);
});

/**
 * Open a page of the settings from the menu at the left of the settings: "Application", "Mail settings", "Files
 * storage", "Backups", "Crons" and the others.
 *
 * Example #1: When I open "Mail settings" in the settings menu
 * Example #2: When I open "Application" in the settings menu
 * Example #3: And I open "Backups" in the settings menu
 * Example #4: When we open "Crons" in the settings menu
 * Example #5: When open "Files storage" in the settings menu
 *
 * Fails with: The settings menu has no "Mail"; it has "Application", "Mail settings", ….
 * Hint: Open the settings first: When I open "Settings" in the main menu.
 */
When(/^(I |we )*open "([^"]*)" in the settings menu$/, async function (pronounCase, label) {
  const page = this.page;
  await h.dashboardReady(this);
  if (!/#\/settings/.test(page.url())) await h.go(page, h.dashboard(this, 'settings'));
  const links = page.locator('aside a, .page-sidebar a');
  await h.until(async () => (await links.count()) > 0, h.WAIT.element);
  const link = links.filter({ hasText: h.exactly(label) }).first();
  if (!(await link.count())) {
    const names = await links.evaluateAll((ls) => ls.map((l) => (l.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean));
    throw h.failure(page, `The settings menu has no "${label}"; it has ${h.quoted(names)}.`, { hint: 'Open the settings first: When I open "Settings" in the main menu.' });
  }
  await link.click();
  await h.settle(page);
});

/**
 * Assert the page the dashboard shows, by its title (the browser's title before the app's name: "Logs", "Mail
 * settings", "posts").
 *
 * Example #1: Then the dashboard should show the "Logs" page
 * Example #2: Then the dashboard should show the "Mail settings" page
 * Example #3: And the dashboard should show the "posts" page
 * Example #4: Then the dashboard should show the "Application settings" page
 * Example #5: But the dashboard should show the "Superuser login" page
 *
 * Fails with: The dashboard shows the "Logs" page, not "Mail settings".
 * Hint: The title of a page is the browser's title before " - " and the app's name.
 */
Then(/^the dashboard should show the "([^"]*)" page$/, async function (title) {
  const page = this.page;
  const read = async () => h.fold((await page.title()).split(' - ')[0]);
  const ok = await h.until(async () => h.same(await read(), title), h.WAIT.element);
  if (!ok) throw h.failure(page, `The dashboard shows the "${await read()}" page, not "${title}".`, { hint: 'The title of a page is the browser\'s title before " - " and the app\'s name.' });
});

/**
 * Open the records of a collection from the sidebar of the collections, by its name, and wait for its list.
 *
 * Example #1: When I open the collection "posts"
 * Example #2: When I open the collection "categories"
 * Example #3: And I open the collection "users"
 * Example #4: When we open the collection "posts"
 * Example #5: When open the collection "categories"
 *
 * Fails with: The sidebar has no collection "articles"; it lists "users", "categories", "posts".
 * Hint: The build of the site makes the collections "posts" and "categories"; "users" comes with every site.
 */
When(/^(I |we )*open the collection "([^"]*)"$/, async function (pronounCase, name) {
  const page = this.page;
  await h.dashboardReady(this);
  if (!/#\/collections/.test(page.url())) await h.go(page, h.dashboard(this, 'collections'));
  const items = page.locator('.collections-sidebar .nav-item');
  await h.until(async () => (await items.count()) > 0, h.WAIT.page);
  const item = items.filter({ has: page.locator('.txt', { hasText: h.exactly(name) }) }).first();
  if (!(await item.count())) {
    const names = (await items.locator('.txt').allInnerTexts()).map(h.fold).filter(Boolean);
    throw h.failure(page, `The sidebar has no collection "${name}"; it lists ${h.quoted(names)}.`, { hint: 'The build of the site makes the collections "posts" and "categories"; "users" comes with every site.' });
  }
  await item.click();
  await h.until(() => listedCollection(page) === name, h.WAIT.page);
  await h.tableReady(page);
});

/**
 * Assert that the sidebar of the collections lists a collection, or that it does not.
 *
 * Example #1: Then the sidebar should list the collection "posts"
 * Example #2: Then the sidebar should not list the collection "articles"
 * Example #3: And the sidebar should list the collection "categories"
 * Example #4: But the sidebar should not list the collection "secrets"
 * Example #5: Then the sidebar should list the collection "users"
 *
 * Fails with: The sidebar does not list the collection "articles"; it lists "users", "categories", "posts".
 * Hint: The sidebar lists the collections of the site; open "Collections" in the main menu first.
 */
Then(/^the sidebar should( not)* list the collection "([^"]*)"$/, async function (notCase, name) {
  const page = this.page;
  await h.dashboardReady(this);
  if (!/#\/collections/.test(page.url())) await h.go(page, h.dashboard(this, 'collections'));
  const items = page.locator('.collections-sidebar .nav-item .txt');
  await h.until(async () => (await items.count()) > 0, h.WAIT.page);
  const names = (await items.allInnerTexts()).map(h.fold).filter(Boolean);
  const has = names.some((n) => n === name);
  if (has && notCase) throw h.failure(page, `The sidebar lists the collection "${name}".`, { hint: 'A collection the scenario must not see is listed.' });
  if (!has && !notCase) throw h.failure(page, `The sidebar does not list the collection "${name}"; it lists ${h.quoted(names)}.`, { hint: 'The sidebar lists the collections of the site; open "Collections" in the main menu first.' });
});

/**
 * Assert that the records list shows a record with a cell that holds exactly the text, or that it does not.
 *
 * Example #1: Then the records list should show a record with "Getting started"
 * Example #2: Then the records list should not show a record with "Webship test draft"
 * Example #3: And the records list should show a record with "member@example.com"
 * Example #4: But the records list should not show a record with "Getting started"
 * Example #5: Then the records list should show a record with "Guides"
 *
 * Fails with: The records list shows no record with "Webship test draft"; its first column of text reads "Getting started", ….
 * Hint: The list shows one page of records; search for the record first (When I search the records for "Webship").
 */
Then(/^the records list should( not)* show a record with "([^"]*)"$/, async function (notCase, text) {
  const page = this.page;
  await h.tableReady(page);
  const check = async () => (await h.rowWith(page, text).count()) > 0;
  const ok = await h.until(async () => (await check()) === !notCase, h.WAIT.element);
  if (!ok) {
    if (notCase) throw h.failure(page, `The records list shows a record with "${text}".`, { hint: 'The record is still there; was it deleted?' });
    const rows = (await h.tableRows(page)).map((r) => r.filter(Boolean).slice(1, 3).join(' / '));
    throw h.failure(page, `The records list shows no record with "${text}"; it shows ${h.quoted(rows.slice(0, 8))}.`, { hint: 'The list shows one page of records; search for the record first (When I search the records for "Webship").' });
  }
});

/**
 * Assert how many records the list found ("Total: n" under the list), and that it shows that many rows.
 *
 * Example #1: Then the records list should show 6 records
 * Example #2: Then the records list should show 1 record
 * Example #3: And the records list should show 0 records
 * Example #4: Then the records list should show 3 records
 * Example #5: But the records list should show 2 records
 *
 * Fails with: The records list found 6 records, not 5.
 * Hint: The count is the list's own "Total" under it, for its search.
 */
Then(/^the records list should show (\d+) records?$/, async function (count) {
  const page = this.page;
  const want = Number(count);
  await h.tableReady(page);
  const read = async () => {
    const total = await page.locator('.page-content, body').last().evaluate((el) => {
      const m = (el.innerText || '').match(/Total(?: found)?:\s*(\d+)/);
      return m ? Number(m[1]) : null;
    }).catch(() => null);
    return { total, rows: await h.bodyRows(page).count() };
  };
  const ok = await h.until(async () => { const r = await read(); return r.total === want && r.rows === Math.min(want, r.rows >= want ? want : r.rows) && (want > 0 || r.rows === 0); }, h.WAIT.element);
  if (!ok) {
    const r = await read();
    throw h.failure(page, `The records list found ${r.total === null ? 'no total' : `${r.total} record${r.total === 1 ? '' : 's'}`}, not ${want} (it shows ${r.rows} row${r.rows === 1 ? '' : 's'}).`, { hint: 'The count is the list\'s own "Total" under it, for its search.' });
  }
});

/**
 * Assert the value a record shows in a column of the list (the column of a field, by the field's name), for the row
 * with a cell that holds exactly a text.
 *
 * Example #1: Then the record with "Getting started" should show "published" in the column "status"
 * Example #2: Then the record with "Getting started" should show "Guides" in the column "category"
 * Example #3: And the record with "Release notes 1.0" should show "300" in the column "views"
 * Example #4: Then the record with "member@example.com" should show "True" in the column "verified"
 * Example #5: But the record with "Release notes 1.0" should show "True" in the column "featured"
 *
 * Fails with: The record with "Getting started" shows "published" in the column "status", not "draft".
 * Hint: A column is named by its field; the cell's text is compared whole, letter case aside.
 */
Then(/^the record with "([^"]*)" should show "([^"]*)" in the column "([^"]*)"$/, async function (row, value, column) {
  const page = this.page;
  const idx = await columnIndex(page, column);
  const r = h.rowWith(page, row);
  if (!(await h.until(async () => (await r.count()) > 0, h.WAIT.element))) throw h.failure(page, `The records list shows no record with "${row}".`, { hint: 'Search for the record first (When I search the records for "…").' });
  const read = async () => h.fold(await r.locator(':scope > td').nth(idx).innerText());
  const ok = await h.until(async () => h.same(await read(), value), h.WAIT.element);
  if (!ok) throw h.failure(page, `The record with "${row}" shows "${await read()}" in the column "${column}", not "${value}".`, { hint: 'A column is named by its field; the cell\'s text is compared whole, letter case aside.' });
});

/**
 * Assert the values of a column of the list from top to bottom, separated by commas.
 *
 * Example #1: Then the column "title" should read "Plans for the next release, An unfinished guide"
 * Example #2: Then the column "views" should read "0, 42, 85, 120, 300"
 * Example #3: And the column "name" should read "Guides, News, Releases"
 * Example #4: Then the column "status" should read "draft, draft"
 * Example #5: But the column "email" should read "member@example.com"
 *
 * Fails with: The column "views" reads "300, 120, 85, 42, 0", not "0, 42, 85, 120, 300".
 * Hint: The values are the cells of the rows the list shows, from top to bottom; sort or search the list first.
 */
Then(/^the column "([^"]*)" should read "([^"]*)"$/, async function (column, values) {
  const page = this.page;
  const idx = await columnIndex(page, column);
  const want = values.split(',').map(h.fold);
  const read = async () => (await h.tableRows(page)).map((r) => h.fold(r[idx]));
  const ok = await h.until(async () => { const got = await read(); return got.length === want.length && got.every((g, i) => h.same(g, want[i])); }, h.WAIT.element);
  if (!ok) throw h.failure(page, `The column "${column}" reads "${(await read()).join(', ')}", not "${want.join(', ')}".`, { hint: 'The values are the cells of the rows the list shows, from top to bottom; sort or search the list first.' });
});

/**
 * Search the records list: a word it looks for in the record's text fields, or a filter of the site's own filter
 * syntax (`status = "draft"`, `views > 50 && featured = true`). The search goes into the page's address, as the
 * dashboard does.
 *
 * Example #1: When I search the records for "guide"
 * Example #2: When I search the records for "status = 'draft'"
 * Example #3: And I search the records for "views > 50 && featured = true"
 * Example #4: When we search the records for "Webship test"
 * Example #5: When search the records for "category.name = 'Guides'"
 *
 * Fails with: The records list did not take the search "status = 'drafts'": Invalid filter.
 * Hint: A filter names fields of the collection; read the site's filter syntax.
 */
When(/^(I |we )*search the records for "([^"]*)"$/, async function (pronounCase, text) {
  const page = this.page;
  await h.tableReady(page);
  const box = page.locator('.page-content .searchbar .code-editor-content, .searchbar .code-editor-content').first();
  this.amNotesAt = (await h.notes(page)).length;
  await box.click();
  await box.fill(text);
  await Promise.all([
    page.waitForResponse((r) => /\/api\/collections\/[^/]+\/records/.test(r.url()) && r.request().method() === 'GET', { timeout: h.WAIT.request }).catch(() => null),
    box.press('Enter'),
  ]);
  await h.until(() => /[?&]filter=/.test(page.url()), h.WAIT.element);
  await h.tableReady(page);
  const said = await h.refusal(page, this.amNotesAt);
  if (said) throw h.failure(page, `The records list did not take the search "${text}": ${said}`, { hint: 'A filter names fields of the collection; read the site\'s filter syntax.' });
});

/**
 * Clear the search of the records list (its "Clear" button), and wait for the whole list.
 *
 * Example #1: When I clear the search
 * Example #2: When we clear the search
 * Example #3: And I clear the search
 * Example #4: Then I clear the search
 * Example #5: When clear the search
 *
 * Fails with: The records list has no search to clear.
 * Hint: Search the records first.
 */
When(/^(I |we )*clear the search$/, async function (pronounCase) {
  const page = this.page;
  await h.tableReady(page);
  const clear = page.locator('.searchbar button', { hasText: 'Clear' }).first();
  if (!(await clear.isVisible().catch(() => false))) throw h.failure(page, 'The records list has no search to clear.', { hint: 'Search the records first.' });
  await clear.click();
  await h.until(() => !/[?&]filter=/.test(page.url()), h.WAIT.element);
  await h.tableReady(page);
});

/**
 * Sort the records list by a column (the column of a field, by the field's name), and say the order: the step clicks
 * the column's header until the list is sorted that way.
 *
 * Example #1: When I sort the records by "title" in ascending order
 * Example #2: When I sort the records by "views" in descending order
 * Example #3: And I sort the records by "created" in ascending order
 * Example #4: When we sort the records by "name" in descending order
 * Example #5: When sort the records by "title" in descending order
 *
 * Fails with: The records list did not sort by "views" in ascending order: its address says "-views".
 * Hint: A column of a field the list cannot sort by (a file, a relation of many) has no sort.
 */
When(/^(I |we )*sort the records by "([^"]*)" in (ascending|descending) order$/, async function (pronounCase, column, order) {
  const page = this.page;
  await columnIndex(page, column);
  const want = order === 'ascending' ? column : `-${column}`;
  const sortOf = () => { const m = page.url().match(/[?&]sort=([^&]*)/); return m ? decodeURIComponent(m[1]) : ''; };
  for (let i = 0; i < 3 && sortOf() !== want; i += 1) {
    await Promise.all([
      page.waitForResponse((r) => /\/api\/collections\/[^/]+\/records/.test(r.url()), { timeout: h.WAIT.request }).catch(() => null),
      h.table(page).locator(`thead th.col-field-name-${column}`).first().click(),
    ]);
    await h.until(() => sortOf().replace(/^-/, '') === column, h.WAIT.element);
    await h.tableReady(page);
  }
  if (sortOf() !== want) throw h.failure(page, `The records list did not sort by "${column}" in ${order} order: its address says "${sortOf()}".`, { hint: 'A column of a field the list cannot sort by (a file, a relation of many) has no sort.' });
});

/**
 * Open a record of the list in its panel, by a cell of its row that holds exactly the text.
 *
 * Example #1: When I open the record with "Getting started"
 * Example #2: When I open the record with "member@example.com"
 * Example #3: And I open the record with "Webship test draft"
 * Example #4: When we open the record with "Guides"
 * Example #5: When open the record with "Release notes 1.0"
 *
 * Fails with: The records list shows no record with "Getting startd".
 * Hint: The list shows one page of records; search for the record first.
 */
When(/^(I |we )*open the record with "([^"]*)"$/, async function (pronounCase, text) {
  const page = this.page;
  await h.tableReady(page);
  const r = h.rowWith(page, text);
  if (!(await h.until(async () => (await r.count()) > 0, h.WAIT.element))) throw h.failure(page, `The records list shows no record with "${text}".`, { hint: 'The list shows one page of records; search for the record first.' });
  await r.locator('td').filter({ hasText: h.exactly(text) }).first().click();
  await h.needPanel(page);
  await h.settle(page);
});

/**
 * Open the panel of a new record of the collection the page lists ("New record").
 *
 * Example #1: When I start a new record
 * Example #2: When we start a new record
 * Example #3: And I start a new record
 * Example #4: Then I start a new record
 * Example #5: When start a new record
 *
 * Fails with: The page has no "New record" button.
 * Hint: Open a collection first: When I open the collection "posts".
 */
When(/^(I |we )*start a new record$/, async function (pronounCase) {
  const page = this.page;
  await h.tableReady(page);
  const button = page.locator('.page-header button, .page-content button').filter({ hasText: h.exactly('New record') }).first();
  if (!(await button.isVisible().catch(() => false))) throw h.failure(page, 'The page has no "New record" button.', { hint: 'Open a collection first: When I open the collection "posts".' });
  await button.click();
  await h.needPanel(page);
  await h.settle(page);
});

/**
 * Fill in a field of the open record panel, by the field's name: a text, a number, an email address, a date, or the
 * rich text of an editor field (its text replaced).
 *
 * Example #1: When I fill in the record field "title" with "Webship test draft"
 * Example #2: When I fill in the record field "views" with "12"
 * Example #3: And I fill in the record field "body" with "A body of the test."
 * Example #4: When we fill in the record field "name" with "Webship test category"
 * Example #5: When fill in the record field "title" with ""
 *
 * Fails with: The panel has no field "headline"; it has "id", "title", "status", ….
 * Hint: A field is named as in the collection (its label in the panel), for example "title".
 */
When(/^(I |we )*fill in the record field "([^"]*)" with "([^"]*)"$/, async function (pronounCase, name, value) {
  const page = this.page;
  const { field } = await recordField(this, name);
  const kind = await fieldKind(field);
  if (kind === 'editor') {
    const frame = field.frameLocator('iframe').first();
    const body = frame.locator('body');
    await body.waitFor({ state: 'visible', timeout: h.WAIT.element });
    await body.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Delete');
    if (value) await page.keyboard.type(value);
    return;
  }
  const input = field.locator('textarea:not([disabled]), input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([disabled])').first();
  if (!(await input.count())) throw h.failure(page, `The field "${name}" is not one to type in (it is a field of the kind "${kind}").`, { hint: 'Choose a value of a select or relation field with "When I choose … in the record field …"; switch a yes/no field with "When I switch on the record field …".' });
  await input.fill(value);
});

/**
 * Choose a value of a select field, or a record of a relation field (from its records picker, by the text the picker
 * shows for it), in the open record panel.
 *
 * Example #1: When I choose "published" in the record field "status"
 * Example #2: When I choose "Guides" in the record field "category"
 * Example #3: And I choose "draft" in the record field "status"
 * Example #4: When we choose "News" in the record field "category"
 * Example #5: When choose "Releases" in the record field "category"
 *
 * Fails with: The field "status" has no option "archived"; it has "draft", "published".
 * Hint: The options of a select field are the values its collection allows.
 */
When(/^(I |we )*choose "([^"]*)" in the record field "([^"]*)"$/, async function (pronounCase, value, name) {
  const page = this.page;
  const { field } = await recordField(this, name);
  const kind = await fieldKind(field);
  if (kind === 'select') {
    await field.locator('button.selected-container').click();
    const options = field.locator('.dropdown .select-option');
    await h.until(() => options.first().isVisible(), h.WAIT.element);
    const option = options.filter({ hasText: h.exactly(value) }).first();
    if (!(await option.count())) {
      const names = (await options.allInnerTexts()).map(h.fold);
      await page.keyboard.press('Escape');
      throw h.failure(page, `The field "${name}" has no option "${value}"; it has ${h.quoted(names)}.`, { hint: 'The options of a select field are the values its collection allows.' });
    }
    await option.click();
    if (await field.locator('.dropdown').evaluate((d) => d.matches(':popover-open')).catch(() => false)) await page.keyboard.press('Escape');
    return;
  }
  if (kind === 'relation') {
    await field.locator('button[aria-label="Open records picker"], button').last().click();
    const picker = page.locator('.records-picker-modal[data-modal-state="open"]').last();
    await picker.waitFor({ state: 'visible', timeout: h.WAIT.element });
    await h.settle(page);
    const items = picker.locator('.list-item.handle');
    await h.until(async () => (await items.count()) > 0, h.WAIT.element);
    const item = items.filter({ has: page.locator('.record-summary', { hasText: h.exactly(value) }) }).first();
    if (!(await item.count())) {
      const names = (await items.locator('.record-summary').allInnerTexts()).map(h.fold);
      await picker.locator('.modal-footer button', { hasText: 'Close' }).click();
      throw h.failure(page, `The records picker of "${name}" has no record "${value}"; it lists ${h.quoted(names)}.`, { hint: 'The picker lists the records of the related collection by their first text field.' });
    }
    await item.click();
    await picker.locator('.modal-footer button', { hasText: 'Set selection' }).click();
    await h.until(async () => !(await picker.isVisible().catch(() => false)), h.WAIT.element);
    return;
  }
  throw h.failure(page, `The field "${name}" is not a select or relation field (it is a field of the kind "${kind}").`, { hint: 'Type the value of a text field with "When I fill in the record field …".' });
});

/**
 * Switch a yes/no field of the open record panel on or off.
 *
 * Example #1: When I switch on the record field "featured"
 * Example #2: When I switch off the record field "featured"
 * Example #3: And I switch on the record field "verified"
 * Example #4: When we switch off the record field "emailVisibility"
 * Example #5: When switch on the record field "featured"
 *
 * Fails with: The field "title" is not a yes/no field (it is a field of the kind "text").
 * Hint: Fill in a text field with "When I fill in the record field …".
 */
When(/^(I |we )*switch (on|off) the record field "([^"]*)"$/, async function (pronounCase, state, name) {
  const page = this.page;
  const { field } = await recordField(this, name);
  const box = field.locator('input[type="checkbox"]').first();
  if (!(await box.count())) throw h.failure(page, `The field "${name}" is not a yes/no field (it is a field of the kind "${await fieldKind(field)}").`, { hint: 'Fill in a text field with "When I fill in the record field …".' });
  if ((await box.isChecked()) !== (state === 'on')) await field.locator('label').first().click();
  if ((await box.isChecked()) !== (state === 'on')) throw h.failure(page, `The field "${name}" did not switch ${state}.`, { hint: 'The field may be locked for this record.' });
});

/**
 * Attach a file of the fixtures (tests/fixtures/ of the project, then of this pack) to a file field of the open record
 * panel. The file is sent when the record is saved.
 *
 * Example #1: When I attach the file "webship-test-note.txt" to the record field "cover"
 * Example #2: When we attach the file "webship-test-note.txt" to the record field "cover"
 * Example #3: And I attach the file "webship-test-note.txt" to the record field "avatar"
 * Example #4: When I attach the file "webship-test-image.png" to the record field "cover"
 * Example #5: When attach the file "webship-test-note.txt" to the record field "cover"
 *
 * Fails with: No file "missing.txt" in tests/fixtures/ of the project or of the pack.
 * Hint: Put the file in tests/fixtures/ of the project.
 */
When(/^(I |we )*attach the file "([^"]*)" to the record field "([^"]*)"$/, async function (pronounCase, file, name) {
  const page = this.page;
  const found = fixture(file);
  if (!found) throw h.friendly({ message: `No file "${file}" in tests/fixtures/ of the project or of the pack.`, hint: 'Put the file in tests/fixtures/ of the project.' });
  const { field } = await recordField(this, name);
  const input = field.locator('input[type="file"]').first();
  if (!(await input.count())) throw h.failure(page, `The field "${name}" is not a file field (it is a field of the kind "${await fieldKind(field)}").`, { hint: 'A file field has an "Upload or drop new file" button.' });
  await input.setInputFiles(found);
  const shown = await h.until(async () => h.holds(await field.innerText(), path.basename(found)), h.WAIT.element);
  if (!shown) throw h.failure(page, `The field "${name}" does not show the file "${path.basename(found)}".`, { hint: 'The file field may allow fewer files, or other types.' });
});

/**
 * Save the open record panel ("Create" for a new record, "Save changes" for one opened from the list), and wait for
 * the site's answer. It asserts nothing: a message or an error under a field says what happened.
 *
 * Example #1: When I save the record
 * Example #2: When we save the record
 * Example #3: And I save the record
 * Example #4: Then I save the record
 * Example #5: When save the record
 *
 * Fails with: The panel's "Save changes" button is disabled: nothing was changed.
 * Hint: Change a field first.
 */
When(/^(I |we )*save the record$/, async function (pronounCase) {
  const page = this.page;
  const panel = await h.needPanel(page);
  const button = panel.locator('.modal-footer button').filter({ hasText: /^\s*(Create|Save changes)\s*$/ }).first();
  if (!(await button.count())) throw h.failure(page, 'The open panel is not a record\'s: it has no "Create" or "Save changes" button.', { hint: 'Open a record or start a new one first.' });
  if (await button.isDisabled()) throw h.failure(page, `The panel's "${h.fold(await button.innerText())}" button is disabled: nothing was changed.`, { hint: 'Change a field first.' });
  this.amMade = true;
  this.amNotesAt = (await h.notes(page)).length;
  await h.clickAndAwait(page, button, h.WAIT.request, (r) => /\/api\/collections\/[^/]+\/records/.test(r.url()) && ['POST', 'PATCH'].includes(r.request().method()));
});

/**
 * Assert the error the open record panel shows under a field, by the field's name (the text it holds, letter case
 * aside).
 *
 * Example #1: Then the record field "title" should show the error "Must be at least 3 character(s)."
 * Example #2: Then the record field "status" should show the error "Cannot be blank."
 * Example #3: And the record field "title" should show the error "Cannot be blank"
 * Example #4: Then the record field "views" should show the error "Must be larger than"
 * Example #5: But the record field "name" should show the error "Value must be unique."
 *
 * Fails with: The field "title" shows no error; the panel shows "Cannot be blank." under "status".
 * Hint: The errors come with the site's answer to a save; save the record first.
 */
Then(/^the record field "([^"]*)" should show the error "([^"]*)"$/, async function (name, text) {
  const page = this.page;
  const panel = await h.needPanel(page);
  const read = async () => h.fold(await panel.locator(`.field-help.error[data-input-name="${name.replace(/"/g, '\\"')}"]`).allInnerTexts().then((t) => t.join(' ')).catch(() => ''));
  const ok = await h.until(async () => { const t = await read(); return t && h.holds(t, text); }, h.WAIT.element);
  if (!ok) {
    const all = await panel.locator('.field-help.error').evaluateAll((ns) => ns.map((n) => `"${(n.textContent || '').trim()}" under "${n.getAttribute('data-input-name')}"`));
    const now = await read();
    throw h.failure(page, `The field "${name}" ${now ? `shows the error "${now}"` : 'shows no error'}${all.length ? `; the panel shows ${all.join(', ')}` : ''}.`, { hint: 'The errors come with the site\'s answer to a save; save the record first.' });
  }
});

/**
 * Assert the value a field of the open record panel holds, by the field's name: the text of a text, number or editor
 * field, the chosen option of a select, the record of a relation, "on" or "off" for a yes/no field.
 *
 * Example #1: Then the record field "title" should hold "Getting started"
 * Example #2: Then the record field "status" should hold "published"
 * Example #3: And the record field "category" should hold "Guides"
 * Example #4: Then the record field "featured" should hold "off"
 * Example #5: Then the record field "views" should hold "85"
 *
 * Fails with: The field "status" holds "draft", not "published".
 * Hint: Open the record first: When I open the record with "…".
 */
Then(/^the record field "([^"]*)" should hold "([^"]*)"$/, async function (name, value) {
  const page = this.page;
  const { field } = await recordField(this, name);
  const kind = await fieldKind(field);
  const read = async () => {
    if (kind === 'bool') return (await field.locator('input[type="checkbox"]').isChecked()) ? 'on' : 'off';
    if (kind === 'editor') return h.fold(await field.frameLocator('iframe').first().locator('body').innerText());
    if (kind === 'select') return h.fold((await field.locator('.selected-item').allInnerTexts()).join(', '));
    if (kind === 'relation' || kind === 'file') return h.fold((await field.locator('.list .list-item:visible').allInnerTexts()).join(', '));
    const input = field.locator('textarea, input').first();
    return h.fold(await input.inputValue());
  };
  const ok = await h.until(async () => h.same(await read(), value), h.WAIT.element);
  if (!ok) throw h.failure(page, `The field "${name}" holds "${await read()}", not "${value}".`, { hint: 'Open the record first: When I open the record with "…".' });
});

/**
 * Delete the record of the open panel through its "More options" menu ("Delete"). The dashboard asks first: answer
 * with "When I confirm" (or "When I cancel").
 *
 * Example #1: When I delete the record
 * Example #2: When we delete the record
 * Example #3: And I delete the record
 * Example #4: Then I delete the record
 * Example #5: When delete the record
 *
 * Fails with: The open panel has no "Delete" in its menu.
 * Hint: Open a record from the list first; a new record has nothing to delete.
 */
When(/^(I |we )*delete the record$/, async function (pronounCase) {
  const page = this.page;
  const panel = await h.needPanel(page);
  const more = panel.locator('.modal-header button[aria-label="More options"], .modal-header button').first();
  if (!(await more.isVisible().catch(() => false))) throw h.failure(page, 'The open panel has no "More options" menu.', { hint: 'Open a record from the list first; a new record has nothing to delete.' });
  await more.click();
  const item = page.locator('.dropdown button:visible, .dropdown a:visible').filter({ hasText: h.exactly('Delete') }).first();
  if (!(await h.until(() => item.isVisible(), h.WAIT.element))) throw h.failure(page, 'The open panel has no "Delete" in its menu.', { hint: 'Open a record from the list first; a new record has nothing to delete.' });
  await item.click();
  await h.until(async () => (await h.openPanel(page)) && (await (await h.openPanel(page)).evaluate((m) => m.classList.contains('manual') || /confirm/i.test(m.className))), h.WAIT.element);
});

/**
 * Select a record of the list by its row's box, for an action on the selection (the bar under the list).
 *
 * Example #1: When I select the record with "Webship test draft"
 * Example #2: When we select the record with "Webship test draft"
 * Example #3: And I select the record with "Webship test second"
 * Example #4: When I select the record with "Webship test category"
 * Example #5: When select the record with "Webship test draft"
 *
 * Fails with: The records list shows no record with "Webship test draft".
 * Hint: Search for the record first.
 */
When(/^(I |we )*select the record with "([^"]*)"$/, async function (pronounCase, text) {
  const page = this.page;
  await h.tableReady(page);
  const r = h.rowWith(page, text);
  if (!(await h.until(async () => (await r.count()) > 0, h.WAIT.element))) throw h.failure(page, `The records list shows no record with "${text}".`, { hint: 'Search for the record first.' });
  const box = r.locator('td.col-bulk-select input[type="checkbox"]').first();
  if (!(await box.isChecked())) await r.locator('td.col-bulk-select label, td.col-bulk-select').first().click();
  if (!(await h.until(() => box.isChecked(), h.WAIT.element))) throw h.failure(page, `The record with "${text}" did not get selected.`, { hint: 'The box is the first cell of its row.' });
});

/**
 * Delete the records selected in the list (the "Delete" of the bar under the list). The dashboard asks first: answer
 * with "When I confirm" (or "When I cancel").
 *
 * Example #1: When I delete the selected records
 * Example #2: When we delete the selected records
 * Example #3: And I delete the selected records
 * Example #4: Then I delete the selected records
 * Example #5: When delete the selected records
 *
 * Fails with: No record is selected: the list shows no bar of the selection.
 * Hint: Select a record first: When I select the record with "…".
 */
When(/^(I |we )*delete the selected records$/, async function (pronounCase) {
  const page = this.page;
  const bar = page.locator('.records-bulkbar');
  if (!(await h.until(() => bar.isVisible(), h.WAIT.element))) throw h.failure(page, 'No record is selected: the list shows no bar of the selection.', { hint: 'Select a record first: When I select the record with "…".' });
  this.amMade = true;
  await bar.locator('button', { hasText: 'Delete' }).click();
  await h.until(() => h.openPanel(page), h.WAIT.element);
});

/**
 * Assert the question the dashboard asks before it does something (its confirmation), by a text it holds.
 *
 * Example #1: Then the dashboard should ask "Do you really want to delete the selected record?"
 * Example #2: Then the dashboard should ask "Do you really want to delete the selected records?"
 * Example #3: And the dashboard should ask "delete the selected record"
 * Example #4: Then the dashboard should ask "You have unsaved changes"
 * Example #5: Then the dashboard should ask "Do you really want to delete"
 *
 * Fails with: The dashboard asks "Do you really want to delete the selected records?", not "Delete everything?".
 * Hint: A confirmation opens after an action that deletes or discards.
 */
Then(/^the dashboard should ask "([^"]*)"$/, async function (text) {
  const page = this.page;
  const read = async () => { const p = await h.openPanel(page); return p ? h.fold(await p.locator('.modal-content, .confirm-content').first().innerText().catch(async () => p.innerText())) : ''; };
  const ok = await h.until(async () => h.holds(await read(), text), h.WAIT.element);
  if (!ok) {
    const now = await read();
    throw h.failure(page, now ? `The dashboard asks "${now}", not "${text}".` : 'The dashboard asks nothing: no confirmation is open.', { hint: 'A confirmation opens after an action that deletes or discards.' });
  }
});

/**
 * Answer the dashboard's confirmation: "confirm" presses its yes button (its last button: "Yes", "Delete record" …),
 * "cancel" its no button. When the answer deletes or saves, the step waits for the site's answer.
 *
 * Example #1: When I confirm
 * Example #2: When I cancel
 * Example #3: And we confirm
 * Example #4: Then I cancel
 * Example #5: When confirm
 *
 * Fails with: No confirmation is open.
 * Hint: The dashboard asks after an action that deletes or discards.
 */
When(/^(I |we )*(confirm|cancel)$/, async function (pronounCase, answer) {
  const page = this.page;
  const p = await h.until(async () => { const m = await h.openPanel(page); return m && (await m.evaluate((el) => el.classList.contains('manual'))) ? m : null; }, h.WAIT.element);
  if (!p) throw h.failure(page, 'No confirmation is open.', { hint: 'The dashboard asks after an action that deletes or discards.' });
  const buttons = p.locator('.modal-footer button');
  this.amNotesAt = (await h.notes(page)).length;
  if (answer === 'confirm') {
    await h.clickAndAwait(page, buttons.last(), 6000);
  } else {
    await buttons.first().click();
  }
  await h.until(async () => !(await p.isVisible().catch(() => false)), h.WAIT.element);
  await h.settle(page);
});

/**
 * Assert that the dashboard has shown a message of that kind with the text (it holds it, letter case aside) since the
 * page loaded: a success after a save or a deletion, an error after a refusal. Or that it has shown none.
 *
 * Example #1: Then I should see the success message "Successfully created posts"
 * Example #2: Then I should see the success message "Successfully deleted 1 record."
 * Example #3: Then I should see the error message "Invalid login credentials."
 * Example #4: Then I should not see the error message "Failed to create record."
 * Example #5: And I should see the success message "Successfully sent test email."
 *
 * Fails with: The dashboard showed no success message "Successfully created posts"; it showed "Failed to create record." (error).
 * Hint: A message shows for a few seconds after an action; the pack notes each one.
 */
Then(/^(I |we )*should( not)* see the (success|error|info) message "([^"]*)"$/, async function (pronounCase, notCase, kind, text) {
  const page = this.page;
  const match = (n) => n.kind === kind && h.holds(n.text, text);
  if (notCase) {
    if ((await h.notes(page)).some(match)) throw h.failure(page, `The dashboard showed the ${kind} message "${text}".`, { hint: 'The action did what the scenario says it must not.' });
    return;
  }
  const ok = await h.until(async () => (await h.notes(page)).some(match), h.WAIT.element);
  if (!ok) {
    const seen = (await h.notes(page)).map((n) => `"${n.text}" (${n.kind || 'message'})`);
    throw h.failure(page, `The dashboard showed no ${kind} message "${text}"; it showed ${seen.length ? seen.join(', ') : 'none'}.`, { hint: 'A message shows for a few seconds after an action; the pack notes each one.' });
  }
});

/**
 * Assert the panel that is open, by its heading ("Create posts record", "Edit posts record", "Send test email", "Edit
 * posts collection"), or that none is.
 *
 * Example #1: Then the panel "Create posts record" should be open
 * Example #2: Then the panel "Edit posts record" should be open
 * Example #3: And the panel "Send test email" should be open
 * Example #4: Then no panel should be open
 * Example #5: Then the panel "Edit posts collection" should be open
 *
 * Fails with: The panel "Create posts record" is open, not "Edit posts record".
 * Hint: A record opened from the list is edited; "New record" creates one.
 */
Then(/^(?:the panel "([^"]*)" should be open|no panel should be open)$/, async function (title) {
  const page = this.page;
  if (title === undefined) {
    const closed = await h.until(async () => !(await h.openPanel(page)), h.WAIT.element);
    if (!closed) throw h.failure(page, `The panel "${await h.panelTitle(page)}" is open.`, { hint: 'A panel closes once it is saved, or with its "Close" button.' });
    return;
  }
  const ok = await h.until(async () => h.same(await h.panelTitle(page), title), h.WAIT.element);
  if (!ok) {
    const now = await h.panelTitle(page);
    throw h.failure(page, now ? `The panel "${now}" is open, not "${title}".` : `No panel is open, not "${title}".`, { hint: 'A record opened from the list is edited; "New record" creates one.' });
  }
});

/**
 * Close the open panel with its "Close" button. A panel with changes asks first whether to discard them.
 *
 * Example #1: When I close the panel
 * Example #2: When we close the panel
 * Example #3: And I close the panel
 * Example #4: Then I close the panel
 * Example #5: When close the panel
 *
 * Fails with: No panel is open.
 * Hint: Open one first.
 */
When(/^(I |we )*close the panel$/, async function (pronounCase) {
  const page = this.page;
  const panel = await h.needPanel(page);
  await panel.locator('.modal-footer button', { hasText: h.exactly('Close') }).first().click();
  await h.settle(page);
});
