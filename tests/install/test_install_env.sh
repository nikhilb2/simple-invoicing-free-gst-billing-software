#!/bin/sh
# Tests the settings-writing part of install.sh (SI_ONLY_WRITE_ENV=1) in a temp
# directory. No Docker, no network. Run: sh tests/install/test_install_env.sh
set -eu

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

fails=0
ok() { printf 'ok   %s\n' "$1"; }
bad() { printf 'FAIL %s\n' "$1"; fails=$((fails + 1)); }
check() { # check "name" command...
  _name=$1
  shift
  if "$@"; then ok "$_name"; else bad "$_name"; fi
}
value() { sed -n "s/^$2=//p" "$1" | tail -n 1; }
mode() { stat -c %a "$1" 2>/dev/null || stat -f %Lp "$1"; }

D="$TMP/si"
mkdir -p "$D/backend" "$D/frontend"
cp "$ROOT/.env.example" "$D/.env.example"
cp "$ROOT/backend/.env.example" "$D/backend/.env.example"
cp "$ROOT/frontend/.env.example" "$D/frontend/.env.example"

run() {
  SI_ONLY_WRITE_ENV=1 SI_DIR="$D" SI_URL="http://203.0.113.7" SI_PORT=8080 "$@" sh "$ROOT/install.sh" </dev/null >/dev/null
}

run env
R="$D/.env"
B="$D/backend/.env.production"
F="$D/frontend/.env.production"

check "files exist" test -f "$R" -a -f "$B" -a -f "$F"
# Comments in the example files may mention the old defaults; values must not.
check "no dev-secret-key value in generated files" sh -c "! grep -v '^#' '$R' '$B' '$F' | grep -q 'dev-secret-key'"
check "no simple_password value in generated files" sh -c "! grep -v '^#' '$R' '$B' '$F' | grep -q 'simple_password'"
check "SECRET_KEY is 48 chars" test "$(printf %s "$(value "$B" SECRET_KEY)" | wc -c | tr -d ' ')" = 48
check "SECRET_KEY same in .env and backend" test "$(value "$R" SECRET_KEY)" = "$(value "$B" SECRET_KEY)"
check "DB password is 32 chars" test "$(printf %s "$(value "$R" POSTGRES_PASSWORD)" | wc -c | tr -d ' ')" = 32
check "DATABASE_URL carries the DB password" sh -c "grep -q \"$(value "$R" POSTGRES_PASSWORD)@db:5432\" '$B'"
check "DEBUG=false" test "$(value "$B" DEBUG)" = false
check "DEPLOYMENT_MODE=single_tenant" test "$(value "$B" DEPLOYMENT_MODE)" = single_tenant
check "PostHog keys empty" test -z "$(value "$B" POSTHOG_PROJECT_API_KEY)$(value "$F" VITE_POSTHOG_PROJECT_TOKEN)"
check "public URLs set" test "$(value "$B" PUBLIC_APP_BASE_URL)" = "http://203.0.113.7:8080"
check "frontend build calls /api on its own address" test "$(value "$F" VITE_API_BASE_URL)" = "/api"
check "root .env calls /api on its own address" test "$(value "$R" VITE_API_BASE_URL)" = "/api"
check "public API address is the web address" test "$(value "$B" PUBLIC_API_BASE_URL)" = "http://203.0.113.7:8080"
check "CORS allows the web address" test "$(value "$B" CORS_ORIGINS)" = "http://203.0.113.7:8080"
check "Postgres bound to 127.0.0.1" sh -c "value() { sed -n \"s/^\$2=//p\" \"\$1\"; }; value '$R' DB_HOST_PORT | grep -q '^127\\.0\\.0\\.1:'"
check ".env chmod 600" test "$(mode "$R")" = 600
check "backend .env.production chmod 600" test "$(mode "$B")" = 600
check "frontend .env.production chmod 600" test "$(mode "$F")" = 600

# Re-run keeps everything, even when asked for other answers.
cp "$R" "$TMP/r1"; cp "$B" "$TMP/b1"; cp "$F" "$TMP/f1"
run env SI_URL=http://198.51.100.9 SI_PORT=9090
check "re-run keeps .env" cmp -s "$R" "$TMP/r1"
check "re-run keeps backend env" cmp -s "$B" "$TMP/b1"
check "re-run keeps frontend env" cmp -s "$F" "$TMP/f1"

# Two installs get different secrets.
D2="$TMP/si2"
mkdir -p "$D2/backend" "$D2/frontend"
cp "$D/.env.example" "$D2/.env.example"
cp "$D/backend/.env.example" "$D2/backend/.env.example"
cp "$D/frontend/.env.example" "$D2/frontend/.env.example"
SI_ONLY_WRITE_ENV=1 SI_DIR="$D2" SI_URL="http://203.0.113.7" SI_PORT=80 sh "$ROOT/install.sh" </dev/null >/dev/null
check "secrets differ between installs" test "$(value "$B" SECRET_KEY)" != "$(value "$D2/backend/.env.production" SECRET_KEY)"
check "port 80 adds no port to the URL" test "$(value "$D2/backend/.env.production" PUBLIC_APP_BASE_URL)" = "http://203.0.113.7"

# Bad port is refused.
D3="$TMP/si3"
mkdir -p "$D3/backend" "$D3/frontend"
cp "$D/.env.example" "$D3/.env.example"
cp "$D/backend/.env.example" "$D3/backend/.env.example"
cp "$D/frontend/.env.example" "$D3/frontend/.env.example"
check "non-numeric port is refused" sh -c "! SI_ONLY_WRITE_ENV=1 SI_DIR='$D3' SI_URL=http://x SI_PORT=abc sh '$ROOT/install.sh' </dev/null >/dev/null 2>&1"

# An https address needs nothing extra: the API is served under /api on the same site.
D4="$TMP/si4"
mkdir -p "$D4/backend" "$D4/frontend"
cp "$D/.env.example" "$D4/.env.example"
cp "$D/backend/.env.example" "$D4/backend/.env.example"
cp "$D/frontend/.env.example" "$D4/frontend/.env.example"
check "https without SI_API_URL is accepted" sh -c "SI_ONLY_WRITE_ENV=1 SI_DIR='$D4' SI_URL=https://bill.example.com SI_PORT=80 sh '$ROOT/install.sh' </dev/null >/dev/null 2>&1"
check "https: frontend calls /api" test "$(value "$D4/frontend/.env.production" VITE_API_BASE_URL)" = "/api"
check "https: public API URL is the site" test "$(value "$D4/backend/.env.production" PUBLIC_API_BASE_URL)" = "https://bill.example.com"
check "https: CORS allows the site" test "$(value "$D4/backend/.env.production" CORS_ORIGINS)" = "https://bill.example.com"

# A copy made by the previous script (API on its own port) moves to /api on update.
D5="$TMP/si5"
cp -R "$D" "$D5"
set_old() { sed "s|^$2=.*|$2=$3|" "$1" >"$1.t" && cat "$1.t" >"$1" && rm "$1.t"; }
set_old "$D5/frontend/.env.production" VITE_API_BASE_URL "http://203.0.113.7:8000/api"
set_old "$D5/.env" VITE_API_BASE_URL "http://203.0.113.7:8000/api"
set_old "$D5/backend/.env.production" PUBLIC_API_BASE_URL "http://203.0.113.7:8000"
SI_ONLY_WRITE_ENV=1 SI_DIR="$D5" sh "$ROOT/install.sh" </dev/null >/dev/null
check "update moves the old API address to /api (frontend)" test "$(value "$D5/frontend/.env.production" VITE_API_BASE_URL)" = "/api"
check "update moves the old API address to /api (root .env)" test "$(value "$D5/.env" VITE_API_BASE_URL)" = "/api"
check "update moves the public API URL to the web address" test "$(value "$D5/backend/.env.production" PUBLIC_API_BASE_URL)" = "http://203.0.113.7:8080"
# Hand-edited values are left alone.
set_old "$D5/frontend/.env.production" VITE_API_BASE_URL "https://api.custom.example/api"
set_old "$D5/backend/.env.production" PUBLIC_API_BASE_URL "https://api.custom.example"
SI_ONLY_WRITE_ENV=1 SI_DIR="$D5" sh "$ROOT/install.sh" </dev/null >/dev/null
check "a custom API address is kept" test "$(value "$D5/frontend/.env.production" VITE_API_BASE_URL)" = "https://api.custom.example/api"

# Compose wiring: loopback-only API port, proxy config mounted for self-host only.
# shellcheck disable=SC2016  # the ${...} is literal text to find in the compose file
check "compose binds the API port to 127.0.0.1" grep -qF '"127.0.0.1:${BACKEND_HOST_PORT:-8000}:8000"' "$ROOT/docker-compose.yml"
check "compose mounts the proxy config" grep -q 'frontend/nginx.compose.conf:/etc/nginx/conf.d/default.conf:ro' "$ROOT/docker-compose.yml"
check "hosted nginx.conf has no backend upstream" sh -c "! grep -q 'backend' '$ROOT/frontend/nginx.conf'"
check "frontend Dockerfile still ships nginx.conf" grep -q '^COPY nginx.conf /etc/nginx/conf.d/default.conf' "$ROOT/frontend/Dockerfile"

# A release older than the nginx /api proxy is refused before anything is built.
# Stub docker (logs its calls) and curl (serves a fake release archive), so no
# network and no Docker are used.
STUB="$TMP/stub"
mkdir -p "$STUB"
cat >"$STUB/docker" <<'STUBEOF'
#!/bin/sh
printf '%s\n' "$*" >>"$STUB_LOG"
exit 0
STUBEOF
cat >"$STUB/curl" <<'STUBEOF'
#!/bin/sh
while [ $# -gt 0 ]; do
  case "$1" in -o) cp "$FAKE_TGZ" "$2"; exit 0 ;; esac
  shift
done
exit 1
STUBEOF
chmod +x "$STUB/docker" "$STUB/curl"
make_release() { # make_release <dir> <with_proxy: yes|no>
  mkdir -p "$TMP/rel/$1/frontend" "$TMP/rel/$1/backend"
  cp "$ROOT/.env.example" "$TMP/rel/$1/.env.example"
  cp "$ROOT/backend/.env.example" "$TMP/rel/$1/backend/.env.example"
  cp "$ROOT/frontend/.env.example" "$TMP/rel/$1/frontend/.env.example"
  printf 'services: {}\n' >"$TMP/rel/$1/docker-compose.yml"
  [ "$2" = yes ] && printf 'server {}\n' >"$TMP/rel/$1/frontend/nginx.compose.conf"
  tar -czf "$TMP/rel/$1.tar.gz" -C "$TMP/rel" "$1"
}
make_release old no
make_release new yes

D6="$TMP/si6"
: >"$TMP/docker6.log"
if PATH="$STUB:$PATH" STUB_LOG="$TMP/docker6.log" FAKE_TGZ="$TMP/rel/old.tar.gz" \
  SI_DIR="$D6" SI_VERSION=v2026.12.01.2 SI_URL=http://203.0.113.7 SI_PORT=8080 \
  sh "$ROOT/install.sh" </dev/null >"$TMP/out6" 2>&1; then
  bad "an old release is refused"
else
  ok "an old release is refused"
fi
check "the refusal names the missing proxy file" grep -q 'nginx.compose.conf' "$TMP/out6"
check "nothing is built for an old release" sh -c "! grep -q 'compose.*up' '$TMP/docker6.log'"
check "an old release leaves no version marker" test ! -f "$D6/.si-version"

D7="$TMP/si7"
: >"$TMP/docker7.log"
PATH="$STUB:$PATH" STUB_LOG="$TMP/docker7.log" FAKE_TGZ="$TMP/rel/new.tar.gz" \
  SI_DIR="$D7" SI_VERSION=v2026.12.07.3 SI_URL=http://203.0.113.7 SI_PORT=8080 SI_HEALTH_TIMEOUT=1 \
  sh "$ROOT/install.sh" </dev/null >"$TMP/out7" 2>&1 || true
check "a new release passes the check and starts the stack" grep -q 'compose.*up' "$TMP/docker7.log"

if [ "$fails" -ne 0 ]; then
  printf '%s check(s) failed\n' "$fails"
  exit 1
fi
printf 'all checks passed\n'
