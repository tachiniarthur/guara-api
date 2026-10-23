# E14: Relatórios e exportação

- **Responsável:** Gabriel
- **Status:** em andamento
- **Tamanho:** G
- **Branch:** `feat/api-reports` (contrato C3 em `feat/api-reports-contract`)
- **Depende de:** C1; E05; investimentos (já existe)
- **Especificação:** [`docs/guia-socio.md`, E14](../../guia-socio.md#e14)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

## Entregue

- **Contrato C3** (primeiro PR): módulo `reports` com o `ReportsService.purgeUser(userId)`
  exportado. **Stub**: não faz nada. A exclusão de conta (E17) já pode chamá-lo.

## Decisões tomadas sem perguntar

- `purgeUser` é idempotente (chamar de novo, ou para quem nunca exportou, não falha) e só cuida
  dos arquivos no Storage: as linhas de `report_exports` somem em cascata com o usuário.

## Provisório para revisar

## Depende de outra etapa ou da Malvo

- O resto da etapa (extrato, relatório mensal, carteira, exportação completa) usa o C1 e a E05.
