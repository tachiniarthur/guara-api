# E05: Categorias e regras de categorização

- **Responsável:** Gabriel
- **Status:** em revisão (PR aberto)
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
- **Regras e categorização** (segundo PR):
  - tabela de usuário `category_rules` (migração `0015_category_rules`): casa por
    estabelecimento (`merchant`, igual) ou por texto na descrição (`description`, palavra
    inteira), opcionalmente numa conta e numa faixa de valor; padrão gravado normalizado; único
    por usuário + tipo + padrão + conta; `ownerPolicies()`, trigger e grants para `guara_api`;
  - rotas `GET/POST /v1/category-rules` e `PATCH/DELETE /v1/category-rules/:id`
    (`CategoryRulesService` exportado, para a correção de lançamento da E04 criar regra);
  - `categorize` de verdade: regra do usuário > categoria do provedor > palavra-chave > `null`,
    com a lógica pura em `shared/categories` (normalização, mapa do provedor, palavras-chave,
    ordem das regras). Lê as regras e a lista uma vez por chamada.
- Testes: unitários da normalização, dos casamentos e da ordem de decisão (acentos, caixa,
  palavra inteira, conta, faixa, sentido do lançamento) e do `categorize`; e2e da lista, das
  rotas de regra, do RLS e do `categorize` contra o banco.

## Decisões tomadas sem perguntar

- **Lista inicial = a dos apps** (mobile e web), não a sugerida no guia: 20 categorias e 3
  subcategorias de Alimentação (Restaurantes e delivery, Mercado, Padaria e café). Mercado é
  subcategoria, como nos apps. Combinado com o Gabriel.
- O `categorize` recebe o executor do banco de quem chama (como `BelongingsTotals.of`), para
  rodar dentro da transação do sync no worker. O guia escrevia `categorize(userId, items)`.
- `CategorizeItem` traz `key` (devolvida no resultado), `description`, `merchantKey`,
  `providerCategory`, `accountId`, `amountCents` (positivo) e `direction` (`debit` | `credit`,
  como no C1). `source`: `rule`, `provider` ou `keyword`; `manual` é da correção do lançamento.
- Quando mais de uma regra casa: a da conta antes da geral, estabelecimento antes de descrição e
  o padrão mais longo antes.
- Provedor e palavra-chave respeitam o sentido: categoria de receita só em entrada, de gasto só
  em saída, Transferências e Investimentos nos dois. A regra do usuário vale como ele escolheu.
- Palavra-chave compara palavra inteira ("oi" não casa com "oito").
- `account_id` da regra sem FK até a tabela de contas (C1) existir.

## Provisório para revisar

- A lista de categorias (nomes, ordem, `kind`; Investimentos como `transfer`).
- As palavras-chave (`shared/categories/keywords.ts`) e o **mapa do provedor**
  (`provider-map.ts`), montado com nomes comuns em português e inglês: trocar pelo catálogo de
  categorias da Malvo quando houver a documentação.
- Limite de 200 regras por usuário.

## Depende de outra etapa ou da Malvo

- `POST /v1/category-rules/:id/apply` (reaplicar nos últimos 90 dias, num job) **não entrou**:
  usa o `setCategory` e os lançamentos do C1 (Tachini). Entra quando o C1 estiver na `main`.
- Mapa do provedor: catálogo de categorias da Malvo.
- **O e2e e as migrações não rodaram na máquina do Gabriel** (sem Docker no WSL): precisa de
  `pnpm db:migrate` e `pnpm test:e2e` antes do merge.
