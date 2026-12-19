#!/usr/bin/env node
// The accounts, the counts and the tidy-up of the test app, run in the web
// container next to the app (node site.mjs <command>):
//
//   accounts add <file>   writes the accounts the file names; the file holds
//                         {"password": "...", "accounts": [{"handle", "email",
//                         "name", "kind": "superuser" | "member"}]}, may be read
//                         by its owner only, and is deleted once read
//   accounts remove <file>  removes them (the same file shape; no password needed)
//   counts                prints what the app holds, one line each, to compare runs
//   tidy <file>           removes the records a stopped run may leave ("Webship
//                         test ..."); the file names the password of the manager
//
// A superuser is written with the app's own command (`pocketbase superuser
// upsert`); a member is a record of the "users" collection, written through the
// app's API by the first superuser of the file.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const ROOT = process.env.PB_ROOT || '/var/www/html';
const BIN = `${ROOT}/bin/pocketbase`;
const DATA = `${ROOT}/pb_data`;
const API = process.env.PB_LOCAL_URL || 'http://127.0.0.1:8090';

function readSecretFile(file) {
  const raw = readFileSync(file, 'utf8');
  rmSync(file, { force: true });
  return JSON.parse(raw);
}

async function api(method, path, token, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!response.ok && response.status !== 404) {
    throw new Error(`${method} ${path} answered ${response.status}: ${typeof data === 'string' ? data : JSON.stringify(data)}`);
  }
  return { status: response.status, data };
}

async function superuserToken(email, password) {
  const { data } = await api('POST', '/api/collections/_superusers/auth-with-password', null, { identity: email, password });
  return data.token;
}

function filterFor(field, value) {
  return encodeURIComponent(`${field} = "${value.replace(/"/g, '\\"')}"`);
}

async function addAccounts(spec) {
  const superusers = spec.accounts.filter((a) => a.kind === 'superuser');
  const members = spec.accounts.filter((a) => a.kind !== 'superuser');
  for (const account of superusers) {
    execFileSync(BIN, ['superuser', 'upsert', account.email, spec.password, `--dir=${DATA}`], { stdio: ['ignore', 'ignore', 'inherit'] });
    console.log(`superuser ${account.handle} written`);
  }
  if (!members.length) return;
  const token = await superuserToken(superusers[0].email, spec.password);
  for (const account of members) {
    const found = await api('GET', `/api/collections/users/records?filter=${filterFor('email', account.email)}`, token);
    const body = { email: account.email, name: account.name, password: spec.password, passwordConfirm: spec.password, verified: true, emailVisibility: false };
    if (found.data.items.length) {
      await api('PATCH', `/api/collections/users/records/${found.data.items[0].id}`, token, body);
    } else {
      await api('POST', '/api/collections/users/records', token, body);
    }
    console.log(`member ${account.handle} written`);
  }
}

async function removeAccounts(spec) {
  const superusers = spec.accounts.filter((a) => a.kind === 'superuser');
  const members = spec.accounts.filter((a) => a.kind !== 'superuser');
  // The members first, through the API, while a superuser of the file still exists.
  if (members.length && spec.password) {
    let token = null;
    try { token = await superuserToken(superusers[0].email, spec.password); } catch { token = null; }
    if (token) {
      for (const account of members) {
        const found = await api('GET', `/api/collections/users/records?filter=${filterFor('email', account.email)}`, token);
        for (const item of found.data.items) await api('DELETE', `/api/collections/users/records/${item.id}`, token);
        console.log(`member ${account.handle} removed`);
      }
    }
  }
  // A member the API could not reach (no superuser left): the data file itself.
  const db = new DatabaseSync(`${DATA}/data.db`);
  for (const account of members) {
    db.prepare('DELETE FROM users WHERE email = ?').run(account.email);
  }
  db.close();
  // The site keeps its last superuser: it refuses to delete it (a site with none would ask a visitor to make one).
  for (const account of superusers) {
    try {
      execFileSync(BIN, ['superuser', 'delete', account.email, `--dir=${DATA}`], { stdio: ['ignore', 'ignore', 'ignore'] });
    } catch {
      // Refused, or not there: the check below says which.
    }
    const check = new DatabaseSync(`${DATA}/data.db`, { readOnly: true });
    const left = check.prepare('SELECT COUNT(*) AS n FROM _superusers WHERE email = ?').get(account.email).n;
    check.close();
    console.log(left ? `superuser ${account.handle} kept: the site keeps its last superuser` : `superuser ${account.handle} removed`);
  }
}

function counts() {
  const db = new DatabaseSync(`${DATA}/data.db`, { readOnly: true });
  const lines = [];
  for (const row of db.prepare("SELECT email FROM _superusers WHERE email NOT LIKE '%@pocketbase.%' ORDER BY email").all()) {
    lines.push(`account superuser ${row.email}`);
  }
  for (const row of db.prepare('SELECT email, verified FROM users ORDER BY email').all()) {
    lines.push(`account member ${row.email} verified=${row.verified ? 1 : 0}`);
  }
  for (const table of ['categories', 'posts']) {
    let rows = [];
    try {
      rows = db.prepare(`SELECT * FROM ${table} ORDER BY id`).all().map((r) => {
        const copy = { ...r };
        delete copy.created;
        delete copy.updated;
        return JSON.stringify(copy);
      });
    } catch {
      rows = [];
    }
    const hash = createHash('sha256').update(rows.join('\n')).digest('hex').slice(0, 16);
    lines.push(`records ${table} ${rows.length} ${hash}`);
  }
  const collections = db.prepare("SELECT name FROM _collections WHERE system = 0 ORDER BY name").all().map((r) => r.name);
  lines.push(`collections ${collections.join(',')}`);
  db.close();
  console.log(lines.join('\n'));
}

async function tidy(spec) {
  const manager = spec.accounts.find((a) => a.kind === 'superuser');
  const token = await superuserToken(manager.email, spec.password);
  for (const [collection, field] of [['posts', 'title'], ['categories', 'name']]) {
    const found = await api('GET', `/api/collections/${collection}/records?perPage=200&filter=${encodeURIComponent(`${field} ~ "Webship test%"`)}`, token);
    for (const item of found.data.items) {
      await api('DELETE', `/api/collections/${collection}/records/${item.id}`, token);
      console.log(`removed ${collection} "${item[field]}"`);
    }
  }
}

const [command, sub, file] = process.argv.slice(2);
try {
  if (command === 'accounts' && sub === 'add') await addAccounts(readSecretFile(file));
  else if (command === 'accounts' && sub === 'remove') await removeAccounts(readSecretFile(file));
  else if (command === 'counts') counts();
  else if (command === 'tidy') await tidy(readSecretFile(sub));
  else {
    console.error('Usage: site.mjs accounts add|remove <file> | counts | tidy <file>');
    process.exit(2);
  }
} catch (error) {
  console.error(String(error && error.message ? error.message : error));
  process.exit(1);
}
