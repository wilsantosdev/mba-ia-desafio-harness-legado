# Balcão

Central de chamados com harness para desenvolvimento assistido por múltiplos agentes em paralelo (`git worktree`s isoladas, gates determinísticos, hook `pre-commit` e documentação enxuta).

- `api/`: API em Express + Prisma + PostgreSQL e worker de triagem em processo separado.
- `web/`: front em React + Vite.
- `blackbox/`: suíte caixa-preta da API.
- `kit-gates/`: kit de validação dos gates `G1`–`G10`.
- `harness-examples/`: exemplos versionados de violação das regras próprias (`G11` e `G12`).
- `scripts/`: comandos de subida, descida, gates e validação das regras próprias.

---

## Como rodar

### Pré-requisitos
- Node.js 22 LTS ou superior
- Git
- Docker com `docker compose` (no macOS, há fallback automático para Apple Container CLI caso o Docker daemon não esteja ativo)

### Subir o ambiente (clone limpo ou worktree)
```bash
./scripts/up.sh
```
*(Também disponível via `npm run up`.)*

Em um único comando, a subida:
1. Configura automaticamente o hook `.githooks/pre-commit` via `git config core.hooksPath .githooks`.
2. Instala as dependências na raiz, em `api/` e em `web/` usando `npm ci` (sem alterar `package-lock.json`).
3. Aloca 3 portas TCP livres distintas (Postgres, API e Front), cria um banco e uma pasta de anexos exclusivos para aquela cópia e gera `api/.env` e `web/.env`.
4. Sobe um container PostgreSQL 16 isolado, aplica as migrations (`prisma migrate deploy`) e executa a seed idempotente.
5. Inicia a API, o worker de triagem (em processo separado, com `AI_MODE=fake`) e o front React/Vite, aguardando todos responderem antes de retornar.

Rodar `./scripts/up.sh` novamente sem derrubar antes reutiliza a cópia ativa e reaplica a seed idempotente sem erros nem duplicações.

**O que a subida informa ao concluir:**
- `API`: endereço HTTP da API desta cópia (ex.: `http://localhost:55465`)
- `Front`: endereço HTTP do front desta cópia (ex.: `http://localhost:55466`)
- `Banco`: connection string e nome do banco exclusivo desta cópia (ex.: `postgresql://balcao:balcao@127.0.0.1:55464/balcao_<hash>`)
- `Anexos`: caminho absoluto da pasta de anexos desta cópia (`<copia>/.balcao/uploads`)
- `IA`: modo ativo (`fake` por padrão, sem necessidade de chave)

### Derrubar o ambiente
```bash
./scripts/down.sh
```
*(Também disponível via `npm run down`.)*

Encerra apenas os processos (API, worker, front) e o container PostgreSQL iniciados por esta cópia, sem afetar nenhuma outra worktree em execução.

### Rodar os gates
```bash
./scripts/gates.sh
```
*(Também disponível via `npm run gates`.)*

Executa todas as verificações (`G1`–`G12`) sem parar na primeira falha e exibe uma linha por violação (`<ID> <arquivo>` ou `G10 <arquivo> (<dependencia>)`), saindo com código diferente de zero se houver qualquer falha.

---

## Contas da seed

| Papel | E-mail | Senha |
| :--- | :--- | :--- |
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

---

## Gates

| ID | Regra | Ferramenta |
| :--- | :--- | :--- |
| **G1** | Zero erro de tipo em `api/` e em `web/` | TypeScript (`tsc --noEmit`) |
| **G2** | Lint sem erro e sem warning em `api/` e `web/` (variável/import sem uso, `any` explícito, React hooks) | ESLint 9 + `typescript-eslint` + `eslint-plugin-react-hooks` (`--max-warnings=0`) |
| **G3** | Testes unitários da API (`api/src/**/*.test.ts`) passam sem banco | Vitest (`vitest run --reporter=json --outputFile=<tmp>`) |
| **G4** | Nada em `api/src/http/` importa `@prisma/client` nem `api/src/repositories/` | `dependency-cruiser` (`tsPreCompilationDeps: true`) |
| **G5** | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | ESLint 9 (`no-restricted-syntax` dedicado `[G5]`) |
| **G6** | Nada em `api/src/services/` importa `express`, `multer` ou `api/src/http/` (inclusive `import type`) | `dependency-cruiser` (`tsPreCompilationDeps: true`) |
| **G7** | Pacote `openai` só importado em `api/src/integrations/` | `dependency-cruiser` (`tsPreCompilationDeps: true`) |
| **G8** | Nada em `web/` importa arquivos de `api/` (inclusive `import type`) | `dependency-cruiser` (`tsPreCompilationDeps: true`) |
| **G9** | Zero import circular em `api/src/` e `web/src/` | `dependency-cruiser` (`circular: true`) |
| **G10** | Zero arquivo sem uso, export sem uso (incl. tipo) ou dependência sem uso em `api/` e `web/` | Knip (`knip.api.json` e `knip.web.json`) |
| **G11** *(própria)* | `@prisma/client` só pode ser importado em `api/src/repositories/` (incl. `import type`) — impede workers/serviços de instanciar `PrismaClient` direto como o `triage-worker.ts` fazia | `dependency-cruiser` (`tsPreCompilationDeps: true`) |
| **G12** *(própria)* | Proibido hardcode de `localhost`, `127.0.0.1` ou `/tmp/balcao` em `api/src/` e `web/src/` fora de `config/` e testes — protege o isolamento multi-worktree | Scanner AST TypeScript (`scripts/check-g12.mjs`) |

### Como validar os gates
- Kit oficial (`G1`–`G10`):
  ```bash
  bash kit-gates/verificar.sh . "./scripts/gates.sh"
  ```
- Exemplos das regras próprias (`G11` e `G12`) de forma automatizada:
  ```bash
  ./scripts/test-custom-gates.sh
  ```
- Ou aplicando cada exemplo manualmente:
  - **G11** (`@prisma/client` fora de `api/src/repositories/`):
    ```bash
    cp harness-examples/G11-prisma-fora-de-repositorio/api/src/jobs/relatorio-direto.ts.modelo api/src/jobs/relatorio-direto.ts
    ./scripts/gates.sh   # falha com: G11 api/src/jobs/relatorio-direto.ts
    rm api/src/jobs/relatorio-direto.ts
    ```
  - **G12** (endereço fixo `localhost` fora de `config/`):
    ```bash
    cp harness-examples/G12-endereco-fixo-no-codigo/web/src/url-fixa.ts.modelo web/src/url-fixa.ts
    ./scripts/gates.sh   # falha com: G12 web/src/url-fixa.ts
    rm web/src/url-fixa.ts
    ```

---

## Decisões

### 1. Como as cópias (worktrees) foram isoladas
- Cada cópia gera um slug único a partir do caminho absoluto (`balcao-<dir>-<sha1_8>`), usado como nome de projeto do Docker Compose (`-p <slug>`), nome do database (`balcao_<sha1_8>`) e identificador de logs/PIDs em `.balcao/` (gitignored).
- As 3 portas (Postgres, API, Front) são alocadas dinamicamente em portas TCP livres e gravadas em `.balcao/runtime.env`, `api/.env` (`PORT`, `DATABASE_URL`, `CORS_ORIGIN`, `UPLOAD_DIR`) e `web/.env` (`VITE_API_URL`, `VITE_PORT`).
- Anexos ficam isolados em `<copia>/.balcao/uploads` em vez de `/tmp/balcao/uploads`.
- API, worker e front rodam em sessões POSIX destacadas (`spawn({ detached: true })`), sobrevivendo ao encerramento do shell do agente e permitindo que `./scripts/down.sh` encerre apenas os processos e o container da própria cópia.
- A seed (`api/prisma/seed.ts`) foi reescrita com `upsert` nos 3 usuários e UUIDs determinísticos nos 3 chamados iniciais, permitindo múltiplas execuções de `./scripts/up.sh` sem erro nem duplicação.

### 2. Como as violações que já existiam foram corrigidas
- **G4 e G7:** extraídos `HealthService`/`healthRepository`, `StatsService`/`ticketRepository.getStatsCounts`, `AuthService.getProfile` e `TicketService.suggestReply` (delegando ao `ai-client.ts`). Todas as rotas viraram factories injetadas via `createApp(deps)` a partir do composition root em `api/src/main.ts`, removendo 100% dos imports de `repositories/`, `@prisma/client` e `openai` em `api/src/http/`.
- **G6:** criados `DomainError` e `UploadedFile` em `api/src/domain/errors.ts`; `AttachmentService` e `TicketService` (e seus testes) deixaram de importar `express` e `../http/errors`, com mapeamento `DomainError` → HTTP centralizado em `api/src/http/errors.ts`.
- **G5 e G12:** todas as leituras de ambiente e defaults foram centralizadas em `api/src/config/env.ts` (com `getDatabaseUrl()` sob demanda para manter os testes unitários sem `.env`) e `web/src/config/env.ts`.
- **G8:** criados tipos locais do front em `web/src/types/ticket.ts`, eliminando os `import type` de `../../../api/src/domain/ticket`.
- **G9:** `formatTicketRef` foi movida para `api/src/domain/ticket.ts`, quebrando o ciclo entre `ticket-service.ts` e `notification-service.ts`.
- **G2 e G10:** removidos todos os `any` explícitos, variáveis não usadas e avisos de hooks sem nenhum comentário de supressão; removidos `api/src/utils/legacy-sla.ts`, `calculateSlaDeadline`, `formatCurrency`, exports apenas internos e as dependências não usadas `lodash` (`api/`) e `axios` (`web/`).
- **G11:** `api/src/jobs/triage-worker.ts` deixou de instanciar `PrismaClient` diretamente e passou a usar `ticketRepository`.

### 3. O que mudou na documentação para agentes
- O antigo `CLAUDE.md` (114 linhas com comandos inexistentes como `npm run migrate`, pastas fictícias como `api/src/controllers/` e `api/tests/`, menção falsa a `axios` e instruções nocivas como usar `any` e `kill -9`) foi substituído por um redirecionamento curto para `AGENTS.md`.
- Criado [AGENTS.md](AGENTS.md) na raiz com menos de 60 linhas atuando como índice enxuto com progressive disclosure para [docs/arquitetura-e-gates.md](docs/arquitetura-e-gates.md) e [docs/incidentes.md](docs/incidentes.md), contendo apenas comandos e caminhos reais e verificados.

---

## Registro de incidentes

Os erros reais encontrados com agentes durante a construção do harness e as correções aplicadas estão documentados em [docs/incidentes.md](docs/incidentes.md).
