# E05: Categorias e regras de categorização

- **Responsável:** Gabriel
- **Status:** em revisão (PR aberto)
- **Tamanho:** M
- **Branch:** `feat/api-categories` (contrato C2 em `feat/api-categories-contract`; reaplicar
  em `feat/api-category-rules-apply`)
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
- **Reaplicar regra** (terceiro PR, depois do C1):
  - `POST /v1/category-rules/:id/apply` responde 202 (`{ queued: true }`) e enfileira o job
    `apply-category-rule` na fila `spending` (404 para regra que não existe ou de outra conta);
  - no worker, o `SpendingProcessor` chama o `CategoryRuleApplier`: lê os lançamentos dos
    últimos 90 dias, filtra com o mesmo `ruleMatches` do `categorize` e grava com o
    `setCategory` do C1 (origem `rule`; escolha à mão nunca muda);
  - e2e com o seed do C1 (só a janela muda, a escolha à mão fica, 404 e login).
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
- Reaplicar usa só a regra pedida (não reavalia as outras regras do lançamento) e muda também o
  que veio do provedor, da palavra-chave ou de outra regra; só a escolha à mão fica.
- O job roda no `SpendingProcessor` (um consumidor só na fila `spending`, como na E07) e vale
  pela regra como está quando o job roda; regra apagada antes do job não muda nada.

## Provisório para revisar

- A lista de categorias (nomes, ordem, `kind`; Investimentos como `transfer`).
- As palavras-chave (`shared/categories/keywords.ts`) e o **mapa do provedor**
  (`provider-map.ts`), montado com nomes comuns em português e inglês: trocar pelo catálogo de
  categorias da Malvo quando houver a documentação.
- Limite de 200 regras por usuário e a janela de 90 dias do reaplicar.

## Depende de outra etapa ou da Malvo

- Mapa do provedor: catálogo de categorias da Malvo.
- Migrações `0014` e `0015` aplicadas no Supabase local. Reaplicar sem migração nova; e2e verde
  (`pnpm test:e2e`: 22 suítes, 137 testes).
