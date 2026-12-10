#!/bin/sh
# Simple Invoicing: one-command install of your own copy (Docker).
#
#   curl -fsSL https://raw.githubusercontent.com/nikhilb2/simple-invoicing-free-gst-billing-software/main/install.sh -o install.sh
#   less install.sh      # optional: read it first
#   sh install.sh
#
# It downloads one pinned release from GitHub, writes the settings files with
# fresh random secrets, starts the production stack with Docker Compose and
# creates the first admin. It is the same online web app, on your own server.
#
# Settings you can override with environment variables (all optional):
#   SI_VERSION     release tag to install (default: the tag below)
#   SI_DIR         install directory (default: ./simple-invoicing)
#   SI_URL         address people will open, e.g. http://203.0.113.10 or https://bill.example.com
#   SI_PORT        web port on this machine (default: 80)
#   SI_API_PORT    API port, bound to 127.0.0.1 only; the web port serves /api (default: 8000)
#   SI_DB_PORT     Postgres port, bound to 127.0.0.1 only (default: 5433)
#   SI_ADMIN_EMAIL email of the first admin (default: admin@simple.dev)
#   SI_PROJECT     Docker Compose project name (default: simple_invoicing)
#   SI_ONLY_WRITE_ENV=1  only write the settings files in SI_DIR, then stop (used by tests)

set -eu

SI_DEFAULT_VERSION="v2026.12.07.3"
SI_VERSION="${SI_VERSION:-$SI_DEFAULT_VERSION}"
SI_REPO="nikhilb2/simple-invoicing-free-gst-billing-software"
SI_DIR="${SI_DIR:-./simple-invoicing}"
SI_PORT="${SI_PORT:-}"
SI_API_PORT="${SI_API_PORT:-8000}"
SI_DB_PORT="${SI_DB_PORT:-5433}"
SI_ADMIN_EMAIL="${SI_ADMIN_EMAIL:-admin@simple.dev}"
SI_PROJECT="${SI_PROJECT:-simple_invoicing}"
SI_URL="${SI_URL:-}"
SI_ONLY_WRITE_ENV="${SI_ONLY_WRITE_ENV:-}"
SI_HEALTH_TIMEOUT="${SI_HEALTH_TIMEOUT:-240}"

DOCKER_LINK="https://docs.docker.com/get-docker/"

say() { printf '%s\n' "$*"; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

# ---------------------------------------------------------------- checks

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "$1 is not installed. $2"
}

check_random_source() {
  if [ -r /dev/urandom ] || command -v openssl >/dev/null 2>&1; then
    return 0
  fi
  die "Neither openssl nor /dev/urandom is available, so secure passwords cannot be made. Install openssl and run this again."
}

check_docker() {
  command -v docker >/dev/null 2>&1 \
    || die "Docker is not installed. Install it from $DOCKER_LINK and run this again."
  docker info >/dev/null 2>&1 \
    || die "Docker is installed but not running, or you are not allowed to use it. Start Docker (or use a user in the docker group) and run this again. Install guide: $DOCKER_LINK"
  docker compose version >/dev/null 2>&1 \
    || die "Docker Compose v2 is missing (the old docker-compose command is not enough). Install Docker with the Compose plugin from $DOCKER_LINK and run this again."
}

# ---------------------------------------------------------------- helpers

# rand_alnum N: N random letters and digits.
rand_alnum() {
  if [ -r /dev/urandom ]; then
    LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c "$1"
  else
    openssl rand -hex 64 | cut -c1-"$1"
  fi
}

# get_kv FILE KEY: the value of KEY in FILE, or nothing.
get_kv() {
  [ -f "$1" ] || return 0
  sed -n "s/^$2=//p" "$1" | tail -n 1
}

# set_kv FILE KEY VALUE: replace the KEY=... line, or append it. Values go in
# through the environment so no character in them is treated as special.
set_kv() {
  _file=$1
  _tmp="$_file.tmp.$$"
  SI_K=$2 SI_V=$3 awk '
    BEGIN { k = ENVIRON["SI_K"]; v = ENVIRON["SI_V"]; done = 0 }
    index($0, k "=") == 1 { if (!done) { print k "=" v; done = 1 }; next }
    { print }
    END { if (!done) print k "=" v }
  ' "$_file" >"$_tmp"
  mv "$_tmp" "$_file"
}

detect_ip() {
  _ip=""
  if command -v hostname >/dev/null 2>&1; then
    _ip=$(hostname -I 2>/dev/null | awk '{print $1}') || _ip=""
  fi
  if [ -z "$_ip" ] && command -v ipconfig >/dev/null 2>&1; then
    _ip=$(ipconfig getifaddr en0 2>/dev/null) || _ip=""
  fi
  printf '%s' "${_ip:-localhost}"
}

# ask_url / ask_port: use the environment variable if set, ask when there is
# a terminal, otherwise take the default.
ask_url() {
  [ -n "$SI_URL" ] && return 0
  _def="http://$(detect_ip)"
  _ans=""
  if [ -t 0 ]; then
    printf 'Address people will open [%s]: ' "$_def"
    read -r _ans || _ans=""
  fi
  SI_URL=${_ans:-$_def}
}

ask_port() {
  [ -n "$SI_PORT" ] && return 0
  _ans=""
  if [ -t 0 ]; then
    printf 'Web port on this machine [80]: '
    read -r _ans || _ans=""
  fi
  SI_PORT=${_ans:-80}
}

# ---------------------------------------------------------------- download

download_release() {
  _marker="$SI_DIR/.si-version"
  if [ -f "$_marker" ] && [ "$(cat "$_marker")" = "$SI_VERSION" ] && [ -f "$SI_DIR/docker-compose.yml" ]; then
    say "Release $SI_VERSION is already in $SI_DIR."
    check_release_files
    return 0
  fi
  mkdir -p "$SI_DIR"
  _url="https://github.com/$SI_REPO/archive/refs/tags/$SI_VERSION.tar.gz"
  say "Downloading $SI_VERSION from GitHub ..."
  _tgz="$SI_DIR/.download.$$.tar.gz"
  if ! curl -fsSL "$_url" -o "$_tgz"; then
    rm -f "$_tgz"
    die "Could not download $_url. Check the internet connection and that the release tag exists."
  fi
  # Unpacks over the old files. The settings files and postgres_data are not
  # in the archive, so they stay as they are.
  if ! tar -xzf "$_tgz" --strip-components=1 -C "$SI_DIR"; then
    rm -f "$_tgz"
    die "Could not unpack the download into $SI_DIR."
  fi
  rm -f "$_tgz"
  printf '%s\n' "$SI_VERSION" >"$_marker"
  check_release_files
}

# This script writes same-origin settings (the browser calls /api on the web
# port). Releases before v2026.12.04 have no nginx /api proxy, so sign-in would
# fail with "405 Not Allowed". Stop before building such a release.
check_release_files() {
  [ -f "$SI_DIR/frontend/nginx.compose.conf" ] && return 0
  rm -f "$SI_DIR/.si-version"
  die "Release $SI_VERSION is too old for this installer: it has no frontend/nginx.compose.conf, so sign-in would fail. Use v2026.12.04 or newer, for example: SI_VERSION=$SI_DEFAULT_VERSION sh install.sh"
}

# ---------------------------------------------------------------- settings

# Sets WEB_URL and WEB_PORT from the answers, or from the existing files on a
# re-run. The API is served by the web container's nginx under /api on the same
# address, so there is no separate API address.
resolve_addresses() {
  if [ -f "$SI_DIR/.env" ] && [ -f "$SI_DIR/backend/.env.production" ] \
    && [ -f "$SI_DIR/frontend/.env.production" ] && [ -z "$SI_URL" ] && [ -z "$SI_PORT" ]; then
    WEB_URL=$(get_kv "$SI_DIR/backend/.env.production" PUBLIC_APP_BASE_URL)
    WEB_PORT=$(get_kv "$SI_DIR/.env" FRONTEND_HOST_PORT)
    if [ -n "$WEB_URL" ] && [ -n "$WEB_PORT" ]; then
      return 0
    fi
  fi

  ask_url
  ask_port
  WEB_PORT=$SI_PORT
  case "$WEB_PORT" in
    '' | *[!0-9]*) die "The web port must be a number, not '$WEB_PORT'." ;;
  esac
  case "$SI_API_PORT" in
    '' | *[!0-9]*) die "SI_API_PORT must be a number, not '$SI_API_PORT'." ;;
  esac
  case "$SI_URL" in
    http://* | https://*) ;;
    *) SI_URL="http://$SI_URL" ;;
  esac
  SI_URL=${SI_URL%/}
  _scheme=${SI_URL%%://*}
  _rest=${SI_URL#*://}
  _hostport=${_rest%%/*}
  _host=${_hostport%%:*}
  # No port typed and not the default 80: add the web port so the link works.
  if [ "$_hostport" = "$_host" ] && [ "$_scheme" = "http" ] && [ "$WEB_PORT" != "80" ]; then
    SI_URL="$_scheme://$_host:$WEB_PORT"
  fi
  WEB_URL=$SI_URL
}

write_env_files() {
  _root_env="$SI_DIR/.env"
  _backend_env="$SI_DIR/backend/.env.production"
  _front_env="$SI_DIR/frontend/.env.production"

  if [ ! -f "$SI_DIR/.env.example" ] || [ ! -f "$SI_DIR/backend/.env.example" ] || [ ! -f "$SI_DIR/frontend/.env.example" ]; then
    die "The example settings files are missing in $SI_DIR. Remove that folder and run this again."
  fi

  # Set first, so the files are never readable by others, even briefly.
  umask 077

  if [ ! -f "$_root_env" ]; then
    cp "$SI_DIR/.env.example" "$_root_env"
    _db_user=$(get_kv "$_root_env" POSTGRES_USER)
    _db_name=$(get_kv "$_root_env" POSTGRES_DB)
    _db_pass=$(rand_alnum 32)
    set_kv "$_root_env" POSTGRES_PASSWORD "$_db_pass"
    set_kv "$_root_env" DATABASE_URL "postgresql://$_db_user:$_db_pass@db:5432/$_db_name"
    set_kv "$_root_env" SECRET_KEY "$(rand_alnum 48)"
    set_kv "$_root_env" DEBUG "false"
    set_kv "$_root_env" VITE_API_BASE_URL "/api"
    set_kv "$_root_env" VITE_LOG_LEVEL "info"
    set_kv "$_root_env" COMPOSE_PROJECT_NAME "$SI_PROJECT"
    # Postgres only on this machine. A bind address in front of the port works
    # with every release's docker-compose.yml ("${DB_HOST_PORT}:5432").
    set_kv "$_root_env" DB_HOST_PORT "127.0.0.1:$SI_DB_PORT"
    # docker-compose.yml binds this to 127.0.0.1 itself; people reach the API
    # through the web port.
    set_kv "$_root_env" BACKEND_HOST_PORT "$SI_API_PORT"
    set_kv "$_root_env" FRONTEND_HOST_PORT "$WEB_PORT"
    say "Wrote $_root_env"
  else
    say "Keeping existing $_root_env"
  fi
  chmod 600 "$_root_env"

  if [ ! -f "$_backend_env" ]; then
    cp "$SI_DIR/backend/.env.example" "$_backend_env"
    _db_user=$(get_kv "$_root_env" POSTGRES_USER)
    _db_name=$(get_kv "$_root_env" POSTGRES_DB)
    _db_pass=$(get_kv "$_root_env" POSTGRES_PASSWORD)
    _secret=$(get_kv "$_root_env" SECRET_KEY)
    set_kv "$_backend_env" DATABASE_URL "postgresql://$_db_user:$_db_pass@db:5432/$_db_name"
    set_kv "$_backend_env" SECRET_KEY "$_secret"
    set_kv "$_backend_env" SMTP_ENCRYPTION_KEY "$(rand_alnum 48)"
    set_kv "$_backend_env" BACKUP_ENCRYPTION_KEY "$(rand_alnum 48)"
    set_kv "$_backend_env" DEBUG "false"
    set_kv "$_backend_env" ENVIRONMENT "production"
    set_kv "$_backend_env" DEPLOYMENT_MODE "single_tenant"
    set_kv "$_backend_env" PUBLIC_APP_BASE_URL "$WEB_URL"
    set_kv "$_backend_env" PUBLIC_API_BASE_URL "$WEB_URL"
    set_kv "$_backend_env" CORS_ORIGINS "$WEB_URL"
    # No telemetry, and no calls to other people's servers.
    set_kv "$_backend_env" POSTHOG_PROJECT_API_KEY ""
    set_kv "$_backend_env" MARKETPLACE_DEFAULT_URL ""
    say "Wrote $_backend_env"
  else
    say "Keeping existing $_backend_env"
  fi
  chmod 600 "$_backend_env"

  # Build-time file. /api is the same address the page came from, where nginx
  # forwards it to the backend, so nothing here depends on the server's address.
  if [ ! -f "$_front_env" ]; then
    cp "$SI_DIR/frontend/.env.example" "$_front_env"
    set_kv "$_front_env" VITE_API_BASE_URL "/api"
    set_kv "$_front_env" VITE_LOG_LEVEL "info"
    set_kv "$_front_env" VITE_POSTHOG_PROJECT_TOKEN ""
    say "Wrote $_front_env"
  else
    say "Keeping existing $_front_env"
  fi
  chmod 600 "$_front_env"
}

# Releases up to v2026.12.01.2 wrote the API's own address (http://host:8000)
# into the settings. The API port is now loopback-only, so on an update move
# such a copy to the same-origin /api. Only the exact values the old script
# wrote are touched; anything edited by hand is left alone.
migrate_old_api_address() {
  _be="$SI_DIR/backend/.env.production"
  _fe="$SI_DIR/frontend/.env.production"
  _re="$SI_DIR/.env"
  [ -f "$_be" ] && [ -f "$_fe" ] || return 0
  _old_api=$(get_kv "$_be" PUBLIC_API_BASE_URL)
  _app=$(get_kv "$_be" PUBLIC_APP_BASE_URL)
  [ -n "$_old_api" ] && [ -n "$_app" ] && [ "$_old_api" != "$_app" ] || return 0
  [ "$(get_kv "$_fe" VITE_API_BASE_URL)" = "$_old_api/api" ] || return 0
  # The old script's address was the web address's host on the API port.
  _h=${_app#*://}
  _h=${_h%%/*}
  _h=${_h%%:*}
  [ "$_old_api" = "${_app%%://*}://$_h:$(get_kv "$_re" BACKEND_HOST_PORT)" ] || return 0
  set_kv "$_fe" VITE_API_BASE_URL "/api"
  [ -f "$_re" ] && [ "$(get_kv "$_re" VITE_API_BASE_URL)" = "$_old_api/api" ] && set_kv "$_re" VITE_API_BASE_URL "/api"
  set_kv "$_be" PUBLIC_API_BASE_URL "$_app"
  say "Updated the API address in your settings: the API is now served at $_app/api and port $(get_kv "$_re" BACKEND_HOST_PORT) is no longer open to other computers."
}

# ---------------------------------------------------------------- run

wait_for_backend() {
  _port=$(get_kv .env BACKEND_HOST_PORT)
  _port=${_port:-8000}
  say "Waiting for the backend to be ready (up to ${SI_HEALTH_TIMEOUT}s) ..."
  _waited=0
  while [ "$_waited" -lt "$SI_HEALTH_TIMEOUT" ]; do
    if curl -fsS "http://127.0.0.1:$_port/api/health" >/dev/null 2>&1; then
      return 0
    fi
    sleep 3
    _waited=$((_waited + 3))
  done
  die "The backend did not become ready in ${SI_HEALTH_TIMEOUT}s. See why with: cd $SI_DIR && docker compose logs backend"
}

# Creates the first admin only when there are no users. Sets ADMIN_STATE to
# "exists", "created" (ADMIN_PW holds the password) or "failed" (ADMIN_LOG
# holds the error output).
create_admin() {
  ADMIN_STATE=failed
  ADMIN_PW=""
  ADMIN_LOG=""
  _user=$(get_kv .env POSTGRES_USER)
  _db=$(get_kv .env POSTGRES_DB)
  _count=$(docker compose exec -T db psql -U "$_user" -d "$_db" -tAc 'SELECT count(*) FROM users' 2>/dev/null | tr -d '[:space:]') || _count=""
  case "$_count" in
    '' | *[!0-9]*) ;;  # couldn't count: try to create, and report a failure honestly
    0) ;;
    *) ADMIN_STATE=exists; return 0 ;;
  esac
  _pw=$(rand_alnum 16)
  if ADMIN_LOG=$(docker compose exec -T backend python seed_admin.py --email "$SI_ADMIN_EMAIL" --password "$_pw" 2>&1); then
    ADMIN_STATE=created
    ADMIN_PW=$_pw
  fi
}

main() {
  need_cmd curl "Install curl and run this again."
  need_cmd tar "Install tar and run this again."
  check_random_source

  if [ -z "$SI_ONLY_WRITE_ENV" ]; then
    check_docker
    download_release
  fi

  resolve_addresses
  write_env_files
  migrate_old_api_address

  if [ -n "$SI_ONLY_WRITE_ENV" ]; then
    say "Settings written, stopping here because SI_ONLY_WRITE_ENV is set."
    return 0
  fi

  cd "$SI_DIR"
  _dir=$(pwd)
  say "Building and starting Simple Invoicing. The first build takes a few minutes ..."
  docker compose --profile prod up -d --build \
    || die "Docker Compose could not start the stack. See the messages above, or run: cd $_dir && docker compose logs"
  wait_for_backend

  create_admin

  say ""
  say "Simple Invoicing $SI_VERSION is running."
  say ""
  say "  Open:     $WEB_URL"
  case "$ADMIN_STATE" in
    created)
      say "  Email:    $SI_ADMIN_EMAIL"
      say "  Password: $ADMIN_PW"
      say ""
      say "  This password is shown only once. Change it under Settings after you log in."
      ;;
    exists)
      say "  Users already exist, so no admin was created. Log in with your existing account."
      ;;
    *)
      say "  The first admin could NOT be created. The error was:"
      printf '%s\n' "$ADMIN_LOG" | tail -n 15 | sed 's/^/    /'
      say ""
      say "  Create it yourself (pick your own email and password):"
      say "    cd $_dir && docker compose exec backend python seed_admin.py --email you@example.com --password '<a strong password>'"
      ;;
  esac
  say ""
  say "  Files and data are in: $_dir"
  say "  Stop:     cd $_dir && docker compose --profile prod stop"
  say "  Start:    cd $_dir && docker compose --profile prod start"
  say "  Update:   SI_VERSION=<new tag> sh install.sh   (settings and data are kept)"
  say "  Back up:  cd $_dir && docker compose exec -T db pg_dump -U $(get_kv .env POSTGRES_USER) $(get_kv .env POSTGRES_DB) > backup.sql"
  say "            Keep backend/.env.production too: it holds the keys your backups need."
  say ""
  say "  This address is plain http. For https, put a reverse proxy such as Caddy or nginx in front."
}

main "$@"
