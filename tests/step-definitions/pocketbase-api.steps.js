'use strict';

// API step definitions: what the API rules of a collection let a visitor (no token) or an account of the users registry
// (its own token) read and write through the site's REST API, the way an app of the site would. A step that writes
// sends only records named "Webship test ...", which the clean-up removes at the end of the scenario.

const { When, Then } = require('@cucumber/cucumber');
const h = require('./pocketbase-helpers');

/** The token of a visitor ('') or of an account of the users registry, by its handle. */
async function tokenFor(world, who) {
  return who ? h.tokenOf(world, who) : '';
}

/** How a step names who asks: a visitor, or an account. */
function named(who) {
  return who ? `the "${who}" user` : 'a visitor';
}

/** The record of a collection with a text field that holds exactly the text (read by the manager), or a failure. */
async function findRecord(world, collection, text) {
  const c = await h.collection(world, collection);
  const texts = (c.fields || []).filter((f) => ['text', 'email', 'url', 'select'].includes(f.type)).map((f) => f.name);
  const filter = texts.map((f) => `${f} = "${String(text).replace(/"/g, '\\"')}"`).join(' || ');
  const found = filter ? await h.records(world, c.name, filter) : [];
  if (!found.length) throw h.failure(world.page, `The collection "${collection}" has no record with "${text}" in a text field.`, { hint: 'The build of the site makes the records; a scenario\'s own are named "Webship test ...".' });
  return found[0];
}

/** The rows of a step's table, | field | value |, as the body of a record. */
function bodyOf(table) {
  const body = {};
  for (const [field, value] of table.raw()) {
    if (field === 'field' && value === 'value') continue;
    if (/^(true|false)$/.test(value)) body[field] = value === 'true';
    else if (/^-?\d+(\.\d+)?$/.test(value)) body[field] = Number(value);
    else body[field] = value;
  }
  return body;
}

/** The answer of the last request a step of this file sent, or a friendly error. */
function lastAnswer(world) {
  if (!world.amAnswer) throw h.friendly({ message: 'No request was sent to the site\'s API yet.', hint: 'Send one first, for example: When the "member" user creates a record in "posts" through the API with: …' });
  return world.amAnswer;
}

/**
 * Assert how many records of a collection a visitor (no token) or an account (its token) sees through the site's API:
 * the collection's list rule filters them.
 *
 * Example #1: Then a visitor should see 4 records of "posts"
 * Example #2: Then the "member" user should see 6 records of "posts"
 * Example #3: And a visitor should see 3 records of "categories"
 * Example #4: Then the "administrator" user should see 6 records of "posts"
 * Example #5: Then a visitor should see 0 records of "users"
 *
 * Fails with: A visitor sees 6 records of "posts" through the site's API, not 4.
 * Hint: The collection's "List/Search" rule says which records an account sees; a refused list answers 403.
 */
Then(/^(?:a visitor|the "([^"]*)" user) should see (\d+) records? of "([^"]*)"$/, async function (who, count, collection) {
  const token = await tokenFor(this, who);
  const r = await h.call(this, 'GET', `/api/collections/${encodeURIComponent(collection)}/records?perPage=1&skipTotal=0`, { token });
  if (r.status !== 200) throw h.failure(this.page, `${named(who)[0].toUpperCase()}${named(who).slice(1)} may not list the records of "${collection}": the site's API answered ${r.status} (${r.body.message || ''}).`, { hint: 'The collection\'s "List/Search" rule says who may list it; "superusers only" refuses everyone else.' });
  if (r.body.totalItems !== Number(count)) {
    throw h.failure(this.page, `${named(who)[0].toUpperCase()}${named(who).slice(1)} sees ${r.body.totalItems} record${r.body.totalItems === 1 ? '' : 's'} of "${collection}" through the site's API, not ${count}.`, { hint: 'The collection\'s "List/Search" rule says which records an account sees; a refused list answers 403.' });
  }
});

/**
 * Assert that a visitor or an account may, or may not, read a record of a collection by itself (the collection's view
 * rule), through the site's API. The record is found by a text field that holds exactly the text.
 *
 * Example #1: Then a visitor should be able to read the record with "Getting started" in "posts"
 * Example #2: Then a visitor should not be able to read the record with "An unfinished guide" in "posts"
 * Example #3: And the "member" user should be able to read the record with "An unfinished guide" in "posts"
 * Example #4: Then a visitor should be able to read the record with "Guides" in "categories"
 * Example #5: But the "member" user should be able to read the record with "Getting started" in "posts"
 *
 * Fails with: A visitor can read the record with "An unfinished guide" in "posts" (200).
 * Hint: The collection's "View" rule says which records an account may read; one it may not read answers 404.
 */
Then(/^(?:a visitor|the "([^"]*)" user) should( not)* be able to read the record with "([^"]*)" in "([^"]*)"$/, async function (who, notCase, text, collection) {
  const record = await findRecord(this, collection, text);
  const token = await tokenFor(this, who);
  const r = await h.call(this, 'GET', `/api/collections/${encodeURIComponent(collection)}/records/${record.id}`, { token });
  const can = r.status === 200;
  const Who = `${named(who)[0].toUpperCase()}${named(who).slice(1)}`;
  if (notCase && can) throw h.failure(this.page, `${Who} can read the record with "${text}" in "${collection}" (200).`, { hint: 'The collection\'s "View" rule says which records an account may read; one it may not read answers 404.' });
  if (!notCase && !can) throw h.failure(this.page, `${Who} cannot read the record with "${text}" in "${collection}": the site's API answered ${r.status} (${r.body.message || ''}).`, { hint: 'The collection\'s "View" rule says which records an account may read; one it may not read answers 404.' });
});

/**
 * Send a new record to a collection through the site's API, as a visitor or as an account, with the fields of the
 * table (| field | value |; true, false and numbers are sent as such). It asserts nothing: "Then the API should accept
 * it" or "should refuse it" says what happened. Name it "Webship test ...": the clean-up removes it.
 *
 * Example #1: When the "member" user creates a record in "posts" through the API with:
 * Example #2: When a visitor creates a record in "posts" through the API with:
 * Example #3: And the "member" user creates a record in "categories" through the API with:
 * Example #4: When the "administrator" user creates a record in "posts" through the API with:
 * Example #5: When a visitor creates a record in "categories" through the API with:
 *
 */
When(/^(?:a visitor|the "([^"]*)" user) creates a record in "([^"]*)" through the API with:$/, async function (who, collection, table) {
  const body = bodyOf(table);
  if (!Object.values(body).some((v) => typeof v === 'string' && v.startsWith(h.PREFIX))) {
    throw h.friendly({ message: 'A record a scenario sends must be named "Webship test ...", so the clean-up finds it.', hint: 'Give one of its text fields a value that starts with "Webship test".' });
  }
  this.amMade = true;
  const token = await tokenFor(this, who);
  this.amAnswer = await h.call(this, 'POST', `/api/collections/${encodeURIComponent(collection)}/records`, { token, body });
  this.amAnswer.what = `${named(who)} creates a record in "${collection}"`;
});

/**
 * Send a change of a record of a collection through the site's API, as a visitor or as an account, with the fields
 * of the table. Only a record named "Webship test ..." may be changed this way (the test data is read, never
 * changed). It asserts nothing.
 *
 * Example #1: When the "member" user changes the record with "Webship test from the API" in "posts" through the API with:
 * Example #2: When a visitor changes the record with "Webship test from the API" in "posts" through the API with:
 * Example #3: And the "administrator" user changes the record with "Webship test from the API" in "posts" through the API with:
 * Example #4: When the "member" user changes the record with "Webship test category" in "categories" through the API with:
 * Example #5: When a visitor changes the record with "Webship test category" in "categories" through the API with:
 *
 */
When(/^(?:a visitor|the "([^"]*)" user) changes the record with "([^"]*)" in "([^"]*)" through the API with:$/, async function (who, text, collection, table) {
  if (!text.startsWith(h.PREFIX)) throw h.friendly({ message: `Only a record named "${h.PREFIX} ..." may be changed by a scenario, not "${text}".`, hint: 'Create a record of the scenario first, and change that one.' });
  const record = await findRecord(this, collection, text);
  this.amMade = true;
  const token = await tokenFor(this, who);
  this.amAnswer = await h.call(this, 'PATCH', `/api/collections/${encodeURIComponent(collection)}/records/${record.id}`, { token, body: bodyOf(table) });
  this.amAnswer.what = `${named(who)} changes the record with "${text}" in "${collection}"`;
});

/**
 * Assert that the site's API accepted the last request a step of this file sent (it answered 200 or 204).
 *
 * Example #1: Then the API should accept it
 * Example #2: And the API should accept it
 * Example #3: But the API should accept it
 * Example #4: Then the API should accept it
 * Example #5: And the API should accept it
 *
 * Fails with: The site's API refused it (a visitor creates a record in "posts"): 400 Failed to create record.
 * Hint: The collection's API rules say who may do what; a locked rule is for superusers only.
 */
Then(/^the API should accept it$/, async function () {
  const a = lastAnswer(this);
  if (a.status !== 200 && a.status !== 204) {
    throw h.failure(this.page, `The site's API refused it (${a.what}): ${a.status} ${a.body.message || ''}${a.body.data && Object.keys(a.body.data).length ? ` ${JSON.stringify(a.body.data)}` : ''}`, { hint: 'The collection\'s API rules say who may do what; a locked rule is for superusers only.' });
  }
});

/**
 * Assert that the site's API refused the last request a step of this file sent, with that status (400 for a rule
 * that does not let the request through or a field it refuses, 403 for a rule locked to superusers, 404 for a record
 * the account may not see), and optionally a text of its message.
 *
 * Example #1: Then the API should refuse it with 400
 * Example #2: Then the API should refuse it with 403
 * Example #3: And the API should refuse it with 403 "Only superusers can perform this action."
 * Example #4: Then the API should refuse it with 400 "Failed to create record."
 * Example #5: But the API should refuse it with 404
 *
 * Fails with: The site's API accepted it (a visitor creates a record in "posts"), it did not refuse it with 400.
 * Hint: The collection's API rules let the request through; check them on its "API rules" tab.
 */
Then(/^the API should refuse it with (\d+)(?: "([^"]*)")?$/, async function (status, text) {
  const a = lastAnswer(this);
  if (a.status === 200 || a.status === 204) throw h.failure(this.page, `The site's API accepted it (${a.what}), it did not refuse it with ${status}.`, { hint: 'The collection\'s API rules let the request through; check them on its "API rules" tab.' });
  if (a.status !== Number(status)) throw h.failure(this.page, `The site's API refused it (${a.what}) with ${a.status}, not ${status}: ${a.body.message || ''}`, { hint: '400: a rule that does not let it through or a field it refuses; 403: superusers only; 404: a record the account may not see.' });
  if (text && !h.holds(a.body.message || '', text)) throw h.failure(this.page, `The site's API refused it (${a.what}) with "${a.body.message || ''}", not "${text}".`, { hint: 'The message is the one of the site\'s API answer.' });
});
