# guara-api

API do Guará em NestJS. É o único back-end: o front web (Next.js) e o mobile (Expo) só falam
com ela, e nenhum serviço externo (Malvo, Brapi, Claude, FIPE, Expo Push, Resend) é chamado
direto pelos fronts.

Roda em dois processos a partir do mesmo código:

- **HTTP** (`src/main.ts`): rotas em `/v1`, Swagger em `/docs` fora de produção.
- **Worker** (`src/worker.ts`): consome as filas do BullMQ, sem servidor HTTP.

Arquitetura e convenções: [`docs/architecture.md`](docs/architecture.md). Andamento e decisões
por fase: [`docs/progress.md`](docs/progress.md).

## Requisitos

- Node 24 (`nvm use`) e pnpm 12 (`corepack enable` ou a versão do `packageManager`)
- Docker (Supabase local e Redis)

## Subindo tudo localmente

```bash
nvm use
pnpm install

# 1. Chave de assinatura do JWT local (ES256, igual à produção). Só na primeira vez.
echo '[]' > supabase/signing_keys.json
pnpm supabase gen signing-key --algorithm ES256 --append

# 2. Supabase local (Postgres, Auth, Studio). Mostra as URLs e chaves no final.
pnpm supabase start
#    Para subir só o necessário para a API (o supavisor, pooler na 54329, é usado pelos e2e):
#    pnpm supabase start -x realtime,storage-api,imgproxy,edge-runtime,logflare,vector,mailpit

# 3. Redis (filas e cache), publicado na porta 6380
docker compose up -d

# 4. Variáveis de ambiente
cp .env.example .env
#    - SUPABASE_SERVICE_ROLE_KEY: "Secret" de `pnpm supabase status`
#    - ENCRYPTION_KEY: `openssl rand -base64 32`

# 5. Migrações
pnpm db:migrate

# 6. API e worker (cada um num terminal)
pnpm start:dev
pnpm start:worker:dev
```

Conferindo:

- <http://localhost:3333/v1/health>: `{"status":"ok","checks":{"database":"up","redis":"up"}}`
- <http://localhost:3333/docs>: Swagger
- <http://127.0.0.1:54323>: Supabase Studio

Para chamar rotas autenticadas, pegue um access token do Supabase Auth local (cadastro e login
via `POST http://127.0.0.1:54321/auth/v1/signup` e `.../token?grant_type=password`, com o header
`apikey` igual à "Publishable" key) e envie `Authorization: Bearer <token>`.

## Migrações (Drizzle)

O schema fica em `src/infra/database/schema/`, um arquivo por domínio, e o drizzle-kit é a fonte
da verdade (as migrações do Supabase CLI estão desligadas em `supabase/config.toml`).

```bash
# 1. Altere/crie o schema em src/infra/database/schema/ (e exporte no index.ts)
# 2. Gere a migração SQL
pnpm db:generate --name descricao_curta
# 3. Revise o SQL gerado em src/infra/database/migrations/
#    Tabela de usuário nova? Acrescente à mão: trigger de updated_at e GRANT para authenticated
#    (veja o bloco final de 0000_init.sql). Tabela global: só GRANT SELECT para authenticated.
#    Tabela só de inserção: sem trigger, e liste em UPDATED_AT_EXEMPT no teste de schema.
# 4. Aplique
pnpm db:migrate
# 5. Confira: o e2e test/schema-health aponta tabela sem RLS, policy, trigger ou com grant demais
pnpm test:e2e
# Navegar nos dados
pnpm db:studio
```

Recomeçar o banco local do zero: `pnpm supabase db reset && pnpm db:migrate`.

## Pooler do Supabase

Localmente a API fala direto com o Postgres (`DATABASE_POOL_MODE=session`, o padrão). Se a
`DATABASE_URL` de um ambiente for o Transaction pooler (porta 6543), use
`DATABASE_POOL_MODE=transaction`: o postgres-js deixa de usar prepared statements, que esse
modo não suporta. Para a API e o worker, que são processos de vida longa, a recomendação do
Supabase é a conexão direta ou o Session pooler (porta 5432); o modo transação é para ambientes
serverless.

O e2e `test/pooler.e2e-spec.ts` roda o `withUser()` através do Supavisor local
(`[db.pooler]` em `supabase/config.toml`, porta 54329). Para apontar para outro pooler, use
`E2E_POOLER_URL`.

## Scripts

| Script                                     | O que faz                                                        |
| ------------------------------------------ | ---------------------------------------------------------------- |
| `start:dev` / `start:worker:dev`           | HTTP / worker com watch                                          |
| `build`                                    | compila para `dist/`                                             |
| `start` / `start:worker`                   | roda o build (`dist/main.js` / `dist/worker.js`)                 |
| `lint` / `typecheck`                       | ESLint / `tsc --noEmit`                                          |
| `test`                                     | testes unitários (sem dependências externas)                     |
| `test:e2e`                                 | e2e contra a stack local (Supabase + Redis precisam estar de pé) |
| `db:generate` / `db:migrate` / `db:studio` | drizzle-kit                                                      |
| `format` / `format:check`                  | Prettier                                                         |

## CI

`.github/workflows/ci.yml` roda lint, typecheck, testes unitários e build com Node 24 e pnpm em
todo push na `main` e em pull requests.
