#!/usr/bin/env bash
# Builds the app the suite runs against, in a DDEV project of type generic:
# the official release binary of the back end (checked against the release's
# checksums), served as a daemon of the web container at
# https://<PROJECT_NAME>.ddev.site (its dashboard at /_/), with the test data of
# this pack (site/pb_migrations: two collections, their API rules and records,
# the app's settings with the project's mail catcher as its mail server) and the
# accounts below (site/bin/site.mjs).
#
# Settings (environment variables, all optional):
#   PROJECT_NAME      the DDEV project name                          (default pocketbasesteps)
#   SITE_DIR          the project folder                             (default a new temporary folder)
#   PB_VERSION        the release of the back end                    (default 0.40.6)
#   ACCOUNT_PASSWORD  the password of the accounts below             (default dD.123123ddd)
#   MEMORY_LIMIT      the memory cap of the web container            (default 1g)
#   START_LOCK        a lock file held (flock) while the project starts, on a machine where other
#                     builds start projects too                    (default none)
#   ACCOUNTS_ONLY     1: build nothing; write the accounts below again
#   REMOVE_ACCOUNTS   1: build nothing; remove the accounts below
#   COUNTS_ONLY       1: build nothing; print what the app holds (accounts, records), to compare runs
#   TIDY_ONLY         1: build nothing; remove the records a stopped run may leave ("Webship test ...")
#
# The accounts are configuration: this script writes them (site/bin/site.mjs
# reads a file only its owner may read, and deletes it) and cucumber.js names
# them; the features never create or delete accounts.
#   administrator  a superuser: the dashboard and everything in it
#   member         a record of the "users" collection: the app's API under its
#                  rules; the dashboard refuses it
#
# Nothing is installed that the app does not bring: no hosted service and no
# account at any vendor.
set -euo pipefail

PROJECT_NAME="${PROJECT_NAME:-pocketbasesteps}"
PB_VERSION="${PB_VERSION:-0.40.6}"
ACCOUNT_PASSWORD="${ACCOUNT_PASSWORD:-dD.123123ddd}"
MEMORY_LIMIT="${MEMORY_LIMIT:-1g}"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SITE_DIR="${SITE_DIR:-$(mktemp -d)}"
SITE_URL="https://${PROJECT_NAME}.ddev.site"
ACCOUNTS='[{"handle":"administrator","email":"administrator@example.com","name":"Administrator","kind":"superuser"},{"handle":"member","email":"member@example.com","name":"Member","kind":"member"}]'

mkdir -p "$SITE_DIR"
SITE_DIR="$(cd "$SITE_DIR" && pwd)"
cd "$SITE_DIR"

# A command in the web container, with stdin closed (an open stdin pipe keeps
# some tools waiting for input).
in_web() {
  ddev exec "$1" </dev/null
}

# Wait until the app answers on its own port in the web container.
wait_for_app() {
  local attempt
  for attempt in $(seq 1 90); do
    if ddev exec "curl -fsS -o /dev/null http://127.0.0.1:8090/api/health" </dev/null >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  echo "The app did not answer; the last lines of the web container:" >&2
  ddev logs -s web --tail 40 </dev/null >&2 || true
  return 1
}

# A file only its owner reads, with the password and the accounts, which
# site/bin/site.mjs reads and deletes.
site_command() {
  local command="$1" sub="${2:-}"
  (umask 077; printf '{"password":%s,"accounts":%s}\n' "$(printf '%s' "$ACCOUNT_PASSWORD" | python3 -c 'import json,sys; print(json.dumps(sys.stdin.read()))')" "$ACCOUNTS" > .ddev/pb-accounts.json)
  if [ -n "$sub" ]; then
    in_web "cd /var/www/html && node --no-warnings bin/site.mjs $command $sub .ddev/pb-accounts.json" || { rm -f .ddev/pb-accounts.json; return 1; }
  else
    in_web "cd /var/www/html && node --no-warnings bin/site.mjs $command .ddev/pb-accounts.json" || { rm -f .ddev/pb-accounts.json; return 1; }
  fi
  rm -f .ddev/pb-accounts.json
}

if [ "${ACCOUNTS_ONLY:-}" = "1" ]; then
  site_command accounts add
  exit 0
fi
if [ "${REMOVE_ACCOUNTS:-}" = "1" ]; then
  site_command accounts remove
  exit 0
fi
if [ "${COUNTS_ONLY:-}" = "1" ]; then
  in_web 'cd /var/www/html && node --no-warnings bin/site.mjs counts'
  exit 0
fi
if [ "${TIDY_ONLY:-}" = "1" ]; then
  site_command tidy
  exit 0
fi

# A project of this name somewhere else is somebody else's: never touch it.
if ddev describe "$PROJECT_NAME" -j </dev/null >/dev/null 2>&1; then
  EXISTING="$(ddev describe "$PROJECT_NAME" -j </dev/null 2>/dev/null | python3 -c "import json,sys; print(json.load(sys.stdin)['raw']['approot'])" || true)"
  if [ -n "$EXISTING" ] && [ "$EXISTING" != "$SITE_DIR" ]; then
    echo "A DDEV project named $PROJECT_NAME already lives at $EXISTING. Choose another PROJECT_NAME, or delete that project first." >&2
    exit 1
  fi
fi

# A generic project with no database container (the app keeps its data in
# SQLite files of its own): the web container runs no web server of its own;
# the router sends ports 80 and 443 of the project's address to the app on
# port 8090. Node.js 24 runs the site script.
ddev config --project-type=generic --webserver-type=generic --docroot="" --project-name="$PROJECT_NAME" \
  --nodejs-version=24 --omit-containers=db </dev/null

cat > .ddev/pocketbase-serve.sh <<'SERVE'
#!/usr/bin/env bash
# Serves the app on port 8090, with its data in pb_data/ and the migrations of
# the test data in pb_migrations/. It waits for the binary rather than fail.
cd /var/www/html && [ -x bin/pocketbase ] || { sleep 5; exit 1; }
export PB_APP_URL="https://${DDEV_HOSTNAME%%,*}"
exec bin/pocketbase serve --http=0.0.0.0:8090 --dir=/var/www/html/pb_data --migrationsDir=/var/www/html/pb_migrations
SERVE
chmod +x .ddev/pocketbase-serve.sh
cat > .ddev/config.pocketbase.yaml <<'CONFIG'
# The back end in this project. The web container serves no files of its own:
# the router sends ports 80 and 443 of the project's address to the app on
# port 8090, which the web container runs as a daemon.
web_extra_exposed_ports:
  - name: pocketbase
    container_port: 8090
    http_port: 80
    https_port: 443
web_extra_daemons:
  - name: pocketbase
    command: "bash /var/www/html/.ddev/pocketbase-serve.sh"
    directory: /var/www/html
CONFIG
# A memory cap, so a build on a shared machine never takes more than its share.
cat > .ddev/docker-compose.memory.yaml <<MEM
services:
  web:
    mem_limit: ${MEMORY_LIMIT}
MEM

# The test data and the site script, before the app's first start, so the
# first start applies the migrations.
rm -rf pb_migrations bin
mkdir -p pb_migrations bin
cp -a "$REPO_DIR/site/pb_migrations/." pb_migrations/
cp "$REPO_DIR/site/bin/site.mjs" bin/

if [ -n "${START_LOCK:-}" ]; then
  flock -x "$START_LOCK" ddev start -y </dev/null
else
  ddev start -y </dev/null
fi

# The release binary for the container's architecture, checked against the
# release's own checksums.
in_web "set -e; cd /var/www/html/bin; case \"\$(uname -m)\" in x86_64) arch=amd64 ;; aarch64) arch=arm64 ;; *) echo \"No release for \$(uname -m)\" >&2; exit 1 ;; esac; \
  zip=pocketbase_${PB_VERSION}_linux_\${arch}.zip; base=https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}; \
  curl -fsSL -o \"\$zip\" \"\$base/\$zip\"; curl -fsSL -o checksums.txt \"\$base/checksums.txt\"; \
  grep \" \$zip\$\" checksums.txt | sha256sum -c -; unzip -oq \"\$zip\" pocketbase; rm -f \"\$zip\" checksums.txt; chmod +x pocketbase; ./pocketbase --version"
ddev exec "supervisorctl restart webextradaemons:pocketbase >/dev/null 2>&1; true" </dev/null
wait_for_app
site_command accounts add

if [ -n "${GITHUB_ENV:-}" ]; then
  echo "LAUNCH_URL=$SITE_URL" >> "$GITHUB_ENV"
fi
echo "Built the back end ${PB_VERSION} at $SITE_URL (its dashboard at $SITE_URL/_/, its mail catcher at $SITE_URL:8026)"
