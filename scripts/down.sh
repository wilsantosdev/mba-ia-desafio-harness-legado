#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
# shellcheck source=scripts/_container.sh
source "$ROOT_DIR/scripts/_container.sh"

STATE_DIR="$ROOT_DIR/.balcao"
PID_DIR="$STATE_DIR/pids"
RUNTIME_ENV="$STATE_DIR/runtime.env"

SLUG="$(compute_slug "$ROOT_DIR")"
RUNTIME="$(detect_runtime)"
PG_PORT="5432"
PG_DB="$(compute_db_name "$ROOT_DIR")"

if [ -f "$RUNTIME_ENV" ]; then
  # shellcheck disable=SC1090
  source "$RUNTIME_ENV"
fi

stop_pid_file "$PID_DIR/web.pid"
stop_pid_file "$PID_DIR/worker.pid"
stop_pid_file "$PID_DIR/api.pid"

if [ "$RUNTIME" = "docker" ]; then
  (
    cd "$ROOT_DIR"
    PG_PORT="$PG_PORT" PG_DB="$PG_DB" docker compose -p "$SLUG" down -v --remove-orphans
  ) >/dev/null 2>&1 || true
elif [ "$RUNTIME" = "apple-container" ]; then
  DB_CONTAINER="${SLUG}-db"
  if container ls -a 2>/dev/null | awk '{print $1}' | grep -qx "$DB_CONTAINER"; then
    container stop "$DB_CONTAINER" >/dev/null 2>&1 || true
    container rm "$DB_CONTAINER" >/dev/null 2>&1 || true
  fi
fi

rm -f "$RUNTIME_ENV"
echo "Balcão derrubado (${SLUG})."
