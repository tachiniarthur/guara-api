# Arquitetura da guara-api

## Visão geral

O Guará é um app de finanças pessoais para o Brasil: contas via Open Finance, gastos, tetos de
gasto, investimentos, alertas de preço, simulador, metas e assistentes de IA. A `guara-api` é o
único back-end. Web (Next.js) e mobile (Expo) só falam com ela; Malvo, Brapi, Claude, FIPE,
Expo Push e Resend são chamados apenas daqui.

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

|             | HTTP (`main.ts`)                                         | Worker (`worker.ts`)                                     |
| ----------- | -------------------------------------------------------- | -------------------------------------------------------- |
| Módulo raiz | `AppModule`                                              | `WorkerModule`                                           |
| Entrada     | requisições em `/v1`                                     | jobs das filas                                           |
| Banco       | `Database.withUser()` (papel `authenticated`, RLS ativo) | `ServiceDatabase` (sem RLS, filtro manual por `user_id`) |
| Filas       | só produz                                                | produz e consome (`*.processor.ts`)                      |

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
│   ├── plans/                  PlanLimitsService, @RequiresFeature()
│   ├── errors/                 ErrorCode, AppException, filtro global
│   └── http/                   paginação por cursor, interceptor de Idempotency-Key
├── infra/
│   ├── database/               Database (withUser), ServiceDatabase, schema/, migrations/
│   ├── queue/                  nomes das filas, opções padrão, producers, processor do system
│   ├── cache/                  Redis (CacheService)
│   ├── crypto/                 AES-256-GCM para tokens do Open Finance
│   └── logger/                 pino com redação
├── integrations/               clients externos (interface + implementação); `http.ts` com o
│                               fetch injetável (recusa tudo em teste) e `UpstreamError`
├── shared/                     TS puro, sem Nest: money, dates, schemas zod
└── modules/                    módulos de domínio
```

`shared/` não pode depender do Nest nem de nada de `src/` fora dela: vai virar `packages/types` e
`packages/utils`, compartilhados com os fronts.

## Autenticação

O login acontece no Supabase Auth pelo front. A API só valida o access token, com um guard global
(`JwtAuthGuard`):

- **jwks** (padrão, recomendado pelo Supabase): chaves assimétricas ES256/RS256 de
  `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`, com cache em memória e nova busca quando
  aparece um `kid` desconhecido (rotação).
- **secret** (alternativa): JWT secret legado (HS256), via `SUPABASE_JWT_VERIFICATION=secret`.

O token precisa ter emissor e audiência corretos, `role = authenticated` e `sub` em UUID. Rotas
abertas usam `@Public()`; o `userId` vem só de `@CurrentUser()`.

## Banco e RLS

- Toda tabela de usuário tem `user_id → auth.users (on delete cascade)`, `created_at` e
  `updated_at` em `timestamptz`, RLS ligado e quatro policies (`select/insert/update/delete`)
  com `user_id = (select auth.uid())`, geradas por `ownerPolicies()`.
- `Database.withUser(userId, fn)` abre uma transação, faz `set local role authenticated` e grava
  `request.jwt.claims`, então o RLS vale dentro da API. Os repositories também filtram por
  `user_id` (defesa em profundidade).
- `ServiceDatabase` é a conexão dos workers: ignora o RLS e exige filtro manual por `user_id`.
- `updated_at` é mantido pelo trigger `public.set_updated_at()`.
- `DATABASE_POOL_MODE` diz como a conexão chega ao Postgres: `session` (padrão; direta ou
  Session pooler) ou `transaction` (Transaction pooler, porta 6543). No modo transação o
  postgres-js roda sem prepared statements, e o código não pode depender de estado de sessão
  nem mandar SQL sem parâmetros fora de transação: o pooler não suporta o pipelining que o
  postgres-js faz com elas. Por isso o `ping()` do health roda numa transação. O `withUser()`
  só usa `set local` e `set_config(..., true)`, que valem até o fim da transação.
- O papel `authenticated` recebe só `SELECT, INSERT, UPDATE, DELETE` (sem `TRUNCATE`, que ignora
  o RLS). O papel `anon` não tem acesso às tabelas.
- Tabelas globais (sem `user_id`, como o catálogo de ativos) têm RLS e a policy de leitura
  `globalReadPolicy()`; `authenticated` só tem SELECT nelas e quem escreve é o worker.
- Tabelas só de inserção (eventos, snapshots, entregas) têm só `created_at`, sem trigger, e
  ficam listadas, com justificativa, em `UPDATED_AT_EXEMPT` no teste de saúde do schema.
- Trigger e grants são escritos à mão na migração. O e2e `test/schema-health.e2e-spec.ts` confere
  pelo `pg_catalog` que toda tabela do `public` tem RLS, as quatro policies de dono (se tiver
  `user_id`) ou a de leitura global (se não tiver), o trigger de `updated_at` (salvo as
  exceções) e nenhum TRUNCATE/REFERENCES/TRIGGER para `authenticated`.

## Filas

- Nomes de filas e jobs ficam em `infra/queue/queue-names.ts`.
- Padrão: 5 tentativas, backoff exponencial a partir de 5 s, limpeza de jobs antigos.
- Producers podem ser usados nos dois processos; processors são registrados só no `WorkerModule`.
- Fila de exemplo: `system`, job `ping`.
- Fila `market`: `sync-asset-catalog` (todo dia às 7h de SP) e `refresh-quotes` (no intervalo
  de atualização do plano da Brapi). Jobs recorrentes são agendados na subida do worker com
  `upsertJobScheduler` (idempotente) e desligados com `SCHEDULER_ENABLED=false`.
- Fila `notifications`: `send-notification` (jobId `notification-{id}`, enfileirado pelo
  `Notifier.notify()`) e `check-push-receipts` (15 min depois do envio).
- Fila `portfolio`: `snapshot-portfolio` (todo dia às 21h de SP; foto diária do patrimônio).
- Alertas de preço não têm fila própria: o `PriceAlertsChecker` ouve o `refresh-quotes` pelo
  `QuotedSymbolsRegistry` e dispara cada alerta numa transação com o `notify()`.
- Módulo que precisa reagir a cotações novas (carteira, alertas) registra, no worker, uma
  fonte de tickers e um ouvinte em `QuotedSymbolsRegistry`, em vez de o mercado importá-lo.

## Erros

Toda resposta de erro tem o formato `{ "error": { "code", "message", "details" } }`. Os códigos
estão em `ErrorCode` e são estáveis (só se adiciona, nunca se renomeia): `BAD_REQUEST`,
`UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION_ERROR` (422, com `details.issues`),
`PLAN_LIMIT_REACHED`, `CONFLICT`, `INTERNAL_ERROR` e `UPSTREAM_UNAVAILABLE` (503: um serviço
externo falhou e não havia cópia em cache). Erros 5xx nunca expõem detalhes internos.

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
`price-alerts` (com `PriceAlertsWorkerModule` no worker) e as interfaces de `ai`. O andamento fase a fase está em
[`progress.md`](progress.md). Os demais módulos entram um por vez, seguindo o padrão abaixo:

| Módulo             | Responsabilidade (resumo)                                 |
| ------------------ | --------------------------------------------------------- |
| `users`            | perfil do usuário (`/v1/me`)                              |
| `onboarding`       | fluxo inicial e estado do onboarding                      |
| `investor-profile` | perfil de investidor (suitability)                        |
| `connections`      | conexões de Open Finance via Malvo (tokens cifrados)      |
| `accounts`         | contas e cartões vindos das conexões                      |
| `transactions`     | lançamentos                                               |
| `categories`       | categorias e regras de categorização                      |
| `insights`         | análises e destaques de gastos                            |
| `subscriptions`    | assinaturas recorrentes detectadas                        |
| `budgets`          | tetos de gasto por mês/categoria                          |
| `anomalies`        | gastos fora do padrão                                     |
| `dashboard`        | agregados da tela inicial                                 |
| `reports`          | relatórios                                                |
| `investments`      | carteira de investimentos                                 |
| `belongings`       | bens (veículos via FIPE, imóveis etc.)                    |
| `market`           | cotações e dados de mercado (Brapi; CDI pelo SGS do BCB)  |
| `price-alerts`     | alertas de preço                                          |
| `simulations`      | simulador                                                 |
| `goals`            | metas                                                     |
| `notifications`    | push (Expo), e-mail (Resend), dispositivos e preferências |
| `chat`             | conversas com os assistentes                              |
| `ai`               | `AgentTool`, `ToolRegistry` e o loop dos assistentes      |
| `billing`          | planos e cobrança                                         |

## Padrão de módulo de domínio

```text
modules/<nome>/
├── <nome>.module.ts        exporta só o service
├── <nome>.controller.ts    só HTTP: valida o DTO (zod) e chama o service
├── <nome>.service.ts       regra de negócio; a única coisa que outros módulos importam
├── <nome>.repository.ts    SQL, sempre filtrando por userId; recebe o executor do withUser()
├── <nome>.processor.ts     consumidor de fila, registrado só no WorkerModule
├── <nome>.ai-tools.ts      tools dos assistentes (chamam o service)
└── <nome>.service.spec.ts
```

Crie só os arquivos que o módulo usa. Schemas de request e response ficam em
`shared/schemas/<nome>.schema.ts` (zod puro); os DTOs (`createZodDto`) ficam no controller.
`users` é o módulo de referência.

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
