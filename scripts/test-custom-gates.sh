#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
cd "$ROOT_DIR"

if [ -n "$(git status --porcelain)" ]; then
  echo "Erro: git status precisa estar limpo para testar as regras próprias." >&2
  exit 2
fi

CREATED=""
cleanup() {
  if [ -n "$CREATED" ] && [ -e "$CREATED" ]; then
    rm -f "$CREATED"
  fi
}
trap cleanup EXIT

run_case() {
  local rule="$1"
  local src="$2"
  local dest="$3"

  CREATED="$dest"
  cp "$src" "$dest"
  set +e
  local out
  out="$(./scripts/gates.sh 2>&1)"
  local rc=$?
  set -e
  rm -f "$dest"
  CREATED=""

  if [ "$rc" -eq 0 ]; then
    echo "FALHA: $rule NÃO foi barrada em $dest" >&2
    exit 1
  fi
  if echo "$out" | grep -qE "^${rule} ${dest}$"; then
    echo "OK: $rule barrada ($dest)"
  else
    echo "FALHA: $rule falhou, mas saída não continha '${rule} ${dest}':" >&2
    echo "$out" >&2
    exit 1
  fi
}

run_case "G11" \
  "harness-examples/G11-prisma-fora-de-repositorio/api/src/jobs/relatorio-direto.ts.modelo" \
  "api/src/jobs/relatorio-direto.ts"

run_case "G12" \
  "harness-examples/G12-endereco-fixo-no-codigo/web/src/url-fixa.ts.modelo" \
  "web/src/url-fixa.ts"

echo "Todas as regras próprias (G11 e G12) foram barradas corretamente."
