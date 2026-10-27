# E17: Exclusão de conta (LGPD)

- **Responsável:** Tachini (feita pelo Gabriel, a pedido dele)
- **Status:** em revisão (PR aberto)
- **Tamanho:** M
- **Branch:** `feat/api-account-deletion`
- **Depende de:** E01 (o `MalvoClient.deleteItem` real); C3 (relatórios)
- **Especificação:** abaixo (o plano resumido está em `docs/guia-socio.md`, seção 7)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

## Entregue

- `DELETE /v1/me` com `{ confirm: true }` (sem a confirmação: 422), 204 no fim. Ordem:
  1. revoga na Malvo cada conexão não revogada (`MalvoClient.deleteItem`; o banco falso do seed
     fica de fora);
  2. apaga os arquivos de relatório (`ReportsService.purgeUser`, contrato C3);
  3. apaga o usuário no Supabase Auth (`AuthAdminClient`, novo em `src/integrations`), o que
     apaga em cascata todas as tabelas dele;
  4. limpa o cache do painel.
- Falha num serviço de fora: 503 e o usuário continua; os passos já feitos são idempotentes, e
  tentar de novo termina. Se a Malvo falha, nada é apagado.
- `ConnectionsService.providerItems` (C1) e `dashboardCacheKey` exportados.
- Testes: unitário do client do Auth; e2e com Malvo, Auth e Storage falsos (o falso do Auth
  apaga de verdade em `auth.users`): confirmação, cascata conferida no banco, só a conexão da
  Malvo revogada, a outra conta intacta, Malvo fora (nada apagado), Auth fora e nova tentativa,
  login.

## Decisões tomadas sem perguntar

- Exclusão na hora (síncrona), sem período de carência: o app já pede a confirmação.
- Revogar na Malvo vem antes de tudo: com a Malvo fora, a conta não é apagada (o consentimento
  não pode ficar valendo sem dono).
- A rota fica em `/v1/me` (o mesmo recurso do perfil), num módulo próprio.

## Provisório para revisar

- Carência (ex.: 7 dias para desistir) e e-mail de confirmação, se o produto quiser.

## Depende de outra etapa ou da Malvo

- O `MalvoClient.deleteItem` ainda é o stub (`NotImplemented`): enquanto a E01 não entrar, um
  usuário com conexão da Malvo de verdade recebe 503. Hoje só existe o banco falso do seed.
- e2e verde no Supabase local (`pnpm test:e2e`: 28 suítes, 175 testes).
