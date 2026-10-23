# E05: Categorias e regras de categorização

- **Responsável:** Gabriel
- **Status:** em andamento
- **Tamanho:** M
- **Branch:** `feat/api-categories` (contrato C2 em `feat/api-categories-contract`)
- **Depende de:** Nenhuma para começar; C1 para aplicar as regras em lançamentos reais
- **Especificação:** [`docs/guia-socio.md`, E05](../../guia-socio.md#e05)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

## Entregue

- **Contrato C2** (primeiro PR):
  - tabela global `categories` (migração `0014_categories`): `id` slug em inglês (PK, o que o
    lançamento guarda), `parent_id` para subcategoria (um nível), `name` pt-BR, `kind`
    (`expense`, `income`, `transfer`), `sort_order`; RLS com `globalReadPolicy()`, só `SELECT`
    para `guara_api`, trigger de `updated_at`. A lista inicial vai na migração;
  - `GET /v1/categories`: categorias em ordem, cada uma com as subcategorias;
  - `CategoriesService` e `CategorizationService.categorize(db, userId, items)` exportados pelo
    `CategoriesModule` (HTTP) e o `categorize` também pelo `CategoriesWorkerModule` (para o sync).
    O `categorize` é **stub**: devolve `{ key, categoryId: null, source: null }` para cada item.

## Decisões tomadas sem perguntar

- **Lista inicial = a dos apps** (mobile e web), não a sugerida no guia: 20 categorias e 3
  subcategorias de Alimentação (Restaurantes e delivery, Mercado, Padaria e café). Mercado é
  subcategoria, como nos apps. Combinado com o Gabriel.
- O `categorize` recebe o executor do banco de quem chama (como `BelongingsTotals.of`), para
  rodar dentro da transação do sync no worker. O guia escrevia `categorize(userId, items)`.
- `CategorizeItem` traz `key` (devolvida no resultado), `description`, `merchantKey`,
  `providerCategory`, `accountId`, `amountCents` (positivo) e `direction` (`debit` | `credit`,
  como no C1). `source`: `rule`, `provider` ou `keyword`; `manual` é da correção do lançamento.

## Provisório para revisar

- A lista de categorias (nomes, ordem, `kind`; Investimentos como `transfer`).

## Depende de outra etapa ou da Malvo

- Regras do usuário, mapa da categoria da Malvo e palavras-chave: próximo PR da E05.
- Reaplicar uma regra nos últimos 90 dias usa o `setCategory` do C1 (Tachini).
- **O e2e e a migração não rodaram na máquina do Gabriel** (sem Docker no WSL): precisa de
  `pnpm db:migrate` e `pnpm test:e2e` antes do merge.
