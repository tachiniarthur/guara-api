# E07: Assinaturas recorrentes

- **Responsável:** Gabriel
- **Status:** em revisão (PR aberto)
- **Tamanho:** M
- **Branch:** `feat/api-subscriptions`
- **Depende de:** C1; E05
- **Especificação:** [`docs/guia-socio.md`, E07](../../guia-socio.md#e07)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

## Entregue

- Tabela `subscriptions` (migração `0017_subscriptions`): uma por usuário e estabelecimento;
  nome detectado e nome dado pelo usuário, categoria, conta, período, valor médio e último,
  última e próxima cobrança, aumento de preço, status (`active`, `ignored`, `stopped`), origem
  (`detected`, `manual`) e confirmação.
- Detecção pura em `shared/subscriptions` (testada com mensal, anual, variação de valor, degrau
  de preço, falsos positivos como o mercado semanal) e o `SubscriptionsDetector` no worker.
- **`SpendingProcessor`**: o consumidor único da fila `spending`. Para `transactions-synced`,
  pega os estabelecimentos dos lançamentos e reavalia só esses. A E08 e a E09 entram nele.
- Rotas: `GET /v1/subscriptions` (com o total por mês das ativas), `POST` (manual),
  `PATCH /:id` (renomear, confirmar, ignorar; valor, período, próxima cobrança e categoria só nas
  manuais) e `DELETE /:id` (só manual).
- `SubscriptionsService` exportado (E12, E13 e E16 usam).
- Testes: unitários da detecção e e2e com o seed do C1 (Netflix e academia com aumento, Spotify;
  mercado, aluguel, luz, Uber e iFood de fora; ignorar não volta; renomear; manual; isolamento).

## Decisões tomadas sem perguntar

- **Um processor só na fila `spending`**: no BullMQ um job chega a um único processor da fila;
  com um por etapa, um detector roubaria o job dos outros. Os detectores (E07, E08, E09) rodam em
  sequência no `SpendingProcessor` e são idempotentes.
- Valor parecido: cada cobrança até 10% da anterior; **um** degrau maior é aceito como mudança
  de preço da mesma assinatura (Netflix de R$ 39,90 para R$ 44,90). Dois degraus não é
  assinatura.
- Só compras em débito; aluguel, impostos, transferências, investimentos e salário não viram
  assinatura mesmo sendo mensais.
- `stopped` também é calculado na leitura (2 períodos sem cobrança), porque assinatura parada
  não gera sync novo.
- Assinatura detectada não se apaga (409): o caminho é ignorar ("não é assinatura").
- Manual com o mesmo nome normalizado de outra: 409.
- Sem aviso de assinatura nova ou de aumento de preço por enquanto.

## Provisório para revisar

- Tolerâncias e janelas (25–35 dias, 350–380 dias, 10%, 3 e 2 cobranças), as categorias
  excluídas e a lista de serviços conhecidos (`KNOWN_SERVICES`).
- Aviso de aumento de preço (tipo novo em `templates.ts`) fica para depois.

## Depende de outra etapa ou da Malvo

- Nada além do C1. e2e verde no Supabase local (`pnpm test:e2e`: 18 suítes, 122 testes).
