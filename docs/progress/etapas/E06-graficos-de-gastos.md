# E06: Gráficos e análises de gastos

- **Responsável:** Gabriel
- **Status:** em revisão (PR aberto)
- **Tamanho:** M
- **Branch:** `feat/api-insights`
- **Depende de:** C1; E05
- **Especificação:** [`docs/guia-socio.md`, E06](../../guia-socio.md#e06)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

## Entregue

- `GET /v1/insights/spending?month=YYYY-MM`: gasto, receita e saldo do mês; gasto por categoria
  (subcategoria somada na mãe, com o detalhe), parte do total, média dos 3 meses anteriores e
  variação contra ela; os 5 maiores estabelecimentos.
- `GET /v1/insights/spending/monthly?months=12`: gasto, receita e saldo mês a mês.
- `GET /v1/insights/spending/categories/:id?month=`: lançamentos da categoria (com as
  subcategorias) paginados por cursor, e o gasto dela no mês; `uncategorized` traz os sem
  categoria.
- Regra de gasto e receita de `shared/spending` (débitos de compra, tarifa e outro, menos
  estornos; fora transferência própria e pagamento de fatura). Cálculos puros em
  `shared/spending/insights.ts` (por categoria, parte, variação, estabelecimentos).
- Sem nenhuma conta conectada, os totais vêm `null` (`hasAccounts: false`), não zero.
- `InsightsService` exportado (painel, E12 e E16 usam).
- Testes: unitários dos cálculos (subcategoria na mãe, estorno, fatura, parte, variação,
  estabelecimentos) e e2e com o helper do seed do C1 (mês, série, categoria paginada, sem
  categoria, sem conta, validação e isolamento entre contas).

## Decisões tomadas sem perguntar

- Compra no cartão conta na data da compra (`occurred_on`), não na fatura.
- Gasto por categoria agrupado na categoria de cima (Mercado, Restaurantes e Padaria em
  Alimentação), com as subcategorias no detalhe; "Sem categoria" é um grupo próprio.
- Média só quando os 3 meses anteriores têm lançamento (sem histórico: `averageCents` e
  `changePct` `null`); categoria sem gasto na média tem média 0 e variação `null`.
- Mês futuro é 422; mês passado vai até o último dia, o atual até hoje.
- A rota de categoria devolve o lançamento sem os campos internos do provedor
  (`providerCategory`, `merchantKey`).

## Provisório para revisar

- A janela de comparação (3 meses) e o ranking (5 estabelecimentos).

## Depende de outra etapa ou da Malvo

- Nada além do C1. Com o sync real (E02), os mesmos services passam a receber dados da Malvo.
- e2e verde no Supabase local (`pnpm test:e2e`: 17 suítes, 118 testes, três rodadas seguidas).
