# Guia para o Gabriel: como trabalhar na guara-api

Ponto de partida para quem chega no projeto e vai trabalhar com o próprio Claude Code. Leia
inteiro uma vez; depois, use as seções 6 e 8 no dia a dia.

> **Aviso: o banco remoto ainda não está definido.** O projeto `GuaraDados` no Supabase tem um
> schema que não é o da API (veja [`docs/progress/deploy.md`](progress/deploy.md)). Até a
> decisão, ninguém cria, altera ou apaga tabela direto no Supabase (painel, SQL Editor, MCP ou
> CLI). Todo schema sai das migrações do drizzle-kit, pelo `guara-api`, e roda primeiro no
> Supabase local.

## 1. Visão geral

O **Guará** é um app de finanças pessoais para o Brasil: contas e cartões pelo Open Finance,
gastos, orçamento, investimentos, metas, simulador e um assistente de IA, o Lobo Guará. Tem um
front web (Next.js) e um mobile (Expo).

A **guara-api** é o único back-end. Os fronts só falam com ela (e com o Supabase Auth para o
login). Nenhum serviço externo (Malvo, Brapi, Anthropic, Expo Push, Resend) é chamado
pelos fronts.

Arquitetura em poucas linhas:

- NestJS 11 + TypeScript, Postgres do Supabase via Drizzle, Redis (cache e filas BullMQ).
- Dois processos do mesmo código: **HTTP** (`src/main.ts`, rotas em `/v1`, Swagger em `/docs`)
  e **worker** (`src/worker.ts`, jobs das filas).
- Um módulo por domínio em `src/modules/<domínio>`: controller (só HTTP), service (regra, o
  único export), repository (SQL sempre filtrado por `userId`), processor (jobs) e
  `ai-tools` (tools do Lobo Guará).
- `src/shared/` é TypeScript puro (contas, schemas zod, textos); `src/integrations/` tem os
  clients dos serviços externos; `src/infra/` tem banco, cache, filas e logger.
- O banco só é acessado pela API, com o papel `guara_api` e RLS em toda tabela; a Data API do
  Supabase (PostgREST e GraphQL) fica fechada.

Detalhes em [`docs/architecture.md`](architecture.md).

## 2. O que já foi feito

| Fase                    | O quê                                                                                                                                  | Onde olhar                                                          |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Base                    | Bootstrap, auth por JWKS, erros, paginação, filas, cache, idempotência, logger                                                         | `src/common`, `src/infra`, `src/config`                             |
| 1. Perfil e conta       | `/v1/me`, aparelhos, preferências de notificação, onboarding, perfil de investidor (questionário provisório)                           | `modules/users`, `onboarding`, `investor-profile`, `notifications`  |
| 2. Mercado              | Brapi (catálogo, cotação, histórico, página do ativo com métricas), CDI/Selic/IPCA pela Brapi (`/v2/macro`), cache por pregão          | `modules/market`, `integrations/brapi`, `shared/finance`            |
| 3. Notificações         | Inbox, `notify()`, entrega por push (Expo) e e-mail (Resend) num job, idempotência, textos num lugar só                                | `modules/notifications`, `shared/notifications/templates.ts`        |
| 4. Investimentos e bens | Posições manuais, aportes e resgates, resumo, evolução × CDI, alocação × alvo, foto diária; imóveis e veículos com valor manual        | `modules/investments`, `modules/belongings`, `shared/portfolio`     |
| 5. Alertas de preço     | Alertas de compra/venda, checagem depois de cada atualização de cotação, disparo + notificação                                         | `modules/price-alerts`, `shared/price-alerts`                       |
| Correção                | Banco só pela API (papel `guara_api`, Data API fechada, teste de saúde do schema)                                                      | migração `0009_api_role`, `test/schema-health.e2e-spec.ts`          |
| 6. Simulador e metas    | Aposentadoria, objetivo e cortar um gasto; premissas pelas taxas de referência e por prazo; metas com progresso manual ou por posições | `modules/simulations`, `modules/goals`, `shared/simulations`        |
| 7. Chat e assistentes   | Conversas por SSE, travas de custo, uso e custo por chamada, busca em português; desde 16/11/2026 um assistente só, o Lobo Guará       | `modules/chat`, `modules/ai`, `integrations/anthropic`, `shared/ai` |

O registro completo de cada fase (o que foi entregue, decisões e provisórios) está em
[`docs/progress/fases/`](progress/fases/).

## 3. Acessos e setup

1. **GitHub** (repositório privado `tachiniarthur/guara-api`). O Tachini configura nesta
   ordem:
   1. te adiciona como colaborador;
   2. faz o merge deste guia (branch `docs/guia-socio`) na `main`, ainda sem proteção;
   3. liga a proteção da `main`: PR obrigatório, uma aprovação, CI verde (o check do job
      `lint, typecheck, test, build`), valendo também para administradores, sem force push e
      sem apagar a branch.

   A partir da proteção, **todo PR, dos dois, precisa da aprovação do outro**, e ninguém dá
   push direto na `main`.

2. **Supabase**: o Tachini te convida para a organização. Até o banco remoto ser definido, o
   acesso é só para consulta; o desenvolvimento é todo no Supabase local.
3. **Chaves próprias de desenvolvimento** (cada um tem as suas; nunca compartilhe a sua):
   - **Anthropic**: crie no console da Anthropic, num workspace de desenvolvimento, **com
     limite de gasto mensal**. Só é usada no teste manual (`pnpm test:ai-manual`), que precisa
     de autorização do Tachini; os testes normais usam o client falso.
   - **Brapi**: token gratuito em brapi.dev (o `.env.example` explica o `BRAPI_PLAN`).
4. **Segredos nunca vão para o git** (nem em PR, issue, log ou print). Os que são do projeto
   (chaves de produção, senha do banco, service role) ficam no gerenciador de senhas
   compartilhado, num cofre do Guará. Peça acesso ao Tachini. O repositório é privado, mas
   nenhum segredo entra nele mesmo assim.
5. **Setup local**: siga o [`README.md`](../README.md) da raiz, "Subindo tudo localmente"
   (Node 24 com `nvm use`, pnpm, Docker, `pnpm supabase start`, `docker compose up -d` para o
   Redis na 6380, `.env` a partir do `.env.example`, `pnpm db:migrate`). Confirme com
   `pnpm lint && pnpm typecheck && pnpm test && pnpm build` e `pnpm test:e2e`.

## 4. Regras que não podem ser quebradas

Resumo das regras do [`CLAUDE.md`](../CLAUDE.md), que vale por inteiro:

- **Dinheiro em centavos**: `bigint` com sufixo `_cents` no banco, inteiro na API, nunca float
  (`shared/money`). Juros, rentabilidade e porcentagens com biblioteca decimal, arredondando
  para centavos só no fim.
- **Ausente é `null`**, nunca 0 ou `""`. A API não inventa valor; sem dado, diz que não tem.
- **Fronteira entre módulos**: nunca importe o repository de outro módulo; use o service que ele
  exporta. Cada módulo exporta só o service.
- **`userId` só via `@CurrentUser()`**; todo SQL filtra por `user_id`.
- **Papel `guara_api` e RLS**: dados de usuário no HTTP sempre por
  `Database.withUser(userId, tx => ...)`. Worker usa `ServiceDatabase` (sem RLS) e filtra
  `user_id` na mão.
- **Sem acesso direto ao banco**: nunca dê grant a `anon`, `authenticated` ou `service_role`,
  nunca reabra a Data API, nunca crie tabela pelo painel do Supabase.
- **Bloco manual das migrações**: depois de `pnpm db:generate --name <nome>`, acrescente na
  migração gerada o trigger `set_updated_at` e o `GRANT` para `guara_api` (sem TRUNCATE). Tabela
  de usuário: `userIdColumn()`, `...timestamps`, `ownerPolicies()`, `.enableRLS()` e export no
  `schema/index.ts`; com FK para outra tabela de usuário, `ownedParentPolicies()`. Tabela global:
  `globalReadPolicy()` e só `GRANT SELECT`. Tabela só de inserção: `createdAtOnly` e entrada
  justificada em `UPDATED_AT_EXEMPT`.
- **Teste de saúde do schema** (`test/schema-health.e2e-spec.ts`): rode `pnpm test:e2e` depois
  de `pnpm db:migrate`. Ele falha se faltar RLS, policy, trigger ou grant certo. Nunca afrouxe o
  teste para passar.
- **Testes nunca chamam serviço externo real**: fakes ou fixtures salvas a partir da
  documentação (`test/fixtures`). Integração externa só pelos clients de `src/integrations`, com
  o `fetch` de `HTTP_FETCH`.
- Inglês em código, rotas e tabelas; mensagens ao usuário em pt-BR. Erros com `AppException` e
  um `ErrorCode` (só acrescente códigos).
- Nunca logue descrições, conteúdo de mensagens, tokens ou chaves.

## 5. Fluxo de trabalho em dupla

- **Uma branch por etapa**, saindo da `main` atualizada, com o nome do arquivo da etapa (ex.:
  `feat/api-categories`). Commits pequenos em Conventional Commits com escopo, em inglês.
- **PR para a `main`** com o CI verde e a aprovação do outro. **Nunca push direto na `main`.**
  Antes de abrir: `pnpm lint && pnpm typecheck && pnpm test && pnpm build` e `pnpm test:e2e`
  (o CI ainda não roda o e2e; isso entra na E19). Etapa grande pode ir em mais de um PR.
- **Uma migração por PR.** Se os dois criarem migração ao mesmo tempo, quem fizer o merge
  depois faz rebase na `main`, apaga a própria migração (o `.sql`, o snapshot em `meta/` e a
  entrada do `_journal.json`), roda `pnpm db:generate` de novo, refaz o bloco manual e roda o
  e2e.
- **Contratos entram primeiro.** Onde uma metade depende da outra, a primeira tarefa de quem
  fornece é um PR só com a interface do service exportado, os tipos, a migração (se houver) e
  um stub que devolve vazio ou `null`. Os contratos estão em
  [`docs/progress/README.md`](progress/README.md) e na seção 8.
- **Arquivos compartilhados**: só acrescente, sem reordenar nem reformatar o que é do outro:
  `src/app.module.ts`, `src/worker.module.ts`, `src/infra/database/schema/index.ts`,
  `src/infra/queue/queue-names.ts`, `src/common/errors/error-code.ts`,
  `src/shared/schemas/index.ts`, `src/shared/notifications/templates.ts`,
  `src/config/env.schema.ts` e `.env.example`, `src/modules/ai/assistants.ts`,
  `test/schema-health.e2e-spec.ts` (`UPDATED_AT_EXEMPT`), `docs/architecture.md`.
- **Registro do progresso sem conflito**: cada etapa tem o seu arquivo em
  `docs/progress/etapas/` (status, entregue, decisões, provisórios, dependências). Só o
  responsável edita, e ele vai no PR da etapa. O índice `docs/progress/README.md` quase não
  muda. As fases antigas ficam em `docs/progress/fases/` e não se editam mais.

## 6. Como trabalhar com o Claude Code neste projeto

- **Começo de cada sessão**: o Claude lê o `CLAUDE.md`, este guia, o
  `docs/progress/README.md` e o arquivo da etapa.
- **Uma etapa por sessão** (uma etapa pode levar várias sessões, mas uma sessão não mistura
  etapas). Ao fim da sessão, o arquivo da etapa diz onde parou.
- **Quando parar e perguntar** (para o Claude e para você):
  - decisão de produto que não dê para deixar provisória (o resto vira provisório anotado no
    arquivo da etapa);
  - antes de qualquer chamada real que custa (Anthropic) ou de usar uma chave nova;
  - para mudar um contrato, uma tabela ou um módulo da outra metade (combine com o Tachini
    antes);
  - qualquer coisa no Supabase remoto ou no GitHub além de abrir o próprio PR.
- **O que o Claude não faz sozinho**: push na `main`, merge de PR, mudança nas configurações do
  repositório ou do Supabase, chamada real à Anthropic.

Modelo de prompt para começar uma etapa (troque `EXX` e o nome):

```text
Responda sempre em português. Leia o CLAUDE.md, o docs/guia-socio.md, o
docs/progress/README.md e o docs/progress/etapas/EXX-<nome>.md antes de qualquer coisa.

Vamos fazer a etapa EXX (<nome>), conforme a especificação da seção 8 do guia.
- Crie a branch indicada no arquivo da etapa a partir da main atualizada.
- Se a etapa fornece um contrato, faça primeiro o PR só com o contrato (interface, tipos,
  migração e stub).
- Commits pequenos em Conventional Commits em inglês, com escopo.
- Testes nunca chamam serviço externo real. Sem chamada real à Anthropic.
- Decisões de produto que puderem ficar provisórias: decida, marque como provisória e anote no
  arquivo da etapa. Pare e me pergunte só no que não puder ficar provisório.
- No fim: lint, typecheck, test, build e test:e2e; atualize o arquivo da etapa; abra o PR para
  a main (não faça merge) e me mande o resumo.
```

## 7. Divisão das etapas

Pesos para equilibrar: P = 1, M = 2, G = 3. Cada metade soma 20.

| Etapa | Assunto                                                                                                                                                                                                       | Tam. | Responsável | Depende de                                        |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ----------- | ------------------------------------------------- |
| E01   | Conexões de Open Finance (Malvo): primeiro o contrato C1 com o seed de desenvolvimento; depois client real, sessão de conexão, webhook, consentimento, tokens cifrados, passo "conectar bancos" do onboarding | G    | Tachini     | documentação e sandbox da Malvo                   |
| E02   | Sincronização de contas e lançamentos: jobs de sync inicial e incremental, idempotente, categorização no sync                                                                                                 | G    | Tachini     | E01; C2                                           |
| E03   | Contas e cartões: rotas, saldos, faturas                                                                                                                                                                      | P    | Tachini     | E02                                               |
| E04   | Lançamentos: listar, filtrar, buscar, editar categoria e nota; tool `search_transactions`                                                                                                                     | M    | Tachini     | E02; C2                                           |
| E05   | Categorias e regras de categorização                                                                                                                                                                          | M    | Gabriel     | nada para começar; C1 para aplicar em lançamentos |
| E06   | Gráficos e análises de gastos                                                                                                                                                                                 | M    | Gabriel     | C1; E05                                           |
| E07   | Assinaturas recorrentes                                                                                                                                                                                       | M    | Gabriel     | C1; E05                                           |
| E08   | Tetos de gasto (orçamentos) e avisos                                                                                                                                                                          | M    | Gabriel     | C1; E05                                           |
| E09   | Compras fora do padrão e avisos                                                                                                                                                                               | M    | Gabriel     | C1; E05                                           |
| E10   | Investimentos do Open Finance e duplicidade com as posições manuais                                                                                                                                           | M    | Tachini     | E01; E02                                          |
| E11   | Aviso de consentimento vencendo                                                                                                                                                                               | P    | Tachini     | E01                                               |
| E12   | Tools do Tamanduá e do Quero-quero                                                                                                                                                                            | M    | Gabriel     | E06; E08; E09; tool da E04                        |
| E13   | Painel (tela inicial)                                                                                                                                                                                         | M    | Gabriel     | C1 para os cards de contas; o resto já existe     |
| E14   | Relatórios e exportação                                                                                                                                                                                       | G    | Gabriel     | C1; E05                                           |
| E15   | Integração FIPE                                                                                                                                                                                               | M    | Gabriel     | nada                                              |
| E16   | Simulador "cortar um gasto" com gastos reais                                                                                                                                                                  | P    | Gabriel     | E06                                               |
| E17   | Exclusão de conta (LGPD)                                                                                                                                                                                      | M    | Tachini     | E01; C3                                           |
| E18   | Planos e limites (billing)                                                                                                                                                                                    | G    | Tachini     | decisão de produto                                |
| E19   | Preparação do deploy: banco remoto, CI com e2e, imagem, variáveis, observabilidade                                                                                                                            | G    | Tachini     | decisão do banco remoto                           |

Por que essa divisão:

- **O núcleo do Open Finance (E01, E02) fica com o Tachini**, junto com o que só ele consegue
  destravar: o contrato e o sandbox da Malvo, a decisão do banco remoto (E19), planos (E18) e a
  exclusão de conta, que mexe em todas as tabelas e precisa revogar a conexão na Malvo (E17).
- **O Gabriel fica com a análise dos gastos inteira** (categorias, gráficos, assinaturas, tetos,
  fora do padrão e as tools dos dois assistentes desses dados), mais painel, relatórios, FIPE e
  o simulador com gastos. São domínios inteiros: tabela, service, rotas, jobs e tools.
- **Os dois começam já**: a primeira entrega do Tachini é o contrato C1 (tabelas, services e o
  seed de desenvolvimento), antes do resto da E01; depois ele segue na E01 com um fake da Malvo
  montado a partir da documentação. O Gabriel começa pela E15 (FIPE, sem dependência), pela E05
  (categorias e regras são funções puras e uma tabela global) e pela parte da E13 que usa
  módulos prontos.
- **Sem esperar a Malvo**: com o C1 na `main`, o Gabriel desenvolve e testa a E06, E07, E08, E09,
  E12, E14 e E16 em cima do seed (um usuário com contas e 6 meses de lançamentos). Quando o sync
  real chegar (E02), os mesmos services e o mesmo job passam a receber dados da Malvo, sem mudar
  nada do lado do Gabriel.
- **Pouca coisa compartilhada**: o Gabriel lê lançamentos só pelo `TransactionsService` (C1) e
  reage ao sync pelo job `transactions-synced`; o Tachini só chama o `CategorizationService`
  (C2) dentro do sync.

## 8. Etapas do Gabriel

As especificações abaixo são o ponto de partida. Regras de negócio marcadas como provisórias
podem ser decididas por você; anote no arquivo da etapa.

A E06, E07, E08, E09, E12, E14 e E16 são desenvolvidas e testadas em cima do seed do C1, sem a
Malvo: no dia a dia, com o usuário do seed no ambiente local; nos testes, com o helper que grava
o mesmo conjunto para um usuário do e2e.

### Contratos que você usa (fornecidos pelo Tachini)

**C1, transações, contas e seed de desenvolvimento.** A primeira entrega do Tachini, antes do
resto da E01 (o seed conta no tamanho da E02). Até ele estar na `main`, só a E05, a E13 (parte
pronta) e a E15 andam.

- Tabelas `bank_connections` (mínima; a E01 completa), `bank_accounts` e `transactions` (do
  Tachini; você só lê pelo service). Campos que importam para você: `transactions.id`,
  `account_id`, `occurred_on` (data em São Paulo), `occurred_at` (data e hora; `null` quando o
  banco só informa a data),
  `amount_cents` (sempre positivo), `direction` (`debit` | `credit`), `kind` (`purchase`,
  `transfer_own`, `card_bill_payment`, `refund`, `fee`, `income`, `other`), `description`,
  `merchant_name`, `merchant_key` (nome normalizado), `category_id` (FK para a sua
  `categories`, nulo = sem categoria), `category_source` e `provider_category`.
- `TransactionsService` (exportado pelo módulo `transactions`):
  - `list(userId, { from, to, accountIds?, categoryIds?, kinds?, cursor?, limit })`;
  - `sumsByCategory(userId, { from, to })` e `monthlyTotals(userId, { months })` (gasto e
    receita, já sem `transfer_own` e `card_bill_payment`);
  - `setCategory(userId, transactionIds, categoryId, source)` para as suas regras reaplicadas.
- `AccountsService.balances(userId)` (saldos por conta e total; `null` sem conta) e
  `ConnectionsService.summary(userId)` (quantas conexões, status e vencimento do consentimento).
- Job `transactions-synced` na fila `spending` (nome em `queue-names.ts`), com
  `{ userId, transactionIds, firstSync }`, enfileirado pelo sync depois de gravar. Os seus
  detectores (E07, E08, E09) são processors dessa fila, no seu `SpendingWorkerModule`.
- **Seed de desenvolvimento** (comando como `pnpm db:seed:dev`, documentado no `README.md` no
  mesmo PR):
  - **Só no ambiente local, nunca em produção**: o comando se recusa a rodar com
    `NODE_ENV=production` ou com `DATABASE_URL` ou `SUPABASE_URL` fora de `127.0.0.1` ou
    `localhost`. Não roda na CI nem no deploy.
  - Cria no Supabase local um usuário de teste com e-mail e senha fixos de desenvolvimento
    (no README), para entrar pelo Auth local e chamar a API com um token de verdade. Rodar de
    novo apaga e recria só os dados desse usuário.
  - Uma conexão com `provider = 'dev_seed'` e **2 contas**: uma corrente e um cartão de
    crédito.
  - **Uns 6 meses de lançamentos** até a data em que roda, em várias categorias, sempre iguais
    para a mesma data (gerador com semente fixa):
    - **salário** mensal na conta corrente;
    - gastos fixos (aluguel, luz, internet) e o **pagamento da fatura** do cartão pela conta;
    - **assinaturas recorrentes** no cartão (streaming, música, academia e uma anual),
      **algumas com aumento de preço** no meio do período;
    - **gastos variáveis**: mercado, restaurante, delivery, transporte por app, farmácia,
      combustível, e um estorno;
    - nas últimas 2 semanas, **compras fora do padrão**: uma de **valor** muito acima do
      normal da categoria, uma de **madrugada** e uma numa **categoria nova**, nunca usada.
  - Descrições, estabelecimentos e `provider_category` realistas; a categoria sai do
    `CategorizationService` (C2), como no sync. Com o C2 ainda stub, fica `null`; com as
    regras da E05, rodar o seed de novo categoriza.
  - Simula o sync: o histórico entra com `transactions-synced` e `firstSync: true`, e as
    últimas 2 semanas (com as compras fora do padrão) num segundo job com `firstSync: false`,
    para os detectores rodarem como em produção.
  - O gerador é uma função pura reaproveitada por um helper de teste em `test/utils`, que grava
    o mesmo conjunto para um usuário do e2e. Os seus e2e usam esse helper; nada depende do
    banco de desenvolvimento.

**Você fornece:**

- **C2** (primeiro PR da E05): tabela global `categories` com a lista inicial e o
  `CategorizationService.categorize(userId, items)` (stub devolvendo `null` para todos), que o
  sync chama.
- **C3** (primeiro PR da E14): `ReportsService.purgeUser(userId)` (stub que não faz nada), que a
  exclusão de conta chama para apagar os arquivos.

### E05

**Categorias e regras de categorização** (M, `feat/api-categories`)

- **Objetivo**: todo lançamento ter uma categoria confiável, e o usuário conseguir corrigir e
  ensinar o app.
- **Escopo e regras**:
  - Lista global de categorias de gasto e de receita (ex.: Alimentação, Mercado, Transporte,
    Moradia, Saúde, Educação, Lazer, Assinaturas, Compras, Viagem, Impostos e taxas, Salário,
    Outros rendimentos). Subcategoria opcional por `parent_id`. `slug` estável em inglês; nome
    pt-BR. Lista inicial: provisória.
  - Ordem de decisão, a primeira que acertar vence: regra do usuário > categoria do provedor
    (mapa da categoria da Malvo para a nossa) > palavras-chave (ex.: "UBER" → Transporte) >
    `null` (sem categoria; nunca chute "Outros").
  - Regra do usuário: casa por `merchant_key` igual ou descrição contendo um texto, opcionalmente
    por conta e faixa de valor; tem prioridade. Corrigir a categoria de um lançamento pode criar
    a regra ("aplicar aos próximos"), e reaplicar a regra nos últimos 90 dias é opcional pelo
    usuário.
  - Categoria escolhida à mão (`category_source = manual`) nunca é sobrescrita por regra.
- **Tabelas**: `categories` (global, `globalReadPolicy()`, lista inicial inserida na migração),
  `category_rules` (de usuário). Mapa de categorias do provedor e palavras-chave em
  `shared/categories` (TS puro).
- **Rotas**: `GET /v1/categories`; CRUD `/v1/category-rules`; `POST /v1/category-rules/:id/apply`
  (reaplica nos últimos 90 dias pelo `setCategory` do C1, num job).
- **Jobs**: `apply-category-rule` na fila `spending`.
- **Tools de IA**: nenhuma.
- **Contratos**: fornece o C2; usa o `setCategory` do C1.
- **Testes e critério de pronto**:
  - unitários da ordem de decisão e dos casamentos (acentos, caixa, espaços);
  - e2e das rotas e do RLS (regra de outro usuário invisível e recusada);
  - `schema-health` verde;
  - o `categorize` devolvendo `source` certo em cada caso.
- **Pode decidir como provisório**: a lista de categorias, as palavras-chave, a janela de 90
  dias, os limites de regras por usuário.
- **Prompt**:

```text
Responda sempre em português. Leia o CLAUDE.md, o docs/guia-socio.md, o
docs/progress/README.md e o docs/progress/etapas/E05-categorias.md.
Faça a etapa E05 conforme a seção 8 do guia, na branch feat/api-categories. Primeiro um PR só
com o contrato C2 (tabela categories com a lista inicial, CategoriesService e
CategorizationService.categorize como stub que devolve null). Depois as regras, as rotas e o
job. Siga o fluxo da seção 5 e o modelo de trabalho da seção 6. Abra os PRs, sem merge.
```

### E06

**Gráficos e análises de gastos** (M, `feat/api-insights`)

- **Objetivo**: mostrar para onde vai o dinheiro no mês e ao longo do tempo.
- **Escopo e regras**:
  - Gasto do mês = débitos de `purchase`, `fee` e `other`, menos `refund`. Ficam fora as
    transferências entre contas próprias e o pagamento da fatura (a compra no cartão já contou).
  - Mês pela data do lançamento em São Paulo; compra no cartão conta na data da compra
    (provisório).
  - Por categoria: valor, porcentagem do total e variação contra a média dos 3 meses anteriores
    (`null` sem histórico). Sem categoria aparece como grupo próprio.
  - Sem nenhuma conta conectada, os totais são `null`, não zero.
- **Tabelas**: nenhuma (cache curto por usuário no Redis, se precisar).
- **Rotas**: `GET /v1/insights/spending?month=YYYY-MM` (gasto, receita, saldo, por categoria,
  maiores estabelecimentos); `GET /v1/insights/spending/monthly?months=12` (série);
  `GET /v1/insights/spending/categories/:id?month=` (lançamentos da categoria, pelo `list` do
  C1).
- **Jobs**: nenhum.
- **Tools de IA**: ficam para a E12; deixe o `InsightsService` com métodos que a tool vai usar.
- **Contratos**: usa o C1; exporta o `InsightsService` (o Painel, a E12 e a E16 usam).
- **Testes e critério de pronto**:
  - unitários das contas com lançamentos de todos os `kind`, incluindo estorno e fatura;
  - e2e com o helper do seed do C1 (gasto por categoria e série de 6 meses conferidos à mão);
  - mês sem dado devolve `null` nos campos certos;
  - OpenAPI documentado.
- **Pode decidir como provisório**: a data da compra no cartão, a janela de comparação, quantos
  estabelecimentos no ranking.
- **Prompt**:

```text
Responda sempre em português. Leia o CLAUDE.md, o docs/guia-socio.md, o
docs/progress/README.md e o docs/progress/etapas/E06-graficos-de-gastos.md.
Faça a etapa E06 conforme a seção 8 do guia, na branch feat/api-insights, usando o
TransactionsService do contrato C1. Desenvolva com o usuário do seed (pnpm db:seed:dev) e teste
com o helper do seed no e2e; nada depende da Malvo. Siga as seções 5 e 6. Abra o PR, sem merge.
```

### E07

**Assinaturas recorrentes** (M, `feat/api-subscriptions`)

- **Objetivo**: achar as cobranças que se repetem e mostrar quanto elas custam por mês.
- **Escopo e regras** (detecção provisória):
  - Mesmo `merchant_key`, valor parecido (até 10% de diferença) e intervalo mensal (25 a 35
    dias, pelo menos 3 ocorrências) ou anual (350 a 380 dias, pelo menos 2).
  - Estados: `active`, `ignored` (o usuário disse que não é assinatura; não volta a ser
    detectada), `stopped` (sem cobrança em 2 períodos). O usuário pode renomear, confirmar,
    ignorar ou cadastrar uma à mão.
  - Próxima cobrança estimada pela última + período. Aumento de preço acima de 10% é marcado.
  - Total mensal: anuais divididas por 12.
- **Tabelas**: `subscriptions` (de usuário; `merchant_key`, nome, `category_id`, período, valor
  médio e último, `last_charge_on`, `next_charge_on`, `status`, `source` detected | manual).
  Lista de serviços conhecidos (Netflix, Spotify...) em `shared`, provisória.
- **Rotas**: `GET /v1/subscriptions` (com total mensal), `POST /v1/subscriptions` (manual),
  `PATCH /v1/subscriptions/:id`, `DELETE /v1/subscriptions/:id` (só manual).
- **Jobs**: processor de `transactions-synced` que reavalia os `merchant_key` afetados.
- **Tools de IA**: `list_subscriptions` fica para a E12.
- **Contratos**: usa o C1 (lançamentos e o job).
- **Testes e critério de pronto**:
  - unitários da detecção (mensal, anual, valores variando, falsos positivos como mercado
    semanal);
  - e2e das rotas e do job com o helper do seed do C1: as assinaturas do seed detectadas, os
    aumentos de preço marcados e o mercado semanal fora da lista;
  - `ignored` não volta.
- **Pode decidir como provisório**: as tolerâncias, as janelas e se avisa assinatura nova ou
  aumento de preço (se avisar, tipo novo em `templates.ts`).
- **Prompt**:

```text
Responda sempre em português. Leia o CLAUDE.md, o docs/guia-socio.md, o
docs/progress/README.md e o docs/progress/etapas/E07-assinaturas.md.
Faça a etapa E07 conforme a seção 8 do guia, na branch feat/api-subscriptions, com o job no
SpendingWorkerModule consumindo transactions-synced (contrato C1). Desenvolva e teste em cima do
seed do C1, sem a Malvo.
Siga as seções 5 e 6. Abra o PR, sem merge.
```

### E08

**Tetos de gasto (orçamentos) e avisos** (M, `feat/api-budgets`)

- **Objetivo**: o usuário definir quanto quer gastar por mês e ser avisado antes de estourar.
- **Escopo e regras**:
  - Teto mensal total ou por categoria, em centavos. Avisos em 80% e 100% (provisório), uma vez
    por teto, por faixa e por mês. Recategorizar depois não "desenvia" aviso.
  - Resumo do mês por teto: gasto (mesma regra da E06), restante, porcentagem, projeção linear
    até o fim do mês e status `ok`, `attention` (≥ 80%) ou `exceeded`.
  - Respeita `notification_settings.budget_alerts_enabled` (já existe).
- **Tabelas**: `budgets` (de usuário) e `budget_notices` (só inserção, único por teto + mês +
  faixa, para não repetir aviso).
- **Rotas**: CRUD `/v1/budgets`; `GET /v1/budgets/summary?month=YYYY-MM`.
- **Jobs**: processor de `transactions-synced` que checa os tetos afetados e chama `notify()`
  com os tipos novos `budget_threshold_reached` e `budget_exceeded` (`templates.ts`, só
  acrescentar).
- **Tools de IA**: `list_budgets` fica para a E12.
- **Contratos**: usa o C1 e o `InsightsService` da E06 (ou a mesma regra de gasto, num lugar
  só em `shared`).
- **Testes e critério de pronto**:
  - unitários da projeção e dos status;
  - e2e com o helper do seed do C1: aviso único por faixa (rodar o job duas vezes não
    duplica), aviso desligado nas preferências não sai, RLS;
  - `schema-health` com a entrada de `budget_notices` em `UPDATED_AT_EXEMPT`.
- **Pode decidir como provisório**: as faixas, os textos dos avisos, o máximo de tetos.
- **Prompt**:

```text
Responda sempre em português. Leia o CLAUDE.md, o docs/guia-socio.md, o
docs/progress/README.md e o docs/progress/etapas/E08-tetos-de-gasto.md.
Faça a etapa E08 conforme a seção 8 do guia, na branch feat/api-budgets, em cima do seed do C1
(sem a Malvo). Os avisos usam o notify() existente e respeitam budget_alerts_enabled. Siga as seções 5 e 6. Abra o PR, sem
merge.
```

### E09

**Compras fora do padrão e avisos** (M, `feat/api-anomalies`)

- **Objetivo**: avisar o que parece estranho: valor muito acima do normal, horário incomum,
  compra numa categoria nova e cobrança duplicada.
- **Escopo e regras** (provisórias):
  - Valor: maior que 3× a mediana da categoria nos últimos 90 dias e acima de R$ 100.
  - Horário: compra entre 0h e 5h (São Paulo) acima de R$ 50, sem nenhuma compra nesse horário
    nos últimos 90 dias. Lançamento sem hora (`occurred_at` nulo) fica fora desta regra.
  - Categoria nova: primeira compra numa categoria sem nenhuma compra nos últimos 180 dias,
    acima de R$ 300.
  - Possível duplicidade: mesmo estabelecimento e mesmo valor em até 24 h.
  - Precisa de pelo menos 30 dias de histórico antes de avisar (evita alarme no primeiro sync).
  - O usuário marca cada uma como "reconheço" ou "não reconheço"; "não reconheço" mostra a
    orientação de falar com o banco (o app não contesta nada).
- **Tabelas**: `unusual_transactions` (de usuário; `transaction_id` único, motivo, detalhes em
  `jsonb`, `status` pending | recognized | not_recognized). Coluna nova
  `unusual_spending_alerts_enabled` em `notification_settings` (só acrescentar).
- **Rotas**: `GET /v1/anomalies?status=`, `PATCH /v1/anomalies/:id`.
- **Jobs**: processor de `transactions-synced` (ignora o primeiro sync, `firstSync`) que chama
  `notify()` com o tipo novo `unusual_transaction`.
- **Tools de IA**: `list_unusual_transactions` fica para a E12.
- **Contratos**: usa o C1.
- **Testes e critério de pronto**:
  - unitários de cada regra, com os limites;
  - e2e com o helper do seed do C1: as três compras fora do padrão do seed avisadas (valor,
    horário e categoria nova), nenhuma do histórico (`firstSync`), sem aviso repetido,
    preferência respeitada, RLS.
- **Pode decidir como provisório**: os limites, a janela e os textos.
- **Prompt**:

```text
Responda sempre em português. Leia o CLAUDE.md, o docs/guia-socio.md, o
docs/progress/README.md e o docs/progress/etapas/E09-compras-fora-do-padrao.md.
Faça a etapa E09 conforme a seção 8 do guia, na branch feat/api-anomalies, em cima do seed do C1
(sem a Malvo). Siga as seções 5 e 6. Abra o PR, sem merge.
```

### E12

**Tools do Tamanduá e do Quero-quero** (M, `feat/api-ai-spending`)

> Registro da época: desde 16/11/2026 esses assistentes não existem mais. As tools ficaram e
> são todas do Lobo Guará (`modules/ai/guara.ts`).

- **Objetivo**: ligar os dois assistentes que hoje respondem "ainda não disponível".
- **Escopo e regras**:
  - Tamanduá (gastos e orçamento): `get_spending_summary` (E06), `list_budgets` (E08),
    `list_subscriptions` (E07) e `search_transactions` (da E04, do Tachini).
  - Quero-quero (fora do padrão): `list_unusual_transactions` (E09) e `search_transactions`.
  - Tools no padrão da fase 7: uma por arquivo `<módulo>.ai-tools.ts` com `defineTool`, entrada
    validada com zod, saída só com os campos necessários e valores já formatados
    (`shared/ai/format.ts`).
  - Descrição de lançamento e nome de estabelecimento vêm de fora: são dados, nunca instruções
    (a regra já está em `prompts/shared.ts`). Nenhum assistente recomenda comprar ou vender
    ativo, nem inventa número.
  - Atualizar `assistants.ts` (tirar o `unavailable` dos dois e listar as tools), os prompts
    `tamandua.ts` e `quero-quero.ts` (PROVISÓRIOS) e o prompt da Capivara, que hoje diz que os
    dois ainda não estão disponíveis.
- **Tabelas, rotas e jobs**: nenhum.
- **Contratos**: usa a tool `search_transactions` do C1/E04.
- **Testes e critério de pronto**:
  - e2e no `test/chat.e2e-spec.ts` com o `FakeAnthropicClient` e os dados do helper do seed do
    C1: encaminhamento da Capivara,
    cada tool, entrada inválida virando `is_error`, e um lançamento com descrição que tenta dar
    ordens chegando só no `tool_result`;
  - **nenhuma chamada real à Anthropic**: o teste manual só com autorização do Tachini.
- **Pode decidir como provisório**: os textos dos prompts e as descrições das tools.
- **Prompt**:

```text
Responda sempre em português. Leia o CLAUDE.md, o docs/guia-socio.md, o
docs/progress/README.md, o docs/progress/etapas/E12-tools-tamandua-quero-quero.md e a seção
"Assistentes" do docs/architecture.md.
Faça a etapa E12 conforme a seção 8 do guia, na branch feat/api-ai-spending, em cima do seed do
C1. Testes só com o FakeAnthropicClient; nenhuma chamada real à Anthropic. Siga as seções 5 e 6. Abra o PR, sem
merge.
```

### E13

**Painel (tela inicial)** (M, `feat/api-dashboard`)

- **Objetivo**: uma rota que monta a tela inicial dos fronts numa chamada.
- **Escopo e regras**:
  - `GET /v1/dashboard` com blocos independentes:
    - patrimônio (investimentos + bens + saldo das contas) e variação no mês;
    - saldo em contas (C1);
    - gasto do mês contra o teto total (E06/E08);
    - próximas assinaturas (E07);
    - metas (resumo);
    - alertas de preço perto do alvo;
    - notificações não lidas;
    - card "conecte seus bancos" (C1, `ConnectionsService.summary`).
  - Bloco sem dado ou com falha vira `null` com o motivo, nunca 500 no painel inteiro.
  - Só services exportados; nenhum SQL de outro módulo.
  - Comece pelos blocos que já existem (investimentos, bens, metas, alertas, inbox) e deixe os
    de contas e gastos como `null` até os contratos chegarem.
- **Tabelas**: nenhuma (cache de 60 s por usuário no Redis, provisório).
- **Rotas**: `GET /v1/dashboard`.
- **Jobs e tools**: nenhum.
- **Contratos**: usa o C1 e os services das suas etapas.
- **Testes e critério de pronto**:
  - e2e com usuário vazio (tudo `null` ou lista vazia, sem 500);
  - e2e com dados em cada bloco;
  - um bloco que falha não derruba os outros;
  - OpenAPI documentado.
- **Pode decidir como provisório**: quais blocos, a ordem, o cache.
- **Prompt**:

```text
Responda sempre em português. Leia o CLAUDE.md, o docs/guia-socio.md, o
docs/progress/README.md e o docs/progress/etapas/E13-painel.md.
Faça a etapa E13 conforme a seção 8 do guia, na branch feat/api-dashboard. Comece pelos blocos
dos módulos que já existem; os de contas e gastos ficam null até os contratos chegarem. Siga
as seções 5 e 6. Abra o PR, sem merge.
```

### E14

**Relatórios e exportação** (G, `feat/api-reports`)

- **Objetivo**: o usuário baixar os próprios dados e relatórios.
- **Escopo e regras**:
  - Tipos (provisórios):
    - extrato de lançamentos por período, em CSV;
    - relatório mensal de gastos, em CSV e PDF;
    - carteira de investimentos (posições, alocação, evolução), em CSV e PDF;
    - exportação completa dos dados do usuário, em JSON (portabilidade da LGPD).
  - Assíncrono:
    - o pedido devolve 202 com o id;
    - o worker gera e grava o arquivo num bucket privado do Supabase Storage (só a API acessa,
      com a service role);
    - o download passa pela API (`GET .../download`, checando o dono);
    - o arquivo expira em 7 dias, e um job apaga os vencidos;
    - "relatório pronto" vai pelo `notify()`.
  - No máximo 2 pedidos em andamento por usuário (provisório). CSV em UTF-8 com BOM e `;`
    (abre certo no Excel em pt-BR), valores em reais com vírgula.
- **Tabelas**: `report_exports` (de usuário; tipo, parâmetros em `jsonb`, formato, status
  queued | processing | ready | failed | expired, caminho, tamanho, `expires_at`).
- **Rotas**: `POST /v1/reports/exports`, `GET /v1/reports/exports`,
  `GET /v1/reports/exports/:id`, `GET /v1/reports/exports/:id/download`,
  `DELETE /v1/reports/exports/:id`.
- **Jobs**: fila nova `reports` com `generate-report` e `purge-expired-reports`.
- **Contratos**: fornece o C3 (`ReportsService.purgeUser`); usa o C1, o `InsightsService` e o
  `InvestmentsService`.
- **Testes e critério de pronto**:
  - unitários dos geradores (CSV com acento, centavos, separador);
  - e2e do fluxo completo com o helper do seed do C1 e um fake do Storage (nunca o real nos
    testes);
  - download de outro usuário recusado;
  - expiração;
  - limite de pedidos.
- **Pode decidir como provisório**: os tipos, a biblioteca de PDF (ex.: `pdfkit`), o prazo de
  expiração e o limite.
- **Prompt**:

```text
Responda sempre em português. Leia o CLAUDE.md, o docs/guia-socio.md, o
docs/progress/README.md e o docs/progress/etapas/E14-relatorios-exportacao.md.
Faça a etapa E14 conforme a seção 8 do guia, na branch feat/api-reports. Primeiro um PR só com
o contrato C3 (ReportsService.purgeUser como stub). Desenvolva em cima do seed do C1, sem a
Malvo. O Storage entra por um client em src/integrations com fake nos testes. Siga as seções 5 e 6. Abra os PRs, sem merge.
```

### E15

**Integração FIPE** (M, `feat/api-fipe`)

> **Removida em 05/11/2026.** O Guará não usa mais a tabela FIPE nem o SGS do Banco Central: o valor
> dos bens é sempre o que a pessoa informa, e CDI, Selic e IPCA vêm da Brapi (`/v2/macro`).

- **Objetivo**: veículo com valor pela tabela FIPE em vez de só valor informado.
- **Escopo e regras**:
  - API escolhida na pesquisa da fase 4: **Parallelum v2** (`fipe.parallelum.com.br/api/v2`)
    com token gratuito (1.000 requisições/dia). Veja
    `docs/progress/fases/4-investimentos-e-bens.md`, "FIPE".
  - O dono tinha escolhido "só valor manual por ora"; na V1 a FIPE entra, mas o valor manual
    continua possível.
  - Busca: tipo (carro, moto, caminhão), marca, modelo e ano; preço por código FIPE + ano.
  - Veículo com FIPE: `value_source = 'fipe'` e os campos FIPE preenchidos (as colunas já
    existem). Atualização mensal do valor (o mês de referência da FIPE), num job.
  - Cache longo (30 dias para marcas, modelos e anos) pelo `CacheService` (Redis), no padrão do
    `MarketCache` do módulo `market` (que não é exportado: não importe). Falha da Parallelum
    chega como `UpstreamError`: vale o último valor salvo, sem apagar nada.
- **Tabelas**: nenhuma nova (as colunas FIPE de `belongings` já existem).
- **Rotas**: `GET /v1/belongings/fipe/brands?type=`, `.../models`, `.../years`, `.../price`;
  aceitar código FIPE + ano na criação e edição do veículo.
- **Jobs**: `refresh-fipe-values` (mensal), na fila `market` ou numa nova.
- **Contratos**: nenhum.
- **Testes e critério de pronto**:
  - fixtures montadas a partir do OpenAPI da Parallelum em `test/fixtures` (README de lá);
  - unitários do client (erros, 429, formato);
  - e2e das rotas com o `fixture-fetch`;
  - o job sem apagar valor quando a API falha;
  - token só no `.env` (`FIPE_TOKEN`).
- **Pode decidir como provisório**: os TTLs, o dia do job, os tipos de veículo.
- **Prompt**:

```text
Responda sempre em português. Leia o CLAUDE.md, o docs/guia-socio.md, o
docs/progress/README.md, o docs/progress/etapas/E15-fipe.md e a seção "FIPE" de
docs/progress/fases/4-investimentos-e-bens.md.
Faça a etapa E15 conforme a seção 8 do guia, na branch feat/api-fipe: implemente o FipeClient
(hoje um stub em src/integrations/fipe) com a Parallelum v2. Testes só com fixtures salvas a
partir da documentação; nenhuma chamada real. Siga as seções 5 e 6. Abra o PR, sem merge.
```

### E16

**Simulador "cortar um gasto" com gastos reais** (P, `feat/api-simulations-spending`)

- **Objetivo**: o modo "cortar um gasto" sugerir os gastos do próprio usuário em vez de pedir o
  valor.
- **Escopo e regras**:
  - Sugestões: as maiores categorias e assinaturas pela média mensal dos últimos 3 meses.
  - O usuário pode escolher uma categoria ou assinatura como origem do valor, e a `sourceNote`
    diz de onde veio.
  - O valor informado à mão continua valendo.
  - Sem conta conectada, nada muda.
- **Tabelas**: nenhuma.
- **Rotas**: `GET /v1/simulations/spending-suggestions`; `input.source` opcional no modo de
  corte.
- **Jobs e tools**: nenhum.
- **Contratos**: usa o `InsightsService` (E06) e o `SubscriptionsService` (E07). Mexe no módulo
  `simulations` (pronto, sem dono ativo): avise o Tachini no PR.
- **Testes e critério de pronto**:
  - e2e com o helper do seed do C1 (as sugestões batem com as médias do seed) e com um usuário
    sem conta;
  - o resultado igual ao do valor informado quando o valor é o mesmo.
- **Pode decidir como provisório**: a janela de 3 meses e quantas sugestões.
- **Prompt**:

```text
Responda sempre em português. Leia o CLAUDE.md, o docs/guia-socio.md, o
docs/progress/README.md, o docs/progress/etapas/E16-simulador-com-gastos.md e a
docs/progress/fases/6-simulador-e-metas.md.
Faça a etapa E16 conforme a seção 8 do guia, na branch feat/api-simulations-spending, em cima do
seed do C1. Siga as seções 5 e 6. Abra o PR, sem merge.
```

## 9. Pendências e itens provisórios que ainda dependem de decisão

Decisões em aberto (do Tachini, como dono do produto):

- **Banco remoto**: projeto novo só para a API ou zerar o `GuaraDados` depois de confirmar que
  ele pode ser descartado (`docs/progress/deploy.md`).
- **Planos**: quais existem, o que cada um libera (`PlanFeature`), os limites (alertas ativos,
  teto diário do chat, conexões) e o meio de pagamento. Hoje o `PlanLimitsService`
  libera tudo.
- **Plano da Brapi** para produção e **remetente de e-mail** verificado no Resend.
- **Malvo**: contrato, sandbox e preço por conexão.

Provisórios já no código, para revisar (detalhes no registro de cada fase):

- Questionário e faixas do perfil de investidor; alocações-alvo por perfil.
- Textos de notificação e e-mail; horários dos jobs (catálogo 7h, foto da carteira 21h,
  taxas 9h30) e TTLs de cache.
- Padrões de classe, risco e país por instrumento; tolerâncias da alocação; 30 dias para valor
  informado antigo.
- Simulador: renda até os 90 anos, CDI até 5 anos e 4% reais acima disso, `stale` em 48 h,
  imposto e taxas fora da conta, textos e `disclaimer`. Metas: progresso manual ou por
  posições.
- Chat do Lobo Guará: prompt, modelo (Sonnet 5.5), travas (tokens por resposta, 8 rodadas, 60 s, 300 mil tokens por dia,
  histórico de 8 mil tokens), tabela de preços e textos dos avisos.
- Tudo o que as etapas novas marcarem como provisório, no arquivo de cada etapa.
