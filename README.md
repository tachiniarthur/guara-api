# guara-api

API do Guará em NestJS. É o único back-end: o front web (Next.js) e o mobile (Expo) só falam
com ela, e nenhum serviço externo (Malvo, Brapi, Claude, Expo Push, Resend) é chamado
direto pelos fronts.

Roda em dois processos a partir do mesmo código:

- **HTTP** (`src/main.ts`): rotas em `/v1`, Swagger em `/docs` fora de produção.
- **Worker** (`src/worker.ts`): consome as filas do BullMQ, sem servidor HTTP.

Arquitetura e convenções: [`docs/architecture.md`](docs/architecture.md). Andamento, fases
concluídas e etapas da V1: [`docs/progress/`](docs/progress/README.md). Ponto de partida para
quem chega: [`docs/guia-socio.md`](docs/guia-socio.md).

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
#    Tabela de usuário nova? Acrescente à mão: trigger de updated_at e GRANT para guara_api
#    (o papel da API; veja o fim de 0009_api_role.sql). Tabela global: só GRANT SELECT para
#    guara_api. Nunca dê nada a anon, authenticated ou service_role.
#    Tabela só de inserção: sem trigger, e liste em UPDATED_AT_EXEMPT no teste de schema.
# 4. Aplique
pnpm db:migrate
# 5. Confira: o e2e test/schema-health aponta tabela sem RLS, policy, trigger ou com grant demais
pnpm test:e2e
# Navegar nos dados
pnpm db:studio
```

Recomeçar o banco local do zero: `pnpm supabase db reset && pnpm db:migrate`.

## Seeders (dados fictícios)

Enquanto o Open Finance e as cotações pagas não estão ligados, os **seeders** preenchem o banco
com dados fictícios de um usuário, no estilo do `php artisan db:seed` do Laravel. Cada seeder
fica em `src/database/seeders/*.seeder.ts` e o `DatabaseSeeder` (`database.seeder.ts`) chama
todos na ordem:

| Seeder                  | O que grava                                                                                                                             |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `ReferenceRatesSeeder`  | CDI, Selic e IPCA 12m (globais; só se ainda não existirem)                                                                              |
| `AssetCatalogSeeder`    | os ativos da carteira no catálogo (globais; só os que faltam)                                                                           |
| `PlanSeeder`            | plano Pro para quem ainda não tem plano                                                                                                 |
| `InvestorProfileSeeder` | perfil moderado, se ainda não respondeu o questionário                                                                                  |
| `BankingSeeder`         | banco `dev_seed`: corrente, poupança, cartão com faturas, ~6 meses de lançamentos, e a detecção de assinaturas e compras fora do padrão |
| `BudgetsSeeder`         | tetos calculados da média dos 3 meses de cada categoria e o teto total                                                                  |
| `InvestmentsSeeder`     | 10 posições com os aportes e um ano de fotos diárias do patrimônio                                                                      |
| `BelongingsSeeder`      | um imóvel financiado e um carro                                                                                                         |
| `SimulationsSeeder`     | aposentadoria, viagem e cortar delivery (pelo serviço do simulador)                                                                     |
| `GoalsSeeder`           | reserva (pelas posições), viagem (ligada à simulação) e entrada do imóvel                                                               |
| `PriceAlertsSeeder`     | 3 alertas de preço com alvo relativo ao preço de agora                                                                                  |

```bash
pnpm db:migrate
pnpm db:seed --email=voce@exemplo.com            # todos, para essa conta (precisa existir)
pnpm db:seed --email=voce@exemplo.com --fresh    # apaga o que os seeders gravaram e grava de novo
pnpm db:seed --email=... --class=BankingSeeder   # só um (vários: separados por vírgula)
pnpm db:seed --email=... --create                # cria a conta no Auth se não existir
pnpm db:seed --list                              # lista os seeders, na ordem
pnpm db:seed:dev                                 # Supabase local: dev@guara.local (criado na hora)
```

- Grava no banco do `DATABASE_URL` (e `DATABASE_SERVICE_URL`). Precisa do Redis de pé (a
  aplicação sobe sem HTTP e sem worker). Recusa `NODE_ENV=production`.
- Sem `--fresh`, recusa gravar tudo de novo para quem já tem os dados (duplicaria a carteira).
  O `--fresh` só apaga o que é do banco fictício ou manual; nada do Open Finance.
- Os dados são determinísticos para a mesma data (geradores com semente fixa em
  `src/database/seeders/data/portfolio.ts` e `src/modules/transactions/dev-seed/generator.ts`).
- Usuário local: `dev@guara.local`, senha `guara-dev-123`. Para um token:
  `POST http://127.0.0.1:54321/auth/v1/token?grant_type=password` com o header `apikey` igual à
  "Publishable" key e `{ "email", "password" }` no corpo.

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
| `test:ai-manual`                           | teste com a Anthropic de verdade (custa; só com autorização)     |
| `db:generate` / `db:migrate` / `db:studio` | drizzle-kit                                                      |
| `db:seed` / `db:seed:dev`                  | seeders de dados fictícios (veja "Seeders")                      |
| `format` / `format:check`                  | Prettier                                                         |

## Deploy

A imagem sai do `Dockerfile` (API: `node dist/main`; worker: `node dist/worker`). O ambiente de
teste no Render (plano gratuito, worker no mesmo processo) é criado pelo `render.yaml`; o passo
a passo e os limites estão em [`docs/progress/deploy.md`](docs/progress/deploy.md).

```bash
docker build -t guara-api .
```

### O banco só é acessado pela API

A API entra no Postgres pela `DATABASE_URL` e, em cada requisição, o `withUser()` troca para o
papel `guara_api` (NOLOGIN, criado na migração `0009_api_role`). `anon`, `authenticated` e
`service_role`, os papéis com que a Data API do Supabase (PostgREST e GraphQL) executa, não têm
nenhum privilégio no `public`. A migração concede `guara_api` ao usuário que a roda, então rode
`pnpm db:migrate` com o mesmo usuário da `DATABASE_URL` da API (no Supabase, `postgres`; pelo
pooler, `postgres.<ref>` é o mesmo papel).

Os default privileges que a migração revoga são os do `postgres`, que cria as tabelas. Os do
`supabase_admin` no `public` o `postgres` não consegue alterar; eles só valem para objeto criado
pela plataforma (extensão instalada no `public`, por exemplo), e o e2e `test/schema-health`
falha se algo assim aparecer com privilégio para os papéis da Data API.

### Fechar a Data API no projeto Supabase

Os grants já bloqueiam o acesso; fechar a Data API é a segunda camada. Localmente isso está no
`supabase/config.toml` (`[api] enabled = false` e `schemas = []`: lista vazia sozinha não basta,
o PostgREST volta para `public`). No projeto de produção, pelo Dashboard (caminhos da
documentação do Supabase em outubro de 2026):

1. **Integrations → Data API → Settings**
   (`https://supabase.com/dashboard/project/<ref>/integrations/data_api/settings`): em
   **Exposed schemas**, tire `public` e `graphql_public` e salve. Se o projeto tiver a aba
   **Data API → Hardening**, confira que `public` também não está marcado lá: há relato de ela
   sobrescrever a lista de Settings
   ([supabase/supabase#45904](https://github.com/supabase/supabase/issues/45904)).
2. Na mesma página, desligue **Automatically expose new tables**. A migração 0009 já revogou
   esses default privileges; isto deixa o painel coerente com o banco. (O Supabase aplica esse
   padrão a todos os projetos existentes a partir de 30/10/2026.)
3. **Integrations → Data API → Overview**
   (`https://supabase.com/dashboard/project/<ref>/integrations/data_api/overview`): desligue
   **Enable Data API**. A guara-api é o único back-end e os fronts não usam supabase-js para
   dados, REST nem GraphQL; só o Auth, que não depende da Data API. Com ela desligada, o
   PostgREST pode registrar `schema "pg_pgrst_no_exposed_schemas" does not exist` no log: é
   esperado e inofensivo, segundo o Supabase.
4. **Database → Extensions**: confira se `pg_graphql` está desligada (projetos criados a partir
   de 18/05/2026 já vêm sem ela). Sem a Data API, o endpoint `/graphql/v1` não responde de
   qualquer forma.
5. Confira, com um usuário de teste:

   ```bash
   # Login (Auth continua no ar): devolve access_token e refresh_token
   curl -s -X POST "https://<ref>.supabase.co/auth/v1/token?grant_type=password" \
     -H "apikey: <publishable key>" -H "content-type: application/json" \
     -d '{"email":"<email>","password":"<senha>"}'
   # Refresh e JWKS
   curl -s -X POST "https://<ref>.supabase.co/auth/v1/token?grant_type=refresh_token" \
     -H "apikey: <publishable key>" -H "content-type: application/json" \
     -d '{"refresh_token":"<refresh_token>"}'
   curl -s "https://<ref>.supabase.co/auth/v1/.well-known/jwks.json"
   # Data API: nenhuma das duas pode devolver 200
   curl -i "https://<ref>.supabase.co/rest/v1/profiles?select=*" \
     -H "apikey: <publishable key>" -H "Authorization: Bearer <access_token>"
   curl -i -X POST "https://<ref>.supabase.co/graphql/v1" \
     -H "apikey: <publishable key>" -H "Authorization: Bearer <access_token>" \
     -H "content-type: application/json" -d '{"query":"{ __typename }"}'
   # A API aceita o token
   curl -i "https://<api>/v1/me" -H "Authorization: Bearer <access_token>"
   ```

O e2e `test/data-api.e2e-spec.ts` faz essas mesmas checagens contra a stack local.

Referências: [Hardening the Data API](https://supabase.com/docs/guides/api/hardening-data-api),
[Securing your API](https://supabase.com/docs/guides/database/data-api),
[Tabelas novas não expostas automaticamente](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically),
[pg_pgrst_no_exposed_schemas](https://supabase.com/docs/guides/troubleshooting/schema-pg_pgrst_no_exposed_schemas-does-not-exist).

## CI

`.github/workflows/ci.yml` roda lint, typecheck, testes unitários e build com Node 24 e pnpm em
todo push na `main` e em pull requests. Um segundo job sobe o Supabase local e o Redis no
runner, aplica as migrações e roda o `pnpm test:e2e`.
