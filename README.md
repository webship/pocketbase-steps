<p align="center"><img src="https://raw.githubusercontent.com/webship/pocketbase-steps/2.0.x/assets/logo.svg" alt="PocketBase logo" width="128"></p>

# pocketbase-steps

[![Test](https://github.com/webship/pocketbase-steps/actions/workflows/test.yml/badge.svg)](https://github.com/webship/pocketbase-steps/actions/workflows/test.yml)

<!-- links:start -->
**Links:** [npm](https://www.npmjs.com/package/@webship-js/pocketbase-steps) · [GitHub](https://github.com/webship/pocketbase-steps) · [Issues](https://github.com/webship/pocketbase-steps/issues) · [Changelog](https://github.com/webship/pocketbase-steps/blob/2.0.x/CHANGELOG.md) · [Webship-js](https://webship.co/docs/webship-js/2.0.x)
<!-- links:end -->

Cucumber step definitions for testing PocketBase, the open-source back end in one file (its REST API, its auth and its
dashboard), with [webship-js](https://webship.co/docs/webship-js/2.0.x), a BDD browser automation harness built on
Playwright and Cucumber-js. The pack covers what a superuser does in the dashboard, and what the API rules let an app do:

- **logging in**: an account of the users registry by its handle, the login form and its refusals, who the session is,
  logging out, and the password reset mail (read from the mail catcher);
- **the collections and their records**: the sidebar, the records list (its rows, a cell by its column, a column from
  top to bottom, its count, its search with the site's own filter syntax, its sort, the selection and its deletion);
- **the record panel**: a new record or one opened from the list, its fields by name (text, number, select, relation,
  rich text, yes/no, file), saving, the errors under a field, deleting, the confirmations and the messages;
- **the settings**, read only: a collection's fields and their kinds, its API rules, the application settings, a test
  mail, and the logs of the requests;
- **the API rules at work**: how many records a visitor or an account sees, which record it may read, and whether the
  site's API accepts or refuses what it sends.

The dashboard is a single-page application at `/_/` of the site. It keeps the session in the browser's local storage,
opens its forms in panels, and tells what an action did in a message that shows for a few seconds (the pack notes each
one as it shows). Every step waits for the page's load, for the requests it sends to come back, and for what it looks
for. No step waits on the clock.

What a scenario makes is removed at its end, even when it fails, through the site's own API by the manager account (a
superuser): every record named "Webship test ..." in a text field of its collection.

No step phrase names the platform: a scenario reads `When I search the records for "status = 'draft'"` and
`Then the API should refuse it with 403 "Only superusers can perform this action."`.

PocketBase is under the MIT licence; the pack only runs its release binary, and none of its code is in this repository.

CI builds a real site with [DDEV](https://ddev.com) on the runner (the release binary of PocketBase 0.40.6, checked
against the release's checksums, with the test data and the accounts of the suite), runs the whole suite against it
twice on every push and pull request, checks after each run that the site holds what it held before, then runs the
assertions that must fail. See [The test site](#the-test-site) and [`.github/workflows/test.yml`](.github/workflows/test.yml).

## Logging in first

Most scenarios start by logging in, so these are the steps to know first:

| Step | What it does |
| --- | --- |
| `Given I am a logged in user with the "administrator" user` | Logs in to the dashboard as an account of the users registry (a superuser), by its handle. The first time in a run through the form, then its session is put back |
| `When I log in with the "member" user` | Fills and sends the login form, and asserts nothing: for scenarios about the login itself |
| `When I log in as "administrator@example.com" with the password "…"` | The login form with an email address and a password as typed |
| `Given I am not logged in` | The browser forgets the dashboard's session (its key of the site's local storage only): a visitor |
| `Then I should be logged in as "administrator"` / `Then I should not be logged in` | The site's own API knows the session's token as that account, or none |
| `When I log out` | The account's menu and its "Logout" |
| `Then the login should be refused with "Invalid login credentials."` | The form refused what it was sent |
| `When I go to the dashboard` / `Then I should see the login form` / `should not see` | The dashboard, and its login form |

```gherkin
Scenario: A superuser logs in and out
  Given I am not logged in
  When I log in with the "administrator" user
  Then I should be logged in as "administrator"
  When I log out
  Then I should not be logged in
```

## From nothing to a green run

What the machine needs: Docker, [DDEV](https://ddev.com), git, python3, and Node.js 24 or later with npm. The site runs
in one container capped at 1 GB; the app itself takes about 100 MB.

**1. The site.** Either way makes the same site: PocketBase 0.40.6, the accounts `administrator` (a superuser) and
`member` (a record of the app's "users" collection), each `@example.com`, and the collections "posts" and "categories"
(see [The test site](#the-test-site)).

The pack's own build script (the one CI runs) makes it in a DDEV project; its accounts have the password `dD.123123ddd`:

```bash
git clone https://github.com/webship/pocketbase-steps.git
SITE_DIR="$PWD/pocketbase-site" pocketbase-steps/.github/scripts/build-ddev-site.sh
```

The site answers at `https://pocketbasesteps.ddev.site` (the dashboard at `/_/`), its mail catcher at
`https://pocketbasesteps.ddev.site:8026`.

In the [Webship Workspace](https://github.com/webship/workspace) (container-based, DDEV by default), its plugin for
this platform builds the same site in a sites folder and wires this pack into the testing setup of the site. Its
accounts are the same two, with the workspace's shared password. A new workspace has the `dev/` sites folder:

```bash
bash core/scripts/plugins.sh --require @webship.co/workspace-pocketbase --with-needs
bash core/scripts/plugins.sh --activate pocketbase --with-needs
bash core/scripts/plugins.sh --install pocketbase
bash dev/cmd-pocketbase-project.sh pocketbasesite --install --add-users
bash dev/cmd-tools-testing.sh pocketbasesite --run
```

That site answers at `https://pocketbasesite.ddev.site`.

**2. A test project.**

```bash
mkdir site-tests && cd site-tests
npm init -y
npm install --save-dev webship-js @webship-js/pocketbase-steps
npx init-webship-js
```

**3. `cucumber.js`.** Add the pack's step definitions after webship-js's own, and give the world its parameters:

```javascript
requireModule: ['tsx/cjs'],
require: [
  'node_modules/webship-js/tests/step-definitions/**/*.js',
  'node_modules/@webship-js/pocketbase-steps/tests/step-definitions/**/*.js',
],
tags: process.env.CUCUMBER_TAGS || 'not @wip and not @must-fail',
worldParameters: {
  // The refusals a suite tests answer 400 or 403, which the browser logs; their scenarios carry @js-off.
  javascript: { mode: 'warn', levels: ['error'] },
  launchUrl: process.env.LAUNCH_URL || 'https://pocketbasesteps.ddev.site',
  // The mail catcher's API (Mailpit): by default the site's address on port 8026.
  mailUrl: process.env.MAIL_URL || 'https://pocketbasesteps.ddev.site:8026',
  // The account that removes what a scenario made, through the site's API: a superuser.
  manager: 'administrator',
  users: {
    administrator: { name: 'administrator', email: 'administrator@example.com', password: process.env.CMS_ADMINISTRATOR_PASSWORD || 'dD.123123ddd', collection: '_superusers' },
    member: { name: 'member', email: 'member@example.com', password: process.env.CMS_MEMBER_PASSWORD || 'dD.123123ddd', collection: 'users' },
  },
  // … webship-js's own parameters (minWaitTime, screenshot …)
},
```

This repository's own [`cucumber.js`](cucumber.js) is a whole example.

**4. A feature.** Copy one of the pack's features (they ship in
`node_modules/@webship-js/pocketbase-steps/tests/features/`, with the file the records feature attaches in
`tests/fixtures/`) into your `tests/`, or write one:

```gherkin
Feature: The posts
  Scenario: A superuser finds the drafts
    Given I am a logged in user with the "administrator" user
    When I open the collection "posts"
    And I search the records for "status = 'draft'"
    Then the records list should show 2 records
    And the record with "An unfinished guide" should show "Guides" in the column "category"
```

**5. Run.** Set `LAUNCH_URL` to the site's address (the default is the build script's), and run:

```bash
LAUNCH_URL=https://pocketbasesteps.ddev.site npx cucumber-js
LAUNCH_URL=https://pocketbasesite.ddev.site MAIL_URL=https://pocketbasesite.ddev.site:8026 npx cucumber-js   # the Workspace's site
npx cucumber-js tests/features/records.feature                  # one feature
CUCUMBER_TAGS=@api npx cucumber-js                              # one tag
```

## Install

```bash
npm install --save-dev webship-js @webship-js/pocketbase-steps
```

Then add its steps to `cucumber.js`, after those of webship-js, as in [From nothing to a green run](#from-nothing-to-a-green-run).

In the [Webship Workspace](https://webship.co/docs/webship-workspace/1.0.x) (container-based, DDEV by default), the [`@webship.co/workspace-pocketbase`](https://github.com/webship/workspace-pocketbase) plugin builds a site and wires this pack into its tests: see [its Install section](https://github.com/webship/workspace-pocketbase#install).

## Steps

Each step's JSDoc in [`tests/step-definitions/`](tests/step-definitions) gives five ways to write it and what it says
when it fails.

### Logging in and the mail

| Step | What it does |
| --- | --- |
| `When I ask for a password reset link for "administrator@example.com"` | The "Forgotten password" form; the password does not change |
| `Then a mail "Reset your" should reach "administrator@example.com"` | A mail sent during the scenario, read from the mail catcher's API |

### The menus and the collections

| Step | What it does |
| --- | --- |
| `When I open "Logs" in the main menu` / `When I open "Mail settings" in the settings menu` | A page of the top bar's menu, a page of the settings |
| `Then the dashboard should show the "Logs" page` | The page's title (the browser's title before the app's name) |
| `When I open the collection "posts"` | A collection of the sidebar, and its records list |
| `Then the sidebar should list the collection "posts"` / `should not list` | The collections of the sidebar |

### The records list

| Step | What it does |
| --- | --- |
| `Then the records list should show a record with "Getting started"` / `should not show` | A row with a cell that holds the text |
| `Then the records list should show 6 records` | The list's own "Total", and its rows |
| `Then the record with "Getting started" should show "Guides" in the column "category"` | A cell, by the row and the column of a field |
| `Then the column "views" should read "85, 120, 300"` | A column from top to bottom |
| `When I search the records for "status = 'draft'"` / `When I clear the search` | The search: a word, or a filter of the site's filter syntax |
| `When I sort the records by "title" in ascending order` | The sort, by a column's header |
| `When I select the record with "Webship test first"` / `When I delete the selected records` | The selection, and the "Delete" of its bar |

### The record panel, the confirmations and the messages

| Step | What it does |
| --- | --- |
| `When I start a new record` / `When I open the record with "Getting started"` | A new record, or one of the list, in its panel |
| `When I fill in the record field "title" with "…"` | A text, number or rich-text field, by the field's name |
| `When I choose "published" in the record field "status"` | An option of a select field, or a record of a relation field (its picker) |
| `When I switch on the record field "featured"` / `switch off` | A yes/no field |
| `When I attach the file "webship-test-note.txt" to the record field "cover"` | A file of `tests/fixtures/` |
| `When I save the record` | "Create" or "Save changes", and the site's answer |
| `Then the record field "title" should show the error "Must be at least 3 character(s)."` | The error under a field |
| `Then the record field "status" should hold "published"` | The value a field holds |
| `When I delete the record` | The panel's "More options" menu and its "Delete" |
| `Then the dashboard should ask "Do you really want to delete the selected record?"` / `When I confirm` / `When I cancel` | A confirmation, and its answer |
| `Then I should see the success message "Successfully created posts"` / `the error message` / `should not see` | A message shown since the page loaded |
| `Then the panel "Edit posts record" should be open` / `Then no panel should be open` / `When I close the panel` | The open panel |

### The settings and the logs (read only)

| Step | What it does |
| --- | --- |
| `When I open the settings of the collection "posts"` | The collection's settings panel; the scenario closes it without saving |
| `Then the collection should have the field "category" of the kind "relation"` | A field of the collection and its kind |
| `Then the "Update" rule should be "superusers only"` | An API rule: its filter, "superusers only" or "everyone" |
| `When I send the test email "Password reset" to "tester@example.com"` | The mail settings' "Send test email" |
| `Then the logs should list a request "GET /api/collections/posts/records"` | A request in the logs (the superusers' own included) |

### What the API rules let an app do

| Step | What it does |
| --- | --- |
| `Then a visitor should see 4 records of "posts"` / `Then the "member" user should see 6 records of "posts"` | The list of the site's API, with no token or the account's |
| `Then a visitor should not be able to read the record with "An unfinished guide" in "posts"` | One record of the site's API |
| `When the "member" user creates a record in "posts" through the API with:` (a table of fields) | A new record sent to the site's API |
| `When the "member" user changes the record with "Webship test …" in "posts" through the API with:` | A change of a record of the scenario |
| `Then the API should accept it` / `Then the API should refuse it with 403 "…"` | The site's answer |

## Rules of a suite

- **Accounts are configuration.** The build makes them; a scenario never creates or deletes one.
- **What a scenario makes, it removes**, at its end and even when it fails: name its records "Webship test ...". The
  API steps refuse to send a record without such a name, and to change a record that is not the scenario's.
- **The manager is a superuser**: the clean-up uses the site's API with its account, never a step.
- **The test data is read, never changed**: a scenario that changes or deletes a record adds one of its own first. A
  suite never changes a collection's schema or the site's settings.

## What the site does that a suite meets

- The dashboard is for superusers only: an account of the app's own "users" collection is refused there with the same
  "Invalid login credentials." as a wrong password. Such an account works through the site's API, under the
  collections' API rules.
- The session is the dashboard's key of the browser's local storage; the pack forgets that key only. The dashboard
  reads it when it starts, so the pack loads the page again after it puts a session back.
- The site sends one password reset link per account every two minutes (a guard kept in memory) and answers the same in
  between: a link sent in the two minutes before counts for the mail step.
- Every login from a new browser sends a "Login from a new location" mail to the account (the mail catcher keeps it).
- A rule that is empty lets everyone through; a locked one is for superusers only (403); a rule a request does not meet
  answers 400 on a create and 404 on a read.
- The browser logs the refusals a suite tests (400 on a wrong password); those scenarios carry `@js-off`.

## Users and roles

The dashboard has no roles of its own: every superuser may do everything. The app's accounts are records of an auth
collection, and what they may do is what the API rules of each collection say.

| User | Where it lives | What it can do |
| --- | --- | --- |
| `administrator` | a superuser | The dashboard and everything in it; the site's API without rules |
| `member` | a verified record of the "users" collection | The site's API under the rules: read every post, add one, never change or delete one, never add a category; the dashboard refuses it |

## Test users

| Handle | Role | Used for |
| --- | --- | --- |
| `administrator` | superuser | the dashboard, and the clean-up through the site's API |
| `member` | member (users collection) | the API rules, and the dashboard's refusal |

## The test site

[`.github/scripts/build-ddev-site.sh`](.github/scripts/build-ddev-site.sh) makes it in a DDEV project (`generic`, no
database container: the app keeps its data in SQLite files of its own):

1. the release binary of PocketBase for the container's architecture, from the project's GitHub releases, checked
   against the release's `checksums.txt`, served as a daemon of the web container on port 8090 (the router sends the
   project's address to it);
2. the migration of the test data ([`site/pb_migrations/`](site/pb_migrations)), which the app applies when it starts:
   the app's name ("Webship test app"), its address, the project's mail catcher as its mail server, the collection
   "categories" (News, Guides, Releases; everyone reads, only superusers change) and the collection "posts" (title,
   status, category, body, views, featured, cover; six posts, four of them published; a visitor reads the published
   ones, a member reads all and may add one, only superusers change or delete);
3. the accounts, by the site script ([`site/bin/site.mjs`](site/bin/site.mjs)): `administrator` with the app's own
   `superuser upsert` command, `member` through the app's API.

The site script reads the password from a file only its owner may read, and deletes it; the password never goes on a
command line of the host. `COUNTS_ONLY=1` prints what the site holds (the accounts, the records of each collection with
a hash of their content); `ACCOUNTS_ONLY=1` writes the accounts again, `REMOVE_ACCOUNTS=1` removes them (the site
keeps its last superuser: it refuses to delete it, so `administrator` stays when it is the only one), and
`TIDY_ONLY=1` removes what a stopped run may leave.

## Learned from the platform's own tests

PocketBase has no browser suite of its own; its API tests (`apis/record_crud_test.go` and
`apis/record_auth_password_reset_request_test.go` of the pocketbase/pocketbase repository, MIT) gave the flows and the
answers the API steps check: a list, a view and a create under a rule locked to superusers, an empty rule and a rule a
request does or does not meet, and the password reset request with its "after already sent" guard. The dashboard's own source (`ui/src`) gave the
signals the steps wait on: the toasts, the open panel, the records table and its loaders. The pack's code is its own.

## The assertions that must fail

[`tests/must-fail/assertions.feature`](tests/must-fail/assertions.feature) asserts what the site is not (a session
that is not there, a login that is not refused, a collection the site does not have, a record the list does not show,
a value a cell does not hold, a rule it does not have, a record a visitor may not read …). `npm run test:must-fail`
runs them and checks that each one fails with its message and a hint, so a step that would pass anywhere is caught.

## Logo

The logo is the PocketBase icon from [Simple Icons](https://simpleicons.org) 16.37.0 (CC0-1.0), in the brand colour the
set lists (#B8DBE4). PocketBase and its logo are trademarks of their owner; the logo is shown only to name the software
the pack tests, and is not covered by the pack's licence.

## Sponsor

Webship-js, its step packs, Webship Workspace and its plugins are free and open source. If they help your team, please [sponsor Webship](https://webship.co/sponsor). Sponsorship keeps them working with every new release of the platforms they test.

## License

MIT, see [LICENSE](LICENSE).
