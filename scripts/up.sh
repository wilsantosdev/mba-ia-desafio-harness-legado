#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
# shellcheck source=scripts/_container.sh
source "$ROOT_DIR/scripts/_container.sh"

STATE_DIR="$ROOT_DIR/.balcao"
PID_DIR="$STATE_DIR/pids"
LOG_DIR="$STATE_DIR/logs"
RUNTIME_ENV="$STATE_DIR/runtime.env"

mkdir -p "$STATE_DIR" "$PID_DIR" "$LOG_DIR"

RUNTIME="$(detect_runtime)"
if [ "$RUNTIME" = "none" ]; then
  echo "Erro: nenhum runtime de container ativo (Docker ou Apple Container)." >&2
  exit 1
fi

# Configura o hook do Git automaticamente (sem passo extra em clones novos)
if [ -d "$ROOT_DIR/.githooks" ] && git -C "$ROOT_DIR" rev-parse --git-dir >/dev/null 2>&1; then
  chmod +x "$ROOT_DIR"/.githooks/* 2>/dev/null || true
  git -C "$ROOT_DIR" config core.hooksPath .githooks
fi

SLUG="$(compute_slug "$ROOT_DIR")"
PG_DB="$(compute_db_name "$ROOT_DIR")"
UPLOAD_DIR="$STATE_DIR/uploads"
mkdir -p "$UPLOAD_DIR"

# Reutiliza portas/config se esta cópia já foi inicializada
if [ -f "$RUNTIME_ENV" ]; then
  # shellcheck disable=SC1090
  source "$RUNTIME_ENV"
else
  read -r PG_PORT API_PORT WEB_PORT <<<"$(allocate_free_ports 3)"
  DB_HOST="127.0.0.1"
fi

# Instala dependências respeitando lockfiles (nunca altera package-lock.json)
install_deps_if_needed() {
  local dir="$1"
  if [ -f "$dir/package.json" ] && [ ! -d "$dir/node_modules" ]; then
    echo "Instalando dependências em ${dir#"$ROOT_DIR"/}..."
    (cd "$dir" && npm ci --no-audit --no-fund)
  fi
}

if [ -f "$ROOT_DIR/package.json" ] && [ ! -d "$ROOT_DIR/node_modules" ]; then
  echo "Instalando dependências do harness na raiz..."
  (cd "$ROOT_DIR" && npm ci --no-audit --no-fund)
fi
install_deps_if_needed "$ROOT_DIR/api"
install_deps_if_needed "$ROOT_DIR/web"

# Sobe ou reutiliza o container Postgres isolado desta cópia
if [ "$RUNTIME" = "docker" ]; then
  DB_HOST="127.0.0.1"
  (
    cd "$ROOT_DIR"
    PG_PORT="$PG_PORT" PG_DB="$PG_DB" docker compose -p "$SLUG" up -d
  ) >/dev/null

  for _ in $(seq 1 60); do
    if (cd "$ROOT_DIR" && PG_PORT="$PG_PORT" PG_DB="$PG_DB" docker compose -p "$SLUG" exec -T db pg_isready -U balcao -d "$PG_DB" >/dev/null 2>&1); then
      break
    fi
    sleep 0.5
  done
  if ! (cd "$ROOT_DIR" && PG_PORT="$PG_PORT" PG_DB="$PG_DB" docker compose -p "$SLUG" exec -T db pg_isready -U balcao -d "$PG_DB" >/dev/null 2>&1); then
    echo "Erro: Postgres não ficou pronto no container Docker ($SLUG)." >&2
    exit 1
  fi
else
  DB_CONTAINER="${SLUG}-db"
  DB_STATE="$(container ls -a 2>/dev/null | awk -v name="$DB_CONTAINER" '$1 == name {print $5}' || true)"
  if [ "$DB_STATE" = "running" ]; then
    :
  else
    if [ -n "$DB_STATE" ]; then
      container start "$DB_CONTAINER" >/dev/null
    else
      container run -d \
        --name "$DB_CONTAINER" \
        -p "127.0.0.1:${PG_PORT}:5432" \
        -e POSTGRES_USER=balcao \
        -e POSTGRES_PASSWORD=balcao \
        -e "POSTGRES_DB=${PG_DB}" \
        postgres:16 >/dev/null
    fi
  fi

  for _ in $(seq 1 60); do
    if container exec "$DB_CONTAINER" pg_isready -U balcao -d "$PG_DB" >/dev/null 2>&1; then
      break
    fi
    sleep 0.5
  done
  if ! container exec "$DB_CONTAINER" pg_isready -U balcao -d "$PG_DB" >/dev/null 2>&1; then
    echo "Erro: Postgres não ficou pronto no Apple Container ($DB_CONTAINER)." >&2
    exit 1
  fi
  DB_HOST="127.0.0.1"
fi

wait_for_tcp "$DB_HOST" "$PG_PORT" 30

DATABASE_URL="postgresql://balcao:balcao@${DB_HOST}:${PG_PORT}/${PG_DB}"
DATABASE_URL_TEST="postgresql://balcao:balcao@${DB_HOST}:${PG_PORT}/${PG_DB}_test"
API_URL="http://localhost:${API_PORT}"
WEB_URL="http://localhost:${WEB_PORT}"

cat >"$RUNTIME_ENV" <<EOF
SLUG=${SLUG}
RUNTIME=${RUNTIME}
PG_PORT=${PG_PORT}
PG_DB=${PG_DB}
DB_HOST=${DB_HOST}
API_PORT=${API_PORT}
WEB_PORT=${WEB_PORT}
UPLOAD_DIR=${UPLOAD_DIR}
DATABASE_URL=${DATABASE_URL}
API_URL=${API_URL}
WEB_URL=${WEB_URL}
EOF

cat >"$ROOT_DIR/api/.env" <<EOF
DATABASE_URL=${DATABASE_URL}
DATABASE_URL_TEST=${DATABASE_URL_TEST}
JWT_SECRET=dev-secret-${SLUG}
AI_MODE=fake
OPENAI_API_KEY=
UPLOAD_DIR=${UPLOAD_DIR}
PORT=${API_PORT}
CORS_ORIGIN=${WEB_URL}
TRIAGE_INTERVAL_MS=2000
EOF

cat >"$ROOT_DIR/web/.env" <<EOF
VITE_API_URL=${API_URL}
VITE_PORT=${WEB_PORT}
EOF

# Gera cliente Prisma (se necessário), aplica migrations e roda seed idempotente
(
  cd "$ROOT_DIR/api"
  if [ ! -d "node_modules/.prisma/client" ]; then
    npx prisma generate >/dev/null
  fi
  npx prisma migrate deploy >/dev/null
  npm run seed >/dev/null
)

is_pid_running() {
  local pid_file="$1"
  if [ -f "$pid_file" ]; then
    local pid
    pid="$(cat "$pid_file" 2>/dev/null || true)"
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      return 0
    fi
  fi
  return 1
}

# Sobe API (se ainda não estiver rodando nesta cópia)
if ! is_pid_running "$PID_DIR/api.pid"; then
  (
    cd "$ROOT_DIR/api"
    nohup ./node_modules/.bin/tsx --env-file=.env src/main.ts </dev/null >>"$LOG_DIR/api.log" 2>&1 &
    echo $! >"$PID_DIR/api.pid"
  )
fi

# Sobe Worker de triagem em processo separado (se ainda não estiver rodando nesta cópia)
if ! is_pid_running "$PID_DIR/worker.pid"; then
  (
    cd "$ROOT_DIR/api"
    nohup ./node_modules/.bin/tsx --env-file=.env src/jobs/triage-worker.ts </dev/null >>"$LOG_DIR/worker.log" 2>&1 &
    echo $! >"$PID_DIR/worker.pid"
  )
fi

# Sobe Front React + Vite (se ainda não estiver rodando nesta cópia)
if ! is_pid_running "$PID_DIR/web.pid"; then
  (
    cd "$ROOT_DIR/web"
    nohup ./node_modules/.bin/vite --port "$WEB_PORT" --strictPort --host localhost </dev/null >>"$LOG_DIR/web.log" 2>&1 &
    echo $! >"$PID_DIR/web.pid"
  )
fi

if ! wait_for_http "${API_URL}/api/health" 60; then
  echo "Erro: API não respondeu em ${API_URL}/api/health" >&2
  tail -n 40 "$LOG_DIR/api.log" >&2 || true
  exit 1
fi

if ! wait_for_http "${WEB_URL}" 60; then
  echo "Erro: Front não respondeu em ${WEB_URL}" >&2
  tail -n 40 "$LOG_DIR/web.log" >&2 || true
  exit 1
fi

if ! is_pid_running "$PID_DIR/worker.pid"; then
  echo "Erro: Worker de triagem encerrou inesperadamente." >&2
  tail -n 40 "$LOG_DIR/worker.log" >&2 || true
  exit 1
fi

echo "Balcão no ar (${SLUG}):"
echo "  API:    ${API_URL}"
echo "  Front:  ${WEB_URL}"
echo "  Banco:  ${DATABASE_URL}"
echo "  Anexos: ${UPLOAD_DIR}"
echo "  IA:     fake"
