# AGENTS.md — Balcão

Índice operacional para agentes. Leia aqui primeiro; detalhes estão em `docs/`.

## Comandos essenciais
- Subir esta cópia (instala deps com `npm ci`, ativa `.githooks/pre-commit`, sobe Postgres isolado, migra, roda seed idempotente, sobe API, worker e front): `./scripts/up.sh`
- Derrubar apenas esta cópia (sem afetar outras worktrees): `./scripts/down.sh`
- Rodar todos os gates (`G1`–`G12`, sem parar na 1ª falha): `./scripts/gates.sh`
- Testar os gates contra violações do kit oficial: `bash kit-gates/verificar.sh . "./scripts/gates.sh"`
- Testar os exemplos das regras próprias (`G11` e `G12`): `./scripts/test-custom-gates.sh`
- Testes unitários da API (sem banco): `npm --prefix api test`
- Testes caixa-preta (substitua `<API_URL>` pelo endereço `API` impresso por `./scripts/up.sh`): `npm --prefix blackbox ci && API_URL=<API_URL> npm --prefix blackbox test`

## Contas da seed (`AI_MODE=fake` por padrão)
- `admin`: `admin@balcao.dev` / `Admin@123`
- `atendente`: `agente@balcao.dev` / `Agente@123`
- `cliente`: `cliente@balcao.dev` / `Cliente@123`

## Regras de camada e invariantes (`G1`–`G12`)
- **Tipos, lint e testes (`G1`–`G3`):** zero erro TS em `api/` e `web/`; zero erro/warning ESLint (sem `any`, sem variável/import sem uso); `api/src/**/*.test.ts` passando.
- **Isolamento de camadas (`G4`, `G6`, `G7`, `G8`, `G11`):**
  - `api/src/http/` nunca importa `@prisma/client` nem `api/src/repositories/` (`G4`).
  - `api/src/services/` nunca importa `express`, `multer` nem `api/src/http/`, inclusive `import type` (`G6`).
  - `openai` só em `api/src/integrations/` (`G7`).
  - `web/` nunca importa arquivos de `api/`, inclusive `import type` (`G8`).
  - `@prisma/client` só em `api/src/repositories/` (`G11`).
- **Configuração e isolamento multi-worktree (`G5`, `G12`):**
  - `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` (`G5`).
  - Proibido `localhost`, `127.0.0.1` ou `/tmp/balcao` fora de `config/` e testes (`G12`).
- **Higiene (`G9`, `G10`):** zero import circular; zero arquivo, export (incl. tipo) ou dependência sem uso.
- **Proibido suprimir:** nunca use `eslint-disable`, `@ts-ignore`, `@ts-expect-error` ou `@ts-nocheck` em `api/src/` ou `web/src/`.
- **Não mover pastas fixas:** `api/src/config`, `api/src/domain`, `api/src/http`, `api/src/services`, `api/src/repositories`, `api/src/integrations`, `api/src/main.ts`, `api/src/jobs/triage-worker.ts`, `web/src`, `web/src/main.tsx`.

## Onde está o detalhe
- Arquitetura, ferramentas dos gates e regras `G11`/`G12`: `docs/arquitetura-e-gates.md`
- Registro de incidentes e evoluções do harness: `docs/incidentes.md`
- Guia completo para humanos: `README.md`
- Configuração dos gates e hook: `eslint.config.mjs`, `.dependency-cruiser.cjs`, `knip.api.json`, `knip.web.json`, `scripts/gates.mjs`, `.githooks/pre-commit`
