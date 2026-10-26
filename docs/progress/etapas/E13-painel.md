# E13: Painel (tela inicial)

- **Responsável:** Gabriel
- **Status:** em revisão (PR aberto)
- **Tamanho:** M
- **Branch:** `feat/api-dashboard` (blocos do Open Finance em `feat/api-dashboard-blocks`)
- **Depende de:** C1 (saldos e conexões) para os cards de contas; o resto já existe
- **Especificação:** [`docs/guia-socio.md`, E13](../../guia-socio.md#e13)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

## Entregue

- `GET /v1/dashboard` com blocos independentes, cada um `{ data, reason }`:
  - `netWorth`: investido, bens líquidos, saldo das contas (C1), total e a variação dos
    investimentos no mês (último ponto da evolução contra a foto do fim do mês anterior);
  - `accounts`: contas e cartões com o saldo, a soma das contas e das faturas
    (`AccountsService.balances`);
  - `monthSpending`: gasto do mês (E06) e o teto total do mês (E08: restante, parte usada,
    projeção e status; `budget: null` sem teto total);
  - `upcomingSubscriptions`: assinaturas ativas, o total por mês e as 3 próximas cobranças de
    hoje em diante (E07);
  - `connectBanks`: conexões, quantas precisam de ação, o próximo vencimento de consentimento e
    o último sync (`ConnectionsService.summary`);
  - `goals`: quantas, quantas atingidas e as 3 abertas de prazo mais próximo;
  - `priceAlerts`: quantos ativos e os 3 mais perto do alvo;
  - `notifications`: não lidas.
- Sem nenhuma conta conectada, `accounts` e `monthSpending` vêm
  `{ data: null, reason: "not_connected" }` (o front mostra o card de conectar).
- Bloco que falha vira `{ data: null, reason: "unavailable" }` (log com o nome do bloco) e os
  outros seguem; o painel nunca dá 500 inteiro. Painel com bloco falho não vai para o cache.
- Cache de 60 s por usuário no Redis.
- Só services exportados (`InvestmentsService`, `GoalsService`, `PriceAlertsService`,
  `InboxService`, `AccountsService`, `ConnectionsService`, `InsightsService`, `BudgetsService`,
  `SubscriptionsService`); nenhum SQL de outro módulo.
- Testes: unitários dos blocos (variação do mês, metas, alertas) e do isolamento de falhas e do
  cache, do patrimônio com contas, do teto total e das próximas assinaturas; e2e com usuário
  vazio, com dados, com o seed do C1 (os números iguais aos das rotas de cada etapa), com um
  bloco falhando e sem login.

## Decisões tomadas sem perguntar

- Formato `{ data, reason }` em todo bloco, com `reason` `not_connected` (sem conta do Open
  Finance) ou `unavailable` (falhou agora), para o front distinguir "conecte um banco" de "tente
  de novo". O `coming_soon` da primeira parte saiu: nenhum bloco depende mais de etapa futura.
- Patrimônio soma só o saldo das contas (corrente e poupança); a fatura do cartão não entra. Com
  uma conta sem saldo informado, `totalCents` fica `null` (não soma pela metade).
- `upcomingSubscriptions` e `connectBanks` vêm com dado mesmo sem conta (assinatura manual existe
  sem banco; `connected: 0` é o convite para conectar).
- Os saldos são lidos uma vez e usados pelo patrimônio e pelas contas.
- O `NotificationsModule` passou a exportar o `InboxService` (só para a contagem de não lidas);
  é a única mudança fora do módulo do painel.
- A variação do mês é só dos investimentos (as fotos diárias da carteira); o C1 não guarda
  histórico de saldo das contas.

## Provisório para revisar

- Quais blocos, a ordem, quantos itens (3), o cache de 60 s e a fatura fora do patrimônio.

## Depende de outra etapa ou da Malvo

- Nada além do C1, E06, E07 e E08 (PRs empilhados). e2e verde no Supabase local
  (`pnpm test:e2e`: 23 suítes, 142 testes).
