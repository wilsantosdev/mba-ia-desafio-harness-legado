# Registro de Incidentes do Harness — Balcão

Cada entrada abaixo documenta um erro real ocorrido durante a construção e validação do harness com agentes neste repositório, a mudança estrutural aplicada no harness para impedir a repetição e o commit correspondente.

---

## Incidente 1 — Processos em background encerrados ao sair do shell do agente e restart indevido do Vite na 2ª subida

- **O que aconteceu:** Na primeira versão de `scripts/up.sh` (commit `caf4c71`), API, worker e Vite eram iniciados com `nohup ... &`. O comando `./scripts/up.sh` passava no health check interno, mas assim que a sessão de shell do agente encerrava, o gerenciador de processos finalizava o grupo de processos filho, derrubando os três serviços e causando `ECONNREFUSED` em todos os 51 testes da suíte `blackbox/`. Além disso, rodar `./scripts/up.sh` uma segunda vez sobrescrevia `web/.env` incondicionalmente, disparando restart desnecessário do Vite.
- **Mudança no harness:** Adicionada função `spawn_detached` em `scripts/_container.sh` usando `child_process.spawn(..., { detached: true })` + `child.unref()` (criando sessão POSIX isolada em macOS e Linux), `stop_pid_file` encerrando o grupo de processos dedicado (`kill -- -<pid>`) e `write_if_changed` em `scripts/up.sh` para só regravar `.env` quando o conteúdo muda.
- **Commit:** `08bf84a`

---

## Incidente 2 — Vitest 5 sujando `git status` com `api/.vitest/json/output.json` e quebrando a identificação de arquivo em `G3`

- **O que aconteceu:** Ao rodar `bash kit-gates/verificar.sh . "./scripts/gates.sh"` pela primeira vez após a refatoração, 18 de 19 violações foram barradas, mas `G03-teste-falhando` retornou `sem o arquivo` (`G3 api/vitest.config.mts`) e todas as 19 rodadas emitiram `AVISO: o repositorio nao voltou limpo: M api/.vitest/json/output.json`. No Vitest 5, `--reporter=json` sem `--outputFile` grava o JSON em `api/.vitest/json/output.json` em vez de imprimi-lo no `stdout` — o arquivo acabou versionado por engano no `git add` do agente e o parser em `scripts/gates.mjs` não encontrou JSON no `stdout`.
- **Mudança no harness:** Alterado `scripts/gates.mjs` para executar `vitest run --reporter=json --outputFile=<os.tmpdir()/balcao-vitest-...json>`, ler o relatório desse arquivo temporário fora do repositório, removê-lo no bloco `finally`, extrair o caminho exato de cada `.test.ts` que falhou e adicionar `.vitest` ao `.gitignore`. Na rodada seguinte, `kit-gates/verificar.sh` passou com **19/19 `barrada`** e `git status` limpo.
- **Commit:** `6aec88a`

---

## Incidente 3 — Lacuna na regra `G5` para `globalThis.process.env` e `import { env } from 'node:process'`

- **O que aconteceu:** Durante uma bateria adversarial contra os gates buscando formas alternativas de burlar `G5` e `G6` (simulando violações do kit oculto do avaliador), verificou-se que `globalThis.process.env.AI_MODE` e `import { env } from 'node:process'` não eram interceptados pelos seletores iniciais de `no-restricted-syntax` em `eslint.config.mjs` (que verificavam apenas `process.env` direto). Também identificou-se que `import type` de `express-serve-static-core` não estava explicitamente coberto na expressão regular da `G6`.
- **Mudança no harness:** Endurecido `eslint.config.mjs` com seletores AST adicionais para `MemberExpression[object.property.name="process"]` (ponto e colchete) e `ImportDeclaration[source.value=/^(node:)?process$/] ImportSpecifier[imported.name="env"]`, e ampliada a regra `G6` em `.dependency-cruiser.cjs` para incluir `express-serve-static-core`. Revalidado com a bateria adversarial passando em 100% dos casos.
- **Commit:** `6691bfc`

---

## Incidente 4 — Race condition no readiness check do Postgres 16 com `pg_isready` durante o `initdb`

- **O que aconteceu:** Ao subir um ambiente limpo após `./scripts/down.sh`, `./scripts/up.sh` falhou intermitentemente com `Postgres não ficou pronto`. Nos logs do container, `pg_isready` sem `-h 127.0.0.1` conectou ao socket Unix do servidor temporário criado pelo `docker-entrypoint.sh` durante o `initdb` (retornando sucesso), mas 200ms depois o entrypoint derrubou o servidor temporário para iniciar o Postgres definitivo na interface TCP — fazendo a verificação seguinte falhar com `FATAL: the database system is shutting down`.
- **Mudança no harness:** Substituído `pg_isready` em `scripts/up.sh` (tanto no caminho Docker Compose quanto no fallback Apple Container) por `psql -h 127.0.0.1 -U balcao -d "$PG_DB" -c "SELECT 1"`, que só tem sucesso quando o servidor TCP definitivo já está aceitando conexões e o banco da cópia já existe.
- **Commit:** `0f58fd7`
