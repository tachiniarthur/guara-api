# Achados da revisão (guara-api)

Cada arquivo foi lido por inteiro na linha de base. 222 achados de qualidade e bugs (222 com situação registrada); os 23 de segurança estão em `seguranca.md`.
Linhas citadas são as da linha de base.

### `.github/workflows/ci.yml`

- **API-123** · erro · baixa (linhas 33-40): O CI não roda `pnpm format:check`, então a formatação só depende do husky local. Acrescentar o passo.
  - Situação: corrigido

### `package.json`

- **API-124** · morto · baixa (linhas 89-93): `ts-jest`, `source-map-support` e `tsconfig-paths` não são citados em nenhum arquivo versionado fora do lockfile. Remover e rodar a verificação completa.
  - Situação: removidos; build, testes e lint passam

### `src/common/auth/token-verifier.ts`

- **API-126** · bug · média (linhas 44-49): Todo `JOSEError` vira token inválido (401 'sessão expirada'), inclusive `JWKSTimeout` e o erro genérico de 'Expected 200 OK' ou JSON inválido ao buscar o JWKS. Se o Supabase falhar quando as chaves não estão em memória, todos recebem 401 e o app pode deslogar. Para `ERR_JWKS_TIMEOUT`, `ERR_JOSE_GENERIC` e `ERR_JWKS_INVALID`, lançar `AppException.upstreamUnavailable()` (503); falha de rede (`TypeError` do fetch), que hoje vira 500, também.
  - Situação: corrigido

### `src/common/errors/app.exception.ts`

- **API-127** · tipos · baixa (linhas 19): `static validation` não declara o retorno. Declarar `: AppException`, como os outros.
  - Situação: corrigido

### `src/common/errors/global-exception.filter.ts`

- **API-128** · bug · média (linhas 62-76): Erros do body-parser (corpo acima de 100 kB = 413, charset ou encoding não aceito = 415, envio interrompido = 400) não são `HttpException`, e o Nest só converte `SyntaxError` e `URIError`. O cliente recebe 500 INTERNAL_ERROR e o log ganha um erro falso. Antes do 500, tratar `Error` com `status` de 400 a 499 e `expose === true` com o código correspondente.
  - Situação: corrigido
- **API-129** · erro · baixa (linhas 92-93): Não confere `response.headersSent`: um erro depois do começo do streaming (rota SSE do chat) lança ERR_HTTP_HEADERS_SENT dentro do filtro. Se os headers já saíram, só registrar e encerrar a resposta.
  - Situação: corrigido

### `src/common/http/idempotency.interceptor.ts`

- **API-130** · bug · média (linhas 64-65): A chave usa o padrão da rota (`/v1/investments/positions/:id/movements`), sem o `:id`. Mesma `Idempotency-Key` e mesmo corpo em outra posição devolve a resposta da primeira e não executa nada. Usar `request.path` (caminho real) na chave.
  - Situação: corrigido
- **API-131** · bug · média (linhas 72-89): Se a operação deu certo e o `cache.set` falhar (Redis fora), o `catchError` apaga a chave e responde erro: o cliente repete e duplica o aporte ou o gasto. Separar os dois casos: falha ao guardar só é registrada, a resposta sai normal e a chave fica em `processing` até vencer.
  - Situação: corrigido
- **API-132** · bug · média (linhas 72-107): Em `POST /v1/chat/conversations/:id/messages` (usa `@Res()`), o corpo guardado é `null` e, na repetição com a mesma chave, o Nest não escreve a resposta: o pedido fica pendurado até o timeout. O site não manda o header, mas o CORS e a doc permitem. Ignorar a idempotência em rotas que respondem por streaming (decorator como `@SkipIdempotency()`).
  - Situação: corrigido

### `src/common/plans/active-plan.guard.ts`

- **API-134** · duplicação · baixa (linhas 34): Lê o plano e descarta; os services leem de novo. Guardar o `CurrentPlan` no request (veja plan-limits.service.ts).
  - Situação: mantido: duas leituras pequenas e indexadas por pedido; unificá-las acoplaria os guards

### `src/common/plans/plan-limits.service.ts`

- **API-135** · duplicação · baixa (linhas 54-77): O guard abre uma transação para ler o plano e cada `limits()` ou `check()` do mesmo pedido abre outra (2 a 3 por pedido). Guardar o plano lido no pedido e reutilizar.
  - Situação: mantido: duas leituras pequenas e indexadas por pedido; unificá-las acoplaria os guards

### `src/config/env.schema.ts`

- **API-136** · nome · baixa (linhas 23-26): Comentário velho: diz que os clients ainda são esqueletos. Atualizar.
  - Situação: corrigido

### `src/database/seeders/banking.seeder.ts`

- **API-194** · camada · média (linhas 3-15,157-172): A detecção é montada à mão com `new SpendingProcessor(...)` e importa 5 repositories de outros módulos, contra a regra do CLAUDE.md. A mesma montagem está em test/utils/spending.ts:38-52, então cada mudança de construtor quebra os dois. Mover `transactionsSynced` e `applyCategoryRule` para um `SpendingDetectionService` exportado por um módulo sem fila; o processor só delega, e o SeedModule e o teste usam `app.get(SpendingDetectionService)`.
  - Situação: SpendingDetectionService usado pelo worker, seeders e testes
- **API-195** · tamanho · baixa (linhas 30-154): `run` tem cerca de 125 linhas. Extrair `insertBanks`, `insertTransactions` e `insertBills`, chamadas na mesma transação.
  - Situação: divididos por parte; saída comparada com a anterior em 34 sementes e 4 datas
- **API-196** · duplicação · baixa (linhas 69,138): A taxa de pagamento mínimo (0.15) aparece duas vezes como número solto. Criar `MINIMUM_PAYMENT_RATE` no topo do arquivo.
  - Situação: divididos por parte; saída comparada com a anterior em 34 sementes e 4 datas

### `src/database/seeders/data/banking.ts`

- **API-197** · tamanho · média (linhas 176-1082): `generateBanking` tem cerca de 900 linhas e faz tudo: contas, renda, moradia, assinaturas, dia a dia, faturas e saldos. Dividir em funções por parte que recebem um contexto comum (`today`, `random`, `profile`, `months`, `add`). Manter a ordem das chamadas a `random` (a semente precisa continuar dando o mesmo conjunto; cobrir com um teste que compara a saída antes e depois).
  - Situação: divididos por parte; saída comparada com a anterior em 34 sementes e 4 datas
- **API-198** · tamanho · baixa (linhas 993-1033): `add` recebe 8 parâmetros posicionais (e `purchase`, 6), difíceis de conferir na chamada. Trocar por um objeto com nomes; fazer junto com a divisão da função.
  - Situação: divididos por parte; saída comparada com a anterior em 34 sementes e 4 datas
- **API-199** · bug · baixa (linhas 969-992): A fatura é paga no dia 12, mas banking.seeder.ts:71 e :136 gravam vencimento no dia 10: toda fatura fictícia é paga 2 dias depois de vencer, com encargos 0. Exportar uma constante `CARD_BILL_DUE_DAY` daqui, usar nos três lugares e pagar no dia do vencimento (transferência na véspera).
  - Situação: vencimento e pagamento usam CARD_BILL_DUE_DAY

### `src/database/seeders/data/personas.spec.ts`

- **API-200** · morto · baixa (linhas 34-61): Bloco de depuração (`PERSONA_DEBUG`) com `console.log` e sem nenhuma verificação dentro do spec. Remover.
  - Situação: feito

### `src/database/seeders/data/portfolio.spec.ts`

- **API-201** · tipos · baixa (linhas 102): `kind as never` só serve para calar o compilador. Declarar `const kinds = new Set<string>(...)`.
  - Situação: feito

### `src/database/seeders/data/portfolio.ts`

- **API-202** · bug · média (linhas 530-541): `snapshotsFor` ignora os resgates: as fotos até ontem ainda contam as cotas já vendidas, e a de hoje (feita pelo worker com a quantidade real) cai de repente em toda carteira com venda. A partir da data do resgate, descontar a fração vendida do valor investido e do custo. Corrigir junto com `kind` em investments.seeder.ts:42.
  - Situação: resgates descontados das fotos e gravados com o tipo certo, com teste
- **API-203** · tamanho · baixa (linhas 585-799): `generateDemoPortfolio` tem cerca de 215 linhas (metas, alertas, simulações, tetos, perfil e taxas). Extrair funções locais no mesmo arquivo (`goalsFor`, `priceAlertsFor`, `simulationsFor`, `budgetsFor`), como já existe `belongingsFor`. Manter a ordem das chamadas a `random`, senão a mesma semente passa a dar outro conjunto.
  - Situação: divididos por parte; saída comparada com a anterior em 34 sementes e 4 datas
- **API-204** · tipos · baixa (linhas 744): `as DemoSimulation[]` esconde erro de tipo no `input` de cada simulação. Declarar `const simulations: DemoSimulation[] = [...]` e aplicar o `.slice()` depois, sem o `as`.
  - Situação: divididos por parte; saída comparada com a anterior em 34 sementes e 4 datas
- **API-205** · tamanho · baixa (linhas 516-522): `snapshotsFor` recebe 5 parâmetros posicionais; passar um objeto (`{ random, today, positions, belongings, months }`).
  - Situação: divididos por parte; saída comparada com a anterior em 34 sementes e 4 datas

### `src/database/seeders/database.seeder.ts`

- **API-206** · bug · baixa (linhas 27-28): O `BankingSeeder` roda a detecção antes de o `BudgetsSeeder` criar os tetos, e `BudgetsDetector.check` sai logo quando não há teto: nenhum aviso de teto é criado, embora persona.seeder.ts:101-103 diga que sim. Os tetos dependem dos lançamentos, então não basta trocar a ordem: rodar a conferência de tetos no fim do `BudgetsSeeder` (pelo service proposto em banking.seeder.ts).
  - Situação: tetos conferidos no fim do BudgetsSeeder, com teste

### `src/database/seeders/fresh.ts`

- **API-208** · bug · baixa (linhas 22-39): As notificações criadas pela detecção (`unusual_transaction`) não são apagadas. Como os lançamentos ganham ids novos, a chave de repetição também muda, e cada `--fresh` soma avisos que apontam para lançamentos que não existem mais. Apagar as notificações ligadas às compras fora do padrão da conexão `dev_seed` antes de apagar a conexão.
  - Situação: avisos dos dados fictícios saem com --fresh, com teste

### `src/database/seeders/investments.seeder.ts`

- **API-209** · bug · média (linhas 42): O tipo do movimento é gravado fixo como `contribution`, mas o gerador também cria `redemption` (data/portfolio.ts:379-388). Resultado: o resgate entra como aporte, `redemptionsYearCents` fica sempre 0, os aportes do ano ficam inflados e a rentabilidade da evolução sai errada. Trocar por `kind: movement.kind`, junto com a correção de `snapshotsFor` (data/portfolio.ts:533).
  - Situação: resgates descontados das fotos e gravados com o tipo certo, com teste

### `src/database/seeders/persona.seeder.ts`

- **API-210** · bug · baixa (linhas 148): `expiresOn` usa `toISOString().slice(0, 10)`, que é o dia em UTC: rodando depois das 21h em São Paulo, o aviso mostra o dia seguinte. Usar `dayKeyInSaoPaulo(expires)`, como connections/consent-expiry.service.ts:56.
  - Situação: dia calculado em São Paulo
- **API-211** · nome · baixa (linhas 101-103): O comentário diz que os avisos de teto vêm da detecção do `BankingSeeder`; hoje eles não são criados (ver database.seeder.ts:27-28). Corrigir a ordem ou o comentário.
  - Situação: tetos conferidos no fim do BudgetsSeeder, com teste
- **API-212** · tamanho · baixa (linhas 107-178): O `run` do `PersonaNotificationsSeeder` tem cerca de 70 linhas com três tarefas. Extrair `insertTriggeredAlertNotices`, `insertConsentNotices` e `markOlderAsRead`.
  - Situação: divididos por parte; saída comparada com a anterior em 34 sementes e 4 datas

### `src/database/seeders/seed.module.ts`

- **API-213** · morto · baixa (linhas 3,9): Nenhum seeder usa mais o `DevSeedModule`: o `BankingSeeder` grava os lançamentos sozinho, e o `DevSeedService` só é usado pelos testes. Tirar o import, deixar só `AppModule` e corrigir os comentários daqui e de dev-seed.module.ts, que ainda citam o `BankingSeeder`.
  - Situação: feito

### `src/infra/cache/redis.provider.ts`

- **API-137** · erro · baixa (linhas 6-13): Sem ouvinte de `error` (o ioredis escreve no console, fora do pino) e sem `commandTimeout`: com o Redis travado, limite por usuário e idempotência seguram todos os pedidos. Registrar pelo logger e pôr `commandTimeout` de 2 a 3 s.
  - Situação: corrigido

### `src/infra/database/migrations/0031_auth_email_password_set.sql`

- **API-214** · erro · baixa (linhas 14): `lower(u.email) = lower(trim(p_email))` (também na 0027) não aproveita o índice único de `auth.users.email`; a consulta roda numa rota pública e tende a ficar lenta com muitas contas. Não medido: confirmar com EXPLAIN. O Auth guarda o e-mail em minúsculas, então `u.email = lower(trim(p_email))` deve bastar. Só em migração nova; não editar esta.
  - Situação: exige migração em banco real: registrado em pendencias.md com o SQL proposto

### `src/infra/database/schema/banking.ts`

- **API-138** · contrato · baixa (linhas 211, 276-281): `transactions.bill_id` é FK para `card_bills` sem `ownedParentPolicies`, e `guara_api` tem INSERT e UPDATE na tabela: a regra do CLAUDE.md pede a policy para cada pai. Hoje nada grava essa coluna; acrescentar a policy (`nullable`, com `name`) antes de ligar as faturas.
  - Situação: exige migração em banco real: registrado em pendencias.md com o SQL proposto
- **API-139** · duplicação · baixa (linhas 20-22): `cents`, `day` e `instant` repetidos em investments, market, planned-expenses e subscriptions. Mover para `_shared.ts`.
  - Situação: corrigido

### `src/infra/database/schema/categories.ts`

- **API-140** · contrato · baixa (linhas 90-91): `account_id` sem FK, com o comentário 'até a tabela de contas existir', que já existe (`bank_accounts`). A regra pode apontar para conta apagada ou de outra pessoa. Migração com FK `on delete cascade` e `ownedParentPolicies` (`nullable`), além da validação no service (A1).
  - Situação: exige migração em banco real: registrado em pendencias.md com o SQL proposto

### `src/infra/database/schema/investments.ts`

- **API-141** · duplicação · baixa (linhas 23-24): Atalhos de coluna (`cents`, `day`, `instant`) repetidos em outros schemas. Importar de `_shared.ts` (veja banking.ts).
  - Situação: corrigido

### `src/infra/database/schema/layouts.ts`

- **API-142** · nome · baixa (linhas 17): Comentário velho do formato de `blocks`: faltam `columns`, `height` e `minHeight`. Apontar para `layoutBlockSchema`.
  - Situação: corrigido

### `src/infra/database/schema/market.ts`

- **API-143** · duplicação · baixa (linhas 72): Atalhos de coluna (`cents`, `day`, `instant`) repetidos em outros schemas. Importar de `_shared.ts` (veja banking.ts).
  - Situação: corrigido

### `src/infra/database/schema/planned-expenses.ts`

- **API-144** · duplicação · baixa (linhas 6-7): Atalhos de coluna (`cents`, `day`, `instant`) repetidos em outros schemas. Importar de `_shared.ts` (veja banking.ts).
  - Situação: corrigido

### `src/infra/database/schema/subscriptions.ts`

- **API-145** · duplicação · baixa (linhas 17-18): Atalhos de coluna (`cents`, `day`, `instant`) repetidos em outros schemas. Importar de `_shared.ts` (veja banking.ts).
  - Situação: corrigido

### `src/infra/logger/redact.ts`

- **API-148** · bug · baixa (linhas 37-40): `seen` nunca é desfeito: o mesmo objeto citado duas vezes, sem ciclo, sai como `[Circular]` e o log perde dado. Remover do conjunto ao terminar o ramo.
  - Situação: corrigido

### `src/infra/queue/queue-connection.ts`

- **API-149** · erro · baixa (linhas 16-22): `maxRetriesPerRequest: null` com fila offline também na conexão de quem só enfileira pela API: com o Redis fora, `queue.add` prende o pedido HTTP sem prazo. Usar conexão própria dos producers com `enableOfflineQueue: false`.
  - Situação: mantido: a conexão única das filas é decisão registrada (limite de conexões do Redis) e não aceita prazo por comando, que derrubaria as leituras bloqueantes dos workers; o cache, que está no caminho de todo pedido, ganhou prazo

### `src/integrations/brapi/brapi.client.ts`

- **API-150** · bug · média (linhas 392): O preço vira centavos inteiros já na leitura. Cripto abaixo de meio centavo (SHIB, PEPE) fica com `priceCents = 0` e a posição aparece valendo R$ 0,00, com perda de 100%. Levar o preço em texto decimal até a avaliação; enquanto isso, devolver `null` quando o preço é maior que 0 e arredonda para 0.
  - Situação: corrigido: preço que não cabe em centavos fica sem cotação em vez de valer zero; guardar mais casas está em pendencias.md
- **API-151** · erro · baixa (linhas 439-477, 553-562): Um lote com falha (429, timeout) derruba o `Promise.all` e descarta os lotes que deram certo; e as rotas de cripto não tratam `not_found` como as de ações, então uma moeda desconhecida derruba o lote. Usar `Promise.allSettled`, devolver o que veio e registrar a falha; tratar `not_found` igual.
  - Situação: corrigido
- **API-152** · erro · baixa (linhas 481-515): `for (let page = 1; ; page += 1)` não tem teto de páginas: uma resposta errada da fonte vira laço sem fim no worker. Limitar (ex.: 100 páginas) e registrar.
  - Situação: corrigido
- **API-153** · tamanho · baixa (linhas 1-714): 714 linhas com contrato, tipos crus, conversões e cliente. Separar em `brapi.types.ts`, `brapi.mapping.ts` e o cliente. O cálculo de dias por página de `getMacroSeries` (640-656) e `getCurrencyHistory` (683-699) é o mesmo: uma função só.
  - Situação: corrigido

### `src/integrations/http.ts`

- **API-154** · erro · baixa (linhas 45-52): 403 vira sempre erro de `plan`, regra que só vale para a Brapi; em Resend, Expo e Supabase é credencial ou permissão. Deixar o tipo do 403 como opção do cliente.
  - Situação: corrigido
- **API-155** · duplicação · baixa (linhas 45-52): O tratamento de falha de rede, timeout e status de `requestJson` é repetido em `storage.client.ts` 94-118 e `auth-admin.client.ts` 33-54. Extrair `fetchUpstream` daqui e usar nos três.
  - Situação: corrigido

### `src/integrations/malvo/malvo.client.ts`

- **API-156** · contrato · baixa (linhas 9-90): Os tipos provisórios daqui divergem do contrato real em `malvo.types.ts`. Trocar pelos tipos de lá. Os métodos de `NotImplementedMalvoClient` declaram Promise mas lançam na hora: marcar como `async` para rejeitarem.
  - Situação: adiado: só vale quando a sincronização do Open Finance (E01, do sócio) for ligada; registrado em pendencias.md

### `src/integrations/malvo/malvo.mapping.ts`

- **API-157** · bug · média (linhas 284): `TICKER = /^[A-Z]{4}\d{1,2}[A-Z]?$/` recusa códigos com número na raiz: B3SA3 fica sem ticker e sem cotação. Usar `/^[A-Z][A-Z0-9]{3}\d{1,2}[A-Z]?$/`. O mapeamento ainda não está ligado à sincronização; corrigir antes disso.
  - Situação: corrigido
- **API-158** · bug · média (linhas 311-349): Antes de ligar a sincronização: `raw.currencyCode` é ignorado (investimento em US$ entra como reais); e sem `amountOriginal` o custo usa `amount` (valor bruto atual) ou o preço médio 0, o que inventa custo e mostra ganho falso. Recusar ou converter moeda diferente de BRL e tratar custo desconhecido como `null`.
  - Situação: adiado: só vale quando a sincronização do Open Finance (E01, do sócio) for ligada; registrado em pendencias.md
- **API-159** · contrato · média (linhas 64-86): Aqui a conexão fica `expiring` a 15 dias do fim; em `shared/connections/consent.ts` 7, a 7 dias. O estado mudaria conforme quem gravou por último. Usar `consentState()` e apagar `EXPIRING_DAYS`.
  - Situação: corrigido na etapa de perfil e conexões
- **API-160** · erro · baixa (linhas 68-88): O `switch` não tem `default`: um status novo do provedor devolve `undefined` numa coluna obrigatória. Devolver `error` e registrar.
  - Situação: corrigido

### `src/integrations/push/push.client.ts`

- **API-161** · duplicação · baixa (linhas 45): `chunk` igual ao de `brapi.client.ts` 347. Mover para `shared/`.
  - Situação: corrigido

### `src/integrations/storage/storage.client.ts`

- **API-162** · erro · baixa (linhas 56): Todo 400 conta como 'arquivo não existe', inclusive chave ou bucket errados: a falha de configuração fica escondida. Conferir `statusCode: "404"` no corpo.
  - Situação: corrigido
- **API-163** · duplicação · baixa (linhas 94-118): Repete o tratamento de rede e timeout de `integrations/http.ts`. Usar um `fetchUpstream` comum.
  - Situação: corrigido

### `src/integrations/supabase-auth/auth-admin.client.ts`

- **API-164** · duplicação · baixa (linhas 33-54): Repete o tratamento de rede e timeout de `integrations/http.ts`. Usar um `fetchUpstream` comum.
  - Situação: corrigido

### `src/integrations/twelve-data/twelve-data.client.ts`

- **API-165** · bug · baixa (linhas 156): Variação negativa minúscula sai como "-0.00" (`toFixed`). Usar a função corrigida de `shared/finance/decimal.ts`.
  - Situação: corrigido

### `src/modules/account-deletion/account-deletion.service.ts`

- **API-001** · bug · baixa (linhas 37-45): As conexões são revogadas uma a uma; se a segunda falhar, a mensagem diz 'Nada foi apagado', mas a primeira já foi desconectada. Trocar o texto por algo como 'Não foi possível concluir a exclusão. Alguns bancos podem já ter sido desconectados; tente de novo.'
  - Situação: corrigido
- **API-002** · erro · baixa (linhas 55): cache.delete roda depois de o usuário já ter sido apagado; se o Redis falhar, a exclusão concluída responde 500. Envolver em try/catch com log (o cache expira em 60 s).
  - Situação: corrigido

### `src/modules/account-deletion/unconfirmed-cleanup.service.ts`

- **API-003** · camada · baixa (linhas 34-36): SQL dentro do service. Mover a consulta para um repository do módulo.
  - Situação: corrigido

### `src/modules/accounts/account-view.ts`

- **API-004** · tipos · baixa (linhas 37): Cast 'as' em connectionStatus porque AccountBalance.connectionStatus é string (accounts.service.ts:13). Tipar o campo na origem com o enum de status (sem revoked) e remover o cast.
  - Situação: corrigido

### `src/modules/accounts/accounts-read.service.ts`

- **API-005** · camada · média (linhas 51-68): Carrega todas as transações do mês (laço de páginas de 500) só para somar gasto e entrada. Criar em TransactionsService um total em SQL (from, to, accountIds) reusando as condições SPENDING/INCOME e usar aqui.
  - Situação: corrigido
- **API-006** · duplicação · baixa (linhas 57, 69-81): O último dia do mês é recalculado à mão (já existe lastDayOfMonth em shared/budgets) e o mapeamento linha->transação repete o toSpendingTransaction de insights.service. Usar a função existente e um único mapeador compartilhado.
  - Situação: corrigido

### `src/modules/accounts/accounts.service.ts`

- **API-007** · camada · média (linhas 45-61): Consulta ORM direto no service. Mover para AccountsRepository, como nos outros módulos.
  - Situação: corrigido

### `src/modules/ai/ai.module.ts`

- **API-008** · camada · baixa (linhas 5): @Global() em módulo de domínio. Importar AiModule explicitamente nos módulos que registram tools e no ChatModule.
  - Situação: corrigido

### `src/modules/ai/tool-registry.ts`

- **API-009** · morto · baixa (linhas 33-35): get() não é usado em src nem em test. Remover.
  - Situação: corrigido

### `src/modules/anomalies/anomalies-detector.ts`

- **API-010** · duplicação · baixa (linhas 58-71): Laço de páginas de 500 repetido em pelo menos 7 lugares (accounts-read, insights, category-rule-applier, report-generator, planned-expenses, subscriptions-detector). Criar TransactionsService.listAll(db, userId, filter) e usar em todos.
  - Situação: corrigido

### `src/modules/anomalies/anomalies.ai-tools.ts`

- **API-011** · bug · média (linhas 28-39): A tool manda ao modelo todas as transações incomuns, sem teto: o custo em tokens cresce com o histórico (outras tools limitam a 20 ou 50). Enviar as 20 mais recentes mais o total, e respeitar o histórico do plano.
  - Situação: corrigido

### `src/modules/anomalies/anomalies.repository.ts`

- **API-012** · tipos · baixa (linhas 12, 49): linkNotification sem tipo de retorno (Promise<void>) e status?: string poderia ser o tipo do enum. Declarar os dois.
  - Situação: corrigido

### `src/modules/anomalies/anomalies.service.ts`

- **API-014** · contrato · baixa (linhas 22, 48-67): details (jsonb cru, record<string, unknown>) sai na resposta e só repete o amountCents da transação; o web não usa. Tipar ou retirar do contrato, conferindo antes o app mobile.
  - Situação: mantido: o app mobile lê a rota e o campo não expõe nada além do valor do lançamento; retirada registrada em pendencias.md

### `src/modules/belongings/belongings.scheduler.ts`

- **API-015** · morto · baixa (linhas 1-30): Só remove o agendamento da FIPE, aposentado. O próprio comentário diz que pode sair depois que todos os ambientes tiverem iniciado esta versão; confirmar isso e remover junto com a fila BELONGINGS.
  - Situação: mantido de propósito; registrado em pendencias.md

### `src/modules/belongings/belongings.service.ts`

- **API-017** · camada · baixa (linhas 102-106): find antes do update é redundante: o update já devolve null quando não acha. Remover a leitura.
  - Situação: corrigido
- **API-018** · duplicação · baixa (linhas 18-20): Helper de erro de campo (invalid(path, message)) repetido em budgets.service, category-rules.service, investments.service, insights.service e goals.service. Criar AppException.invalidField(path, message).
  - Situação: corrigido

### `src/modules/budgets/budget-spending.ts`

- **API-019** · nome · baixa (linhas 26-32): [await a, await b] parece paralelo, mas é sequencial. Usar duas const (o mesmo em categorization.service.ts:56).
  - Situação: corrigido

### `src/modules/budgets/budgets.ai-tools.ts`

- **API-021** · duplicação · baixa (linhas 24-29): Regex de mês copiada do schema (igual em insights.ai-tools 9-12). Importar o schema de mês compartilhado.
  - Situação: corrigido

### `src/modules/budgets/budgets.service.ts`

- **API-025** · duplicação · baixa (linhas 30-36): isDuplicate (código 23505 pela cadeia de cause) repetido em category-rules.service, goals.service e users.service. Criar isUniqueViolation(error, constraint) em infra/database.
  - Situação: corrigido
- **API-026** · bug · baixa (linhas 122-129): Mês 0000-01 passa na regex (\d{4}), o Postgres recusa a data e a rota responde 500 em vez de 422. Um único schema de mês compartilhado, com ano começando em 19 ou 20, também para insights.
  - Situação: corrigido
- **API-027** · duplicação · baixa (linhas 130-131): A árvore de categorias é lida duas vezes (ofMonth já lê e devolve nameOf). Usar a de ofMonth.
  - Situação: corrigido

### `src/modules/categories/categorization.service.ts`

- **API-028** · duplicação · baixa (linhas 56-67): Mesmo mapeamento de regra do category-rule-applier e [await a, await b] sequencial que parece paralelo. Usar toRuleForMatch(row) e duas const.
  - Situação: corrigido

### `src/modules/categories/category-rule-applier.ts`

- **API-029** · duplicação · baixa (linhas 41-62): Mapeamento da linha para CategoryRuleForMatch igual ao de categorization.service.ts:57-67, e laço de páginas repetido. Extrair toRuleForMatch(row) e usar o listAll comum.
  - Situação: corrigido

### `src/modules/categories/category-rules.service.ts`

- **API-030** · bug · média (linhas 153-169): upsertMerchantRule só acha regra sem conta e sem faixa de valor, mas a chave única (usuário, match_type, pattern, account_id) ignora a faixa. Ex.: existe regra 'ifood' com mínimo de R$ 50; ao corrigir uma compra com 'aplicar aos próximos' dá 409, e a categoria da compra já foi gravada (transactions-read.service.ts:98-120). Procurar por matchType + pattern + accountId null e atualizar, de preferência com on conflict do update.
  - Situação: corrigido
- **API-031** · bug · baixa (linhas 80-87, 110): accountId não é validado (não há FK): aceita conta inexistente ou de outra pessoa e cria uma regra que nunca casa. Validar pelo AccountsService e responder 422.
  - Situação: corrigido
- **API-033** · bug · baixa (linhas 139-147): apply enfileira sem jobId: cliques repetidos criam vários jobs iguais de 90 dias. Deduplicar por regra na fila.
  - Situação: corrigido
- **API-034** · morto · baixa (linhas 61-64): Comentário desatualizado ('Reaplicar nos lançamentos antigos depende do C1'): o apply já existe. Remover.
  - Situação: corrigido

### `src/modules/categories/category-tree.service.ts`

- **API-035** · duplicação · baixa (linhas 22-34): O mapa de nomes de categoria tem outra implementação em insights.service (em f9d2735; no HEAD foi para shared/categories). Fazer o tree usar a versão compartilhada.
  - Situação: corrigido

### `src/modules/chat/chat.controller.ts`

- **API-037** · bug · média (linhas 165-185): res.on('close') só é registrado depois do prepareMessage. Se o cliente cair nesse intervalo, o evento já passou, nada aborta e a resposta inteira do modelo é paga. Registrar antes, ou abortar logo se res.closed.
  - Situação: corrigido
- **API-038** · camada · baixa (linhas 157-201): O controller cuida da trava por usuário e do ciclo da geração. Mover trava e liberação para um método do service; o controller só escreve o SSE.
  - Situação: corrigido
- **API-039** · contrato · baixa (linhas 112-113): GET conversations/:id sem @ApiOperation. Adicionar o resumo.
  - Situação: corrigido

### `src/modules/chat/chat.repository.ts`

- **API-040** · camada · baixa (linhas 109-129): select() sem colunas traz o tsvector search de cada mensagem (até 50 por página), que ninguém usa. Listar as colunas.
  - Situação: corrigido

### `src/modules/connections/connections.service.ts`

- **API-041** · camada · média (linhas 30-52): Consultas ORM no service. Criar ConnectionsRepository, compartilhado com consent-expiry.
  - Situação: corrigido na etapa de perfil e conexões

### `src/modules/connections/consent-expiry.service.ts`

- **API-042** · bug · média (linhas 52-74): Sem try/catch por linha: uma conexão com erro interrompe o laço, e as novas tentativas param na mesma linha, então as demais pessoas não recebem o aviso de vencimento. Tratar erro por conexão, contar falhas e lançar no fim.
  - Situação: corrigido na etapa de perfil e conexões
- **API-043** · bug · média (linhas 57-61): O UPDATE filtra só por id e usuário: conexão revogada ou renovada entre o select e o update volta para expiring e gera aviso falso. Exigir também status active/expiring e o mesmo consent_expires_at, e avisar só se uma linha mudou.
  - Situação: corrigido na etapa de perfil e conexões
- **API-044** · camada · baixa (linhas 35-50): SQL no service. Mover para o ConnectionsRepository.
  - Situação: corrigido na etapa de perfil e conexões

### `src/modules/connections/holder-cpf.service.ts`

- **API-045** · camada · média (linhas 8, 32-35, 50-53): Lê e grava profiles, tabela do módulo users, e importa ../users/cpf-hash por caminho relativo. Expor em UsersService os métodos cpfHashOf e markCpfVerified e usar esses.
  - Situação: corrigido
- **API-046** · camada · baixa (linhas 41): Chamada HTTP à Malvo com a transação do banco aberta. Fazer a chamada externa antes de abrir a transação (o service ainda não tem chamador em produção).
  - Situação: corrigido

### `src/modules/dashboard/dashboard-blocks.ts`

- **API-047** · bug · média (linhas 25-32): investmentsMonthChangeCents é a diferença de valor da carteira: um aporte de R$ 10.000 aparece como '+R$ 10.000 em novembro' no Início e em Investimentos. Descontar aportes e resgates do mês, ou trocar o texto para deixar claro que inclui aportes.
  - Situação: corrigido

### `src/modules/dashboard/dashboard.service.ts`

- **API-048** · bug · média (linhas 28, 62-65, 137-141): Cache de 60 s sem invalidação nas escritas: criar meta, posição ou orçamento e voltar ao Início mostra dado antigo por até 60 s, mesmo com o web refazendo a consulta. Apagar dashboard:<userId> após escritas com sucesso (um ponto só) ou retirar o cache.
  - Situação: corrigido
- **API-049** · erro · baixa (linhas 64, 141): Falha do Redis no get/set derruba o painel inteiro, que foi feito para nunca dar 500 por um bloco. Tratar como cache vazio, com log.
  - Situação: corrigido
- **API-050** · camada · baixa (linhas 82-86): summary e evolution carregam carteira e cotações cada um; são cerca de 10 transações paralelas por pedido, com pool de 10. Reusar a carteira já carregada.
  - Situação: conferido: o painel só lê a carteira uma vez e, sem cache, o Início responde em ~50 ms (12 pedidos, base local); reaproveitar entre blocos não compensa a complexidade

### `src/modules/goals/goals.service.ts`

- **API-051** · tamanho · baixa (linhas 83-144): create tem cerca de 60 linhas. Extrair a resolução da simulação para um método.
  - Situação: corrigido
- **API-052** · camada · baixa (linhas 220-233): assertOwnPositions avalia a carteira inteira, com cotações, só para conferir ids. Usar um InvestmentsService.ownPositionIds() leve.
  - Situação: corrigido
- **API-053** · duplicação · baixa (linhas 42-48): Checagem de chave única repetida em 4 services. Usar o isUniqueViolation comum.
  - Situação: corrigido

### `src/modules/insights/insights.ai-tools.ts`

- **API-054** · bug · baixa (linhas 119-128): Quando 'to' é anterior ao início do histórico do plano, 'from' fica depois de 'to' e o modelo recebe 'O início do período vem depois do fim' em vez do limite do plano. Se to < início, devolver o aviso de limite.
  - Situação: corrigido
- **API-055** · duplicação · baixa (linhas 9-12): Regex de mês copiada do schema. Importar o schema compartilhado.
  - Situação: corrigido

### `src/modules/insights/insights.controller.ts`

- **API-056** · camada · média (linhas 54, 69, 80-84, 98): A regra de período do plano fica no controller e se repete em insights.ai-tools.ts:35. Quem chama o service direto fica sem a checagem. Mover para InsightsService.
  - Situação: corrigido

### `src/modules/insights/insights.service.ts`

- **API-057** · camada · média (linhas 145-172, 281, 292-303): category relê todas as transações do mês a cada página só pelo total, e spending carrega até 4 meses em memória para somar por categoria, embora TransactionsService.sumsByCategory já faça em SQL. Usar as somas em SQL e agrupar por estabelecimento também em SQL.
  - Situação: corrigido
- **API-058** · tamanho · baixa (linhas 134-195): spending tem cerca de 60 linhas. Separar a leitura dos dados da montagem da resposta.
  - Situação: corrigido
- **API-059** · duplicação · baixa (linhas 66-70, 349-372): lastDayOfMonth, checagem de mês futuro (igual a budgets.service 121-125) e laço de páginas repetidos. Usar as funções comuns.
  - Situação: corrigido

### `src/modules/investments/investments.repository.ts`

- **API-060** · morto · baixa (linhas 26-31, 59-65): findPosition não é usado; DOMESTIC_LISTING só é usado em um spec. Remover o primeiro e levar o segundo para o teste. O comentário de NO_PROVIDER_DETAILS sobre purchasedOn está desatualizado.
  - Situação: corrigido
- **API-061** · bug · baixa (linhas 186, 197-203): listTrackedSymbols inclui tickers dos EUA na atualização de cotações da B3, com chamadas à toa e risco de símbolo igual. Filtrar mic_code is null e declarar o retorno Promise<string[]>.
  - Situação: corrigido

### `src/modules/investments/investments.service.ts`

- **API-062** · tamanho · alta (linhas 131-780): Arquivo de 883 linhas com 5 responsabilidades; resolveNew (588-681), resolveUsListing (688-779) e addMovement (274-359) têm cerca de 90 linhas cada. Separar em: cadastro de posição, cotação/avaliação da carteira (também para o snapshot), movimentações e montagem das respostas.
  - Situação: corrigido
- **API-063** · bug · média (linhas 184-223): PATCH aceita averagePriceCents em posição dos EUA sem mexer em originalAveragePrice: o custo em R$ diverge do preço em US$, e não há como corrigir o preço em US$. Responder 422 a averagePriceCents quando houver micCode e aceitar originalAveragePrice, recalculando o custo.
  - Situação: corrigido
- **API-064** · bug · média (linhas 184-230, 274-359): update, remove e addMovement não olham source: uma posição vinda do Open Finance pode ser editada, apagada ou movimentada à mão e divergir do banco (keepSeparate confere). Responder 409 quando não for manual; a documentação não define a regra, confirmar com o produto.
  - Situação: corrigido
- **API-066** · bug · baixa (linhas 368-376): O preview espalha NO_PROVIDER_DETAILS depois de values e apaga purchasedOn de ativo dos EUA (o create devolve a data). Espalhar NO_PROVIDER_DETAILS primeiro.
  - Situação: corrigido
- **API-067** · nome · baixa (linhas 389, 513): toLowerCase() no rótulo gera 'etf' e 'bdr' na mensagem, e há um replace(/^Ação$/) à parte. Uma função única para o rótulo dentro da frase.
  - Situação: corrigido

### `src/modules/investments/portfolio-snapshot.service.ts`

- **API-068** · bug · média (linhas 91-126): Sem cotação às 21h, a foto do dia é gravada com valor menor e, por ser só inserção, não é corrigida: a evolução mostra uma queda falsa (unvaluedPositions é gravado, mas evolution o ignora). Não gravar a foto parcial e contar como falha para tentar de novo.
  - Situação: corrigido
- **API-069** · duplicação · média (linhas 71-114): Repete o mapeamento da posição e a montagem de cotações de investments.service 92-106 e 303-329; uma mudança em só um lado faz a evolução divergir do resumo. Extrair para um service de avaliação comum.
  - Situação: corrigido

### `src/modules/investments/portfolio.processor.ts`

- **API-070** · erro · média (linhas 19-21): Com failed > 0 o job termina como sucesso, então attempts: 3 nunca age e esses usuários ficam sem a foto do dia. Lançar erro quando houver falha (repetir é seguro).
  - Situação: corrigido

### `src/modules/layouts/layouts.repository.ts`

- **API-071** · tipos · baixa (linhas 11, 19): find e upsert sem tipo de retorno explícito. Declarar.
  - Situação: corrigido

### `src/modules/market/market-cache.ts`

- **API-072** · erro · baixa (linhas 35-52): `remember` não junta buscas iguais: quando a chave vence, cada pedido simultâneo do mesmo ativo chama a Brapi, e uma falha não é lembrada (cada pedido espera de novo o timeout). Usar uma trava curta no Redis (`setIfAbsent`): quem não pega a trava lê a cópia antiga.
  - Situação: corrigido

### `src/modules/market/market.processor.ts`

- **API-073** · bug · média (linhas 19): A fila `market` roda com concorrência 1. `fetch-prices`, que a API espera por no máximo 8 s, fica atrás do catálogo, do refresh da B3 e do refresh dos EUA (que pode dormir até 60 s depois de um 429). Resultado: cotação ou câmbio vem null ou velho na tela. Usar `@Processor(QueueName.MARKET, { concurrency: 5 })` (as reservas de crédito já são atômicas no banco) ou uma fila só para `fetch-prices`.
  - Situação: corrigido

### `src/modules/market/market.service.ts`

- **API-074** · bug · baixa (linhas 151-158): `getQuotes` manda à Brapi também ativos do catálogo com `isActive = false`, que gastam pedido e nunca têm preço (o `BrapiPriceProvider` já filtra). Passar só os ativos: `[...assets.values()].filter((a) => a.isActive)`, expondo o campo no retorno do repository.
  - Situação: corrigido

### `src/modules/market/prices/foreign-assets.service.ts`

- **API-075** · bug · baixa (linhas 19-26): Ticker que não existe nos EUA não é lembrado: cada nova tentativa enfileira uma busca e gasta 1 crédito da Twelve Data. Guardar no Redis uma marca de 'não encontrado' por algumas horas.
  - Situação: corrigido

### `src/modules/market/prices/price-fetch.requester.ts`

- **API-076** · bug · média (linhas 28-43): Não há intervalo mínimo depois de um pedido sem resultado (câmbio fora do plano da Brapi, crédito esgotado, worker parado). O job é removido ao terminar, então toda abertura de tela cria outro e pode esperar 8 s pela cotação e mais 8 s pelo câmbio. Gravar no Redis uma marca de 60 s por `digest` quando o pedido falha ou volta vazio e, com ela, devolver `false` na hora.
  - Situação: corrigido
- **API-077** · erro · baixa (linhas 46-56): `this.events` é guardado antes de `waitUntilReady()`. Se a conexão falhar, a instância não pronta fica guardada e os próximos pedidos não esperam a conexão. Guardar a promise e limpá-la (com `close()`) no erro.
  - Situação: corrigido

### `src/modules/market/prices/prices.repository.ts`

- **API-078** · camada · baixa (linhas 52-74): `listHeldForeignListings` lê `investment_positions`, tabela do módulo investments. Mover a consulta para o módulo investments e registrá-la como mais uma fonte do `ForeignListingsRegistry`, que já existe para isso.
  - Situação: corrigido

### `src/modules/market/prices/refresh-foreign-quotes.job.ts`

- **API-079** · erro · baixa (linhas 88-95): O aviso só compara `batch.length` com `due.length` (cota diária). Quando o lote para no meio pelo limite por minuto, nada é registrado. Comparar `result.fetched` com `due.length` e dizer qual limite parou.
  - Situação: corrigido

### `src/modules/market/prices/twelve-data.provider.ts`

- **API-080** · bug · média (linhas 92-109, 135-140): Depois de um 429 no worker, o ticker atual espera e é buscado, mas o seguinte volta a reservar com `now` (o início do job), cuja janela acabou de ser enchida por `exhaustMinute`. A reserva falha, vira `over_budget` e o resto do lote não é buscado. Reservar sempre com o relógio atual (`new Date()`), deixando `now` só para a validade do cache.
  - Situação: corrigido
- **API-081** · bug · média (linhas 138-140): Quando o teto próprio por minuto enche, `reserve` devolve false e o lote para, mesmo com `retryOnRateLimit`. Cada rodada do worker busca só o que cabe em um minuto e o resto continua vencido até as rodadas seguintes. Com `retryOnRateLimit`, se ainda houver crédito no dia, esperar o próximo minuto e tentar de novo.
  - Situação: corrigido

### `src/modules/market/quotes.service.ts`

- **API-082** · bug · baixa (linhas 71-76): Lê o Redis um ticker por vez dentro do laço; uma carteira com 40 ativos faz 40 idas em sequência. Ler com `Promise.all` sobre os tickers únicos.
  - Situação: corrigido

### `src/modules/notifications/delivery.repository.ts`

- **API-083** · duplicação · baixa (linhas 30-45): `findSettings` e `listDevices` repetem as consultas de `notifications.repository.ts`. Usar o mesmo repository nos dois services do módulo.
  - Situação: corrigido

### `src/modules/planned-expenses/planned-expenses.service.ts`

- **API-085** · bug · baixa (linhas 104-113, 219-235): Lê por `merchantKey` e depois insere. Dois toques seguidos em aceitar ou dispensar a mesma sugestão batem no índice único `planned_expenses_user_merchant_key` e o segundo responde 500. Usar `onConflictDoNothing` no insert e responder 409 (criar) ou 204 (dispensar) quando não voltar linha.
  - Situação: corrigido
- **API-086** · duplicação · baixa (linhas 174-187): Laço que junta todas as páginas de 500 lançamentos, repetido em `report-generator.ts` e `subscriptions-detector.ts`. Criar `TransactionsService.listAll(db, userId, filtros)` e usar nos três.
  - Situação: corrigido
- **API-087** · duplicação · baixa (linhas 276-283): `assertCategory` é igual ao de `subscriptions.service.ts` 193-200. Mover para `CategoriesService.assertExists(userId, categoryId)`.
  - Situação: corrigido

### `src/modules/price-alerts/price-alerts.ai-tools.ts`

- **API-089** · bug · baixa (linhas 25-41): Manda todos os alertas ao modelo, sem teto; no Pro são ilimitados e o custo em tokens cresce junto. Cortar em 50 e informar o total.
  - Situação: corrigido

### `src/modules/price-alerts/price-alerts.checker.ts`

- **API-090** · duplicação · baixa (linhas 66-115): `check` e `checkForeign` repetem o mesmo laço e abrem uma transação por ticker cotado, mesmo sem alerta para ele. Extrair um método comum e buscar antes, em uma consulta, os tickers que têm alerta ativo.
  - Situação: corrigido
- **API-091** · tipos · baixa (linhas 118): `trigger` é público e não declara o retorno. Declarar `Promise<boolean>`.
  - Situação: corrigido

### `src/modules/price-alerts/price-alerts.service.ts`

- **API-093** · bug · baixa (linhas 259-262): Usa `quotesInBrl`, que também busca o câmbio, e aproveita só o preço em dólar. Sem câmbio recente, abrir ou criar um alerta dos EUA pode esperar até 8 s a mais. Usar a leitura de cotação sem conversão.
  - Situação: corrigido
- **API-094** · bug · baixa (linhas 296-301): Busca o nome de cada ativo dos EUA com uma consulta por ativo. Fazer uma busca em lote no repository por pares (ticker, bolsa).
  - Situação: corrigido

### `src/modules/reports/report-generator.ts`

- **API-096** · erro · baixa (linhas 74-117): Se o upload der certo e a gravação do `finish` falhar na última tentativa, o pedido vira `failed` e o arquivo com dados pessoais fica no bucket: a limpeza só procura pedidos `ready`. Apagar `path` no catch final, com o erro da remoção só registrado.
  - Situação: corrigido
- **API-097** · duplicação · baixa (linhas 167-173): Mesmo laço de páginas de 500 de `planned-expenses.service.ts` e `subscriptions-detector.ts`. Usar `TransactionsService.listAll`.
  - Situação: corrigido

### `src/modules/reports/reports.service.ts`

- **API-098** · bug · baixa (linhas 122-124): Baixar um pedido `failed` responde 'O relatório ainda não está pronto.', e a pessoa espera por algo que não vem. Para `failed`, responder que a geração falhou e que é preciso pedir de novo.
  - Situação: corrigido
- **API-099** · bug · baixa (linhas 32-48, 82): Se o worker cair no meio, o pedido fica `processing` para sempre na tela; `STUCK_AFTER_MS` só libera o limite de 2. Em `toExport`, mostrar `failed` quando `queued` ou `processing` passar desse prazo.
  - Situação: corrigido
- **API-100** · nome · baixa (linhas 156-160): Dois blocos de documentação seguidos: o de `paramsOf` ficou acima de `assertPlan`. Mover o primeiro para o método certo.
  - Situação: corrigido

### `src/modules/simulations/simulations.service.ts`

- **API-101** · bug · média (linhas 424-440): `categoryAverages` chama `insights.spending` 3 vezes em sequência e cada chamada carrega o mês pedido e mais 3 anteriores: são 12 leituras de mês inteiro para uma média de 3 meses. Abrir 'cortar um gasto' e calcular por categoria ficam lentos em contas com muitos lançamentos. Expor em insights uma soma por categoria do período, em uma consulta, e dividir por 3.
  - Situação: corrigido: uma consulta para os três meses (insights.categoryTotals)
- **API-102** · tamanho · baixa (linhas 394-533): O service tem 547 linhas e mistura salvar, calcular e descobrir as entradas. Mover `spendingSuggestions`, `categoryAverages`, `resolveSpendingCut` e `resolveInput` para um `SimulationInputsService` do mesmo módulo.
  - Situação: corrigido

### `src/modules/subscriptions/subscriptions-detector.ts`

- **API-104** · duplicação · baixa (linhas 57-71): Mesmo laço de páginas de 500 de `planned-expenses.service.ts` e `report-generator.ts`, com `charges` sem tipo declarado. Usar `TransactionsService.listAll`.
  - Situação: corrigido

### `src/modules/subscriptions/subscriptions.service.ts`

- **API-105** · bug · média (linhas 50): A próxima cobrança de assinatura manual nunca avança: uma mensal com próxima cobrança em 10/11 continua mostrando 10/11 em dezembro e some das próximas cobranças do Início (`dashboard-blocks.ts` 145 só aceita data de hoje em diante). Em `toSubscription`, para as ativas, avançar mês a mês ou ano a ano até a primeira data maior ou igual a hoje.
  - Situação: corrigido: a data da assinatura manual avança por período
- **API-106** · bug · média (linhas 126-132): Criar uma assinatura com o nome de uma marcada como 'não é assinatura' responde 409 'Você já tem uma assinatura com esse nome.', mas ela não aparece na lista padrão, então a pessoa fica sem saída. Se a linha existente estiver `ignored`, reativá-la com os valores novos, como `planned-expenses.service.ts` 111-112 já faz.
  - Situação: corrigido
- **API-107** · bug · baixa (linhas 126-131): Lê e depois insere: dois POST iguais ao mesmo tempo batem no índice único `subscriptions_user_merchant_key` e o segundo responde 500. Usar `onConflictDoNothing` e responder 409 quando não voltar linha.
  - Situação: corrigido
- **API-108** · bug · baixa (linhas 148-151): Renomear uma manual não atualiza `merchantKey`: depois de mudar 'Netflix' para 'Spotify', criar outra 'Netflix' dá 409 e criar 'Spotify' duplica. Atualizar a chave junto com o nome, com 409 se ela já existir.
  - Situação: corrigido
- **API-109** · duplicação · baixa (linhas 31): 70 e 760 repetem à mão `PERIODS[...].maxDays * 2` de `shared/subscriptions`. Exportar de lá uma função (ex.: `stoppedAfterDays(period)`) e usar nos dois lugares.
  - Situação: corrigido
- **API-110** · duplicação · baixa (linhas 193-200): `assertCategory` é igual ao de `planned-expenses.service.ts` 276-283. Mover para `CategoriesService.assertExists`.
  - Situação: corrigido

### `src/modules/transactions/dev-seed/dev-seed.service.ts`

- **API-111** · camada · baixa (linhas 86): SQL direto no service e um método de cerca de 100 linhas para inserir contas e lançamentos. Só roda em desenvolvimento; dividir por tabela quando for mexer.
  - Situação: divididos (plano, conexão, conta, lançamentos; gerador por parte), saída idêntica à anterior

### `src/modules/transactions/dev-seed/generator.ts`

- **API-112** · tamanho · baixa (linhas 58-340, 81): `generateDevSeed` tem cerca de 280 linhas e `purchase` recebe 7 parâmetros posicionais. Só roda em desenvolvimento; ao mexer, separar por conta e passar um objeto.
  - Situação: divididos (plano, conexão, conta, lançamentos; gerador por parte), saída idêntica à anterior

### `src/modules/transactions/transactions-read.service.ts`

- **API-113** · bug · média (linhas 98-119): PATCH com `applyToFuture: true` em lançamento sem estabelecimento grava a categoria e a nota e só depois responde 422: a tela mostra erro, mas a mudança ficou. O mesmo ocorre se o limite de regras estourar em `upsertMerchantRule`. Checar `current.merchantName` dentro da transação, antes de gravar, e criar a regra antes de confirmar (ou na mesma transação).
  - Situação: corrigido

### `src/modules/transactions/transactions.module.ts`

- **API-115** · nome · baixa (linhas 5-8): Comentário velho: 'Sem rotas ainda (E04)', mas as rotas existem em `transactions-http.module.ts`. Apontar para ele.
  - Situação: corrigido

### `src/modules/transactions/transactions.service.ts`

- **API-116** · camada · média (linhas 134-328): Todas as consultas do Drizzle estão dentro do service; é um dos módulos sem repository e o mais usado pelos outros. Mover o SQL para `TransactionsRepository`, mantendo a interface do service, e acrescentar `listAll` (hoje repetido em três lugares).
  - Situação: corrigido

### `src/modules/users/email-status.service.ts`

- **API-117** · camada · baixa (linhas 29-44): SQL direto no service. Mover as chamadas das três funções do banco para `UsersRepository`.
  - Situação: corrigido

### `src/modules/users/login.service.ts`

- **API-119** · camada · média (linhas 86-131): Chama o Supabase Auth com o `fetch` global dentro do service, fora de `src/integrations` e sem o `HTTP_FETCH`, que em teste bloqueia a rede (regra do CLAUDE.md). Mover `passwordGrant` e `rejectedApiKey` para o client `integrations/supabase-auth` e deixar no service só a tradução dos erros.
  - Situação: corrigido
- **API-121** · camada · baixa (linhas 62-68): SQL direto no service (`login_email_by_cpf`). Mover para `UsersRepository`.
  - Situação: corrigido

### `src/modules/users/users.service.ts`

- **API-122** · bug · baixa (linhas 45-57): Dois `PUT /me/cpf` simultâneos com CPFs diferentes passam pela checagem e o segundo sobrescreve o primeiro, embora o CPF não possa mudar. Gravar com `where cpf_hash is null` e responder 409 quando não voltar linha.
  - Situação: corrigido

### `src/scripts/seed-personas.ts`

- **API-166** · duplicação · baixa (linhas 83-92): Trava de banco remoto, opções e criação de conta repetidas em `seed.ts` (que não tem a trava). Extrair para `src/scripts/seed-common.ts`; isso também encurta o `main` (cerca de 70 linhas).
  - Situação: trava única em src/scripts/seed-common.ts (testada), decidida pelo endereço do banco; conta criada por SQL, sem chamada HTTP

### `src/scripts/seed.ts`

- **API-168** · duplicação · baixa (linhas 25-58): `LOCAL_HOSTS`, leitura de opções e `createAuthUser` repetidos em `seed-personas.ts`; o fetch daqui não tem timeout. Mover para `src/scripts/seed-common.ts`, com `AbortSignal.timeout`.
  - Situação: trava única em src/scripts/seed-common.ts (testada), decidida pelo endereço do banco; conta criada por SQL, sem chamada HTTP

### `src/shared/anomalies/detect.ts`

- **API-169** · bug · média (linhas 58-62, 133-143): Duplicidade: em duas compras iguais no mesmo dia sem hora (o mapeamento do Malvo grava `occurredAt: null` sempre), cada uma conta como 'antes' da outra e as duas viram suspeitas, com dois avisos; com a mesma hora exata, nenhuma é marcada. Desempatar em `before()` pelo `id` quando a data e a hora empatam ou faltam.
  - Situação: corrigido
- **API-170** · tamanho · baixa (linhas 70-146): `unusualReasons` tem 77 linhas e junta quatro regras. Uma função por regra (`isUnusualAmount`, `isUnusualNight`, `isNewCategory`, `isPossibleDuplicate`).
  - Situação: corrigido

### `src/shared/categories/keywords.ts`

- **API-171** · bug · média (linhas 14-24, 94-97): A primeira palavra que casa vence e 'mercado' (supermercado) vem antes de 'mercado livre' (compras): 'MERCADO LIVRE' e 'MERCADO PAGO' viram Supermercado e distorcem gastos e tetos; 'MERCADOLIVRE*LOJA' não casa com nada. Pôr as frases específicas antes, incluir 'mercadolivre' em compras e impedir que 'mercado pago' (meio de pagamento) caia em supermercado. Testar os três casos.
  - Situação: corrigido

### `src/shared/connections/consent.ts`

- **API-172** · contrato · média (linhas 7): Prazo de aviso de 7 dias, contra 15 em `integrations/malvo/malvo.mapping.ts` 64-65. Manter só este e reutilizá-lo no mapeamento.
  - Situação: corrigido na etapa de perfil e conexões

### `src/shared/dates/b3-calendar.ts`

- **API-173** · duplicação · baixa (linhas 41-84): `pad`, chave do dia, soma de dias e hora local repetidos em us-calendar.ts, dates.ts e day-key.ts. Reutilizar `day-key.ts`.
  - Situação: corrigido

### `src/shared/dates/dates.ts`

- **API-174** · morto · baixa (linhas 26-49): `startOfDayInSaoPaulo`, `endOfDayInSaoPaulo` e `monthRangeInSaoPaulo` só são usados no teste. Remover com os testes deles.
  - Situação: corrigido

### `src/shared/dates/us-calendar.ts`

- **API-175** · duplicação · baixa (linhas 25-36): Mesmos ajudantes de data de b3-calendar.ts. Reutilizar `day-key.ts`.
  - Situação: corrigido
- **API-176** · morto · baixa (linhas 143): `nextUsSessionOpen` só é usado no teste. Remover.
  - Situação: corrigido

### `src/shared/finance/decimal.ts`

- **API-177** · bug · baixa (linhas 40-42): `toPercentString(-0.00001)` devolve "-0.00" (conferido no decimal.js) e a tela mostra -0,00%. Arredondar com `toDecimalPlaces` e somar 0 antes do `toFixed`; usar a mesma função em brapi.client.ts 329 e twelve-data.client.ts 156.
  - Situação: corrigido

### `src/shared/money/money.ts`

- **API-178** · morto · baixa (linhas 38, 74): `parseDecimalToCents` e `sumCents` só são usados no teste; em produção a conversão é a de `finance/decimal.ts`. Remover ou unir as duas.
  - Situação: corrigido

### `src/shared/notifications/templates.ts`

- **API-179** · camada · baixa (linhas 11): Importa `brDate` de `reports/csv`: aviso depender de relatório. Mover `brDate` para `shared/dates`.
  - Situação: corrigido

### `src/shared/portfolio/instruments.ts`

- **API-180** · morto · baixa (linhas 57): `RISK_LABELS` não é usado em lugar nenhum. Remover.
  - Situação: não se aplica mais: passou a ser usado pelas rotas de tela

### `src/shared/portfolio/movements.ts`

- **API-181** · bug · baixa (linhas 64-72): Aporte com quantidade "0" (o schema aceita) numa posição zerada divide por zero: o preço médio vira infinito e a pessoa recebe 422 com o texto errado (passa do limite de R$ 100 bilhões). Em posição com saldo, o aporte é gravado e sobe o preço médio sem somar cotas. Exigir quantidade maior que 0 em `investments.schema.ts` 108.
  - Situação: corrigido
- **API-182** · tamanho · baixa (linhas 57-106, 108-112): `applyMovement` tem 50 linhas e muitos desvios: separar aporte, resgate e valor informado. A doc de `applyOriginalAverage` promete `null`, mas o retorno é sempre texto.
  - Situação: corrigido

### `src/shared/portfolio/valuation.ts`

- **API-183** · bug · baixa (linhas 86-90): `costOf` recalcula o custo pelo preço médio em centavos inteiros e ignora o `cost_cents` exato do Open Finance. Fundo com 100.000 cotas a R$ 1,234567: custo de R$ 123.000 em vez de R$ 123.456,70. Aceitar `costCents` em `PositionForValuation` e usá-lo quando existir, antes de ligar a sincronização.
  - Situação: corrigido
- **API-184** · nome · baixa (linhas 6-8): A regra documentada não cita o valor informado pela instituição, que o código usa antes do manual. Completar.
  - Situação: corrigido

### `src/shared/reports/builders.ts`

- **API-185** · duplicação · baixa (linhas 67-68): `brl` e `pctText` repetem `shared/ai/format.ts` e `shared/portfolio/allocation.ts` com pequenas variações. Juntar em `shared/money/format`.
  - Situação: corrigido em parte: datas, meses e o travessão vêm de shared/format; brl/pct das tools continuam à parte porque devolvem null

### `src/shared/reports/pdf.ts`

- **API-186** · bug · média (linhas 71-102): Na quebra de página, `drawRow` desenha o cabeçalho (negrito, cinza) depois de já ter ajustado a fonte da linha, e não a restaura: a primeira linha de cada página nova sai em negrito cinza, como cabeçalho. Mover a escolha de fonte e cor para depois da checagem de quebra (ou reaplicar após o cabeçalho).
  - Situação: corrigido
- **API-187** · tamanho · baixa (linhas 37-115): `renderPdf` tem 79 linhas com o desenho da tabela dentro. Extrair `drawTable(doc, section)`.
  - Situação: corrigido

### `src/shared/schemas/investments.schema.ts`

- **API-188** · bug · baixa (linhas 19-24, 108-110): A `quantity` da movimentação aceita "0", o que leva a mensagem errada ou a preço médio errado (veja movements.ts 64-72). Usar aqui um schema com `refine` maior que 0; no cadastro, zero pode continuar.
  - Situação: corrigido

### `src/shared/schemas/investor-profile.schema.ts`

- **API-189** · duplicação · baixa (linhas 12): `percentSchema` (genérico) mora aqui e `centsSchema` em investments.schema.ts; `cents`, `month`, `positiveCents` e `categoryId` são redeclarados em accounts, budgets, categories, dashboard, goals, insights, market, planned-expenses, reports, simulations, subscriptions e transactions. Criar `common.schema.ts` com eles e importar.
  - Situação: corrigido

### `src/shared/schemas/layouts.schema.ts`

- **API-190** · contrato · baixa (linhas 33-38): Comentário errado: chama `columns` de legado que os fronts ignoram, mas o site grava e lê a largura por ele (CLAUDE.md dos dois repos). Quem confiar no comentário quebra o editor. Corrigir: `columns` = largura no site; `minHeight` = altura no app.
  - Situação: corrigido

### `src/shared/schemas/simulations.schema.ts`

- **API-191** · morto · baixa (linhas 7): `simulationKindSchema` não é usado. Remover (os tipos vêm de `SIMULATION_KINDS`).
  - Situação: não se aplica mais: passou a ser usado pelas rotas de tela

### `src/shared/simulations/goal-progress.ts`

- **API-192** · bug · média (linhas 25-30): Conta um mês a menos quando a data cai no último dia de um mês curto: de 31/08 a 28/02 dá 5, não 6. A meta criada de uma simulação usa `addMonthsToDayKey` (que ajusta para 28/02) e depois esta conta (`goals.service.ts` 95-101), então o alvo fica com um mês a menos de inflação e o aporte necessário sai maior. Uma simulação de 1 mês feita em 31/01 vira prazo 0. Contar o mês quando `td` é o último dia do mês e `fd` é maior; testar 31/01 a 28/02.
  - Situação: corrigido

### `src/shared/simulations/modes.ts`

- **API-193** · tamanho · baixa (linhas 113-174, 208-262): `simulateRetirement` (62 linhas) e `simulateGoal` (55). Extrair o bloco da renda desejada (`desiredIncome`) e o do aporte informado.
  - Situação: extraídos desiredIncome, projectRequired e projectInformed

### `supabase/config.toml`

- **API-215** · contrato · baixa (linhas 196,240): No ambiente local a senha mínima é de 6 caracteres e a confirmação de e-mail está desligada, enquanto o site cria a conta com código de 6 dígitos por e-mail: esse fluxo não é exercitado localmente. Ligar `enable_confirmations` e alinhar `minimum_password_length` à regra do site, depois de conferir a configuração do projeto remoto (não verificada).
  - Situação: senha mínima local alinhada ao site (8); confirmação de e-mail depende de conferir o projeto remoto: pendencias.md

### `test/anomalies.e2e-spec.ts`

- **API-216** · duplicação · baixa (linhas 32): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts.
  - Situação: corrigido

### `test/budgets.e2e-spec.ts`

- **API-217** · duplicação · baixa (linhas 37): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts.
  - Situação: corrigido
- **API-218** · morto · baixa (linhas 24,179): `month` só é usado para conferir o próprio formato, sem relação com a API. Remover a variável e a verificação.
  - Situação: corrigido

### `test/categories.e2e-spec.ts`

- **API-219** · duplicação · baixa (linhas 64): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts.
  - Situação: corrigido

### `test/category-rules-apply.e2e-spec.ts`

- **API-220** · duplicação · baixa (linhas 34): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts.
  - Situação: corrigido

### `test/chat.e2e-spec.ts`

- **API-221** · duplicação · baixa (linhas 110): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts (manter aqui só os atalhos próprios deste spec).
  - Situação: corrigido

### `test/insights.e2e-spec.ts`

- **API-222** · morto · baixa (linhas 186): `expect(generateDevSeed(today)...)` confere o gerador, não a resposta: o teste de isolamento passaria mesmo se o seed do dono não gravasse nada. Trocar por uma leitura como dono que espera `hasAccounts: true`.
  - Situação: corrigido

### `test/investments.e2e-spec.ts`

- **API-223** · duplicação · baixa (linhas 101): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts.
  - Situação: corrigido
- **API-224** · duplicação · baixa (linhas 24-55): `freezeClock` e `clearMarketCache` são iguais em 4 specs (investments, market, price-alerts e simulations). Mover para `test/utils/market.ts`, com o padrão de chave opcional que o market já usa.
  - Situação: corrigido

### `test/layouts.e2e-spec.ts`

- **API-225** · duplicação · baixa (linhas 24): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts.
  - Situação: corrigido

### `test/manual/ai-real.manual-spec.ts`

- **API-226** · nome · baixa (linhas 38): `http_` não diz o que guarda (o saldo e a contagem de requisições). Renomear para `requestBudget`.
  - Situação: feito
- **API-227** · duplicação · baixa (linhas 151-155): Leitura dos eventos SSE refeita à mão, igual a `parseSse` de chat.e2e-spec.ts:23. Mover `parseSse` para `test/utils/sse.ts` e usar nos dois.
  - Situação: corrigido

### `test/market.e2e-spec.ts`

- **API-228** · duplicação · baixa (linhas 24-57): `freezeClock` e `clearMarketCache` são iguais em 4 specs (investments, market, price-alerts e simulations). Mover para `test/utils/market.ts`, com o padrão de chave opcional que o market já usa.
  - Situação: corrigido

### `test/onboarding-profile.e2e-spec.ts`

- **API-229** · duplicação · baixa (linhas 21): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts.
  - Situação: corrigido

### `test/planned-expenses.e2e-spec.ts`

- **API-230** · duplicação · baixa (linhas 43-56): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts (manter aqui só os atalhos próprios deste spec).
  - Situação: corrigido

### `test/plans.e2e-spec.ts`

- **API-231** · duplicação · baixa (linhas 34-44): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts.
  - Situação: corrigido

### `test/price-alerts.e2e-spec.ts`

- **API-232** · duplicação · baixa (linhas 86-97): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts.
  - Situação: corrigido
- **API-233** · duplicação · baixa (linhas 24-55): `freezeClock` e `clearMarketCache` são iguais em 4 specs (investments, market, price-alerts e simulations). Mover para `test/utils/market.ts`, com o padrão de chave opcional que o market já usa.
  - Situação: corrigido

### `test/reports.e2e-spec.ts`

- **API-234** · duplicação · baixa (linhas 55-70): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts (manter aqui só os atalhos próprios deste spec).
  - Situação: corrigido

### `test/seeders.e2e-spec.ts`

- **API-235** · duplicação · baixa (linhas 54-58): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts.
  - Situação: corrigido
- **API-236** · bug · baixa (linhas 15,47-50): A limpeza cobre 6 símbolos, mas o `AssetCatalogSeeder` grava todos os de `QUOTED` (cerca de 20): os outros ficam no catálogo global do banco local depois do teste. Usar `snapshotCatalog` (test/utils/catalog.ts) com todos os símbolos do gerador.
  - Situação: feito

### `test/simulations-spending.e2e-spec.ts`

- **API-237** · duplicação · baixa (linhas 28-36): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts.
  - Situação: corrigido

### `test/simulations.e2e-spec.ts`

- **API-238** · duplicação · baixa (linhas 107-118): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts.
  - Situação: corrigido
- **API-239** · duplicação · baixa (linhas 19-50): `freezeClock` e `clearMarketCache` são iguais em 4 specs (investments, market, price-alerts e simulations). Mover para `test/utils/market.ts`, com o padrão de chave opcional que o market já usa.
  - Situação: corrigido
- **API-240** · tamanho · baixa (linhas 485-767): O spec tem 801 linhas e cobre dois domínios. Mover o bloco "metas" para `goals.e2e-spec.ts`, com as utilidades de relógio e cache já compartilhadas.
  - Situação: feito

### `test/subscriptions.e2e-spec.ts`

- **API-241** · duplicação · baixa (linhas 36-52): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts (manter aqui só os atalhos próprios deste spec).
  - Situação: corrigido

### `test/transactions.e2e-spec.ts`

- **API-242** · duplicação · baixa (linhas 36-56): Cópia local do cliente autenticado. Trocar pelo `apiAs` comum proposto em test/utils/test-app.ts (manter aqui só os atalhos próprios deste spec).
  - Situação: corrigido

### `test/utils/dev-seed.ts`

- **API-243** · nome · baixa (linhas 5-9): O comentário diz que grava "o mesmo conjunto do `BankingSeeder`", mas ele usa `generateDevSeed` (2 contas, 6 meses) e o seeder usa `generateBanking` (até 5 contas, 12 meses ou mais). Corrigir o comentário.
  - Situação: feito

### `test/utils/spending.ts`

- **API-244** · duplicação · média (linhas 4-18,38-52): Mesma montagem manual do `SpendingProcessor` que está em banking.seeder.ts:157-172, com `new` de 5 repositories. Usar o `SpendingDetectionService` proposto lá e apagar a montagem.
  - Situação: SpendingDetectionService usado pelo worker, seeders e testes

### `test/utils/test-app.ts`

- **API-245** · duplicação · média (linhas 17-30): Falta um cliente autenticado comum: 17 specs repetem a mesma função (`as` ou `seededUser`, com get/post/patch/delete e o cabeçalho) e outras 7 montam o `Bearer` à mão. Criar aqui `apiAs(app, auth, userId)` e trocar nos specs aos poucos.
  - Situação: corrigido

## Endpoints

Ver `endpoints.md`.

## Sem problemas

- `.dockerignore`
- `.env.example`
- `.gitignore`
- `.husky/commit-msg`
- `.husky/pre-commit`
- `.nvmrc`
- `.prettierignore`
- `.swcrc`
- `Dockerfile`
- `commitlint.config.js`
- `docker-compose.yml`
- `drizzle.config.ts`
- `eslint.config.mjs`
- `jest.config.js`
- `jest.contract.config.js`
- `jest.e2e.config.js`
- `jest.manual.config.js`
- `nest-cli.json`
- `pnpm-workspace.yaml`
- `prettier.config.js`
- `render.yaml`
- `src/app.module.ts`
- `src/bootstrap/validate-env.ts`
- `src/common/auth/auth-user.ts`
- `src/common/auth/auth.module.ts`
- `src/common/auth/current-user.decorator.ts`
- `src/common/auth/index.ts`
- `src/common/auth/jwt-auth.guard.spec.ts`
- `src/common/auth/jwt-auth.guard.ts`
- `src/common/auth/public.decorator.ts`
- `src/common/auth/testing.ts`
- `src/common/errors/error-code.ts`
- `src/common/errors/global-exception.filter.spec.ts`
- `src/common/errors/index.ts`
- `src/common/http/idempotency.interceptor.spec.ts`
- `src/common/http/index.ts`
- `src/common/http/pagination.spec.ts`
- `src/common/http/pagination.ts`
- `src/common/http/rate-limit.module.ts`
- `src/common/http/rate-limiter.spec.ts`
- `src/common/http/rate-limiter.ts`
- `src/common/http/testing.ts`
- `src/common/http/user-rate-limit.interceptor.spec.ts`
- `src/common/http/user-rate-limit.interceptor.ts`
- `src/common/http/window-limiter.ts`
- `src/common/plans/billing-gateway.ts`
- `src/common/plans/index.ts`
- `src/common/plans/plan-feature.ts`
- `src/common/plans/plan-limits.service.spec.ts`
- `src/common/plans/plans.module.ts`
- `src/common/plans/plans.repository.ts`
- `src/common/plans/requires-feature.spec.ts`
- `src/common/plans/requires-feature.ts`
- `src/config/ai-pricing.ts`
- `src/config/config.module.ts`
- `src/config/config.service.ts`
- `src/config/env.schema.spec.ts`
- `src/config/index.ts`
- `src/config/load-env.ts`
- `src/config/simulations.config.ts`
- `src/database/seeders/asset-catalog.seeder.ts`
- `src/database/seeders/auth-users.ts`
- `src/database/seeders/belongings.seeder.ts`
- `src/database/seeders/budgets.seeder.ts`
- `src/database/seeders/chat.seeder.ts`
- `src/database/seeders/data/chat.ts`
- `src/database/seeders/data/personas.ts`
- `src/database/seeders/data/profiles.ts`
- `src/database/seeders/data/random.ts`
- `src/database/seeders/goals.seeder.ts`
- `src/database/seeders/investor-profile.seeder.ts`
- `src/database/seeders/plan.seeder.ts`
- `src/database/seeders/price-alerts.seeder.ts`
- `src/database/seeders/reference-rates.seeder.ts`
- `src/database/seeders/run-seeders.ts`
- `src/database/seeders/seeder.ts`
- `src/database/seeders/simulations.seeder.ts`
- `src/infra/cache/cache.module.ts`
- `src/infra/cache/cache.service.ts`
- `src/infra/cache/index.ts`
- `src/infra/crypto/crypto.module.ts`
- `src/infra/crypto/crypto.service.spec.ts`
- `src/infra/crypto/crypto.service.ts`
- `src/infra/crypto/index.ts`
- `src/infra/database/database.module.ts`
- `src/infra/database/database.ts`
- `src/infra/database/index.ts`
- `src/infra/database/migrations/0000_init.sql`
- `src/infra/database/migrations/0001_claim_push_token.sql`
- `src/infra/database/migrations/0002_onboarding_and_investor_profile.sql`
- `src/infra/database/migrations/0003_asset_catalog.sql`
- `src/infra/database/migrations/0004_notifications_inbox.sql`
- `src/infra/database/migrations/0005_investments_and_belongings.sql`
- `src/infra/database/migrations/0006_movements_parent_owner_policy.sql`
- `src/infra/database/migrations/0007_price_alerts.sql`
- `src/infra/database/migrations/0008_price_alerts_guard.sql`
- `src/infra/database/migrations/0009_api_role.sql`
- `src/infra/database/migrations/0010_reference_rates.sql`
- `src/infra/database/migrations/0011_simulations_and_goals.sql`
- `src/infra/database/migrations/0012_goal_target_conversion.sql`
- `src/infra/database/migrations/0013_chat.sql`
- `src/infra/database/migrations/0014_categories.sql`
- `src/infra/database/migrations/0015_category_rules.sql`
- `src/infra/database/migrations/0016_banking.sql`
- `src/infra/database/migrations/0017_subscriptions.sql`
- `src/infra/database/migrations/0018_budgets.sql`
- `src/infra/database/migrations/0019_anomalies.sql`
- `src/infra/database/migrations/0020_report_exports.sql`
- `src/infra/database/migrations/0021_transaction_notes.sql`
- `src/infra/database/migrations/0022_consent_notifications.sql`
- `src/infra/database/migrations/0023_plans.sql`
- `src/infra/database/migrations/0024_plan_self_service.sql`
- `src/infra/database/migrations/0025_plan_assistants_capivara.sql`
- `src/infra/database/migrations/0026_assistant_quero_quero.sql`
- `src/infra/database/migrations/0027_auth_email_providers.sql`
- `src/infra/database/migrations/0028_plan_billing_period.sql`
- `src/infra/database/migrations/0029_profile_cpf.sql`
- `src/infra/database/migrations/0030_auth_email_has_password.sql`
- `src/infra/database/migrations/0032_profile_cpf_verified.sql`
- `src/infra/database/migrations/0033_stale_unconfirmed_users.sql`
- `src/infra/database/migrations/0034_profile_phone.sql`
- `src/infra/database/migrations/0035_open_finance_data.sql`
- `src/infra/database/migrations/0036_drop_fipe.sql`
- `src/infra/database/migrations/0037_us_quotes.sql`
- `src/infra/database/migrations/0038_us_price_alerts.sql`
- `src/infra/database/migrations/0039_ui_layouts.sql`
- `src/infra/database/migrations/0040_single_assistant.sql`
- `src/infra/database/migrations/0041_planned_expenses.sql`
- `src/infra/database/migrations/0042_position_kept_separate.sql`
- `src/infra/database/migrations/0043_investor_profile_chosen.sql`
- `src/infra/database/schema/_shared.ts`
- `src/infra/database/schema/anomalies.ts`
- `src/infra/database/schema/budgets.ts`
- `src/infra/database/schema/chat.ts`
- `src/infra/database/schema/index.ts`
- `src/infra/database/schema/investor-profile.ts`
- `src/infra/database/schema/naming.spec.ts`
- `src/infra/database/schema/notifications.ts`
- `src/infra/database/schema/onboarding.ts`
- `src/infra/database/schema/plans.ts`
- `src/infra/database/schema/price-alerts.ts`
- `src/infra/database/schema/reports.ts`
- `src/infra/database/schema/simulations.ts`
- `src/infra/database/schema/users.ts`
- `src/infra/database/service-database.module.ts`
- `src/infra/logger/index.ts`
- `src/infra/logger/pino-options.ts`
- `src/infra/logger/redact.spec.ts`
- `src/infra/queue/index.ts`
- `src/infra/queue/queue-names.ts`
- `src/infra/queue/queue.module.ts`
- `src/infra/queue/queue.options.ts`
- `src/infra/queue/system.processor.ts`
- `src/infra/queue/system.producer.ts`
- `src/integrations/anthropic/anthropic.client.spec.ts`
- `src/integrations/anthropic/anthropic.client.ts`
- `src/integrations/anthropic/testing.ts`
- `src/integrations/brapi/brapi.client.spec.ts`
- `src/integrations/email/email.client.spec.ts`
- `src/integrations/email/email.client.ts`
- `src/integrations/http.spec.ts`
- `src/integrations/index.ts`
- `src/integrations/integrations.module.spec.ts`
- `src/integrations/integrations.module.ts`
- `src/integrations/malvo/malvo.mapping.spec.ts`
- `src/integrations/malvo/malvo.types.ts`
- `src/integrations/not-implemented.error.ts`
- `src/integrations/push/push.client.spec.ts`
- `src/integrations/storage/storage.client.spec.ts`
- `src/integrations/storage/testing.ts`
- `src/integrations/supabase-auth/auth-admin.client.spec.ts`
- `src/integrations/twelve-data/twelve-data.client.spec.ts`
- `src/main.ts`
- `src/modules/account-deletion/account-deletion-worker.module.ts`
- `src/modules/account-deletion/account-deletion.controller.ts`
- `src/modules/account-deletion/account-deletion.module.ts`
- `src/modules/account-deletion/accounts.processor.ts`
- `src/modules/account-deletion/accounts.scheduler.ts`
- `src/modules/account-deletion/unconfirmed-cleanup.service.spec.ts`
- `src/modules/accounts/account-view.spec.ts`
- `src/modules/accounts/accounts-http.module.ts`
- `src/modules/accounts/accounts.controller.ts`
- `src/modules/accounts/accounts.module.ts`
- `src/modules/ai/ai-tool.ts`
- `src/modules/ai/guara.ts`
- `src/modules/ai/index.ts`
- `src/modules/ai/prompts/guara.ts`
- `src/modules/ai/prompts/index.ts`
- `src/modules/ai/tool-registry.spec.ts`
- `src/modules/anomalies/anomalies-worker.module.ts`
- `src/modules/anomalies/anomalies.controller.ts`
- `src/modules/anomalies/anomalies.module.ts`
- `src/modules/belongings/belongings-totals.service.ts`
- `src/modules/belongings/belongings-worker.module.ts`
- `src/modules/belongings/belongings.controller.ts`
- `src/modules/belongings/belongings.module.ts`
- `src/modules/belongings/belongings.repository.ts`
- `src/modules/budgets/budgets-detector.ts`
- `src/modules/budgets/budgets-worker.module.ts`
- `src/modules/budgets/budgets.module.ts`
- `src/modules/budgets/budgets.repository.ts`
- `src/modules/categories/categories-worker.module.ts`
- `src/modules/categories/categories.controller.ts`
- `src/modules/categories/categories.module.ts`
- `src/modules/categories/categories.repository.ts`
- `src/modules/categories/categories.service.spec.ts`
- `src/modules/categories/categories.service.ts`
- `src/modules/categories/category-rules.controller.ts`
- `src/modules/categories/category-rules.repository.ts`
- `src/modules/chat/chat.module.ts`
- `src/modules/chat/chat.service.ts`
- `src/modules/chat/chat.views.ts`
- `src/modules/connections/connections-worker.module.ts`
- `src/modules/connections/connections.module.ts`
- `src/modules/connections/connections.processor.ts`
- `src/modules/connections/connections.scheduler.ts`
- `src/modules/connections/holder-cpf.service.spec.ts`
- `src/modules/dashboard/dashboard.controller.ts`
- `src/modules/dashboard/dashboard.module.ts`
- `src/modules/dashboard/dashboard.service.spec.ts`
- `src/modules/goals/goals.ai-tools.ts`
- `src/modules/goals/goals.controller.ts`
- `src/modules/goals/goals.module.ts`
- `src/modules/goals/goals.repository.ts`
- `src/modules/health/health.controller.ts`
- `src/modules/health/health.module.ts`
- `src/modules/health/health.service.spec.ts`
- `src/modules/health/health.service.ts`
- `src/modules/insights/insights.module.ts`
- `src/modules/investments/investments-worker.module.ts`
- `src/modules/investments/investments.ai-tools.ts`
- `src/modules/investments/investments.controller.ts`
- `src/modules/investments/investments.module.ts`
- `src/modules/investments/portfolio-snapshot.service.spec.ts`
- `src/modules/investments/portfolio.scheduler.ts`
- `src/modules/investor-profile/investor-profile.controller.ts`
- `src/modules/investor-profile/investor-profile.module.ts`
- `src/modules/investor-profile/investor-profile.repository.ts`
- `src/modules/investor-profile/investor-profile.service.spec.ts`
- `src/modules/investor-profile/investor-profile.service.ts`
- `src/modules/layouts/layouts.controller.ts`
- `src/modules/layouts/layouts.module.ts`
- `src/modules/layouts/layouts.service.spec.ts`
- `src/modules/layouts/layouts.service.ts`
- `src/modules/market/market-data.service.ts`
- `src/modules/market/market-jobs.service.spec.ts`
- `src/modules/market/market-jobs.service.ts`
- `src/modules/market/market-ttl.spec.ts`
- `src/modules/market/market-ttl.ts`
- `src/modules/market/market-worker.module.ts`
- `src/modules/market/market.ai-tools.ts`
- `src/modules/market/market.controller.ts`
- `src/modules/market/market.module.ts`
- `src/modules/market/market.repository.ts`
- `src/modules/market/market.scheduler.ts`
- `src/modules/market/market.service.spec.ts`
- `src/modules/market/prices/access.ts`
- `src/modules/market/prices/brapi.provider.ts`
- `src/modules/market/prices/convert.spec.ts`
- `src/modules/market/prices/convert.ts`
- `src/modules/market/prices/credit-budget.service.spec.ts`
- `src/modules/market/prices/credit-budget.service.ts`
- `src/modules/market/prices/fetch-prices.job.ts`
- `src/modules/market/prices/foreign-listings.registry.ts`
- `src/modules/market/prices/fx-rates.service.spec.ts`
- `src/modules/market/prices/fx-rates.service.ts`
- `src/modules/market/prices/fx-rates.ts`
- `src/modules/market/prices/index.ts`
- `src/modules/market/prices/price-provider.ts`
- `src/modules/market/prices/price-router.spec.ts`
- `src/modules/market/prices/price-router.ts`
- `src/modules/market/prices/prices.service.ts`
- `src/modules/market/prices/queued-fx.source.ts`
- `src/modules/market/prices/queued-us.provider.ts`
- `src/modules/market/prices/queued.spec.ts`
- `src/modules/market/prices/refresh-foreign-quotes.job.spec.ts`
- `src/modules/market/prices/testing.ts`
- `src/modules/market/prices/twelve-data.provider.spec.ts`
- `src/modules/market/prices/us-quote-freshness.spec.ts`
- `src/modules/market/prices/us-quote-freshness.ts`
- `src/modules/market/prices/us-quotes-license.ts`
- `src/modules/market/quoted-symbols.registry.ts`
- `src/modules/market/quotes.service.spec.ts`
- `src/modules/market/testing.ts`
- `src/modules/notifications/delivery.service.spec.ts`
- `src/modules/notifications/delivery.service.ts`
- `src/modules/notifications/inbox.controller.ts`
- `src/modules/notifications/inbox.repository.ts`
- `src/modules/notifications/inbox.service.ts`
- `src/modules/notifications/notifications-worker.module.ts`
- `src/modules/notifications/notifications.controller.ts`
- `src/modules/notifications/notifications.module.ts`
- `src/modules/notifications/notifications.processor.ts`
- `src/modules/notifications/notifications.repository.ts`
- `src/modules/notifications/notifications.service.spec.ts`
- `src/modules/notifications/notifier.service.ts`
- `src/modules/onboarding/onboarding.controller.ts`
- `src/modules/onboarding/onboarding.module.ts`
- `src/modules/onboarding/onboarding.repository.ts`
- `src/modules/onboarding/onboarding.service.spec.ts`
- `src/modules/onboarding/onboarding.service.ts`
- `src/modules/planned-expenses/planned-expenses.controller.ts`
- `src/modules/planned-expenses/planned-expenses.module.ts`
- `src/modules/planned-expenses/planned-expenses.repository.ts`
- `src/modules/plans/plans.controller.ts`
- `src/modules/plans/plans.module.ts`
- `src/modules/plans/plans.service.ts`
- `src/modules/price-alerts/price-alerts-worker.module.ts`
- `src/modules/price-alerts/price-alerts.checker.spec.ts`
- `src/modules/price-alerts/price-alerts.controller.ts`
- `src/modules/price-alerts/price-alerts.module.ts`
- `src/modules/price-alerts/price-alerts.repository.ts`
- `src/modules/price-alerts/price-alerts.service.spec.ts`
- `src/modules/reports/report-files.ts`
- `src/modules/reports/reports-purger.ts`
- `src/modules/reports/reports-worker.module.ts`
- `src/modules/reports/reports.controller.ts`
- `src/modules/reports/reports.module.ts`
- `src/modules/reports/reports.processor.ts`
- `src/modules/reports/reports.repository.ts`
- `src/modules/reports/reports.scheduler.ts`
- `src/modules/reports/reports.service.spec.ts`
- `src/modules/simulations/simulations.ai-tools.ts`
- `src/modules/simulations/simulations.controller.ts`
- `src/modules/simulations/simulations.module.ts`
- `src/modules/simulations/simulations.repository.ts`
- `src/modules/spending/spending-worker.module.ts`
- `src/modules/spending/spending.processor.ts`
- `src/modules/subscriptions/subscriptions-worker.module.ts`
- `src/modules/subscriptions/subscriptions.ai-tools.ts`
- `src/modules/subscriptions/subscriptions.controller.ts`
- `src/modules/subscriptions/subscriptions.module.ts`
- `src/modules/subscriptions/subscriptions.repository.ts`
- `src/modules/transactions/dev-seed/dev-seed.module.ts`
- `src/modules/transactions/dev-seed/generator.spec.ts`
- `src/modules/transactions/transactions-http.module.ts`
- `src/modules/transactions/transactions-synced.producer.ts`
- `src/modules/transactions/transactions.controller.ts`
- `src/modules/users/auth.controller.ts`
- `src/modules/users/cpf-hash.ts`
- `src/modules/users/email-status.service.spec.ts`
- `src/modules/users/login.service.spec.ts`
- `src/modules/users/users.controller.ts`
- `src/modules/users/users.module.ts`
- `src/modules/users/users.repository.ts`
- `src/modules/users/users.service.spec.ts`
- `src/shared/ai/format.ts`
- `src/shared/ai/history.spec.ts`
- `src/shared/ai/history.ts`
- `src/shared/ai/index.ts`
- `src/shared/ai/usage.spec.ts`
- `src/shared/ai/usage.ts`
- `src/shared/anomalies/detect.spec.ts`
- `src/shared/anomalies/index.ts`
- `src/shared/budgets/budgets.spec.ts`
- `src/shared/budgets/budgets.ts`
- `src/shared/budgets/index.ts`
- `src/shared/categories/decide.spec.ts`
- `src/shared/categories/decide.ts`
- `src/shared/categories/index.ts`
- `src/shared/categories/normalize.ts`
- `src/shared/categories/provider-map.ts`
- `src/shared/connections/consent.spec.ts`
- `src/shared/connections/index.ts`
- `src/shared/cpf/cpf.spec.ts`
- `src/shared/cpf/cpf.ts`
- `src/shared/cpf/index.ts`
- `src/shared/dates/b3-calendar.spec.ts`
- `src/shared/dates/dates.spec.ts`
- `src/shared/dates/day-key.spec.ts`
- `src/shared/dates/day-key.ts`
- `src/shared/dates/index.ts`
- `src/shared/dates/us-calendar.spec.ts`
- `src/shared/finance/index.ts`
- `src/shared/finance/metrics.spec.ts`
- `src/shared/finance/metrics.ts`
- `src/shared/finance/performance.spec.ts`
- `src/shared/finance/performance.ts`
- `src/shared/investor-profile/index.ts`
- `src/shared/investor-profile/questionnaire.spec.ts`
- `src/shared/investor-profile/questionnaire.ts`
- `src/shared/money/index.ts`
- `src/shared/money/money.spec.ts`
- `src/shared/notifications/index.ts`
- `src/shared/notifications/templates.spec.ts`
- `src/shared/phone/index.ts`
- `src/shared/phone/phone.spec.ts`
- `src/shared/phone/phone.ts`
- `src/shared/planned-expenses/detect.ts`
- `src/shared/planned-expenses/index.ts`
- `src/shared/planned-expenses/months.ts`
- `src/shared/planned-expenses/planned-expenses.spec.ts`
- `src/shared/planned-expenses/projection.ts`
- `src/shared/plans/catalog.spec.ts`
- `src/shared/plans/catalog.ts`
- `src/shared/plans/index.ts`
- `src/shared/portfolio/allocation.spec.ts`
- `src/shared/portfolio/allocation.ts`
- `src/shared/portfolio/asset-classes.ts`
- `src/shared/portfolio/duplicates.spec.ts`
- `src/shared/portfolio/duplicates.ts`
- `src/shared/portfolio/evolution.spec.ts`
- `src/shared/portfolio/evolution.ts`
- `src/shared/portfolio/index.ts`
- `src/shared/portfolio/movements.spec.ts`
- `src/shared/portfolio/valuation.spec.ts`
- `src/shared/price-alerts/conditions.spec.ts`
- `src/shared/price-alerts/conditions.ts`
- `src/shared/price-alerts/index.ts`
- `src/shared/reports/csv.ts`
- `src/shared/reports/index.ts`
- `src/shared/reports/labels.ts`
- `src/shared/reports/reports.spec.ts`
- `src/shared/schemas/account-deletion.schema.ts`
- `src/shared/schemas/accounts.schema.ts`
- `src/shared/schemas/anomalies.schema.ts`
- `src/shared/schemas/belongings.schema.ts`
- `src/shared/schemas/budgets.schema.ts`
- `src/shared/schemas/categories.schema.ts`
- `src/shared/schemas/chat.schema.ts`
- `src/shared/schemas/dashboard.schema.ts`
- `src/shared/schemas/goals.schema.ts`
- `src/shared/schemas/health.schema.ts`
- `src/shared/schemas/index.ts`
- `src/shared/schemas/insights.schema.ts`
- `src/shared/schemas/market.schema.ts`
- `src/shared/schemas/notifications.schema.ts`
- `src/shared/schemas/onboarding.schema.ts`
- `src/shared/schemas/pagination.schema.ts`
- `src/shared/schemas/planned-expenses.schema.ts`
- `src/shared/schemas/plans.schema.ts`
- `src/shared/schemas/price-alerts.schema.ts`
- `src/shared/schemas/reports.schema.ts`
- `src/shared/schemas/subscriptions.schema.ts`
- `src/shared/schemas/transactions.schema.ts`
- `src/shared/schemas/users.schema.ts`
- `src/shared/simulations/assumptions.spec.ts`
- `src/shared/simulations/assumptions.ts`
- `src/shared/simulations/goal-progress.spec.ts`
- `src/shared/simulations/index.ts`
- `src/shared/simulations/modes.spec.ts`
- `src/shared/simulations/projection.spec.ts`
- `src/shared/simulations/projection.ts`
- `src/shared/simulations/texts.ts`
- `src/shared/spending/index.ts`
- `src/shared/spending/insights.spec.ts`
- `src/shared/spending/insights.ts`
- `src/shared/spending/spending.spec.ts`
- `src/shared/spending/spending.ts`
- `src/shared/subscriptions/detect.spec.ts`
- `src/shared/subscriptions/detect.ts`
- `src/shared/subscriptions/index.ts`
- `src/worker.module.ts`
- `src/worker.ts`
- `supabase/.gitignore`
- `test/account-deletion.e2e-spec.ts`
- `test/accounts.e2e-spec.ts`
- `test/consent-expiry.e2e-spec.ts`
- `test/contract/twelve-data.contract-spec.ts`
- `test/dashboard.e2e-spec.ts`
- `test/data-api.e2e-spec.ts`
- `test/fixtures/anthropic/message-stream.json`
- `test/fixtures/brapi/balance-sheet-petr4.json`
- `test/fixtures/brapi/crypto-available.json`
- `test/fixtures/brapi/crypto-btc.json`
- `test/fixtures/brapi/currency-historical-usd-brl.json`
- `test/fixtures/brapi/currency-usd-brl.json`
- `test/fixtures/brapi/dividends-petr4.json`
- `test/fixtures/brapi/historical-petr4.json`
- `test/fixtures/brapi/macro-cdi.json`
- `test/fixtures/brapi/macro-ipca12m.json`
- `test/fixtures/brapi/macro-selic.json`
- `test/fixtures/brapi/quote-petr4.json`
- `test/fixtures/brapi/quote-vale3-itub4.json`
- `test/fixtures/brapi/tickers-page-1.json`
- `test/fixtures/brapi/tickers-page-2.json`
- `test/fixtures/brapi/tickers-search-petr.json`
- `test/fixtures/expo/receipts.json`
- `test/fixtures/expo/send-ok-and-unregistered.json`
- `test/fixtures/expo/too-many-notifications.json`
- `test/fixtures/index.ts`
- `test/fixtures/resend/rate-limit.json`
- `test/fixtures/resend/send-ok.json`
- `test/fixtures/twelve-data/error-404-symbol.json`
- `test/fixtures/twelve-data/error-429.json`
- `test/fixtures/twelve-data/quote-aapl.json`
- `test/fixtures/twelve-data/quote-nulls.json`
- `test/fixtures/twelve-data/quote-spy.json`
- `test/fixtures/twelve-data/symbol-search-aapl.json`
- `test/fixtures/twelve-data/symbol-search-spy.json`
- `test/health.e2e-spec.ts`
- `test/me.e2e-spec.ts`
- `test/notifications-inbox.e2e-spec.ts`
- `test/notifications.e2e-spec.ts`
- `test/pooler.e2e-spec.ts`
- `test/queue.e2e-spec.ts`
- `test/schema-health.e2e-spec.ts`
- `test/setup-env.ts`
- `test/transactions-contract.e2e-spec.ts`
- `test/us-quotes.e2e-spec.ts`
- `test/utils/catalog.ts`
- `test/utils/fixture-fetch.ts`
- `test/utils/reports.ts`
- `tsconfig.build.json`
- `tsconfig.json`
