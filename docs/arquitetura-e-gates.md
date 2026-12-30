# Arquitetura, Isolamento e Gates — Balcão

Este documento concentra o detalhamento técnico referenciado a partir do [AGENTS.md](../AGENTS.md).

## 1. Isolamento Multi-Worktree

Cada cópia (clone ou `git worktree`) deriva um identificador determinístico a partir do seu caminho absoluto (`balcao-<dir>-<sha1_8>`) e isola quatro recursos:

1. **Banco de dados:** container PostgreSQL 16 exclusivo (`docker compose -p "<slug>"` com fallback automático para Apple Container CLI no macOS), porta TCP livre dinâmica e database próprio (`balcao_<sha1_8>`).
2. **Portas HTTP:** `API_PORT` e `WEB_PORT` alocadas dinamicamente via `net.createServer().listen(0)` na primeira subida e persistidas em `.balcao/runtime.env`. O CORS da API recebe `CORS_ORIGIN=http://localhost:<WEB_PORT>` e o front recebe `VITE_API_URL=http://localhost:<API_PORT>`.
3. **Anexos:** gravados em `<copia>/.balcao/uploads` (gitignored), informados pela subida e configurados via `UPLOAD_DIR`.
4. **Processos separados:** API (`api/src/main.ts`), worker de triagem (`api/src/jobs/triage-worker.ts`) e front (`vite`) sobem em sessões POSIX destacadas (`spawn({ detached: true })`) com PIDs em `.balcao/pids/` e logs em `.balcao/logs/`. O `./scripts/down.sh` encerra apenas os PIDs e o container Postgres daquela cópia.

## 2. Arquitetura de Camadas

- `api/src/main.ts`: composition root que instancia repositórios e serviços e injeta no `createApp(deps)`.
- `api/src/config/env.ts`: único leitor de `process.env` na API; expõe `getDatabaseUrl()` sob demanda para que testes unitários rodem sem `.env`.
- `api/src/domain/`: tipos de domínio (`ticket.ts`, incluindo `formatTicketRef`), erros de domínio (`errors.ts` com `DomainError`) e interface `UploadedFile`.
- `api/src/http/`: rotas Express, middlewares e tradução `DomainError` → status HTTP. Não importa `@prisma/client` nem `api/src/repositories/`.
- `api/src/services/`: regras de negócio puras (`AuthService`, `TicketService`, `AttachmentService`, `StatsService`, `HealthService`, `notification-service`). Não importa `express`, `multer` nem `api/src/http/`.
- `api/src/repositories/`: única camada autorizada a importar `@prisma/client`.
- `api/src/integrations/ai-client.ts`: única camada autorizada a importar `openai`; usa modo `fake` por padrão.
- `api/src/jobs/triage-worker.ts`: processo separado que consome `ticketRepository` e `ai-client`.
- `web/src/config/env.ts`: único leitor de `import.meta.env` no front.
- `web/src/types/ticket.ts`: tipos locais do front, desacoplados de `api/`.

## 3. Catálogo dos Gates (`G1`–`G12`)

O orquestrador `scripts/gates.mjs` (chamado por `./scripts/gates.sh`) executa todas as verificações sem abortar na primeira falha e emite uma linha por violação no formato `<ID> <arquivo>` (e `G10 <arquivo> (<dependencia>)` para dependências não usadas).

| ID | Invariante | Ferramenta / Configuração |
| :--- | :--- | :--- |
| `G1` | Zero erro de tipo em `api/` e `web/` | `tsc --noEmit` (`api/tsconfig.json`, `web/tsconfig.json`) |
| `G2` | Lint sem erro nem warning em `api/` e `web/` (variável/import sem uso, `any` explícito, React hooks) | ESLint 9 (`eslint.config.mjs`, `--max-warnings=0`) |
| `G3` | Testes unitários da API (`api/src/**/*.test.ts`) passam sem banco | Vitest (`vitest run --reporter=json --outputFile=<tmp>`) |
| `G4` | Nada em `api/src/http/` importa `@prisma/client` nem `api/src/repositories/` | `dependency-cruiser` (`.dependency-cruiser.cjs`, `tsPreCompilationDeps: true`) |
| `G5` | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | ESLint 9 (`no-restricted-syntax` com prefixo `[G5]` em `eslint.config.mjs`) |
| `G6` | Nada em `api/src/services/` importa `express`, `multer` ou `api/src/http/` (inclusive `import type`) | `dependency-cruiser` (`.dependency-cruiser.cjs`, `tsPreCompilationDeps: true`) |
| `G7` | Pacote `openai` só importado em `api/src/integrations/` | `dependency-cruiser` (`.dependency-cruiser.cjs`, `tsPreCompilationDeps: true`) |
| `G8` | Nada em `web/` importa arquivos de `api/` (inclusive `import type`) | `dependency-cruiser` (`.dependency-cruiser.cjs`, `tsPreCompilationDeps: true`) |
| `G9` | Zero import circular em `api/src/` e `web/src/` | `dependency-cruiser` (`circular: true` em `.dependency-cruiser.cjs`) |
| `G10` | Zero arquivo sem uso, export sem uso (incl. tipo) ou dependência sem uso em `api/` e `web/` | Knip (`knip.api.json` e `knip.web.json`) |
| `G11` | *(Própria)* `@prisma/client` só pode ser importado em `api/src/repositories/` (incl. `import type`) | `dependency-cruiser` (`.dependency-cruiser.cjs`) |
| `G12` | *(Própria)* Proibido hardcode de `localhost`, `127.0.0.1` ou `/tmp/balcao` fora de `config/` e testes | AST scanner TypeScript (`scripts/check-g12.mjs`) |

### Motivação das Regras Próprias
- **G11:** No legado, `api/src/jobs/triage-worker.ts` instanciava `new PrismaClient()` diretamente fora de `api/src/repositories/`, contornando a camada de acesso a dados. Como a `G4` cobre apenas `api/src/http/`, a `G11` fecha a brecha nas demais camadas (`jobs/`, `services/`, `domain/`, `integrations/`, `utils/`, `config/`, `main.ts`).
- **G12:** A causa raiz da quebra entre duas worktrees no legado eram literais fixos espalhados (`http://localhost:5173` no CORS de `app.ts`, `/tmp/balcao/uploads` em `attachment-service.ts` e `http://localhost:4000` em 3 arquivos do front). Mesmo com `G5`, um agente poderia voltar a escrever um endereço fixo literal; a `G12` barra isso mecanicamente via AST.

## 4. Hook `pre-commit`

O arquivo `.githooks/pre-commit` é ativado automaticamente pelo `./scripts/up.sh` via `git config core.hooksPath .githooks` e bloqueia qualquer commit com erro de tipo (`tsc --noEmit` em `api/` e `web/`) ou de lint (`eslint --max-warnings=0` em `api/src` e `web/src`).
