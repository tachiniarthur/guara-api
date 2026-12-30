# Auditoria de segurança (guara-api)

Base: OWASP Top 10:2025, OWASP API Security Top 10:2023 e ASVS 5.0 nível 2. Todos os arquivos do
código final foram relidos por inteiro. Nenhum ataque foi testado fora do ambiente local.
Não existe `docs/auditoria` neste repositório, então não havia achado anterior para reverificar.

**Resultado:** nenhuma rota devolve ou altera dado de outra conta. Foram 23 achados na revisão
(Fase 1) e 32 na auditoria (Fase 3); A4, A5 e A9 são os mesmos API-125, API-120 e API-118. Todos
estão corrigidos, justificados ou, quando dependem de configuração de produção, de migração ou de
decisão de produto, em [pendencias.md](pendencias.md).

| Severidade | Fase 1 | Fase 3 | Corrigidos | Justificados ou em pendencias.md |
| ---------- | -----: | -----: | ---------: | -------------------------------: |
| Crítica    |      0 |      0 |          0 |                                0 |
| Alta       |      4 |      1 |          5 |                                0 |
| Média      |     11 |      9 |         16 |                                4 |
| Baixa      |      8 |     15 |         17 |                                6 |
| Informação |      0 |      7 |          2 |                                5 |

## O que foi conferido

- **Acesso.** As 168 rotas foram listadas a partir do contrato (abaixo). 3 são públicas, 22 pedem
  login e 143 pedem login e plano. `test/access-control.e2e-spec.ts` lê o contrato e falha se uma
  rota nova abrir sem estar nas listas. Posse: RLS por `Database.withUser` e filtro por `user_id`
  no SQL; id de outra pessoa responde 404 (testes com duas contas nos e2e das rotas com id).
- **Banco.** RLS, policies, triggers e privilégios conferidos por `test/schema-health.e2e-spec.ts`,
  que agora também acusa policy permissiva a mais e chave estrangeira sem policy do pai.
- **Entrada.** Todo corpo e consulta passa por zod (`strictObject`); não há SQL montado com texto
  da pessoa (busca escapa `%` e `_`); HTML de e-mail e PDF escapa os valores; CSV neutraliza
  fórmulas; ids são uuid; caminho no Storage sai do id do usuário e do pedido.
- **Sessão.** Assinatura, emissor, audiência, papel e vencimento do JWT; troca de algoritmo é
  recusada; chaves fora do ar respondem 503, não 401.
- **Exposição.** Log sem parâmetros de SQL, corpo, busca, token ou chave; erro 5xx sem detalhe;
  respostas com `Cache-Control: no-store`; só campos declarados no schema saem.
- **Configuração.** Helmet, CORS por lista, Swagger fora de produção, TLS exigido fora da máquina
  local, Docker sem root, ações do CI fixadas por SHA.
- **Regras de negócio.** Tetos contados na mesma transação da criação, com trava por usuário;
  valores e datas com faixa; cota por minuto e por dia; chat com uma mensagem por vez.
- **Semgrep** (regras de TypeScript, Node, OWASP, segredos, Docker e GitHub Actions): 69 avisos no
  código final, todos lidos. O único marcado como erro (`useless-ternary` em
  `src/common/auth/token-verifier.ts:61`) é falso positivo. Os demais são HTML com escape já
  aplicado, mensagem de script local e imagens Docker sem digest.
- **Dependências** (`pnpm audit`): nenhuma vulnerabilidade em produção (eram 5). 5 moderadas só de
  desenvolvimento (`esbuild` do drizzle-kit, `glob` e `minimatch`), que exigem versão major.
- **Segredos.** Nenhum segredo real no código nem nos arquivos versionados. A
  chave de assinatura local (`supabase/signing_keys.json`) é gerada na máquina de cada um e está no
  `.gitignore`.

Skills pedidas e não disponíveis aqui (`typescript-security-review`, `ecc-security-review`,
`sharp-edges`, `differential-review`, `semgrep`, `supply-chain-risk-auditor`, `fp-check`,
`variant-analysis` e o agente `typescript-security-expert`): a verificação de cada uma foi feita à
mão, com o binário do Semgrep, `pnpm audit`, busca de variantes de cada achado confirmado e leitura
do diff da branch.

## Fase 3: achados da auditoria

Linhas do código depois da correção.

### Alta

- **C1** · `src/shared/subscriptions/detect.ts` (`upcomingChargeOn`), `src/modules/subscriptions/subscriptions.service.ts:35`
  - **Exploração:** uma assinatura manual com data de cobrança muito antiga (ex.: ano 100) fazia a
    conta andar mês a mês até hoje, em cada leitura e para cada assinatura. Algumas dezenas delas
    seguravam o processo inteiro, para todos os usuários.
  - **Correção:** o cálculo salta direto para o mês certo e cada conta guarda até 200 assinaturas
    manuais. Teste com data do ano 100. Variantes procuradas em todos os laços por data (metas,
    gastos futuros, simulador): só a de metas existia (C3).

### Média

- **C2** · `src/modules/market/quotes.service.ts:83-89`: pedidos simultâneos do mesmo ticker
  disparavam uma busca cada, e uma conta podia gastar a cota mensal da fonte de cotações.
  **Correção:** buscas iguais viram uma só e há teto diário por conta. O orçamento mensal global
  está em pendencias.md.
- **A1** · `src/infra/database/database.ts:29`: a conexão com um banco remoto não exigia TLS; quem
  estivesse no caminho leria os dados. **Correção:** `ssl: "require"` fora de host local.
- **A2** · `src/modules/health/health.service.ts`: `/v1/health` é pública e cada chamada usava uma
  conexão do banco e uma do Redis. **Correção:** a conferência vale por 3 s e é compartilhada.
- **A3** · `src/common/http/idempotency.interceptor.ts:28`: chaves de idempotência sem limite
  enchiam o Redis (24 h cada). **Correção:** até 1.000 por conta por dia.
- **A4 (API-125)** · `src/bootstrap/configure-http-app.ts`: o número de proxies confiáveis precisa
  ser conferido em produção. **Situação:** pendencias.md.
- **A5 (API-120)** · `src/modules/users/login.service.ts`: o login sai com o IP da API e divide a
  cota por IP do Supabase. **Situação:** pendencias.md (configuração do projeto).
- **B1** · `src/modules/subscriptions/subscriptions.service.ts:35`: assinaturas manuais sem teto.
  **Correção:** 200 por conta (409).
- **B2** · `src/modules/reports/reports-purger.ts:44`, `src/modules/users/account-deletion.service.ts`:
  um relatório gerado durante a exclusão da conta podia ficar no Storage. **Correção:** segunda
  limpeza depois da exclusão e varredura diária de pastas sem dono.
- **T1** · `test/setup-env.ts:14`: com um `.env` remoto, os testes de ponta a ponta apagariam dados
  de verdade. **Correção:** só rodam com banco, Redis e Supabase locais.

### Baixa

- **A6** · `src/common/http/user-rate-limit.guard.ts`: o limite por usuário não contava pedidos
  recusados pelo plano. **Correção:** guard global antes do de plano.
- **A7** · CPF de outra pessoa pode ser reservado por quem digitar primeiro. **Situação:** decisão de
  produto (conferir pelo titular do banco), em pendencias.md.
- **A8** · `src/config/env.schema.ts:147`: a troca de plano sem cobrança podia ser ligada em
  produção. **Correção:** com `REQUIRE_EXTERNAL_KEYS=true` a API não sobe com ela ligada. O teto
  global de tokens de IA está em pendencias.md.
- **A9 (API-118)** · `src/modules/users/email-status.service.ts`: diz se um e-mail tem conta, por
  decisão do produto. **Mitigação:** limite por IP, por e-mail e por CPF. Resto em pendencias.md.
- **A10** · `src/modules/users/login.service.ts`: qualquer um travava o login de outra pessoa errando
  6 vezes. **Correção:** 6 erros por conta e IP; 30 por conta em qualquer IP.
- **A11** · `src/scripts/seed-personas.ts`: num banco remoto criava contas com senha conhecida.
  **Correção:** `--password=` obrigatório.
- **A12** · `src/bootstrap/configure-http-app.ts:30`: respostas sem `Cache-Control`. **Correção:**
  `no-store` em todas.
- **B3** · excluir a conta e baixar a cópia dos dados não pedem a senha de novo. **Situação:** muda o
  fluxo do site e do app; pendencias.md.
- **B4, C5** · rotas caras sem teto por dia (exportação, reaplicar regra, movimentações, gastos
  futuros, questionário, conversas). **Correção:** `@DailyUserLimit` em cada uma.
- **C3** · `src/modules/goals/goals.service.ts:341`: meta com prazo no ano 9999 derrubava a lista de
  metas e o Início da própria conta. **Correção:** prazo de até 100 anos e a meta antiga aparece sem
  estimativa.
- **C4** · ticker dos EUA inexistente gasta um crédito da fonte a cada 6 h. **Situação:** aceito até a
  licença comercial; pendencias.md.
- **T2** · `src/scripts/seed-common.ts:48`: `--wipe-all-users` em remoto só pedia uma flag.
  **Correção:** `--confirm-wipe=<n>` e a mensagem não mostra mais o endereço do projeto.
- **T3, T4** · `test/schema-health.e2e-spec.ts`: não acusava policy permissiva a mais nem chave
  estrangeira sem policy do pai. **Correção:** acusa os dois; as duas exceções conhecidas estão em
  `PARENT_POLICY_PENDING`, com a migração proposta em pendencias.md.

### Informação

- **A13** · Redis do `docker-compose.yml` aberto na rede da máquina. **Correção:** só em `127.0.0.1`.
- **A13b** · o aviso push leva o campo `data` inteiro e o `render.yaml` de teste aceita
  `localhost` no CORS. **Situação:** pendencias.md.
- **B5** · CSV com texto começando por `=`, `+`, `-` ou `@` depois de vírgula ou tabulação.
  **Correção:** o texto sai entre aspas e neutralizado.
- **B6 (API-138, API-140)** · chaves estrangeiras sem policy do pai. A API confere a posse antes de
  gravar. **Situação:** exige migração; SQL em pendencias.md.
- **C6** · a tela do alerta de preço mostra 30 dias de cotação também no Básico. **Situação:**
  intencional; decisoes.md. **C7** (o simulador por tela não conta cota): idem.
- **T5** · os scripts de dados fictícios vão na imagem de produção. **Situação:** exigem
  `--allow-remote`; pendencias.md.

## Fase 1: achados de segurança da revisão

Linhas da linha de base (`f9d2735`).

- **API-013** · média · `src/modules/anomalies/anomalies.service.ts:48-67`: GET /v1/anomalies devolve tudo, sem limite nem paginação, e ignora o histórico do plano: o Básico vê compras incomuns mais antigas do que o período liberado. Cortar por plans.historyStart e aplicar limite ou cursor (o repository precisa receber os dois).
  - Situação: corrigido
- **API-016** · baixa · `src/modules/belongings/belongings.service.ts:78-93`: Sem teto de bens por usuário (orçamentos têm 30 e regras 200). Definir um limite técnico no create.
  - Situação: corrigido
- **API-020** · alta · `src/modules/budgets/budgets.ai-tools.ts:30-31`: A tool aceita qualquer mês passado sem checar o plano. Resolvida pelo assertMonth no budgets.service; tratar o erro como aviso de limite do plano, como em insights.ai-tools.
  - Situação: corrigido
- **API-022** · alta · `src/modules/budgets/budgets.controller.ts:39-50`: A rota summary repassa month sem checar o período do plano. Corrigir no budgets.service (assertMonth); aqui só falta documentar o 403 no OpenAPI.
  - Situação: corrigido
- **API-023** · alta · `src/modules/budgets/budgets.service.ts:116-167`: GET /v1/budgets/summary?month= não chama plans.assertMonth: o Básico (só mês atual) e o Plus (12 meses) leem gastos de meses que /insights/spending bloqueia. Chamar assertMonth no service quando month vier; cobre a rota e a tool de IA.
  - Situação: corrigido
- **API-024** · média · `src/modules/budgets/budgets.service.ts:68-89`: Conta e depois insere sem trava: dois POST simultâneos com categorias diferentes passam do limite do plano. docs/architecture.md exige advisory lock de transação por usuário. Usar pg_advisory_xact_lock antes de contar, como GoalsRepository.lockUserGoals, e count em vez de listar.
  - Situação: corrigido
- **API-032** · baixa · `src/modules/categories/category-rules.service.ts:89-96`: Teto de 200 regras contado sem trava. Usar o mesmo advisory lock por usuário dos orçamentos.
  - Situação: corrigido
- **API-036** · média · `src/modules/chat/chat-runner.ts:335-356`: Apagar a conversa enquanto a resposta é gerada faz insertMessage falhar e desfaz também o insertUsage: os tokens não contam no teto diário, contra a regra 'Apagar a conversa não apaga o uso'. Em save, se a conversa não existir mais, gravar só o uso com conversationId e messageId null.
  - Situação: corrigido
- **API-065** · média · `src/modules/investments/investments.service.ts:175-181`: Sem teto de posições por usuário: cada ticker novo entra nas cotações do pedido e no job global refresh-quotes, com custo na Brapi. Limite técnico (ex.: 500) contado sob advisory lock.
  - Situação: corrigido
- **API-084** · baixa · `src/modules/notifications/notifications.service.ts:35-41`: Não há teto de aparelhos por usuário: um cliente pode registrar tokens sem limite e cada aviso vira um envio para todos. Manter só os 20 mais recentes (`lastSeenAt`) ao registrar.
  - Situação: corrigido
- **API-088** · baixa · `src/modules/planned-expenses/planned-expenses.service.ts:77-115`: Sem teto de gastos futuros por usuário; a lista não pagina e a projeção repete todos por até 60 meses. Colocar um teto técnico (ex.: 200) com 409.
  - Situação: corrigido
- **API-092** · baixa · `src/modules/price-alerts/price-alerts.service.ts:114-121, 144-150`: No Pro os alertas são ilimitados, sem teto técnico, e a lista não pagina (com uma cotação por ativo). Colocar um teto técnico (ex.: 100 ativos), como os tetos de gasto já têm.
  - Situação: corrigido
- **API-095** · média · `src/modules/reports/full-export.ts:7-9, 32-41`: A cópia dos dados só omite o token de push. Saem `profiles.cpfEncrypted` e `profiles.cpfHash` (cifra e índice cego do CPF) e ids internos do provedor (`bank_connections.providerItemId`), e o CPF em si não vai legível, embora seja dado da pessoa. Omitir essas colunas em `OMIT_COLUMNS`, incluir o CPF decifrado e criar um teste que falhe com coluna `*Encrypted` ou `*Hash` na cópia.
  - Situação: corrigido
- **API-103** · baixa · `src/modules/simulations/simulations.service.ts:536-547`: Simulações salvas não têm teto por usuário, e a lista devolve e recalcula todas a cada leitura. Colocar um teto técnico (ex.: 100) no POST.
  - Situação: corrigido
- **API-114** · baixa · `src/modules/transactions/transactions-read.service.ts:84-86`: A lista corta o começo do período pelo histórico do plano, mas `GET` e `PATCH /transactions/:id` abrem qualquer lançamento da pessoa, de qualquer data. Comparar `occurredOn` com `historyStart` ou registrar que é intencional.
  - Situação: mantido de propósito e documentado: o histórico do plano limita listas e buscas; por id a pessoa abre o próprio lançamento a partir de um aviso
- **API-118** · baixa · `src/modules/users/email-status.service.ts:26-50`: Rota pública que confirma se um e-mail ou CPF tem conta e por qual meio entra; a única barreira é 10 pedidos por minuto por IP. É decisão de produto, mas anula o cuidado do login em não revelar quem tem conta. Acrescentar limite por e-mail e por CPF (índice cego) e avaliar tirar `cpfRegistered` da rota pública, já que `PUT /me/cpf` devolve `CPF_ALREADY_REGISTERED`.
  - Situação: corrigido o limite (por IP, por e-mail e por CPF); tirar o cpfRegistered da rota pública é decisão de produto, em pendencias.md
- **API-120** · média · `src/modules/users/login.service.ts:94-101`: A confirmar em produção: todo login sai com o IP da API, e o Supabase Auth limita login por IP (`supabase/config.toml` 221: 30 em 5 min). Se esse limite valer lá, um atacante, com 20 por minuto por IP nesta rota, esgota a cota e todos recebem 429. Conferir o limite do projeto e repassar o IP do cliente pelo mecanismo do Supabase, ou subir o limite.
  - Situação: depende da configuração de produção: registrado em pendencias.md
- **API-125** · média · `src/bootstrap/configure-http-app.ts:21-26`: A confirmar em produção: `trust proxy = 1` usa só o último salto do X-Forwarded-For. Se houver mais de um proxy antes da API no Render, `req.ip` será o do proxy e o limite por IP de login e email-status será dividido entre todos. Conferir o header num pedido real e ajustar o número de saltos.
  - Situação: depende da configuração de produção: registrado em pendencias.md
- **API-133** · média · `src/common/http/idempotency.interceptor.ts:65-84`: Vale também para rota pública: `POST /v1/auth/login` com `Idempotency-Key` guarda no Redis por 24 h, em texto puro, `accessToken` e `refreshToken`, no escopo `anonymous`. Não aplicar a idempotência sem `request.user`.
  - Situação: corrigido
- **API-146** · média · `src/infra/logger/logger.module.ts:25-31`: `req.url` vai ao log com a query: `GET /v1/chat/search?q=...` e `GET /v1/transactions?q=...` gravam o que a pessoa buscou (texto do chat, estabelecimento). Logar só o caminho (`url.split('?')[0]`).
  - Situação: corrigido
- **API-147** · alta · `src/infra/logger/redact.ts:46-53`: Vaza dado financeiro no log. O erro do Drizzle (`DrizzleQueryError`) traz `Failed query: ... params: <valores>` em `message` e `stack`, e também em `query` e `params`; `redactDeep` copia tudo. Qualquer erro de SQL (ex.: índice único ao gravar mensagem do chat, nota ou regra) grava no log a descrição, o texto do chat ou o hash do CPF, contra a regra do CLAUDE.md. O caminho mais comum é `global-exception.filter.ts` 86. Tratar `DrizzleQueryError`: logar só `query`, `code`/`constraint` da causa e a parte do stack sem a mensagem; omitir `params`. Cobrir com teste.
  - Situação: corrigido
- **API-167** · média · `src/scripts/seed.ts:69-90`: Não pede `--allow-remote`, embora o CLAUDE.md diga que os dois seeds exigem, e decide `local` pelo `SUPABASE_URL`, não pelo `DATABASE_URL`, onde grava. Com um `.env` remoto, `--fresh` apaga e regrava dados de uma conta real sem confirmação, e `--create` cria conta com a senha padrão conhecida. Extrair a trava de `seed-personas.ts` 83-92 para um arquivo comum e usar nos dois.
  - Situação: trava única em src/scripts/seed-common.ts (testada), decidida pelo endereço do banco; conta criada por SQL, sem chamada HTTP
- **API-207** · média · `src/database/seeders/fresh.ts:22-39`: `clearSeededData` apaga TODAS as metas, simulações, bens, tetos, alertas, fotos do patrimônio e posições manuais da conta, inclusive as criadas pela pessoa. Quem chama (src/scripts/seed.ts, fora deste lote) só recusa `NODE_ENV=production`: não exige `--allow-remote`, que o CLAUDE.md pede e o seed-personas.ts já tem, e decide se é "local" pela `SUPABASE_URL`, não pela `DATABASE_URL`. `pnpm db:seed --email=<conta real> --fresh` num banco remoto apaga dados reais. Levar a trava do seed-personas.ts para uma função comum e usá-la nos dois scripts.
  - Situação: trava única em src/scripts/seed-common.ts (testada), decidida pelo endereço do banco; conta criada por SQL, sem chamada HTTP

## Rotas e acesso (estado final)

"Login" vale para quem ainda não tem plano: conta, planos, avisos, primeiros passos e exclusão.
Em todas as rotas com login, o usuário sai do token e a posse é conferida no banco.

| Rota                                                 | Acesso        | O que faz                                                                                         |
| ---------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------- |
| `GET /v1/accounts`                                   | login e plano | Contas e cartões conectados, com saldos, faturas abertas e limite disponível                      |
| `GET /v1/accounts/{id}`                              | login e plano | Uma conta ou cartão: saldo, movimento do mês e últimos lançamentos                                |
| `GET /v1/anomalies`                                  | login e plano | Compras fora do padrão, da mais recente à mais antiga                                             |
| `PATCH /v1/anomalies/{id}`                           | login e plano | Responde se reconhece a compra                                                                    |
| `POST /v1/auth/email-status`                         | pública       | Se o e-mail (e o CPF, se vier) já tem conta e por quais meios (Criar conta avisa antes do código) |
| `POST /v1/auth/login`                                | pública       | Entra com e-mail ou CPF e senha e devolve a sessão (401 INVALID_CREDENTIALS se errar)             |
| `GET /v1/belongings`                                 | login e plano | Bens (imóveis e veículos) com os totais                                                           |
| `POST /v1/belongings`                                | login e plano | Cadastra um bem                                                                                   |
| `DELETE /v1/belongings/{id}`                         | login e plano | Remove o bem                                                                                      |
| `GET /v1/belongings/{id}`                            | login e plano | Um bem                                                                                            |
| `PATCH /v1/belongings/{id}`                          | login e plano | Atualiza nome, valor ou saldo devedor                                                             |
| `GET /v1/budgets`                                    | login e plano | Tetos de gasto do usuário                                                                         |
| `POST /v1/budgets`                                   | login e plano | Cria um teto (por categoria de cima ou o total do mês)                                            |
| `GET /v1/budgets/summary`                            | login e plano | Cada teto no mês: gasto, restante, parte usada, projeção e status                                 |
| `DELETE /v1/budgets/{id}`                            | login e plano | Apaga o teto                                                                                      |
| `PATCH /v1/budgets/{id}`                             | login e plano | Muda o valor do teto                                                                              |
| `GET /v1/categories`                                 | login e plano | Categorias de gasto e de receita, com as subcategorias                                            |
| `GET /v1/category-rules`                             | login e plano | Regras de categorização do usuário                                                                |
| `POST /v1/category-rules`                            | login e plano | Cria uma regra                                                                                    |
| `DELETE /v1/category-rules/{id}`                     | login e plano | Apaga uma regra                                                                                   |
| `PATCH /v1/category-rules/{id}`                      | login e plano | Altera uma regra                                                                                  |
| `POST /v1/category-rules/{id}/apply`                 | login e plano | Reaplica a regra nos lançamentos dos últimos 90 dias                                              |
| `GET /v1/chat/conversations`                         | login e plano | Conversas, da mais recente para a mais antiga                                                     |
| `POST /v1/chat/conversations`                        | login e plano | Cria uma conversa                                                                                 |
| `DELETE /v1/chat/conversations/{id}`                 | login e plano | Apaga a conversa e as mensagens (o uso do dia continua contando)                                  |
| `GET /v1/chat/conversations/{id}`                    | login e plano | Uma conversa                                                                                      |
| `PATCH /v1/chat/conversations/{id}`                  | login e plano | Renomeia a conversa                                                                               |
| `GET /v1/chat/conversations/{id}/messages`           | login e plano | Mensagens da conversa, da mais nova para a mais antiga                                            |
| `POST /v1/chat/conversations/{id}/messages`          | login e plano | Manda uma mensagem e recebe a resposta em streaming                                               |
| `GET /v1/chat/search`                                | login e plano | Busca nas conversas (full-text em português)                                                      |
| `GET /v1/chat/usage`                                 | login e plano | Uso do chat hoje (tokens) e o teto diário                                                         |
| `GET /v1/dashboard`                                  | login e plano | Tela inicial numa chamada                                                                         |
| `GET /v1/goals`                                      | login e plano | Metas com o progresso, pela data da meta                                                          |
| `POST /v1/goals`                                     | login e plano | Cria uma meta, do zero ou a partir de uma simulação salva                                         |
| `DELETE /v1/goals/{id}`                              | login e plano | Apaga a meta (a simulação de origem continua)                                                     |
| `GET /v1/goals/{id}`                                 | login e plano | Uma meta com o progresso                                                                          |
| `PATCH /v1/goals/{id}`                               | login e plano | Altera a meta, o valor informado ou as posições vinculadas                                        |
| `GET /v1/health`                                     | pública       | Saúde da API (banco e Redis)                                                                      |
| `GET /v1/insights/spending`                          | login e plano | Para onde foi o dinheiro no mês                                                                   |
| `GET /v1/insights/spending/categories/{id}`          | login e plano | Lançamentos de uma categoria no mês                                                               |
| `GET /v1/insights/spending/daily`                    | login e plano | Entradas e saídas de cada dia do mês                                                              |
| `GET /v1/insights/spending/monthly`                  | login e plano | Gasto e receita mês a mês (o atual incluso)                                                       |
| `GET /v1/investments/allocation`                     | login e plano | Alocação atual × alvo do perfil, por classe                                                       |
| `GET /v1/investments/duplicates`                     | login e plano | Posições duplicadas: cadastro manual igual a uma do Open Finance                                  |
| `GET /v1/investments/evolution`                      | login e plano | Evolução do patrimônio investido (6m, 12m ou tudo) comparada ao CDI                               |
| `GET /v1/investments/exposure`                       | login e plano | Exposição por país: Brasil, exterior e sem país definido                                          |
| `GET /v1/investments/positions`                      | login e plano | Posições em lista ou agrupadas por classe                                                         |
| `POST /v1/investments/positions`                     | login e plano | Cadastra uma posição manual                                                                       |
| `POST /v1/investments/positions/preview`             | login e plano | Prévia do efeito de uma posição nova na carteira (não grava)                                      |
| `DELETE /v1/investments/positions/{id}`              | login e plano | Remove a posição e as movimentações dela                                                          |
| `GET /v1/investments/positions/{id}`                 | login e plano | Uma posição                                                                                       |
| `PATCH /v1/investments/positions/{id}`               | login e plano | Corrige a posição                                                                                 |
| `POST /v1/investments/positions/{id}/keep-separate`  | login e plano | Mantém o cadastro manual separado da posição igual do Open Finance                                |
| `POST /v1/investments/positions/{id}/movements`      | login e plano | Aporte ou resgate                                                                                 |
| `GET /v1/investments/summary`                        | login e plano | Resumo: investido, rentabilidade, aportes do ano e patrimônio total com bens                      |
| `GET /v1/investor-profile`                           | login e plano | Perfil de investidor atual (null se nunca respondeu)                                              |
| `POST /v1/investor-profile`                          | login e plano | Responde ou refaz o questionário                                                                  |
| `POST /v1/investor-profile/preview`                  | login e plano | Perfil que as respostas indicam, sem gravar                                                       |
| `GET /v1/investor-profile/questionnaire`             | login e plano | Questionário de perfil de investidor (versão atual, provisória)                                   |
| `GET /v1/market/assets`                              | login e plano | Busca ativos da B3 por ticker ou nome                                                             |
| `GET /v1/market/assets/{symbol}`                     | login e plano | Página do ativo: cotação, desempenho, fundamentos e proventos                                     |
| `GET /v1/market/assets/{symbol}/history`             | login e plano | Histórico diário de fechamento                                                                    |
| `GET /v1/market/assets/{symbol}/quote`               | login e plano | Cotação de um ativo da B3 ou dos EUA, na moeda dele e em reais                                    |
| `GET /v1/market/quotes`                              | login e plano | Cotações de até 20 tickers (separados por vírgula)                                                |
| `DELETE /v1/me`                                      | login         | Exclui a conta e todos os dados (LGPD)                                                            |
| `GET /v1/me`                                         | login         | Perfil do usuário logado (criado na primeira chamada)                                             |
| `PATCH /v1/me`                                       | login         | Atualiza o perfil do usuário logado                                                               |
| `PUT /v1/me/cpf`                                     | login         | Informa o CPF da conta (cifrado; não muda depois). Outro CPF já usado: 409                        |
| `GET /v1/me/devices`                                 | login         | Aparelhos registrados para push                                                                   |
| `POST /v1/me/devices`                                | login         | Registra o token de push do aparelho                                                              |
| `DELETE /v1/me/devices/{id}`                         | login         | Remove o aparelho (ex.: no logout)                                                                |
| `DELETE /v1/me/layouts/{screen}`                     | login e plano | Volta a tela ao layout padrão                                                                     |
| `GET /v1/me/layouts/{screen}`                        | login e plano | Layout personalizado da tela (home ou spending)                                                   |
| `PUT /v1/me/layouts/{screen}`                        | login e plano | Salva o layout da tela: ordem, tamanho e blocos ocultos                                           |
| `GET /v1/me/notification-settings`                   | login         | Preferências de aviso (criadas com os padrões na primeira leitura)                                |
| `PATCH /v1/me/notification-settings`                 | login         | Atualiza as preferências de aviso                                                                 |
| `GET /v1/me/plan`                                    | login         | Plano do usuário e uso do mês                                                                     |
| `POST /v1/me/plan`                                   | login         | Ativa um plano sem pagamento (só no ambiente de teste)                                            |
| `PUT /v1/me/plan/billing-period`                     | login e plano | Troca entre mensal e anual (só no ambiente de teste, por enquanto)                                |
| `GET /v1/notifications`                              | login         | Inbox de notificações, da mais recente para a mais antiga                                         |
| `POST /v1/notifications/read-all`                    | login         | Marca todas como lidas                                                                            |
| `POST /v1/notifications/test`                        | login         | Envia um push de teste para os aparelhos do usuário                                               |
| `GET /v1/notifications/unread-count`                 | login         | Quantas notificações não lidas (para o badge)                                                     |
| `POST /v1/notifications/{id}/read`                   | login         | Marca uma notificação como lida (idempotente)                                                     |
| `GET /v1/onboarding`                                 | login         | Estado das etapas do onboarding                                                                   |
| `PATCH /v1/onboarding/steps/{step}`                  | login         | Conclui ou pula uma etapa                                                                         |
| `GET /v1/planned-expenses`                           | login e plano | Gastos futuros (gastos fixos que entram na projeção)                                              |
| `POST /v1/planned-expenses`                          | login e plano | Cadastra um gasto futuro (ou aceita uma sugestão, com `merchantKey`)                              |
| `GET /v1/planned-expenses/projection`                | login e plano | Gastos fixos previstos dos próximos meses (assinaturas e gastos futuros)                          |
| `GET /v1/planned-expenses/suggestions`               | login e plano | Gastos que se repetiram 3 meses seguidos ou mais, para virar gasto futuro                         |
| `POST /v1/planned-expenses/suggestions/dismiss`      | login e plano | "Não é um gasto fixo": a sugestão não volta                                                       |
| `DELETE /v1/planned-expenses/{id}`                   | login e plano | Apaga um gasto futuro                                                                             |
| `PATCH /v1/planned-expenses/{id}`                    | login e plano | Edita um gasto futuro                                                                             |
| `GET /v1/plans`                                      | login         | Planos que podem ser assinados, com preço e limites                                               |
| `GET /v1/price-alerts`                               | login e plano | Alertas de preço com o preço atual e a distância até o alvo                                       |
| `POST /v1/price-alerts`                              | login e plano | Cria um alerta de compra (quando cair a X) ou de venda (quando subir a X)                         |
| `DELETE /v1/price-alerts/{id}`                       | login e plano | Apaga o alerta                                                                                    |
| `GET /v1/price-alerts/{id}`                          | login e plano | Um alerta                                                                                         |
| `PATCH /v1/price-alerts/{id}`                        | login e plano | Muda direção ou alvo de um alerta ativo                                                           |
| `GET /v1/reports/exports`                            | login e plano | Pedidos de relatório do usuário, do mais novo ao mais antigo                                      |
| `POST /v1/reports/exports`                           | login e plano | Pede um relatório ou a cópia dos dados                                                            |
| `DELETE /v1/reports/exports/{id}`                    | login e plano | Apaga o pedido e o arquivo                                                                        |
| `GET /v1/reports/exports/{id}`                       | login e plano | Um pedido de relatório e o status dele                                                            |
| `GET /v1/reports/exports/{id}/download`              | login e plano | Baixa o arquivo pronto                                                                            |
| `GET /v1/screens/alerts`                             | login e plano | Tetos do mês, alertas de preço ativos e histórico de avisos                                       |
| `GET /v1/screens/budgets`                            | login e plano | Tetos por categoria do mês atual                                                                  |
| `GET /v1/screens/budgets/options`                    | login e plano | Categorias de gasto que ainda não têm teto                                                        |
| `GET /v1/screens/budgets/preview`                    | login e plano | Como um teto ficaria com os gastos da categoria                                                   |
| `GET /v1/screens/budgets/{id}`                       | login e plano | Um teto: histórico, avisos e os lançamentos que contaram                                          |
| `GET /v1/screens/goals`                              | login e plano | Metas com o progresso, o resumo e o uso do plano                                                  |
| `GET /v1/screens/goals/position-options`             | login e plano | Posições da carteira para escolher numa meta                                                      |
| `GET /v1/screens/goals/preview`                      | login e plano | Prévia de uma meta nova: conta simples, sem rendimento                                            |
| `GET /v1/screens/goals/{id}`                         | login e plano | Uma meta, com marcos, posições e as premissas da estimativa                                       |
| `GET /v1/screens/home`                               | login e plano | Início: tudo o que a tela mostra, já calculado e formatado                                        |
| `GET /v1/screens/investments`                        | login e plano | Investimentos: patrimônio, maiores posições, países, bens, alertas e alocação                     |
| `GET /v1/screens/investments/allocation`             | login e plano | Alocação atual contra o alvo do perfil, por classe                                                |
| `GET /v1/screens/investments/allocation/profiles`    | login e plano | A carteira de hoje contra o alvo de cada perfil                                                   |
| `GET /v1/screens/investments/belongings/preview`     | login e plano | O patrimônio total com o bem que está sendo cadastrado (não grava)                                |
| `GET /v1/screens/investments/belongings/{id}`        | login e plano | Um imóvel ou veículo e quanto ele pesa no patrimônio                                              |
| `GET /v1/screens/investments/duplicates`             | login e plano | Cadastros manuais que repetem uma posição do Open Finance                                         |
| `GET /v1/screens/investments/performance`            | login e plano | Rentabilidade da carteira e o CDI, mês a mês (6m, 12m ou tudo)                                    |
| `GET /v1/screens/investments/positions`              | login e plano | Todas as posições, por classe, com os totais                                                      |
| `GET /v1/screens/investments/positions/{id}`         | login e plano | Uma posição: cadastro, valor de hoje e o que preenche os formulários                              |
| `GET /v1/screens/investments/positions/{id}/details` | login e plano | Fichas da posição: identificação, negociação, custos e risco                                      |
| `GET /v1/screens/investments/positions/{id}/history` | login e plano | Gráfico de fechamento do ativo da posição, com o resumo do período                                |
| `GET /v1/screens/investments/positions/{id}/market`  | login e plano | Cotação, desempenho, balanço e proventos do ativo da posição                                      |
| `GET /v1/screens/investor-profile`                   | login e plano | Perguntas do perfil de investidor e o perfil que vale hoje                                        |
| `POST /v1/screens/investor-profile/result`           | login e plano | Resultado das respostas, sem gravar                                                               |
| `GET /v1/screens/notifications`                      | login e plano | Não lidas, canais de aviso e os avisos do mês                                                     |
| `GET /v1/screens/notifications/items`                | login e plano | Avisos do mais novo ao mais antigo, por assunto e em páginas                                      |
| `GET /v1/screens/planned-expenses`                   | login e plano | Gastos futuros cadastrados, com o total por mês                                                   |
| `GET /v1/screens/planned-expenses/projection`        | login e plano | Gastos fixos previstos dos 12 meses depois do atual                                               |
| `GET /v1/screens/planned-expenses/suggestions`       | login e plano | Gastos que se repetem no extrato, para virar gasto futuro                                         |
| `GET /v1/screens/plans`                              | login         | Planos à venda, comparação, uso do mês e cobrança                                                 |
| `GET /v1/screens/price-alerts`                       | login e plano | Todos os alertas de preço ativos                                                                  |
| `GET /v1/screens/price-alerts/{id}`                  | login e plano | Um alerta de preço e a cotação dos últimos 30 dias                                                |
| `GET /v1/screens/profile`                            | login         | Meu perfil: dados da conta, perfil de investidor e bancos conectados                              |
| `GET /v1/screens/report`                             | login e plano | O relatório de um período                                                                         |
| `GET /v1/screens/report/timeline`                    | login e plano | O resumo acima da linha do tempo do período                                                       |
| `GET /v1/screens/report/timeline/days`               | login e plano | Os lançamentos do período por dia, em páginas                                                     |
| `GET /v1/screens/shell`                              | login         | Quem está logado, no menu e nos cabeçalhos                                                        |
| `GET /v1/screens/simulator/goal`                     | login e plano | Simulador: juntar para um objetivo                                                                |
| `GET /v1/screens/simulator/retirement`               | login e plano | Simulador: aposentadoria                                                                          |
| `GET /v1/screens/simulator/saved`                    | login e plano | Simulações salvas na conta                                                                        |
| `GET /v1/screens/simulator/spending-cut`             | login e plano | Simulador: cortar um gasto                                                                        |
| `GET /v1/screens/spending`                           | login e plano | Gastos: tudo o que a tela mostra num mês, já calculado e formatado                                |
| `GET /v1/screens/spending/categories/{id}`           | login e plano | Uma categoria no mês: total, teto, subcategorias e lançamentos por dia                            |
| `GET /v1/screens/subscriptions`                      | login e plano | Assinaturas ativas, com o resumo e as cobranças do mês                                            |
| `GET /v1/screens/subscriptions/calendar`             | login e plano | Calendário de cobranças, do mês atual aos 11 seguintes                                            |
| `GET /v1/screens/subscriptions/{id}`                 | login e plano | Uma assinatura ativa ou parada, com o histórico de cobranças                                      |
| `GET /v1/screens/transactions`                       | login e plano | Resumo do mês atual ao lado da lista de lançamentos                                               |
| `GET /v1/screens/transactions/days`                  | login e plano | Lançamentos do mês atual por dia, com busca, banco e páginas                                      |
| `GET /v1/screens/transactions/{id}`                  | login e plano | Um lançamento, com os detalhes do banco e a categoria                                             |
| `GET /v1/simulations`                                | login e plano | Simulações salvas, da mais nova para a mais antiga                                                |
| `POST /v1/simulations`                               | login e plano | Calcula e salva uma simulação                                                                     |
| `GET /v1/simulations/defaults`                       | login e plano | Premissas padrão, taxas de referência e valor investido da carteira                               |
| `POST /v1/simulations/run`                           | login e plano | Calcula uma simulação sem salvar                                                                  |
| `GET /v1/simulations/spending-suggestions`           | login e plano | Gastos do usuário para o modo "cortar um gasto"                                                   |
| `DELETE /v1/simulations/{id}`                        | login e plano | Apaga a simulação                                                                                 |
| `GET /v1/simulations/{id}`                           | login e plano | Uma simulação salva, com as premissas de quando foi salva                                         |
| `PATCH /v1/simulations/{id}`                         | login e plano | Renomeia a simulação                                                                              |
| `GET /v1/subscriptions`                              | login e plano | Assinaturas, com o total por mês das ativas                                                       |
| `POST /v1/subscriptions`                             | login e plano | Cadastra uma assinatura à mão                                                                     |
| `DELETE /v1/subscriptions/{id}`                      | login e plano | Apaga uma assinatura cadastrada à mão                                                             |
| `PATCH /v1/subscriptions/{id}`                       | login e plano | Renomeia, confirma, ignora ou edita (manual) uma assinatura                                       |
| `GET /v1/transactions`                               | login e plano | Lançamentos com filtros e busca, do mais recente ao mais antigo (por cursor)                      |
| `GET /v1/transactions/{id}`                          | login e plano | Um lançamento                                                                                     |
| `PATCH /v1/transactions/{id}`                        | login e plano | Corrige a categoria e/ou a nota                                                                   |
