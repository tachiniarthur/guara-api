# Antes do primeiro deploy

O que só vale em produção e ainda não foi feito. Nada foi executado no projeto remoto: a
inspeção abaixo foi só de leitura (MCP do Supabase, consultas `select` ao catálogo e `GET`s
públicos do Auth).

## Estado do projeto remoto `GuaraDados` (conferido em 2026-10-23)

Postgres 17, criado em 2026-10-19. O `ref` do projeto e as chaves ficam fora do repositório
(que é público): consulte no painel.

- **O banco não está vazio e não é o schema da API.** Tem 9 migrações aplicadas fora do
  drizzle (`base`, `open_finance`, `open_finance_fk_indexes`, `spending_alerts`, `investments`,
  `goals_simulations`, `chat`, `review_gaps` e `user_identity_fields`, a última em 2026-10-22) e
  55 tabelas no `public` com outro desenho (`assets` em vez de `asset_catalog`, `cdi_rates` em
  vez de `reference_rates`, `ai_usage_events`/`ai_usage_months` em vez de `ai_usage`,
  `goal_movements` em vez de `goal_positions`, além de tabelas de Open Finance, orçamento e
  LGPD). Há linhas de teste em quase todas e 1 usuário no Auth. Nada no `guara-folder` gerou esse
  schema; a origem está sendo apurada. As migrações do drizzle colidiriam com ele (`profiles`,
  `goals`, `simulations`, `conversations`, `chat_messages`, `price_alerts`, `positions`...).
- **Data API ligada**: o PostgREST responde 200 nas tabelas do `public` (só o RLS segura os
  dados). `anon` e `authenticated` têm os grants padrão do Supabase (384 cada no `public`).
  O endpoint GraphQL responde, mas sem a extensão `pg_graphql` instalada.
- **Papel `guara_api` inexistente** (nenhuma migração da API foi aplicada).
- **JWT**: assinado por chave assimétrica ES256 (JWKS com uma chave EC P-256), como a API
  espera (`SUPABASE_JWT_VERIFICATION=jwks`).
- **Chaves de API**: há a publicável nova (`sb_publishable_...`), mas a `anon` legada (JWT
  HS256) continua ativa.
- **Login**: só e-mail; cadastro aberto, confirmação de e-mail exigida. Nenhum provedor externo.
- **Advisors**: proteção contra senha vazada desligada (WARN; só existe no plano Pro); duas
  tabelas com RLS e sem policy (`bank_connection_secrets`, `user_tax_ids`); 60 índices sem uso
  (esperado sem tráfego).
- Extensões instaladas: `pgcrypto`, `uuid-ossp`, `pg_trgm`, `pg_stat_statements`,
  `supabase_vault`.

## Decisão pendente: qual projeto vira o banco da API

Nenhum schema é criado direto no Supabase: tudo sai das migrações do drizzle-kit, pelo
`guara-api`. As duas opções:

- **A. Projeto novo só para a API.** Não depende de descobrir quem usa o `GuaraDados` e não
  arrisca apagar trabalho de ninguém. Custa um projeto a mais enquanto o `GuaraDados` existir.
- **B. Zerar o `GuaraDados`**, só depois de confirmar que o schema e os dados podem ser
  descartados. Mantém o `ref` e as configurações de Auth já feitas.

## Passo a passo para conectar ao `guara-api` (vale para A e B)

Marcação: **[painel]** Dashboard do Supabase, **[CLI]** Supabase CLI (`pnpm supabase ...`),
**[drizzle-kit]** scripts `pnpm db:*` do `guara-api`, **[host]** onde a API e o worker rodam.

1. **Ter um banco vazio.**
   - A: **[painel]** criar o projeto em `sa-east-1`. Na criação, desmarcar **Enable Data API**
     e **Automatically expose new tables**, se o formulário oferecer.
   - B: **[CLI]** `supabase link --project-ref <ref>`, guardar uma cópia
     (`supabase db dump --linked -f guaradados-schema.sql` e
     `supabase db dump --linked --data-only -f guaradados-data.sql`, fora do git) e só então
     `supabase db reset --linked --no-seed`. O `guara-api` não tem `supabase/migrations`, então
     o reset só apaga o que foi criado no banco. Depois, **[painel]** conferir que o `public`
     ficou sem tabelas e apagar o usuário de teste em Authentication → Users (a documentação do
     reset não diz se ele mexe no Auth).
2. **Chaves de assinatura do JWT** **[painel]** Project Settings → JWT Keys: a chave em uso
   tem de ser assimétrica (ECC P-256). No `GuaraDados` já está. Projeto ainda no secret legado:
   **Migrate JWT secret** e rotacionar para a chave nova.
3. **Fechar a Data API** **[painel]**: seguir o `README.md` da raiz, seção "Fechar a Data API no projeto
   Supabase" (Exposed schemas vazio, Automatically expose desligado, Enable Data API desligado,
   `pg_graphql` desligada).
4. **Conexão** **[painel]** botão **Connect**: copiar a string da conexão direta
   (`db.<ref>.supabase.co:5432`, só IPv6 sem o add-on de IPv4) ou do Session pooler
   (`aws-...pooler.supabase.com:5432`, IPv4, usuário `postgres.<ref>`). Nunca o Transaction
   pooler (6543): API e worker são processos longos e usam `DATABASE_POOL_MODE=session` (a
   validação do env recusa a 6543 nesse modo).
5. **Migrações** **[drizzle-kit]** de uma máquina com acesso ao banco, com a `DATABASE_URL` do
   passo 4 (usuário `postgres`):
   - `pnpm install` e `pnpm db:migrate`. A `0009` cria o `guara_api` e o concede a quem roda;
     por isso é o mesmo usuário da API.
   - Política para as próximas: passo próprio do deploy, rodado uma vez, antes de subir a
     versão nova; API e worker não migram na subida (várias instâncias disputariam a mesma
     migração); migração compatível com a versão no ar (primeiro acrescenta, remove depois).
   - Nunca aplicar migração pelo painel, pelo SQL Editor ou pelo MCP: criaria um segundo
     histórico, fora do `drizzle.__drizzle_migrations`.
6. **Conferir o banco** **[painel]** Advisors (Security e Performance) sem alertas de RLS ou
   de grants, e **[host]** os `curl` do `README.md` da raiz (Data API sem 200; login, refresh e JWKS
   funcionando). A garantia de grants e policies continua sendo o `test/schema-health` na CI,
   contra o banco local com as mesmas migrações; ele não roda contra produção.
7. **Chaves de API** **[painel]** Project Settings → API Keys: criar uma secret key
   (`sb_secret_...`) para a `SUPABASE_SERVICE_ROLE_KEY` da API; os fronts usam só a publicável.
   Depois que nenhum cliente usar as legadas (indicador de último uso na mesma página),
   desativar `anon` e `service_role`.
8. **Auth** **[painel]**:
   - Authentication → URL Configuration: Site URL e redirect URLs dos fronts.
   - Authentication → Emails/SMTP: SMTP próprio (o padrão do Supabase tem limite baixo de envio),
     com o mesmo domínio verificado no Resend.
   - Providers → Email: proteção contra senha vazada (exige plano Pro) e política de senha.
9. **Variáveis da API e do worker** **[host]**: `DATABASE_URL`, `DATABASE_POOL_MODE=session`,
   `SUPABASE_URL`, `SUPABASE_JWT_VERIFICATION=jwks`, `SUPABASE_SERVICE_ROLE_KEY` (secret key),
   `CORS_ORIGINS` com os domínios dos fronts, uma `ENCRYPTION_KEY` própria
   (`openssl rand -base64 32`) e as obrigatórias em produção: `BRAPI_TOKEN`,
   `ANTHROPIC_API_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `EXPO_ACCESS_TOKEN`.
10. **Subir e conferir** **[host]**: API e worker (`SCHEDULER_ENABLED=true` no worker); `GET
/v1/health`; depois da primeira sincronização, `GET /v1/simulations/defaults` com as três
    taxas (a `reference_rates` começa vazia e, até lá, o simulador pede as premissas com 422).

## Demais itens do deploy

- **E-mail**: definir o remetente (`EMAIL_FROM`) e verificar o domínio no Resend.
- **Plano da Brapi**: o free não aguenta a carteira de muitos usuários (1 ticker por chamada,
  15 mil chamadas/mês); decidir o plano e ajustar `BRAPI_PLAN` (tabela da fase 2).
- **Redis de produção**: persistente e com `maxmemory-policy noeviction` (o BullMQ perde jobs
  se o Redis despejar chaves), como no `docker-compose.yml`. A API usa o mesmo Redis para
  cache, idempotência e o lock de mensagem do chat.
- **Anthropic**: chave de produção própria, com limite de gasto no console, separada das
  chaves de desenvolvimento.
