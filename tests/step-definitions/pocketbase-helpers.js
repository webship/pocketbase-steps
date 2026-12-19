'use strict';

// Shared helpers for the step files of this pack.
//
// Not a step file: it registers no step definitions, only two hooks. Before a scenario it sets up what the steps note;
// after it, it removes what the scenario made on the site, through the site's own API as the manager account (a
// superuser): every record named "Webship test ..." in a field of its collection's first text fields. It holds what the
// steps share, and what a project can require for steps of its own: the settings (worldParameters), the users registry,
// logging in with a session kept per account, the waits on the dashboard's own signals, the site's API (for the
// clean-up, for reading, and for the steps that check what the collections' API rules let an account do), the mail
// catcher, and the masking of every secret.
//
// The dashboard is a single-page application at /_/ of the site. It keeps the superuser's session in the browser's
// local storage, routes with the address's hash (#/collections, #/logs, #/settings ...), opens its forms in panels
// (modals) marked data-modal-state="open", and tells what an action did in a message (a toast) that shows for a few
// seconds; the page notes each one as it shows. A step waits for the page's load, for the requests it sends to come
// back, and for those signals, never on the clock.

const { Before, After } = require('@cucumber/cucumber');
const webship = require('webship-js/tests/step-definitions/webship');

// The scenario that runs now: a failure's whole text is masked.
let current = null;

// The budgets of the waits (milliseconds): each is a ceiling, not a pause. The step timeout is webship-js's (45 s).
const WAIT = { element: 10000, request: 20000, page: 30000 };

// What a scenario names the things it makes: they are removed at its end.
const PREFIX = 'Webship test';

// Where the dashboard keeps its session in the browser's local storage (the key of the app's own auth store).
const AUTH_KEY = '__pb_superusers__/_';

// The sessions of the accounts, by handle, for the run: an account goes through the login form once, and its
// session (the stored token and record) is put back after that, while the site still accepts it.
const sessions = new Map();

// The tokens of the site's API, by handle: the manager's for the clean-up, and those of the accounts the API steps use.
const tokens = new Map();

/** webship-js's failure, its whole message masked. */
function failure(page, message, options) {
  const e = webship.failure(page, message, options);
  if (current && e && e.message) e.message = hide(current, e.message);
  if (current && e && e.stack) e.stack = hide(current, e.stack);
  return e;
}

/** webship-js's friendly error (a mistake in the feature or the configuration), its whole message masked. */
function friendly(options) {
  const e = webship.friendly(options);
  if (current && e && e.message) e.message = hide(current, e.message);
  if (current && e && e.stack) e.stack = hide(current, e.stack);
  return e;
}

/** Every secret taken out of a text: the passwords of the registry, and the tokens of the API. */
function hide(world, text) {
  let out = String(text === undefined || text === null ? '' : text);
  for (const s of (world && world.amSecrets) || []) if (s && s.length >= 6) out = out.split(s).join('…');
  return out;
}

/** The site's address, the launch URL of cucumber.js, without a trailing slash. */
function base(world) {
  const address = (world.parameters && world.parameters.launchUrl) || '';
  if (!address) throw friendly({ message: 'No launch URL is set, so the site has no address.', hint: 'Set worldParameters.launchUrl in cucumber.js, or LAUNCH_URL in the environment.' });
  return String(address).replace(/\/+$/, '');
}

/** An address of the site: a path (with a leading slash) on the launch URL. */
function url(world, path) {
  return `${base(world)}${path && path.startsWith('/') ? path : `/${path || ''}`}`;
}

/** An address of the dashboard: a route of its hash ("collections?collection=posts", "logs", "settings/mail"). */
function dashboard(world, route = '') {
  return url(world, `/_/#/${String(route || '').replace(/^[#/]+/, '')}`);
}

/**
 * The settings of the pack in worldParameters: `manager`, the handle of the users registry whose account removes what
 * a scenario made ("administrator" by default; a superuser), and `mailUrl`, the address of the mail catcher's API
 * (Mailpit; by default the site's address on port 8026, as the container tool serves it).
 */
function settings(world) {
  const p = world.parameters || {};
  return { manager: p.manager || 'administrator', mailUrl: String(p.mailUrl || `${base(world)}:8026`).replace(/\/+$/, '') };
}

/**
 * An account of the users registry (worldParameters.users) by its handle; its password is noted as a secret. An
 * account has `email` (it signs in with it), `password`, and `collection`: "_superusers" (a superuser of the
 * dashboard, the default) or the auth collection it is a record of ("users").
 */
function resolveUser(world, handle) {
  const users = (world.parameters && world.parameters.users) || {};
  const user = users[handle];
  if (!user) {
    throw friendly({ message: `The users registry has no account "${handle}".`, hint: `Add it to worldParameters.users in cucumber.js; it has ${Object.keys(users).map((u) => `"${u}"`).join(', ') || 'none'}.` });
  }
  if (!user.email || !user.password) throw friendly({ message: `The account "${handle}" of the users registry has no email or password.`, hint: 'Give it both in worldParameters.users.' });
  if (!world.amSecrets.includes(user.password)) world.amSecrets.push(user.password);
  return { handle, email: user.email, password: user.password, collection: user.collection || '_superusers' };
}

/** Wait until fn() gives a truthy value (polled every 100 ms within the budget); returns the last value. */
async function until(fn, budget = WAIT.element) {
  const end = Date.now() + budget;
  let value;
  for (;;) {
    try { value = await fn(); } catch (e) { value = undefined; }
    if (value || Date.now() > end) return value;
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** A text with its white space folded. */
function fold(s) {
  return String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim();
}

/** Whether a text holds another, letter case and white space ignored. */
function holds(haystack, needle) {
  return fold(haystack).toLowerCase().includes(fold(needle).toLowerCase());
}

/** Whether two texts are the same, letter case and white space ignored. */
function same(a, b) {
  return fold(a).toLowerCase() === fold(b).toLowerCase();
}

/** A text made safe for a regular expression, its white space folded. */
function escaped(text) {
  return fold(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
}

/** A regular expression that matches a text exactly, white space folded (for Playwright's hasText and names). */
function exactly(text) {
  return new RegExp(`^\\s*${escaped(text)}\\s*$`, 'i');
}

/** A list of quoted texts, for a message: "a", "b" or none. */
function quoted(list) {
  return list.length ? list.map((t) => `"${fold(t)}"`).join(', ') : 'none';
}

/** Whether the dashboard still draws its first screen (no page of its own yet). */
async function loading(page) {
  return page.evaluate(() => !document.querySelector('.app-header, main form, main h1, main h2, main h3, main h4, main h5, main h6, .page-content')).catch(() => true);
}

/** Wait until the page has loaded, its requests have come back (webship-js's settle), and the dashboard has drawn. */
async function settle(page, budget = WAIT.page) {
  await page.waitForLoadState('load', { timeout: budget }).catch(() => {});
  await webship.smartSettle(page, Math.min(budget, 3000)).catch(() => {});
  const drawn = await until(async () => !(await loading(page)), budget);
  if (!drawn) throw failure(page, 'The dashboard kept drawing its first screen.', { hint: 'Open /_/ of the site in a browser; the site may still be starting, or its scripts failed to load.' });
  // The loaders of the page (a list, a panel) gone.
  await until(() => page.evaluate(() => ![...document.querySelectorAll('.loader, .skeleton-loader')].some((n) => n.offsetParent !== null && !n.closest('[hidden]'))).catch(() => true), WAIT.request);
}

/** Open an address of the site and wait until its page has settled; returns the response. */
async function go(page, address) {
  let response = null;
  for (let i = 0; ; i += 1) {
    try {
      response = await page.goto(address, { waitUntil: 'domcontentloaded', timeout: WAIT.page });
      break;
    } catch (e) {
      if (i >= 2 || !/ERR_ABORTED|interrupted|ERR_NETWORK_CHANGED/i.test(e.message)) throw e;
    }
  }
  await settle(page);
  return response;
}

/** Whether a response is one of the site's API (/api/...) that changes something (not a read). */
function isWrite(r) {
  return /\/api\//.test(r.url()) && !['GET', 'OPTIONS', 'HEAD'].includes(r.request().method());
}

/**
 * Click something and wait for the response of the site's API to the first request that changes something (a POST,
 * PATCH, PUT or DELETE), then for the page to settle. Returns the response, or null when none went out in the budget.
 */
async function clickAndAwait(page, locator, budget = WAIT.request, match = isWrite) {
  const [response] = await Promise.all([
    page.waitForResponse(match, { timeout: budget }).catch(() => null),
    locator.click(),
  ]);
  await settle(page);
  return response;
}

/** Whether the page is the dashboard of the site (its /_/ address). */
function onDashboard(world) {
  const u = world.page.url();
  return u.startsWith(`${base(world)}/_/`);
}

/** The session the dashboard keeps in the browser's local storage ({ token, record }), or null. */
async function storedAuth(world) {
  if (!onDashboard(world)) return null;
  const raw = await world.page.evaluate((key) => window.localStorage.getItem(key), AUTH_KEY).catch(() => null);
  try { return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}

/** A request client of its own for the site's API (no cookies, no browser session). */
async function client(world) {
  const { request } = require('playwright');
  return request.newContext({ baseURL: base(world), ignoreHTTPSErrors: true });
}

/** Ask the site's API with a token (or none: a visitor). Returns { status, body }. */
async function call(world, method, path, { token = '', body, multipart } = {}) {
  const c = await client(world);
  try {
    const headers = { Accept: 'application/json' };
    if (token) headers.Authorization = token;
    const r = await c.fetch(path, { method, data: body, multipart, failOnStatusCode: false, headers });
    const text = await r.text();
    let out = {};
    try { out = text ? JSON.parse(text) : {}; } catch (e) { out = { message: text }; }
    return { status: r.status(), body: out };
  } finally {
    await c.dispose();
  }
}

/**
 * The account the browser's dashboard session is, asked from the site's API with the stored token
 * (auth-refresh of the superusers), or null.
 */
async function currentUser(world) {
  const auth = await storedAuth(world);
  if (!auth || !auth.token) return null;
  const r = await call(world, 'POST', '/api/collections/_superusers/auth-refresh', { token: auth.token });
  if (r.status !== 200 || !r.body.record) return null;
  return { email: r.body.record.email || '', id: r.body.record.id };
}

/** Forget the dashboard's session in the browser (its key of the site's local storage only): a visitor. */
async function dropSession(world) {
  const page = world.page;
  if (!onDashboard(world)) await go(page, dashboard(world, 'login'));
  const had = await page.evaluate((key) => { const v = window.localStorage.getItem(key); window.localStorage.removeItem(key); return Boolean(v); }, AUTH_KEY).catch(() => false);
  // The dashboard reads its session when it starts: a new load of the login page.
  if (had) await go(page, dashboard(world, 'login')).then(() => page.reload({ waitUntil: 'domcontentloaded', timeout: WAIT.page })).then(() => settle(page));
  world.amSignedIn = '';
}

/** The login form on the page: its fields and its button. */
function loginForm(page) {
  const form = page.locator('form.auth-with-password-form');
  return {
    form,
    email: form.locator('input[name="identity"]'),
    password: form.locator('input[name="password"]'),
    button: form.locator('button:not([type="button"])').last(),
  };
}

/**
 * The messages (toasts) the dashboard has shown since the page loaded, oldest first: [{ text, kind }] where kind is
 * success, error, warning, info or ''. A message shows for a few seconds only; the page notes each one as it shows.
 */
async function notes(page) {
  const seen = await page.evaluate(() => (window.amNotes || []).slice()).catch(() => []);
  const now = await page.locator('.toasts-container .toast').evaluateAll((ns) => ns.map((n) => ({
    text: ((n.querySelector('.toast-content') || n).textContent || '').replace(/\s+/g, ' ').trim(),
    kind: ['success', 'error', 'warning', 'info'].find((k) => n.classList.contains(k)) || '',
  }))).catch(() => []);
  const out = seen.slice();
  for (const n of now) if (n.text && !out.some((o) => o.text === n.text)) out.push(n);
  return out;
}

/** The errors a form shows under its fields: [{ field, text }] (the field's label, and the message). */
async function fieldErrors(page, scope) {
  const where = scope || page.locator('body');
  return where.locator('.field.error, .field .help-block-error, .field-error').evaluateAll((ns) => ns.map((n) => {
    const field = n.closest('.field') || n;
    const label = field.querySelector('label');
    const err = field.querySelector('.help-block-error, .field-error, .error-msg') || n;
    return { field: (label ? label.textContent : '').replace(/\s+/g, ' ').trim(), text: (err.textContent || '').replace(/\s+/g, ' ').trim() };
  })).catch(() => []);
}

/** The refusal a form shows (its error messages since a count of notes, or its field errors), or ''. */
async function refusal(page, since = 0) {
  const said = (await notes(page)).slice(since).filter((n) => n.kind === 'error' || n.kind === 'warning').map((n) => n.text);
  const errors = (await fieldErrors(page)).map((e) => e.text);
  return [...said, ...errors].filter(Boolean).join(' / ');
}

/**
 * Fill in the dashboard's login form with an email address and a password, and send it. It asserts nothing. A form
 * the page refuses by itself (an empty field) sends no request.
 */
async function submitLogin(world, email, password) {
  const page = world.page;
  await go(page, dashboard(world, 'login'));
  const form = loginForm(page);
  if (!(await until(() => form.email.isVisible(), WAIT.page))) {
    if (await currentUser(world)) throw failure(page, 'The dashboard shows no login form: the browser is logged in already.', { hint: 'Log out first ("Given I am not logged in").' });
    throw failure(page, 'The dashboard shows no login form.', { hint: 'Open /_/ of the site in a browser; its scripts may have failed to load.' });
  }
  world.amNotesAt = (await notes(page)).length;
  await form.email.fill(email);
  await form.password.fill(password);
  await clickAndAwait(page, form.button, 6000, (r) => /\/auth-with-password/.test(r.url()));
  await until(async () => !/#\/login/.test(page.url()) || Boolean(await refusal(page, world.amNotesAt)), WAIT.element);
  await settle(page);
}

/**
 * Log in to the dashboard with an account of the users registry: the first time in a run through the login form,
 * after that by putting its session back. Either way the site must then know the session as that account's.
 */
async function signInAs(world, handle) {
  const page = world.page;
  const user = resolveUser(world, handle);
  if (user.collection !== '_superusers') {
    throw friendly({ message: `The "${handle}" user is an account of the "${user.collection}" collection: the dashboard is for superusers only.`, hint: 'Use a superuser of worldParameters.users for the dashboard, and the steps of the app\'s API for this account (Then the "member" user should see 6 records of "posts").' });
  }
  const check = async () => { const me = await currentUser(world); return Boolean(me && same(me.email, user.email)); };
  if (onDashboard(world) && world.amSignedIn === handle && (await check())) return;
  const kept = sessions.get(handle);
  if (kept) {
    if (!onDashboard(world)) await go(page, dashboard(world, 'login'));
    await page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [AUTH_KEY, kept]);
    if (await check()) {
      world.amSignedIn = handle;
      // The dashboard reads its session when it starts: a new load of the page, not a change of its hash.
      await page.goto(dashboard(world, 'collections'), { waitUntil: 'domcontentloaded', timeout: WAIT.page });
      await page.reload({ waitUntil: 'domcontentloaded', timeout: WAIT.page });
      await settle(page);
      return;
    }
    sessions.delete(handle);
  }
  await dropSession(world);
  await submitLogin(world, user.email, user.password);
  if (!(await until(check, WAIT.element))) {
    const said = await refusal(page, world.amNotesAt);
    throw failure(page, `The "${handle}" user could not log in${said ? `: ${said}` : '.'}`, { hint: `Check its email and password in worldParameters.users; the build of the site makes the account "${user.email}".` });
  }
  sessions.set(handle, await page.evaluate((key) => window.localStorage.getItem(key), AUTH_KEY));
  world.amSignedIn = handle;
}

/** Wait until the dashboard shows a page of a logged-in superuser; fails when it asks to log in instead. */
async function dashboardReady(world) {
  const page = world.page;
  if (!onDashboard(world)) await go(page, dashboard(world, 'collections'));
  const ready = await until(async () => {
    if (/#\/login/.test(page.url())) return 'login';
    return (await page.locator('.app-header').isVisible().catch(() => false)) ? 'page' : '';
  }, WAIT.page);
  if (ready === 'login') throw failure(page, 'The dashboard asks to log in instead of showing its page.', { hint: 'Log in first ("Given I am a logged in user with the "administrator" user").' });
  if (!ready) throw failure(page, 'The dashboard did not draw its page.', { hint: 'Open /_/ of the site in a browser; its scripts may have failed to load.' });
  await settle(page);
}

/** The open panel (the top modal of the dashboard), or null. */
async function openPanel(page) {
  const all = page.locator('.modal[data-modal-state="open"]');
  const n = await all.count().catch(() => 0);
  if (!n) return null;
  // The one on top: the largest z-index.
  let best = null;
  let z = -1;
  for (let i = 0; i < n; i += 1) {
    const m = all.nth(i);
    const zi = await m.evaluate((el) => parseInt(el.style.zIndex || '0', 10)).catch(() => 0);
    if (zi >= z && (await m.isVisible().catch(() => false))) { z = zi; best = m; }
  }
  return best;
}

/** The heading of the open panel, or ''. */
async function panelTitle(page) {
  const p = await openPanel(page);
  return p ? fold(await p.locator('.modal-header h1, .modal-header h2, .modal-header h3, .modal-header h4, .modal-header h5, .modal-header h6').first().innerText().catch(() => '')) : '';
}

/** The open panel, or a readable failure. */
async function needPanel(page) {
  const p = await until(() => openPanel(page), WAIT.element);
  if (!p) throw failure(page, 'No panel is open.', { hint: 'Open one first, for example: When I start a new record, or When I open the record with "Getting started".' });
  return p;
}

/** The records table of the page. */
function table(page) {
  return page.locator('table.records-table').first();
}

/** Wait until the records table has drawn (its header row, and its rows or "No records found."). */
async function tableReady(page) {
  const ready = await until(async () => {
    if (!(await table(page).isVisible().catch(() => false))) return false;
    return page.evaluate(() => ![...document.querySelectorAll('table.records-table .skeleton-loader, table.records-table .loader')].some((n) => n.offsetParent !== null)).catch(() => false);
  }, WAIT.page);
  if (!ready) throw failure(page, 'The page shows no records list.', { hint: 'Open a collection first: When I open the collection "posts".' });
  await settle(page);
}

/** The rows of the records table that hold a record (not the "No records found." row, not "Load more"). */
function bodyRows(page) {
  return table(page).locator('tbody tr').filter({ has: page.locator('td.col-bulk-select') });
}

/** The headers of the records table's field columns: their names. */
async function tableHeaders(page) {
  await tableReady(page);
  return table(page).locator('thead th').evaluateAll((ths) => ths.map((t) => (t.innerText || '').replace(/\s+/g, ' ').trim()));
}

/** The rows of the records table: their cells' texts, in the order of the headers. */
async function tableRows(page) {
  await tableReady(page);
  return bodyRows(page).evaluateAll((rows) => rows.map((r) => [...r.children].map((c) => (c.innerText || '').replace(/\s+/g, ' ').trim())));
}

/** The first row of the records table that has a cell with this text. */
function rowWith(page, text) {
  return bodyRows(page).filter({ has: page.locator('td').filter({ hasText: exactly(text) }) }).first();
}

/** The site's API as the manager (a superuser): a token, kept for the run. */
async function managerToken(world, retried = false) {
  const handle = settings(world).manager;
  if (!tokens.has(handle) || retried) tokens.set(handle, await tokenOf(world, handle));
  return tokens.get(handle);
}

/** A token of an account of the users registry, from the site's API (auth-with-password of its collection). */
async function tokenOf(world, handle) {
  const user = resolveUser(world, handle);
  const r = await call(world, 'POST', `/api/collections/${encodeURIComponent(user.collection)}/auth-with-password`, { body: { identity: user.email, password: user.password } });
  if (r.status !== 200 || !r.body.token) {
    throw failure(world.page, `The "${handle}" user could not sign in to the site's API (${r.status}): ${r.body.message || ''}`, { hint: `Check its email and password in worldParameters.users, and its collection ("${user.collection}").` });
  }
  if (!world.amSecrets.includes(r.body.token)) world.amSecrets.push(r.body.token);
  return r.body.token;
}

/** The site's API as the manager; a refusal is a readable failure. Returns the answer's body. */
async function api(world, method, path, body) {
  let r = await call(world, method, path, { token: await managerToken(world), body });
  if (r.status === 401) r = await call(world, method, path, { token: await managerToken(world, true), body });
  if (r.status >= 400) throw failure(world.page, `The site's API refused ${method} ${path} (${r.status}): ${r.body.message || ''}`, { hint: 'Read the logs of the dashboard (Logs).' });
  return r.body;
}

/** Every record of a collection the manager reads, with an optional filter. */
async function records(world, collection, filter = '') {
  const out = [];
  for (let p = 1; ; p += 1) {
    const q = `?page=${p}&perPage=200${filter ? `&filter=${encodeURIComponent(filter)}` : ''}`;
    const b = await api(world, 'GET', `/api/collections/${encodeURIComponent(collection)}/records${q}`);
    out.push(...(b.items || []));
    if (p >= (b.totalPages || 1)) return out;
  }
}

/** The collections of the site (the manager reads them): [{ id, name, type, system, fields }]. */
async function collections(world) {
  const b = await api(world, 'GET', '/api/collections?perPage=500');
  return b.items || [];
}

/** A collection by its name, or a readable failure. */
async function collection(world, name) {
  const list = await collections(world);
  const found = list.find((c) => c.name === name) || list.find((c) => same(c.name, name));
  if (!found) throw failure(world.page, `The site has no collection "${name}"; it has ${quoted(list.filter((c) => !c.system).map((c) => c.name))}.`, { hint: 'The build of the site makes the collections "posts" and "categories".' });
  return found;
}

/** The mails the mail catcher (Mailpit) holds for an address: [{ id, subject, created }]. */
async function mails(world, address) {
  const { request } = require('playwright');
  const c = await request.newContext({ ignoreHTTPSErrors: true });
  try {
    const r = await c.get(`${settings(world).mailUrl}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`, { failOnStatusCode: false });
    if (r.status() !== 200) throw friendly({ message: `The mail catcher did not answer at ${settings(world).mailUrl} (${r.status()}).`, hint: 'Set worldParameters.mailUrl to the address of the mail catcher\'s API (Mailpit).' });
    const found = ((await r.json()) || {}).messages || [];
    return found.map((m) => ({ id: m.ID, subject: m.Subject || '', created: Date.parse(m.Created || 0) }));
  } finally {
    await c.dispose();
  }
}

Before(async function () {
  current = this;
  this.amSecrets = [];
  this.amSignedIn = '';
  this.amNotesAt = 0;
  this.amStarted = Date.now();
  // Whether the scenario may have made something on the site: the clean-up runs after it.
  this.amMade = false;
  // The messages (toasts) the dashboard shows stay a few seconds only: each page notes every one.
  if (this.page && !this.page.amNotesNoted) {
    this.page.amNotesNoted = true;
    await this.page.addInitScript(() => {
      window.amNotes = [];
      const seen = new WeakSet();
      const scan = () => {
        for (const n of document.querySelectorAll('.toasts-container .toast')) {
          if (seen.has(n)) continue;
          const t = ((n.querySelector('.toast-content') || n).textContent || '').replace(/\s+/g, ' ').trim();
          if (!t) continue;
          seen.add(n);
          window.amNotes.push({ text: t, kind: ['success', 'error', 'warning', 'info'].find((k) => n.classList.contains(k)) || '' });
        }
      };
      new MutationObserver(scan).observe(document, { childList: true, subtree: true, characterData: true });
    }).catch(() => {});
  }
});

After(async function () {
  if (!this.page || !this.amMade) return;
  // Every record of a collection that is not a system one, named "Webship test ..." in one of its text fields.
  const list = await collections(this).catch(() => []);
  for (const c of list) {
    if (c.system || c.type === 'view') continue;
    const texts = (c.fields || []).filter((f) => ['text', 'email', 'editor'].includes(f.type) && !f.hidden).map((f) => f.name);
    if (!texts.length) continue;
    const filter = texts.map((f) => `${f} ~ "${PREFIX}%"`).join(' || ');
    for (const r of await records(this, c.name, filter).catch(() => [])) {
      await api(this, 'DELETE', `/api/collections/${encodeURIComponent(c.name)}/records/${r.id}`).catch(() => {});
    }
  }
});

module.exports = {
  WAIT, PREFIX, AUTH_KEY, failure, friendly, hide, base, url, dashboard, settings, resolveUser, until, fold, holds, same,
  escaped, exactly, quoted, loading, settle, go, isWrite, clickAndAwait, onDashboard, storedAuth, call, currentUser,
  dropSession, loginForm, notes, fieldErrors, refusal, submitLogin, signInAs, dashboardReady, openPanel, panelTitle,
  needPanel, table, tableReady, bodyRows, tableHeaders, tableRows, rowWith, managerToken, tokenOf, api, records,
  collections, collection, mails,
};
