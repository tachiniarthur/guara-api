# E04: Lançamentos (rotas e tool)

- **Responsável:** Tachini (feita pelo Gabriel, a pedido dele, em cima do C1)
- **Status:** em revisão (PR aberto)
- **Tamanho:** M
- **Branch:** `feat/api-transactions`
- **Depende de:** E02 (o sync real alimenta a mesma tabela; hoje roda com o seed do C1); C2
- **Especificação:** abaixo (o plano resumido está em `docs/guia-socio.md`, seção 7)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

## Entregue

- Migração `0021_transaction_notes`: coluna `note` em `transactions` (1 a 500 caracteres ou
  `null`; o sync nunca mexe).
- `GET /v1/transactions`: do mais recente ao mais antigo, por cursor (até 100 por página), com
  filtros combináveis: período, conta, categoria (a de cima inclui as subcategorias;
  `uncategorized` = sem categoria), sentido, tipo e busca `q` (trecho da descrição ou do
  estabelecimento, sem diferenciar caixa).
- `GET /v1/transactions/:id`.
- `PATCH /v1/transactions/:id`: categoria (vira escolha à mão, `manual`, que regra e sync nunca
  sobrescrevem; `null` deixa sem categoria) e nota. `applyToFuture` cria ou atualiza a regra
  do estabelecimento ("aplicar aos próximos", E05); `applyToPast` também enfileira a
  reaplicação nos últimos 90 dias.
- `TransactionsService.setNote` e `CategoryRulesService.upsertMerchantRule`.
- Rotas num módulo próprio (`TransactionsHttpModule`), porque o `TransactionsModule` do C1
  também sobe no worker.
- A tool `search_transactions` já entrou na E12 (#15), no módulo `insights`, com os mesmos
  filtros (período, categoria, texto, sentido).
- Testes: e2e sem banco, paginação completa conferida contra o banco, cada filtro, busca,
  validações, correção de categoria e nota, "aplicar aos próximos" (cria e depois atualiza a
  mesma regra; o job reaplica sem mexer na escolha à mão), lançamento sem estabelecimento,
  outra conta e login.

## Decisões tomadas sem perguntar

- "Aplicar aos próximos" usa a regra **geral** do estabelecimento (sem conta nem faixa de
  valor): se ela existe, muda a categoria dela; senão, cria.
- Deixar sem categoria (`categoryId: null`) não fica marcado como escolha à mão (o C1 guarda
  categoria e origem juntas): um sync futuro pode recategorizar.
- Corrigir a categoria não dispara os detectores de gastos (tetos, fora do padrão); os totais
  são calculados na leitura e já refletem a mudança.

## Provisório para revisar

- Tamanho da página (50 por padrão, até 100) e o limite da nota (500).

## Depende de outra etapa ou da Malvo

- Nada além do C1 e do C2. e2e verde no Supabase local (`pnpm test:e2e`: 26 suítes, 166 testes).
