# E09: Compras fora do padrão e avisos

- **Responsável:** Gabriel
- **Status:** em revisão (PR aberto)
- **Tamanho:** M
- **Branch:** `feat/api-anomalies`
- **Depende de:** C1; E05
- **Especificação:** [`docs/guia-socio.md`, E09](../../guia-socio.md#e09)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

## Entregue

- Migração `0019_anomalies`: `unusual_transactions` (um por lançamento: motivos, detalhes,
  status `pending` | `recognized` | `not_recognized`, notificação), a coluna
  `unusual_spending_alerts_enabled` em `notification_settings` (só acrescentada) e o tipo
  `unusual_transaction` no `notifications_type_check`.
- Regras puras em `shared/anomalies` (valor, madrugada, categoria nova, possível duplicidade e o
  mínimo de 30 dias de histórico), com testes de cada limite.
- Detector no worker (`AnomaliesDetector`, no `SpendingProcessor`): ignora o primeiro sync;
  marca cada compra uma vez (`on conflict do nothing`) e avisa na mesma transação.
- Aviso `unusual_transaction` em `templates.ts` (categoria nova `unusual_alerts`, push e e-mail),
  com o motivo mais forte no texto; a preferência entra no `DeliveryService`, no schema e na rota
  de preferências.
- Rotas: `GET /v1/anomalies?status=` e `PATCH /v1/anomalies/:id` ("reconheço" /
  "não reconheço"; o segundo traz a orientação de falar com o banco).
- `AnomaliesService` exportado (E12 usa).
- Testes: unitários das regras e e2e com o seed (as três compras do seed avisadas com o motivo
  certo, nenhuma do histórico, sem aviso repetido, respostas, preferência e isolamento).

## Decisões tomadas sem perguntar

- **Valor**: compara com a mediana do **mesmo estabelecimento** quando ele tem pelo menos 3
  compras em 90 dias, e só sem isso com a da categoria. Com a da categoria, o posto (~R$ 240)
  vira "fora do padrão" contra a Uber (~R$ 27), as duas em Transporte.
- Categoria nova olha a categoria de cima (Padaria depois de Mercado não é nova).
- Uma linha por lançamento com todos os motivos (`reasons`), do mais forte ao mais fraco; o
  primeiro vai no texto do aviso.
- Duplicidade marca a segunda compra do par, não a primeira.
- Só compras em débito (`purchase`); estorno, transferência e fatura ficam fora.
- O aviso usa o nome do estabelecimento, nunca a descrição crua do extrato.

## Provisório para revisar

- Os limites (R$ 100, 3×, R$ 50, 0h–5h, R$ 300, 90 e 180 dias, 30 dias de histórico, 24 h) e
  os textos.

## Depende de outra etapa ou da Malvo

- Regra de local (cidade) não entrou: o C1 não guarda a cidade do lançamento.
- e2e verde no Supabase local (`pnpm test:e2e`: 20 suítes, 131 testes).
