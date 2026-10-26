# E16: Simulador "cortar um gasto" com gastos reais

- **Responsável:** Gabriel
- **Status:** em revisão (PR aberto)
- **Tamanho:** P
- **Branch:** `feat/api-simulations-spending`
- **Depende de:** E06
- **Especificação:** [`docs/guia-socio.md`, E16](../../guia-socio.md#e16)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

## Entregue

- `GET /v1/simulations/spending-suggestions`: as 5 maiores categorias pela média dos 3 meses
  completos anteriores (a mesma conta das análises da E06) e as assinaturas ativas (E07), da
  mais cara à mais barata. Sem conta conectada, listas vazias.
- Modo `spending_cut` aceita `input.source` (`{ type: "category", categoryId }` ou
  `{ type: "subscription", subscriptionId }`) no lugar de `monthlyAmountCents`: o valor vem da
  média da categoria ou do valor por mês da assinatura. O valor informado à mão continua igual.
- O `input` resolvido traz `source` (`null` com valor à mão) e o `sourceNote` diz de onde veio
  o valor. Simulações salvas antes desta etapa continuam abrindo (origem `null`).
- Testes: e2e com o seed (sugestões iguais às médias das análises, mesmo resultado do valor à
  mão, assinatura, validações, salvar com origem) e sem conta.

## Decisões tomadas sem perguntar

- Valor e origem juntos é 422 (em vez de um vencer o outro); sem nenhum dos dois, 422.
- A descrição padrão com origem é o nome da categoria ou da assinatura.
- O `sourceNote` do valor informado mudou: agora diz que o valor também pode vir dos gastos.
- Mexe no módulo `simulations` (pronto, sem dono ativo): o `SimulationsService` ganhou o
  `InsightsService` e o `SubscriptionsService`.

## Provisório para revisar

- A janela de 3 meses e quantas sugestões (5 de cada).

## Depende de outra etapa ou da Malvo

- Nada além da E06 e da E07. e2e verde no Supabase local (`pnpm test:e2e`: 21 suítes, 134
  testes).
