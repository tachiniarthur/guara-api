# Deploy

O que vale fora da máquina local: o banco remoto, o ambiente de teste no Render e o que falta
antes da produção de verdade.

## Estado do banco remoto `GuaraDados` (27/10/2026)

Decisão de 27/10/2026: o `GuaraDados` (Supabase, São Paulo, Postgres 17) é o banco da API. O
desenho antigo (feito pelo app mobile) foi apagado, com cópia guardada fora do git, e o banco
recebeu as migrações do drizzle (`0000` a `0023`). O `ref` do projeto e as chaves ficam fora do
repositório: consulte no painel.

- RLS em todas as tabelas; policies só para `guara_api`; `anon` e `authenticated` sem nenhum
  privilégio no `public`.
- Ainda conferir no painel: Data API fechada (passo 3 abaixo), chaves legadas, Auth (passo 8).
- Migrações novas: `pnpm db:migrate` com a `DATABASE_URL` do remoto, só a partir da `main`.

## Ambiente de teste no Render (plano gratuito)

Escolha de 27/10/2026: testar no plano gratuito do Render e, depois, ir para o pago ou outro
serviço. O `render.yaml` da raiz cria tudo (Blueprint).

**O que ele cria:** o serviço web `guara-api` (imagem do `Dockerfile`, região Virgínia) com o
worker no mesmo processo (`RUN_WORKER_IN_PROCESS=true`) e o Redis `guara-redis` (Key Value
gratuito, 25 MB, `noeviction`, só acessível de dentro do Render).

**Passo a passo:**

1. **Acesso ao repositório:** o Render precisa do app dele instalado no GitHub com acesso ao
   `tachiniarthur/guara-api`. Como o repositório é do Tachini, é ele quem aprova a instalação
   (ou cria a conta do Render e convida o Gabriel para o workspace).
2. **[Render]** New → Blueprint → escolher o repositório. O Render lê o `render.yaml` e pede
   os valores marcados `sync: false`:
   - `DATABASE_URL`: a do Session pooler do `GuaraDados` (botão **Connect** do Supabase,
     porta 5432 do pooler, usuário `postgres.<ref>`), a mesma das migrações;
   - `SUPABASE_URL`: `https://<ref>.supabase.co`;
   - `SUPABASE_SERVICE_ROLE_KEY`: uma secret key (`sb_secret_...`) criada em Project Settings
     → API Keys;
   - `BRAPI_TOKEN` e `ANTHROPIC_API_KEY`: opcionais (em branco, cotações só dos tickers de
     teste da Brapi e chat sem resposta do modelo). A chave da Anthropic do teste deve ter
     limite de gasto no console.
3. **Conferir:** `GET https://<serviço>.onrender.com/v1/health` responde
   `{"status":"ok","checks":{"database":"up","redis":"up"}}`.
4. **Versão nova:** cada push na `main` faz deploy sozinho. Migração nova roda **antes**, pelo
   `pnpm db:migrate` contra o remoto.

**Limites do gratuito (aceitos para teste):**

- Dorme depois de 15 minutos sem requisição; a primeira requisição depois leva cerca de 1
  minuto. Dormindo, os jobs agendados (cotações, avisos) também param.
- O Redis gratuito fica só em memória: um reinício perde a fila e o cache (os jobs agendados
  são recriados na subida).
- Não há região na América do Sul: cada consulta ao banco em São Paulo faz ida e volta à
  Virgínia (dezenas a centenas de ms por requisição).
- 750 horas por mês por workspace, uma instância, sem worker separado.

**Plano sem pagamento:** o `render.yaml` liga `ALLOW_PLAN_SELF_SERVICE=true`, então escolher o
plano no app ativa na hora. Em produção, essa variável fica `false`.

**Dados de exemplo:** o `render.yaml` também liga `ALLOW_DEMO_DATA=true`. Enquanto o Open Finance
e as cotações pagas não estão ligados, `POST /v1/me/demo-data` preenche a conta de quem está logado
(banco falso com conta, poupança, cartão e 6 meses de lançamentos; carteira com um ano de
histórico; bens, metas, tetos, alertas, simulações e, se ainda não houver, perfil de investidor e
taxas de referência). Gravar de novo troca tudo; `DELETE` apaga. Só sai o que é manual ou do banco
falso, nunca o que veio do Open Finance. `GET` diz se o ambiente oferece (`available`) e se a conta
está com eles (`seeded`), para o site e o app mostrarem o botão. Em produção, `false` (403).

**Para a produção:** API e worker em processos separados (`node dist/main` e
`node dist/worker`, com `RUN_WORKER_IN_PROCESS=false` e `REQUIRE_EXTERNAL_KEYS=true`), Redis
persistente e um host perto de São Paulo.

## Passo a passo do banco remoto (referência)

No `GuaraDados`, os passos 1, 4 e 5 já foram feitos em 27/10/2026 (caminho B). Falta conferir
os outros.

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
