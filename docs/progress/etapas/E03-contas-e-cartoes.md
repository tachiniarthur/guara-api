# E03: Contas e cartões

- **Responsável:** Tachini (feita pelo Gabriel, a pedido dele, em cima do C1)
- **Status:** em revisão (PR aberto)
- **Tamanho:** P
- **Branch:** `feat/api-accounts`
- **Depende de:** E02 (o sync real alimenta as mesmas tabelas; hoje roda com o seed do C1)
- **Especificação:** abaixo (o plano resumido está em `docs/guia-socio.md`, seção 7)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

## Entregue

- `GET /v1/accounts`: contas e cartões das conexões não revogadas (contas antes dos cartões),
  com saldo, fatura aberta, limite, **limite disponível** e **parte do limite usada**, status
  da conexão e último sync; a soma das contas e das faturas. Sem banco: `hasAccounts: false`,
  lista vazia e totais `null`.
- `GET /v1/accounts/:id`: a conta, o gasto e a receita do mês atual nela (regra de
  `shared/spending`) e os 5 lançamentos mais recentes. Conta revogada ou de outro usuário: 404.
- O `AccountsService.balances` do C1 passou a trazer `connectionId`, `connectionStatus` e
  `lastSyncedAt` (só acrescentado).
- Rotas num módulo próprio (`AccountsHttpModule`), porque o `AccountsModule` do C1 também sobe
  no worker.
- Testes: unitário do limite disponível; e2e sem banco, com o seed (saldos, fatura, limite),
  detalhe conferido contra o banco, conexão revogada, outra conta e login.

## Decisões tomadas sem perguntar

- Limite disponível = limite − fatura aberta (negativo se a fatura passa do limite); `null`
  sem limite ou sem fatura informada.
- Movimento do mês no detalhe é do mês corrente em São Paulo; o histórico fica na rota de
  lançamentos (E04).

## Provisório para revisar

- Quantos lançamentos recentes no detalhe (5).

## Depende de outra etapa ou da Malvo

- **Faturas fechadas** (histórico, vencimento, valor mínimo): o C1 só guarda a fatura aberta
  (`balance_cents` do cartão). Entram com o sync da Malvo (E02), quando houver a documentação.
- e2e verde no Supabase local (`pnpm test:e2e`: 25 suítes, 160 testes).
