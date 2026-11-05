# E15: Integração FIPE

> **Removida em 05/11/2026.** O Guará não usa mais a tabela FIPE nem o SGS do Banco Central: o valor
> dos bens é sempre o que a pessoa informa, e CDI, Selic e IPCA vêm da Brapi (`/v2/macro`).

- **Responsável:** Gabriel
- **Status:** removida em 05/11/2026 (decisão de produto)
- **Tamanho:** M
- **Branch:** `feat/api-fipe`
- **Depende de:** Nenhuma (token gratuito da Parallelum)
- **Especificação:** [`docs/guia-socio.md`, E15](../../guia-socio.md#e15)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

## Entregue

- **Client** `HttpFipeClient` (`src/integrations/fipe`), Parallelum v2: marcas, modelos, anos,
  preço por marca/modelo/ano e preço por código FIPE + ano. O preço vem em texto ("R$ 92.345,00")
  e vira centavos com `parseDecimalToCents`; o mês ("outubro de 2026") vira `YYYY-MM`. Token
  opcional no header `X-Subscription-Token` (`FIPE_TOKEN`); `FIPE_BASE_URL` no `.env`.
- **Busca** (`/v1/belongings/fipe`): `GET brands?type=`, `models?type=&brand=`,
  `years?type=&brand=&model=` e `price?type=&brand=&model=&year=`. Cada resposta traz `stale`.
- **Cadastro e edição do veículo pela FIPE**: `POST /v1/belongings` aceita
  `fipe: { vehicleType, fipeCode, yearCode }` no lugar de `valueCents` (só veículo; nunca os
  dois). O valor, a data (hoje) e as colunas FIPE vêm da tabela. No `PATCH`: `fipe` passa o
  veículo para a FIPE; `valueCents` num veículo da FIPE ou `fipe: null` voltam para valor
  informado (este mantém o último valor). A resposta de bem ganhou `fipe` (`null` com valor
  informado).
- **Cache** (`FipeCache`, mesmo padrão do cache do mercado, sem importar o dele): marcas, modelos
  e anos por 30 dias; preço por 1 dia; cópia de segurança por 60 dias. FIPE fora do ar serve a
  cópia (`stale: true`); sem cópia, `503 UPSTREAM_UNAVAILABLE`. Código inexistente: 404.
- **Job mensal** `refresh-fipe-values` na fila nova `belongings` (dia 3, 6h de SP): uma consulta
  por tipo + código + ano, grava só se a tabela mudou, cada atualização filtrada pelo `user_id`
  do bem. FIPE fora do ar (ou só a cópia guardada) para a rodada sem apagar nada; código que a
  FIPE não tem mais mantém o valor.
- Nenhuma tabela nova: as colunas FIPE de `belongings` já existiam.
- Testes: unitários do client (formatos, caminhos, token, erros), do serviço (cache, 404, 503,
  cópia guardada) e do job; e2e `test/belongings-fipe.e2e-spec.ts` com o `fixture-fetch`
  (fixtures de `test/fixtures/fipe`, montadas a partir do OpenAPI da Parallelum).

## Decisões tomadas sem perguntar

- Rotas de busca dentro de `/v1/belongings/fipe`, como o guia sugere.
- Fila própria `belongings` em vez da `market`: o processor da `market` é do módulo de mercado.
- O cadastro pela FIPE usa o preço por código FIPE + ano (o que fica salvo no bem); a rota
  `price` devolve esses dois códigos para o front mandar no cadastro.
- `FIPE_TOKEN` é opcional também em produção: sem ele a Parallelum responde, com limite menor.
- Com a FIPE, `valueCents` e `valueDate` no mesmo body dão 422, em vez de um vencer o outro em
  silêncio.

## Provisório para revisar

- TTLs (30 dias para marcas, modelos e anos; 1 dia para preço; 60 dias de cópia) e o dia/hora
  do job (dia 3, 6h).
- Tipos de veículo: os três da Parallelum (`cars`, `motorcycles`, `trucks`).
- Ano zero km: a FIPE devolve `modelYear` 32000; a API repassa como veio.

## Depende de outra etapa ou da Malvo

- Nada. O token gratuito da Parallelum entra no `.env` de produção quando quiserem o limite de
  1.000 requisições por dia.
- e2e verde no Supabase local (`pnpm test:e2e`: 15 suítes, 103 testes).
