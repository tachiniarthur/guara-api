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

| Seeder                       | O que grava                                                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `ReferenceRatesSeeder`       | CDI, Selic e IPCA 12m (globais; só se ainda não existirem)                                                                           |
| `AssetCatalogSeeder`         | os ativos da carteira no catálogo (globais; só os que faltam)                                                                        |
| `PlanSeeder`                 | plano Pro para quem ainda não tem plano                                                                                              |
| `PersonaSeeder`              | só nas personas: perfil, plano, uso do mês, onboarding e preferências de aviso                                                       |
| `InvestorProfileSeeder`      | perfil moderado, se ainda não respondeu o questionário                                                                               |
| `BankingSeeder`              | 2 bancos `dev_seed` (contas, poupança, cartões com faturas) e 12 meses de lançamentos de todas as categorias, com a detecção do sync |
| `BudgetsSeeder`              | tetos calculados da média dos 3 meses de cada categoria e o teto total                                                               |
| `InvestmentsSeeder`          | 10 posições com os aportes e um ano de fotos diárias do patrimônio                                                                   |
| `BelongingsSeeder`           | um imóvel financiado e um carro                                                                                                      |
| `SimulationsSeeder`          | aposentadoria, viagem e cortar delivery (pelo serviço do simulador)                                                                  |
| `GoalsSeeder`                | reserva (pelas posições), viagem (ligada à simulação) e entrada do imóvel                                                            |
| `PriceAlertsSeeder`          | 3 alertas de preço com alvo relativo ao preço de agora                                                                               |
| `PersonaNotificationsSeeder` | só nas personas: avisos de alerta disparado e consentimento vencendo; deixa só os mais novos por ler                                 |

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
  aplicação sobe sem HTTP e sem worker). Recusa `NODE_ENV=production` e, num banco que não é o
  local, exige `--allow-remote=<ref do projeto>`.
- Sem `--fresh`, recusa gravar tudo de novo para quem já tem os dados (duplicaria a carteira).
  O `--fresh` apaga o banco fictício e **tudo o que é manual na conta** (metas, tetos, bens,
  simulações, alertas e posições, também os que a pessoa criou); nada do Open Finance.
- Os dados são sorteados a cada execução (como o Faker do Laravel), em
  `src/database/seeders/data/*.ts`. A semente sai no log; `--seed=N` repete um sorteio.
- Usuário local: `dev@guara.local`, senha `guara-dev-123`. Para um token:
  `POST http://127.0.0.1:54321/auth/v1/token?grant_type=password` com o header `apikey` igual à
  "Publishable" key e `{ "email", "password" }` no corpo.

### Personas (vários usuários fictícios)

`pnpm db:seed:personas` cria **9 usuários fictícios**, cada um com renda, gastos, carteira, plano e
tempo de histórico diferentes (de 3 a 24 meses), para ver as telas de vários ângulos. Quem são,
os e-mails e o que cada um mostra: [`docs/personas.md`](docs/personas.md). Os perfis ficam em
`src/database/seeders/data/personas.ts`; o que eles parametrizam, em `data/profiles.ts`.

```bash
pnpm db:seed:personas --list                     # as personas e a história de cada uma
pnpm db:seed:personas                            # cria todas (recusa se alguma já existe)
pnpm db:seed:personas --reset                    # apaga as contas das personas e recria
pnpm db:seed:personas --only=marina,lucas        # só algumas
pnpm db:seed:personas --wipe-all-users --reset   # APAGA TODAS AS CONTAS do banco antes
```

- E-mails `@guara.test` e a mesma senha para todas: `guara-dev-123` (`--password=` troca). As
  contas são criadas por SQL em `auth.users`, então funcionam em qualquer banco que a
  `DATABASE_URL` alcança, sem a secret key do Auth.
- Semente fixa por persona: roda de novo e sai igual (as datas acompanham o dia de hoje).
- **Banco remoto**: exige `--password=` (a padrão está no repositório) e
  `--allow-remote=<ref do projeto>` (o trecho depois de `postgres.` no
  usuário da `DATABASE_URL`). Apagar contas exige `--wipe-all-users` e
  `--confirm-wipe=<número de contas>`; faça uma cópia antes
  (`pg_dump`). O CPF das personas só é gravado no banco local, porque ele é cifrado com a
  `ENCRYPTION_KEY` do ambiente e a API remota usa outra chave.
- Recusa `NODE_ENV=production`. Num remoto, passe a URL do Session pooler (porta 5432) na
  `DATABASE_URL` da linha de comando, que tem prioridade sobre o `.env`.

## Cotações dos EUA (Twelve Data)

Ações e ETFs listados nos EUA (AAPL na XNAS, SPY e VOO na ARCX...) para as posições que o usuário
cadastra à mão (Avenue, Nomad). UCITS e bolsas da Europa ficam de fora por enquanto. A B3, os
FIIs, ETFs, BDRs e a cripto continuam pela Brapi.

- **Roteador por mercado** (`src/modules/market/prices`): `PriceProvider` é o contrato comum;
  `PriceRouter` manda a B3 (sem MIC ou `BVMF`) para a Brapi e os MICs dos EUA (`XNAS`, `XNYS`,
  `ARCX`, `BATS`, `XASE`) para a Twelve Data. Trocar de provedor num mercado (ex.: Marketstack) é
  implementar a interface e mudar uma linha do roteador.
- **Quem busca é o worker.** O preço fica em `asset_price_cache` e o câmbio em `fx_rates`
  (tabelas globais, só leitura para `guara_api`). A API lê o cache; se faltar ou tiver vencido,
  enfileira `fetch-prices` na fila `market` e espera até 8 s. Sem resposta, serve o último dado
  salvo ou `null`.
- **Validade:** com o pregão aberto (9h30–16h de Nova York, dias úteis fora dos feriados da
  NYSE), 15 minutos. Fechado, vale até a próxima abertura depois de uma busca feita após o
  fechamento: o preço do fim do dia basta para o patrimônio. O job `refresh-foreign-quotes`
  roda a cada 15 minutos e só busca os pares (ticker, bolsa) distintos das posições.
- **Créditos** (`provider_credit_usage`): a reserva é atômica, por minuto e por dia (UTC), e a
  API para em `TWELVE_DATA_BUDGET_RATIO` (80%) da cota: no plano gratuito, 6 por minuto e 640 por
  dia. Sem crédito, nenhuma chamada sai. Um 429 enche o minuto; o worker espera o minuto
  seguinte e tenta de novo (até 3 vezes).
- **Câmbio:** dólar pela Brapi (decisão de 09/11/2026, no lugar do PTAX direto do Banco
  Central). O valor atual usa `/v2/currency` (validade de 30 minutos); a compra e os aportes
  usam o fechamento PTAX do dia (`/v2/currency/historical`) ou, em fim de semana e feriado, o do
  último dia útil antes. **Só existe nos planos Startup e Pro da Brapi**: no gratuito, o valor em
  reais das posições dos EUA fica `null` ("—") e não dá para cadastrar uma posição nova.
- **Posição dos EUA:** o usuário informa o preço médio em US$ (`originalAveragePrice`) e o dia
  da compra (`purchasedOn`). O preço médio em reais é calculado pelo PTAX desse dia, então a
  rentabilidade em reais inclui a variação do dólar. A resposta traz também o valor em US$
  (`originalPrice`, `originalValue`) e o câmbio usado (`fx`).
- **Alertas de preço:** `POST /v1/price-alerts` aceita `micCode` (bolsa dos EUA). O alvo fica
  em centavos de dólar (`targetPriceCents: 30000` = US$ 300,00), assim a variação do câmbio não
  dispara o alerta sozinha; a resposta traz `currency`. O par entra no `refresh-foreign-quotes`
  (pelo `ForeignListingsRegistry`) e o worker confere os alertas a cada cotação nova; o aviso
  sai em US$. Valem a mesma trava de licença e o mesmo orçamento de créditos.
- **Rota:** `GET /v1/market/assets/:symbol/quote?mic=XNAS` devolve o preço na moeda do ativo, o
  valor em centavos de real, o câmbio, `asOf` e `source`. Dado ausente é `null`, nunca 404.

### Trava de licença

O plano gratuito (Basic) da Twelve Data é **só para uso interno: não permite exibir os dados a
terceiros nem uso comercial**. Por isso:

| `TWELVE_DATA_LICENSE` | Quem recebe cotação dos EUA                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `dev` (padrão)        | só os ids de `TWELVE_DATA_ALLOWED_USER_IDS` (uuids, separados por vírgula); os demais, `null` e não cadastram ativo dos EUA |
| `commercial`          | todos. Use só com um plano pago que inclua licença de exibição                                                              |

Com `dev`, o worker também só atualiza as posições dos usuários liberados, e a foto diária do
patrimônio dos outros fica sem o valor dos ativos dos EUA (como na tela). A chave
(`TWELVE_DATA_API_KEY`) fica só no servidor: vai no header `Authorization: apikey ...`, nunca na
URL nem no log. Sem chave, as cotações dos EUA ficam `null`.

O teste de contrato com a fonte de verdade usa a chave pública `demo` e fica desligado:

```bash
TWELVE_DATA_CONTRACT=1 pnpm test:contract
```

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

| Script                                         | O que faz                                                              |
| ---------------------------------------------- | ---------------------------------------------------------------------- |
| `start:dev` / `start:worker:dev`               | HTTP / worker com watch                                                |
| `build`                                        | compila para `dist/`                                                   |
| `start` / `start:worker`                       | roda o build (`dist/main.js` / `dist/worker.js`)                       |
| `lint` / `typecheck`                           | ESLint / `tsc --noEmit`                                                |
| `test`                                         | testes unitários (sem dependências externas)                           |
| `test:e2e`                                     | e2e contra a stack local (Supabase + Redis precisam estar de pé)       |
| `test:ai-manual`                               | teste com a Anthropic de verdade (custa; só com autorização)           |
| `test:contract`                                | contrato com serviços de verdade (rede; ex.: `TWELVE_DATA_CONTRACT=1`) |
| `db:generate` / `db:migrate` / `db:studio`     | drizzle-kit                                                            |
| `db:seed` / `db:seed:dev` / `db:seed:personas` | seeders de dados fictícios (veja "Seeders" e "Personas")               |
| `format` / `format:check`                      | Prettier                                                               |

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
