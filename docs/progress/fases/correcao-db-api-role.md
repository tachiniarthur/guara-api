# Correção `fix/db-api-role`: banco só pela API (concluída)

Pedido do dono: fechar o acesso direto ao banco em duas camadas.

- **Papel próprio da API.** Migração `0009_api_role`: `guara_api` NOLOGIN, concedido ao
  usuário da `DATABASE_URL` com `SET TRUE, INHERIT FALSE`. O `withUser()` faz
  `set local role guara_api` e mantém as claims em `request.jwt.claims`. Para o `auth.uid()`
  funcionar, `guara_api` herda de `authenticated` (`INHERIT TRUE, SET FALSE`): o `USAGE` no
  schema `auth` é do `authenticated` e o `postgres` não consegue concedê-lo a outro papel
  (testado). Por isso `authenticated` não pode ter nada no `public`, nem policy.
- **Policies e grants** de todas as tabelas passaram para `guara_api` (`ownerPolicies()`,
  `globalReadPolicy()`, `ownedParentPolicies()`; drizzle-kit gerou os `ALTER POLICY`), com os
  mesmos privilégios que `authenticated` tinha. O trigger `price_alerts_guard` (fase 5) agora
  vale para `guara_api`.
- **Revogação:** `anon`, `authenticated` e `service_role` perderam tudo no `public` (tabelas,
  sequências e funções; `PUBLIC` também nas funções). Default privileges do `postgres`: objetos
  novos no `public` não nascem com grant para esses papéis, e função nova não é executável por
  `PUBLIC` em nenhum schema. Os do `supabase_admin` o `postgres` não altera (só valem para
  objeto criado pela plataforma); o teste de saúde pega se algo assim aparecer.
- **`claim_push_token`** (security definer): mantida, porque o RLS não deixa apagar o token de
  outra conta; `EXECUTE` só para `guara_api`. O `auth.uid()` dela vem das claims que o
  `withUser()` grava a partir do JWT já verificado.
- **Teste de saúde do schema:** falha se `anon`, `authenticated` ou `service_role` tiver
  qualquer privilégio (inclusive por coluna) em tabela, view, sequência ou função do `public`,
  ou se uma policy valer para outro papel que não `guara_api`; regras de dono, leitura global e
  privilégios proibidos (agora com `MAINTAIN`, que o PG 17 dava em algumas tabelas) valem para
  `guara_api`. Controles negativos para cada regra e para os default privileges.
- **Novo e2e `test/data-api.e2e-spec.ts`:** cria um usuário no Auth local, faz login, refresh e
  JWKS, chama `/v1/me` com o token real (verificador JWKS de verdade); confirma que nenhuma
  tabela responde no PostgREST (com token de usuário e com a chave secreta, com e sem
  `Accept-Profile`), na lista OpenAPI, no INSERT, na RPC e no GraphQL; e que os papéis do
  PostgREST recebem `42501` em todas as tabelas e na RPC direto no banco (com controle
  negativo). Os e2e de isolamento pela API continuam.
- **Supabase local:** `schemas = []` e `[api] enabled = false`. Achado: lista vazia sozinha
  não basta, o PostgREST volta para o padrão dele e expõe `public` (testado: a OpenAPI
  respondia 200; só os revokes barravam as tabelas). Com a Data API desligada, `/rest/v1` e
  `/graphql/v1` dão 503 no Kong e o Auth segue no ar. Também `auto_expose_new_tables = false`.
- **Produção:** passo a passo no README, seção "Deploy" (Dashboard → Integrations → Data API:
  tirar os schemas expostos, desligar "Automatically expose new tables" e "Enable Data API";
  conferir com `curl`). Não foi aplicado em nenhum projeto remoto.
- **Redis:** `restart: unless-stopped` no `docker-compose.yml`.

Decisão tomada sem perguntar: `service_role` também perdeu os privilégios no `public` (a API
não usa a chave secreta contra o PostgREST, só no Auth), coerente com "o banco só é acessado
pela API". Se algum dia precisar, é um `GRANT` explícito numa migração.

## Provisório para revisar

- Textos da recusa (condição já satisfeita) e do alerta disparado (`templates.ts`, fase 3).
- Limite de alertas ativos por plano: ainda sem planos (`limit: null`).
- Regra de 2 ciclos para considerar a cotação antiga.

## Depende da Malvo (fora desta fase)

- Nada.
