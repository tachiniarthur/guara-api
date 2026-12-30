# guara-api: guia para sessões do Claude

API NestJS 11 do Guará (finanças pessoais, Brasil). Único back-end dos fronts web e mobile.
Detalhes em `docs/architecture.md`; setup local em `README.md`. **Antes de escrever código, leia
`docs/padroes-de-codigo.md`** (camadas, contrato, nomes, segurança).

## Antes de mexer

- Node 24 (`source ~/.nvm/nvm.sh && nvm use`) e pnpm. Projeto independente, com git próprio
  (`guara-folder/` não é monorepo).
- Verificação de cada mudança: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
  `pnpm test:e2e` precisa de `pnpm supabase start` e `docker compose up -d` (Redis na 6380).
- Commits em Conventional Commits com escopo: `feat(api): ...`, `chore(api): ...`.
- Dados fictícios: `pnpm db:seed` (um usuário) e `pnpm db:seed:personas` (9 usuários com rendas,
  planos e históricos diferentes; veja `docs/personas.md`). Num banco remoto exigem confirmação
  explícita (`--allow-remote`); nunca rode contra produção.
- Trabalho em dupla, uma etapa por branch e por PR: leia `docs/guia-socio.md` e o arquivo da
  etapa em `docs/progress/etapas/` (só o responsável edita; o índice é
  `docs/progress/README.md`). Nunca crie tabela direto no Supabase: todo schema sai das
  migrações do drizzle-kit.

## Regras

- Dois processos: `main.ts`/`AppModule` (HTTP) e `worker.ts`/`WorkerModule` (filas). Processors
  só no `WorkerModule`.
- Módulo de domínio: `module`, `controller` (só HTTP), `service` (regra; único export),
  `repository` (SQL com filtro por userId), `processor`, `ai-tools`, `service.spec`. Crie só o
  que usar. Referência: `src/modules/users`.
- Nunca importe o repository de outro módulo; use o service exportado.
- Rotas por tela do site: `src/modules/screens/<tela>` (`/v1/screens/...`), com valor bruto e texto
  pronto de `shared/format`. As rotas antigas são do app mobile: só acrescente campo, nunca tire.
- `userId` só via `@CurrentUser()`. Rotas abertas com `@Public()`; rota nova aberta ou sem plano
  precisa entrar nas listas de `test/access-control.e2e-spec.ts`.
- Rota que custa caro ou grava uma linha a cada pedido leva `@DailyUserLimit(nome, máximo)`. O limite
  por minuto já é global (`UserRateLimitGuard`).
- Planos (E18): toda rota exige plano em vigor (402 `SUBSCRIPTION_REQUIRED`), menos as
  `@WithoutPlan()`. Limite de recurso só pelo `PlanLimitsService` (`common/plans`), nunca com
  número solto no módulo; o catálogo fica em `shared/plans`. Nos e2e, `users.create()` dá o Pro;
  `create({ plan: "basic" })` ou `{ plan: null }` para testar limites.
- O banco só é acessado pela API, pelo papel dedicado `guara_api` (NOLOGIN, migração
  `0009_api_role`). A Data API do Supabase (PostgREST e GraphQL) fica fechada: `[api]` desligada
  no `supabase/config.toml` e nenhum privilégio para `anon`, `authenticated` ou `service_role`
  em tabela, view, sequência ou função do `public`, nem policy para eles. Nunca dê grant a esses
  papéis nem reabra a Data API; o front só fala com o Supabase Auth.
- Dados de usuário no HTTP: `Database.withUser(userId, tx => repo.x(tx, userId, ...))` (faz
  `set local role guara_api` e grava as claims; o `auth.uid()` funciona).
  Workers: `ServiceDatabase` (sem RLS), sempre `where user_id = ...` na mão.
- Pooler em modo transação (`DATABASE_POOL_MODE=transaction`): nada de estado de sessão (`set`
  sem `local`, advisory lock de sessão, `listen`, tabela temporária) e nada de SQL sem parâmetros
  fora de transação (o postgres-js faz pipelining dela e o Supavisor trava); use
  `db.transaction()`. `test/pooler.e2e-spec.ts` cobre o `withUser()` nesse modo.
- Tabela de usuário nova: `userIdColumn()`, `...timestamps`, `ownerPolicies()` e `.enableRLS()`
  no schema (as policies já saem para `guara_api`); na migração gerada, acrescente trigger
  `set_updated_at` e `GRANT` para `guara_api` (sem TRUNCATE). Exporte no `schema/index.ts`. Se
  ela tem FK para outra tabela de usuário e a API pode inserir, some `ownedParentPolicies()`: a
  checagem de FK não passa pelo RLS e aceitaria apontar para o pai de outra conta (`nullable`
  para FK opcional, `name` quando há dois pais).
- Tabela global (sem `user_id`): `globalReadPolicy()` e `.enableRLS()`; na migração, só
  `GRANT SELECT` para `guara_api`. Quem escreve é o worker.
- Função nova no `public`: `REVOKE ALL ... FROM PUBLIC` não é mais preciso (default privileges),
  mas o `GRANT EXECUTE` é só para `guara_api`. `security definer` sempre com `SET search_path = ''`.
- Tabela só de inserção (eventos, snapshots, entregas): `createdAtOnly` no lugar de
  `timestamps`, sem trigger, e uma entrada justificada em `UPDATED_AT_EXEMPT` no teste. A rede de segurança desse passo
  manual é `test/schema-health.e2e-spec.ts`: ele lê o `pg_catalog` e falha, com tabela e regra,
  se faltar RLS, policy (de dono ou de leitura global) ou trigger, se `guara_api` tiver
  TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ou escrita em tabela global, se uma policy valer para
  outro papel ou se `anon`, `authenticated` ou `service_role` tiver qualquer privilégio no
  `public`. `test/data-api.e2e-spec.ts` confirma pelo HTTP que PostgREST e GraphQL não
  alcançam nenhuma tabela. Rode `pnpm test:e2e` depois de `pnpm db:migrate`; não afrouxe o teste para passar.
- Limite por quantidade: conte dentro da transação da criação, depois de `lockUserResource`.
- Endereço de banco, Redis ou Supabase fora da máquina: confira com `isLocalUrl`
  (`src/config/local-hosts.ts`). Os e2e e os seeds recusam endereço remoto.
- Dinheiro: `bigint` + sufixo `_cents` no banco, inteiro na API, nunca float (`shared/money`).
  Quantidades e porcentagens: `numeric`.
- Datas: `timestamptz`; mês/dia em America/Sao_Paulo via `shared/dates`.
- Paginação por cursor com timestamp: ordene e compare por `date_trunc('milliseconds', ...)`
  (o `Date` do JS perde os microssegundos); veja o comentário de `toCursorPage`.
- Ausente = `null` (nunca 0 ou ""). A API não inventa valor.
- Inglês em rotas, código e tabelas; mensagens ao usuário em pt-BR.
- Erros: lance `AppException` com um `ErrorCode` (códigos são estáveis; só adicione).
- Validação: schema zod em `shared/schemas` + `createZodDto` no controller + `@ZodResponse`.
  Não use `.meta({ id })` no schema raiz de um DTO (quebra o `cleanupOpenApiDoc`). Raiz em
  união: DTO como valor com nome à mão e pipe no `@Body` (padrão em `simulations.controller`).
- `shared/` é TS puro: nada de Nest nem imports de fora dela.
- Nunca logar `description`, `content`, tokens ou chaves (o logger redige, mas não passe adiante).
- Segredos só no `.env`. Integrações externas só pelos clients de `src/integrations`, com o
  `fetch` de `HTTP_FETCH` (em `NODE_ENV=test` ele recusa qualquer chamada). Testes usam fixtures
  de `test/fixtures` (e2e: `test/utils/fixture-fetch.ts` no lugar do `HTTP_FETCH`).
- Chat: um assistente só, o **Lobo Guará** (sem turma de bichos, escolha de assistentes no plano
  nem `@menção`, desde 16/11/2026; não reintroduza). Tools em `<módulo>.ai-tools.ts` (só campos
  necessários, valores formatados), prompt em `modules/ai/prompts/guara.ts` (PROVISÓRIO) e a
  lista de tools dele em `modules/ai/guara.ts` (tool nova entra nela). Testes
  só com o `FakeAnthropicClient`; chamada real à Anthropic (`pnpm test:ai-manual`) só com
  autorização do dono do projeto, mostrando antes quantas chamadas e o custo estimado.
- Falha de serviço externo chega como `UpstreamError`; o service decide entre `null`, cópia em
  cache (`MarketCache.remember`) ou `UPSTREAM_UNAVAILABLE`.
- Não use `import type` para classes injetadas (o ESLint já está configurado para isso).
- Layout das telas (`modules/layouts`): a API só guarda a disposição dos blocos (`jsonb`); o site
  usa `columns` (largura) e o app `minHeight` (altura); `size` é legado. Campo novo no bloco:
  publique a API antes dos fronts (o schema é `strictObject`). Detalhes em `docs/architecture.md`
  ("Layout das telas").
- Gastos futuros (`modules/planned-expenses`): projeção só de meses depois do atual; o mês atual
  mostra sempre o gasto real. Detalhes em `docs/architecture.md` ("Gastos futuros e projeção").
