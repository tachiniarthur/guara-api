# Arquitetura da guara-api

## Visão geral

O Guará é um app de finanças pessoais para o Brasil: contas via Open Finance, gastos, tetos de
gasto, investimentos, alertas de preço, simulador, metas e o chat com o Lobo Guará (IA). A `guara-api` é o
único back-end. Web (Next.js) e mobile (Expo) só falam com ela; Malvo, Brapi, Twelve Data,
Claude, Expo Push e Resend são chamados apenas daqui.

Stack: NestJS 11 + TypeScript strict (CommonJS), Supabase (Postgres, Auth, Storage), Drizzle ORM
com postgres-js, zod (`nestjs-zod`) + Swagger, BullMQ + Redis, pino (`nestjs-pino`), Jest.
Fuso de referência: `America/Sao_Paulo`.

## Dois processos, um código

```text
              ┌──────────────── mesmo código (src/) ────────────────┐
 web/mobile ─▶│ main.ts   → AppModule     (HTTP /v1, guard JWT)      │──▶ Postgres (withUser, RLS)
              │ worker.ts → WorkerModule  (processors, sem HTTP)     │──▶ Postgres (conexão de serviço)
              └──────────────────────────┬───────────────────────────┘
                                         ▼
                                   Redis (BullMQ + cache)
```

|             | HTTP (`main.ts`)                                     | Worker (`worker.ts`)                                     |
| ----------- | ---------------------------------------------------- | -------------------------------------------------------- |
| Módulo raiz | `AppModule`                                          | `WorkerModule`                                           |
| Entrada     | requisições em `/v1`                                 | jobs das filas                                           |
| Banco       | `Database.withUser()` (papel `guara_api`, RLS ativo) | `ServiceDatabase` (sem RLS, filtro manual por `user_id`) |
| Filas       | só produz                                            | produz e consome (`*.processor.ts`)                      |

Os dois validam o `.env` com zod antes de subir e encerram com código 1 se faltar algo.

## Estrutura

```text
src/
├── main.ts / worker.ts         entrypoints
├── app.module.ts / worker.module.ts
├── bootstrap/                  validação do env e configuração HTTP (prefixo, helmet, CORS, Swagger)
├── config/                     schema zod do .env e AppConfig
├── common/
│   ├── auth/                   guard global do JWT do Supabase, @Public(), @CurrentUser()
│   ├── plans/                  PlanLimitsService, guard de plano em vigor, @WithoutPlan(), @RequiresFeature()
│   ├── errors/                 ErrorCode, AppException, filtro global
│   └── http/                   paginação por cursor, Idempotency-Key, limite de pedidos
├── infra/
│   ├── database/               Database (withUser), ServiceDatabase, schema/, migrations/
│   ├── queue/                  nomes das filas, opções padrão, producers, processor do system
│   ├── cache/                  Redis (CacheService)
│   ├── crypto/                 AES-256-GCM para tokens do Open Finance
│   └── logger/                 pino com redação
├── integrations/               clients externos (interface + implementação); `http.ts` com o
│                               fetch injetável (recusa tudo em teste) e `UpstreamError`;
│                               `storage/` fala com o Supabase Storage (falso em memória nos testes)
├── shared/                     TS puro, sem Nest: money, dates, format, schemas zod
└── modules/                    módulos de domínio; `modules/screens` monta as respostas por tela
```

`shared/` não pode depender do Nest nem de nada de `src/` fora dela: vai virar `packages/types` e
`packages/utils`, compartilhados com os fronts.

Padrões de código, com exemplos: [`padroes-de-codigo.md`](padroes-de-codigo.md).

## Rotas por tela

O site lê uma rota por tela em `GET /v1/screens/...` (`src/modules/screens/<tela>`). O service junta
os services dos módulos de domínio, o mapper (função pura, testada) faz as contas da tela e devolve
valor bruto e texto pronto (`{ cents, formatted }`), e o schema fica em `shared/schemas/screens`. Moeda,
porcentagem, data e fuso são formatados só em `shared/format`. A resposta diz o significado
(`status`, `kind`), nunca cor, classe ou layout.

As rotas por recurso (`/v1/goals`, `/v1/dashboard`, `/v1/insights`…) continuam iguais: o app mobile
lê todas, e o site as usa para gravar. Campo novo para uma tela entra na rota da tela. O site gera
os tipos e schemas dele a partir do `openapi.json` (`dist/scripts/export-openapi.js`), então a API é
publicada antes do site. A lista de rotas, com quem pode chamar cada uma, está em
[`refatoracao/seguranca.md`](refatoracao/seguranca.md).

## Autenticação

O login acontece no Supabase Auth pelo front. A API só valida o access token, com um guard global
(`JwtAuthGuard`):

- **jwks** (padrão, recomendado pelo Supabase): chaves assimétricas ES256/RS256 de
  `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`, com cache em memória e nova busca quando
  aparece um `kid` desconhecido (rotação).
- **secret** (alternativa): JWT secret legado (HS256), via `SUPABASE_JWT_VERIFICATION=secret`.

O token precisa ter emissor e audiência corretos, `role = authenticated` e `sub` em UUID. Rotas
abertas usam `@Public()`; o `userId` vem só de `@CurrentUser()`.

**Limite de pedidos.** Rotas autenticadas: até 600 pedidos por minuto por usuário
(`UserRateLimitGuard`, global, entre o de login e o de plano; `@DailyUserLimit` dá um teto diário a uma rota; acima disso, 429 `RATE_LIMITED`). Rotas públicas de login
têm limite por IP (e o login, também por conta) no próprio service. Todos passam pelo
`RateLimiter` (`common/http`), que conta no Redis (`guara:rl:<limite>:<chave>`, janela fixa que
começa no primeiro pedido), então valem para todas as instâncias. Se o Redis falhar, cada
instância conta na memória (`WindowLimiter`) até ele voltar. A chave é o id da conta, o IP ou um
`blindIndex`, nunca e-mail ou CPF em claro. Nos testes unitários, `memoryRateLimiter()`
(`common/http/testing.ts`).

**Login por senha.** `POST /v1/auth/login` recebe e-mail ou CPF e confere a senha no Supabase pelo
client de `integrations/supabase-auth`. Limites: 20 pedidos por minuto por IP, 6 erros em 5 minutos
por conta e IP e 30 por conta em qualquer IP. Chave de assinatura que não pode ser buscada responde
503, nunca 401.

**Idempotência.** `Idempotency-Key` em `POST` guarda a resposta por 24 h, por usuário e endereço real
(com o id), até 1.000 chaves por conta por dia. Não vale sem login nem em rota com
`@SkipIdempotency()` (o streaming do chat). Se o Redis falhar ao guardar, a operação já feita
responde normalmente.

**Respostas** saem com `Cache-Control: no-store`. `/v1/health` reaproveita a conferência por 3 s.

## Banco e RLS

- **O banco só é acessado pela API, pelo papel dedicado `guara_api`.** A Data API do Supabase
  (PostgREST e GraphQL) fica fechada em duas camadas: desligada/sem schemas expostos
  (`supabase/config.toml` localmente; passos de produção em "Deploy" no README) e sem nenhum
  privilégio para `anon`, `authenticated` e `service_role` em tabela, view, sequência ou função
  do `public`. O Supabase Auth continua sendo o login (o front fala com ele direto); a API só
  valida o token.
- `guara_api` é NOLOGIN, criado na migração `0009_api_role` e concedido ao usuário da
  `DATABASE_URL` com `SET` (pode virar `guara_api`) e sem `INHERIT` (não herda os privilégios
  dele). Ele herda de `authenticated` (sem poder virar `authenticated`) só para ter o `USAGE` no
  schema `auth` que o `auth.uid()` exige e que o `postgres` não consegue conceder; por isso
  `authenticated` não pode ter nada no `public`, nem policy.
- Toda tabela de usuário tem `user_id → auth.users (on delete cascade)`, `created_at` e
  `updated_at` em `timestamptz`, RLS ligado e quatro policies (`select/insert/update/delete`)
  com `user_id = (select auth.uid())`, geradas por `ownerPolicies()`.
- `Database.withUser(userId, fn)` abre uma transação, faz `set local role guara_api` e grava
  `request.jwt.claims` (`sub` = usuário), então o `auth.uid()` e o RLS valem dentro da API. Os repositories também filtram por
  `user_id` (defesa em profundidade).
- Banco fora da máquina local exige TLS (`isLocalUrl`, em `config/local-hosts.ts`).
- `ServiceDatabase` é a conexão dos workers: ignora o RLS e exige filtro manual por `user_id`.
- `updated_at` é mantido pelo trigger `public.set_updated_at()`.
- `DATABASE_POOL_MODE` diz como a conexão chega ao Postgres: `session` (padrão; direta ou
  Session pooler) ou `transaction` (Transaction pooler, porta 6543). No modo transação o
  postgres-js roda sem prepared statements, e o código não pode depender de estado de sessão
  nem mandar SQL sem parâmetros fora de transação: o pooler não suporta o pipelining que o
  postgres-js faz com elas. Por isso o `ping()` do health roda numa transação. O `withUser()`
  só usa `set local` e `set_config(..., true)`, que valem até o fim da transação.
- Policies e grants do `public` são todos para `guara_api`, que recebe no máximo `SELECT, INSERT,
UPDATE, DELETE` (sem `TRUNCATE`, que ignora o RLS). Funções novas só executam com `GRANT
EXECUTE ... TO guara_api`: a migração 0009 revogou os default privileges do Supabase (tabelas,
  sequências e funções do `public` para `anon`/`authenticated`/`service_role`, e `EXECUTE` de
  `PUBLIC` em função nova).
- Tabelas globais (sem `user_id`, como o catálogo de ativos e as taxas de referência) têm RLS e
  a policy de leitura `globalReadPolicy()`; `guara_api` só tem SELECT nelas e quem escreve é o
  worker.
- FK de uma tabela de usuário para outra (meta → simulação, vínculo → meta e posição) leva
  `ownedParentPolicies()`: policies restritivas de INSERT e UPDATE que exigem o pai da mesma
  conta, porque a checagem de FK não passa pelo RLS. `nullable: true` aceita a FK nula; `name`
  distingue as policies quando a tabela tem dois pais.
- `claim_push_token()` é `security definer` (o RLS não deixa apagar o token de outra conta) e só
  `guara_api` executa; o `auth.uid()` dela vem das claims gravadas pelo `withUser()`. O trigger
  `price_alerts_guard` impede que `guara_api` grave status e disparo do alerta (só o worker).
- Tabelas só de inserção (eventos, snapshots, entregas) têm só `created_at`, sem trigger, e
  ficam listadas, com justificativa, em `UPDATED_AT_EXEMPT` no teste de saúde do schema.
- Trigger e grants são escritos à mão na migração. O e2e `test/schema-health.e2e-spec.ts` confere
  pelo `pg_catalog` que toda tabela do `public` tem RLS, as quatro policies de dono (se tiver
  `user_id`) ou a de leitura global (se não tiver), o trigger de `updated_at` (salvo as
  exceções), nenhum TRUNCATE/REFERENCES/TRIGGER/MAINTAIN para `guara_api`, toda policy só para
  `guara_api` e nenhum privilégio para `anon`, `authenticated` e `service_role`. O e2e
  `test/data-api.e2e-spec.ts` chama o PostgREST e o GraphQL locais com um token real de usuário
  e confirma que nenhuma tabela responde, e que login, refresh e JWKS seguem funcionando.

## Filas

- Nomes de filas e jobs ficam em `infra/queue/queue-names.ts`.
- Padrão: 5 tentativas, backoff exponencial a partir de 5 s, limpeza de jobs antigos.
- Producers podem ser usados nos dois processos; processors são registrados só no `WorkerModule`.
- Fila de exemplo: `system`, job `ping`.
- Fila `market`: `sync-asset-catalog` (todo dia às 7h de SP), `refresh-quotes` (no intervalo
  de atualização do plano da Brapi) e `sync-reference-rates` (CDI, Selic meta e IPCA 12 meses
  da Brapi, `/v2/macro`, para `reference_rates`, às 9h30 de SP e na subida se faltar taxa ou ela
  tiver mais de 24 h; só nos planos Startup e Pro, que têm o módulo de macro),
  `refresh-foreign-quotes` (a cada 15 min: cotações dos EUA das posições, Twelve Data, dentro do
  orçamento de créditos) e `fetch-prices` (pedido da API quando falta preço dos EUA, câmbio ou
  ativo dos EUA no cache; a API espera até 8 s). Jobs recorrentes são agendados na subida do worker com
  `upsertJobScheduler` (idempotente) e desligados com `SCHEDULER_ENABLED=false`.
- Fila `notifications`: `send-notification` (jobId `notification-{id}`, enfileirado pelo
  `Notifier.notify()`) e `check-push-receipts` (15 min depois do envio).
- Fila `portfolio`: `snapshot-portfolio` (todo dia às 21h de SP; foto diária do patrimônio).
- Fila `spending`: `transactions-synced` (`{ userId, transactionIds, firstSync }`), enfileirado
  pelo sync depois de gravar lançamentos (e pelo seed de desenvolvimento); os detectores de
  gastos (assinaturas, tetos, fora do padrão) rodam todos no `SpendingProcessor`, o único
  consumidor dela (um job só chega a um processor da fila), pelo `SpendingDetectionService`, que os
  dados fictícios e os testes também usam.
- Fila `belongings`: sem jobs. Na subida, o worker apaga o agendamento antigo da tabela FIPE
  (`refresh-fipe-values`), removida em 05/11/2026.
- Alertas de preço não têm fila própria: o `PriceAlertsChecker` ouve o `refresh-quotes` pelo
  `QuotedSymbolsRegistry` e dispara cada alerta numa transação com o `notify()`.
- Módulo que precisa reagir a cotações novas (carteira, alertas) registra, no worker, uma
  fonte de tickers e um ouvinte em `QuotedSymbolsRegistry`, em vez de o mercado importá-lo. Os
  ativos dos EUA em uso vêm do `ForeignListingsRegistry`, do mesmo jeito.
- Pedidos iguais de cotação ao mesmo tempo viram uma busca só (`QuotesService.loadOnce`), e o
  `MarketCache.remember` usa trava para não buscar o mesmo dado em paralelo.

## Erros

Toda resposta de erro tem o formato `{ "error": { "code", "message", "details" } }`. Os códigos
estão em `ErrorCode` e são estáveis (só se adiciona, nunca se renomeia): `BAD_REQUEST`,
`UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION_ERROR` (422, com `details.issues`),
`PLAN_LIMIT_REACHED` (403, com `details.feature` e, quando há, `details.limit`),
`SUBSCRIPTION_REQUIRED` (402: sem plano em vigor), `CONFLICT`, `INTERNAL_ERROR`,
`AI_USAGE_LIMIT_REACHED` (429) e `UPSTREAM_UNAVAILABLE` (503: um serviço externo falhou e não
havia cópia em cache). Erros 5xx nunca expõem detalhes internos.

## Planos

Catálogo em `shared/plans/catalog.ts` (Básico, Plus, Pro; o Private fica fora do lançamento) e
toda regra no `PlanLimitsService` (`common/plans`). Todos os planos são pagos: o
`ActivePlanGuard` global responde 402 `SUBSCRIPTION_REQUIRED` sem plano em vigor, menos nas
rotas `@Public()` e `@WithoutPlan()` (perfil, `/v1/plans`, `/v1/me/plan`, avisos, aparelhos,
onboarding e exclusão da conta). Recurso fora do plano: `@RequiresFeature()` na rota ou
`plans.assert()`/`check()` no service; contadores do mês (perguntas ao chat, simulações) com
`plans.consume()`; histórico com `plans.historyStart()`/`assertMonth()`. A assinatura
(`plan_subscriptions`) é gravada pelo seed de dev e, no ambiente de teste, por `POST /v1/me/plan`
(`ALLOW_PLAN_SELF_SERVICE`); depois, pelo pagamento.

Limites por quantidade contam no banco dentro da mesma transação da criação, com advisory lock de
transação por usuário (`lockUserResource`, em `infra/database/locks.ts`; nada de lock de sessão).
Tetos técnicos, que não são do plano (500 posições, 100 bens, 200 assinaturas manuais…), seguem o
mesmo caminho e respondem 409. Metas: `maxGoals` no catálogo (Básico 2, Plus 4,
Pro 8); o `checkFeature(GOALS)` devolve o limite e a criação responde 403 `PLAN_LIMIT_REACHED`
com `details.limit` ao passar dele. `goals` (booleano) continua no `GET /v1/me/plan` para quem já
lê o campo e vale `maxGoals > 0`.

## Perfil de investidor

O questionário (`shared/investor-profile/questionnaire.ts`, versão `2026-11-1`, PROVISÓRIO) é a
fonte única do texto das perguntas, das opções, da pontuação e da carteira-alvo de cada perfil;
os fronts só desenham o que `GET /v1/investor-profile/questionnaire` devolve.
`POST /v1/investor-profile/preview` calcula o perfil das respostas sem gravar (resultado do
onboarding e do "Refazer"). `POST /v1/investor-profile` grava; com `chosenProfile` diferente do
calculado, exige `acceptedChangeTerm: true` e guarda os dois (`suggested_profile` e o escolhido,
migração 0043). A Alocação e o chat usam sempre o perfil gravado.

## Investimento duplicado

`shared/portfolio/duplicates.ts` acha cadastro manual igual a uma posição do Open Finance: mesmo
ticker e bolsa; sem ticker, mesmo tipo e nome (sem acento, caixa ou pontuação) ou mesmo emissor e
vencimento. `GET /v1/investments/duplicates` devolve os pares; a pessoa exclui o manual
(`DELETE /v1/investments/positions/:id`) ou o mantém separado
(`POST /v1/investments/positions/:id/keep-separate`, grava `kept_separate_at`, migração 0042, só em
posição manual). Até decidir, os dois contam na carteira: a API não esconde nenhum.

## Layout das telas

Módulo `src/modules/layouts`, tabela `ui_layouts` (chave `user_id` + `screen`, migração 0039, RLS
pelo dono). Guarda como a pessoa organizou o Início (`home`) e o Gastos (`spending`) no site e no
app: o layout é da conta e aparece igual nos dois. Rotas em `GET/PUT/DELETE /v1/me/layouts/:screen`;
sem personalização, o `GET` devolve `version` e `blocks` `null` e os fronts usam o padrão.

- **O que a API guarda:** só a disposição (id, ordem, oculto e altura de cada bloco), nunca o
  conteúdo. Quem sabe quais blocos existem são os fronts: bloco desconhecido é ignorado na leitura
  e bloco novo entra na posição padrão, então a API não precisa mudar quando uma tela ganha bloco.
- **Formato do bloco** (`shared/schemas/layouts.schema.ts`, `strictObject`): `id`, `hidden`,
  `columns` (largura em colunas de 12), `minHeight` (altura mínima em px) e os campos de leitores
  antigos `size`, `compact` e `height`. Desde 17/11/2026 o site muda a largura (`columns`) e não a
  altura (ignora `minHeight`); o app ainda muda a altura. A API aceita os dois.
- **Campo novo no bloco:** como o schema recusa campo desconhecido (422), publique a API **antes**
  do site e do app.
- **Banco:** `blocks` é `jsonb`; mudar o formato não exige migração, só a do schema zod.

## Gastos futuros e projeção

Módulo `src/modules/planned-expenses`, tabela `planned_expenses` (migração 0041, RLS pelo dono),
regra pura em `shared/planned-expenses`. Rotas em `/v1/planned-expenses`:

- **Gasto futuro** (`GET`, `POST`, `PATCH /:id`, `DELETE /:id`): gasto fixo por mês com mês de
  início (padrão: o seguinte) e de fim opcional (ex.: parcela do carro até 2031). O fim precisa
  ser depois do mês atual. Meses guardados como o dia 1.
- **Sugestões** (`GET /suggestions`, `POST /suggestions/dismiss`): estabelecimentos com gasto em
  3 meses seguidos ou mais (terminando no mês atual ou no anterior), com valor até 10% da média
  dos 3 últimos, nos 12 meses de histórico. Ficam de fora assinaturas (ativas e paradas),
  movimentações e receitas (`NOT_RECURRING_CATEGORIES`) e o que já foi aceito ou recusado. Aceitar
  = `POST` com o `merchantKey` da sugestão (`source: detected`); recusar ou apagar um aceito deixa
  a linha como `dismissed`, para a sugestão não voltar. Regras PROVISÓRIAS.
- **Projeção** (`GET /projection?months=1..60`, padrão 12): gastos fixos previstos de cada mês
  **depois** do atual: assinaturas ativas (mensal todo mês a partir da próxima cobrança; anual só
  no mês dela) e gastos futuros entre o início e o fim. O mês atual nunca é projetado: ele mostra
  o que já foi gasto, pelos lançamentos.

## Logs

pino em JSON (bonito só em development), com `x-request-id`. São redigidos: `authorization`,
cookies, tokens, segredos, chaves de API e **qualquer campo chamado `description` ou `content`**,
em qualquer profundidade. Descrição de lançamento e mensagem do chat nunca aparecem em log.
Corpos de requisição e resposta não são logados.

## Módulos planejados

Existem hoje `health`, `users`, `notifications` (aparelhos, preferências, inbox e entrega por
push e e-mail, com `NotificationsWorkerModule` no worker), `onboarding`,
`investor-profile`, `market` (catálogo, cotações, histórico e página do ativo, com
`MarketWorkerModule` no worker), `investments` (posições manuais, movimentações, resumo,
evolução, alocação e exposição, com `InvestmentsWorkerModule` no worker), `belongings`,
`price-alerts` (com `PriceAlertsWorkerModule` no worker), `insights` (gráficos e análises de gastos, E06), `subscriptions` (assinaturas, E07), `budgets` (tetos de gasto e avisos, E08), `anomalies` (compras fora do padrão, E09), `spending` (o
processor único da fila `spending`, que chama os detectores de cada etapa), `connections`, `accounts` (com as rotas da E03 no `AccountsHttpModule`) e `transactions` (rotas da E04 no `TransactionsHttpModule`; contrato C1: tabelas, leitura,
`setCategory`, o job `transactions-synced` e o seed de desenvolvimento), `categories` (lista global, regras do usuário e
o `categorize` do contrato C2, com `CategoriesWorkerModule` para o sync), `dashboard` (painel: blocos independentes dos outros
módulos, sempre lido na hora), `reports` (relatórios e exportação: pedido na API, arquivo gerado
pelo `ReportsWorkerModule` no bucket privado `report-exports` do Storage, download pela API e o
contrato C3 `purgeUser`), `simulations` (simulador e
simulações salvas; contas em `shared/simulations`), `goals`, `ai` (o assistente único, o Lobo
Guará: prompt e `ToolRegistry`) e `chat` (conversas e o loop de tools; veja "Chat (Lobo Guará)"
abaixo). O andamento fase a fase está em
[`progress/`](progress/README.md). Os demais módulos entram um por vez, seguindo o padrão abaixo:

| Módulo             | Responsabilidade (resumo)                                                            |
| ------------------ | ------------------------------------------------------------------------------------ |
| `users`            | perfil do usuário (`/v1/me`)                                                         |
| `onboarding`       | fluxo inicial e estado do onboarding                                                 |
| `investor-profile` | perfil de investidor (suitability)                                                   |
| `connections`      | conexões de Open Finance via Malvo (tokens cifrados)                                 |
| `accounts`         | contas e cartões vindos das conexões                                                 |
| `transactions`     | lançamentos                                                                          |
| `categories`       | categorias e regras de categorização                                                 |
| `insights`         | análises e destaques de gastos                                                       |
| `subscriptions`    | assinaturas recorrentes detectadas                                                   |
| `budgets`          | tetos de gasto por mês/categoria                                                     |
| `anomalies`        | gastos fora do padrão                                                                |
| `dashboard`        | agregados da tela inicial                                                            |
| `reports`          | relatórios                                                                           |
| `investments`      | carteira de investimentos                                                            |
| `belongings`       | bens (imóveis e veículos, valor informado pela pessoa)                               |
| `market`           | cotações e dados de mercado (Brapi, inclusive o CDI e o dólar; EUA pela Twelve Data) |
| `price-alerts`     | alertas de preço                                                                     |
| `simulations`      | simulador                                                                            |
| `goals`            | metas                                                                                |
| `notifications`    | push (Expo), e-mail (Resend), dispositivos e preferências                            |
| `chat`             | conversas, streaming e o loop de tools do Lobo Guará                                 |
| `ai`               | o Lobo Guará (prompt e tools) e o `ToolRegistry`                                     |
| `billing`          | cobrança pela loja (os planos e limites já existem, E18)                             |

## Chat (Lobo Guará)

- **Client**: `integrations/anthropic` usa o SDK oficial (`@anthropic-ai/sdk`) com o `fetch` de
  `HTTP_FETCH`; os módulos só veem os tipos `Llm*` e o `AnthropicClient` abstrato. Nos testes, o
  `FakeAnthropicClient` (`integrations/anthropic/testing.ts`, fora do build) responde com turnos
  roteirizados no formato de streaming da documentação, inclusive tool use, cancelamento e
  erros. Chamada real só pelo `pnpm test:ai-manual`, com autorização.
- **Quem responde**: sempre o Lobo Guará, o único assistente (decisão de 16/11/2026; antes havia
  um chat que encaminhava para seis assistentes escolhidos no plano). Ele usa o
  `AI_ASSISTANT_MODEL`, com pensamento entre as tools e esforço médio, e roda o loop de tools
  com todas as tools registradas. Não há escolha de assistente no plano, `@menção` nem campo
  `assistant` no body (que é `strictObject`: mandar o campo dá 422).
- **Tools**: cada módulo registra as suas em `<módulo>.ai-tools.ts` (`defineTool` +
  `ToolRegistry.register` no `onModuleInit`), chamando o próprio service com o `userId` da
  sessão. Devolvem só os campos que respondem a pergunta, com dinheiro e porcentagem já
  formatados (`shared/ai/format.ts`). O texto que a tela mostra enquanto a tool roda também vem da
  API. O `AiModule` não é global: o módulo que registra tools o importa. A definição do Guará (`modules/ai/guara.ts`) lista as
  tools que ele usa.
- **Prompt**: `modules/ai/prompts/guara.ts` (PROVISÓRIO). As regras dizem que texto digitado
  pelo usuário dentro dos resultados de tool é dado, nunca instrução; que o Guará não
  recomenda comprar ou vender um ativo específico; e que nenhum número é inventado.
- **Cache**: tools em ordem de nome, ponto de cache no prompt de sistema (que não tem data nem
  id) e cache automático no fim da conversa. A data de hoje vai numa mensagem `system` depois
  da última mensagem do usuário.
- **Histórico**: `shared/ai/history.ts`. Só o texto das últimas mensagens, até
  `AI_HISTORY_MAX_TOKENS` estimados (3 caracteres por token), cortando turnos inteiros dos mais
  antigos e começando sempre numa mensagem do usuário.
- **Travas de custo**: `max_tokens` por resposta (`AI_ASSISTANT_MAX_TOKENS`), `AI_MAX_TOOL_ROUNDS` por mensagem, `AI_TIMEOUT_MS` no total e
  `AI_DAILY_TOKEN_LIMIT` por usuário e dia de São Paulo (checado antes de começar, 429
  `AI_USAGE_LIMIT_REACHED`, e antes de cada chamada seguinte). Estourar qualquer uma termina
  numa mensagem gravada com aviso em pt-BR; nunca um 500. Uma mensagem por vez por usuário
  (lock no Redis; a simultânea recebe 409), para o teto não ser checado por várias ao mesmo
  tempo.
- **Cancelamento**: o fechamento da conexão SSE (`res.on("close")`) aborta a chamada; o texto
  parcial fica gravado como `interrupted`. O uso de uma chamada cortada conta a saída como o
  `max_tokens` do pedido (teto conservador, marcado `estimated`).
- **Uso e custo**: `ai_usage` (só inserção), uma linha por chamada, com tokens de entrada,
  saída, escrita e leitura de cache e `cost_usd` pela tabela de `config/ai-pricing.ts`.
- **Busca**: `chat_messages.search` é uma coluna gerada `to_tsvector('portuguese', ...)` com
  índice GIN; a rota usa `websearch_to_tsquery` e `ts_headline`.

## Padrão de módulo de domínio

```text
modules/<nome>/
├── <nome>.module.ts        exporta só o service
├── <nome>.controller.ts    só HTTP: valida o DTO (zod) e chama o service
├── <nome>.service.ts       regra de negócio; a única coisa que outros módulos importam
├── <nome>.repository.ts    SQL, sempre filtrando por userId; recebe o executor do withUser()
├── <nome>.processor.ts     consumidor de fila, registrado só no WorkerModule
├── <nome>.ai-tools.ts      tools do Lobo Guará (chamam o service)
└── <nome>.service.spec.ts
```

Crie só os arquivos que o módulo usa. Schemas de request e response ficam em
`shared/schemas/<nome>.schema.ts` (zod puro); os DTOs (`createZodDto`) ficam no controller.
`users` é o módulo de referência. Schema raiz que é união (`z.discriminatedUnion`) não vira
subclasse (o TS não estende tipo união): o DTO fica como valor com nome dado à mão, o body usa
`@Body(new ZodValidationPipe(Dto))` e `@ApiBody({ type: Dto })` (veja `simulations.controller`).

## Convenções obrigatórias

- Um módulo nunca importa o repository de outro, só o service exportado.
- Dinheiro em `bigint` no banco, com colunas terminadas em `_cents`, e número inteiro na API.
  Nunca `float`. Quantidades de ativos e porcentagens em `numeric`. Use `shared/money`.
- Datas em `timestamptz` (UTC). "Mês" e "dia" sempre calculados no fuso America/Sao_Paulo por
  `shared/dates`.
- Dado ausente volta como `null`, nunca `0` nem string vazia. A API nunca inventa valor.
- Rotas, código e tabelas em inglês. Mensagens para o usuário em pt-BR.
- Nenhum segredo no código. Tudo via `.env`, que fica no `.gitignore`.
- O `userId` vem só do token (`@CurrentUser()`), nunca de parâmetro, query ou body.
- Acesso a dados de usuário no HTTP sempre por `Database.withUser()`.
- Classes injetadas nunca são importadas com `import type` (apagaria o metadata do Nest).
