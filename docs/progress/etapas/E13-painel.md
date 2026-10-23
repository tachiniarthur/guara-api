# E13: Painel (tela inicial)

- **Responsável:** Gabriel
- **Status:** em revisão (PR aberto, parte que não depende do C1)
- **Tamanho:** M
- **Branch:** `feat/api-dashboard`
- **Depende de:** C1 (saldos e conexões) para os cards de contas; o resto já existe
- **Especificação:** [`docs/guia-socio.md`, E13](../../guia-socio.md#e13)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

## Entregue

- `GET /v1/dashboard` com blocos independentes, cada um `{ data, reason }`:
  - `netWorth`: investido, bens líquidos, `accountsCents: null` (até o C1), total e a variação
    dos investimentos no mês (último ponto da evolução contra a foto do fim do mês anterior);
  - `goals`: quantas, quantas atingidas e as 3 abertas de prazo mais próximo;
  - `priceAlerts`: quantos ativos e os 3 mais perto do alvo;
  - `notifications`: não lidas;
  - `accounts`, `monthSpending`, `upcomingSubscriptions` e `connectBanks`:
    `{ data: null, reason: "coming_soon" }` até os contratos do Open Finance.
- Bloco que falha vira `{ data: null, reason: "unavailable" }` (log com o nome do bloco) e os
  outros seguem; o painel nunca dá 500 inteiro. Painel com bloco falho não vai para o cache.
- Cache de 60 s por usuário no Redis.
- Só services exportados (`InvestmentsService`, `GoalsService`, `PriceAlertsService`,
  `InboxService`); nenhum SQL de outro módulo.
- Testes: unitários dos blocos (variação do mês, metas, alertas) e do isolamento de falhas e do
  cache; e2e com usuário vazio, com dados, com um bloco falhando e sem login.

## Decisões tomadas sem perguntar

- Formato `{ data, reason }` em todo bloco, com `reason` `coming_soon` (etapa que ainda não
  chegou) ou `unavailable` (falhou agora), para o front distinguir "em breve" de "tente de novo".
- O `NotificationsModule` passou a exportar o `InboxService` (só para a contagem de não lidas);
  é a única mudança fora do módulo do painel.
- A variação do mês é só dos investimentos (as fotos diárias da carteira); com o C1, entra a
  variação do saldo das contas.

## Provisório para revisar

- Quais blocos, a ordem, quantos itens (3) e o cache de 60 s.

## Depende de outra etapa ou da Malvo

- Contas e card "conecte seus bancos": `AccountsService.balances` e `ConnectionsService.summary`
  (C1).
- Gasto do mês contra o teto total: E06 e E08. Próximas assinaturas: E07.
- **O e2e não rodou na máquina do Gabriel** (sem Docker no WSL): precisa de `pnpm test:e2e`
  antes do merge.
