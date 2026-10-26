# E08: Tetos de gasto (orçamentos) e avisos

- **Responsável:** Gabriel
- **Status:** em revisão (PR aberto)
- **Tamanho:** M
- **Branch:** `feat/api-budgets`
- **Depende de:** C1; E05
- **Especificação:** [`docs/guia-socio.md`, E08](../../guia-socio.md#e08)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

## Entregue

- Migração `0018_budgets`: `budgets` (teto mensal por categoria de cima ou total, um de cada) e
  `budget_notices` (só inserção, único por teto + mês + faixa; em `UPDATED_AT_EXEMPT`). A
  mesma migração amplia o `notifications_type_check` com os tipos novos.
- Tipos de notificação `budget_threshold_reached` e `budget_exceeded` em `templates.ts`
  (categoria `budget_alerts`, push e e-mail).
- Cálculos puros em `shared/budgets` (status, faixas alcançadas, parte usada, projeção linear).
- Rotas: CRUD `/v1/budgets` e `GET /v1/budgets/summary?month=` (gasto, restante, parte usada,
  projeção, status e faixas já avisadas; sem conta, gasto `null`).
- Avisos no worker (`BudgetsDetector`, no `SpendingProcessor`): depois de cada
  `transactions-synced`, confere os tetos do mês atual; cada faixa (80% e 100%) é reservada em
  `budget_notices` com `on conflict do nothing` antes do `notify()`, na mesma transação.
- `CategoryTreeService` no módulo de categorias (API e worker), para somar subcategoria na mãe.
- `BudgetsService` exportado (painel e E12 usam).
- Testes: unitários (status, faixas, projeção, textos) e e2e com o seed (CRUD e validações,
  resumo igual ao das análises, aviso único por faixa mesmo rodando o job de novo, preferência
  desligada pulando push e e-mail, isolamento).

## Decisões tomadas sem perguntar

- Gasto do teto = a regra da E06 (`shared/spending`); teto de categoria soma as subcategorias;
  teto total soma tudo, sem categoria incluído. Teto só em categoria de cima (422 em
  subcategoria).
- Os avisos olham só o mês atual (lançamento antigo sincronizado não avisa mês passado).
- Preferência `budget_alerts_enabled` desligada: o aviso fica na inbox e a entrega pula push e
  e-mail (a regra que já existia no `DeliveryService`); a faixa fica marcada como avisada.
- Teste do processor sem o worker do BullMQ: `test/utils/spending.ts` monta o
  `SpendingProcessor` à mão (o mesmo usado pelo e2e da E07).

## Provisório para revisar

- As faixas (80% e 100%), os textos dos avisos e o máximo de 30 tetos por usuário.

## Depende de outra etapa ou da Malvo

- Nada além do C1. e2e verde no Supabase local (`pnpm test:e2e`: 19 suítes, 127 testes).
