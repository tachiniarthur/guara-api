# E11: Aviso de consentimento vencendo

- **Responsável:** Tachini (feita pelo Gabriel, a pedido dele, em cima do C1)
- **Status:** em revisão (PR aberto)
- **Tamanho:** P
- **Branch:** `feat/api-consent-expiry`
- **Depende de:** E01 (a renovação do consentimento); o aviso já funciona com o
  `consent_expires_at` do C1
- **Especificação:** abaixo (o plano resumido está em `docs/guia-socio.md`, seção 7)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

## Entregue

- Migração `0022_consent_notifications`: tipos `consent_expiring` e `consent_expired` no
  `notifications_type_check`.
- Regra pura em `shared/connections` (`consentState`, `daysUntil` em dias de São Paulo,
  `CONSENT_WARNING_DAYS = 7`).
- Fila nova `connections` com o job diário `check-consent-expiry` (9h de São Paulo): conexões
  `active`/`expiring` com consentimento nos próximos 7 dias viram `expiring` e recebem o aviso
  "vence em N dias"; vencidas viram `expired` com o aviso de vencido. Um aviso por conexão,
  estado e dia de vencimento (`dedupeKey`): rodar de novo não repete, e um vencimento novo
  (renovação) avisa de novo.
- Avisos por push e e-mail (categoria `general`, sem preferência para desligar), com o nome da
  instituição e a data.
- O painel (`connectBanks.needsAttention`) e as contas (`connectionStatus`) já mostram os
  estados novos.
- Testes: unitários da regra (limites de 7 dias, dia de São Paulo) e e2e do job com o seed
  (longe do vencimento, vencendo sem repetir, vencido, renovado, revogada ignorada).

## Decisões tomadas sem perguntar

- Um aviso só antes do vencimento (ao entrar nos 7 dias) e outro ao vencer.
- Sem preferência para desligar: perder o consentimento corta os dados do app.

## Provisório para revisar

- Os 7 dias, o horário do job e os textos.

## Depende de outra etapa ou da Malvo

- A renovação em si (abrir o fluxo da Malvo e gravar o novo vencimento) é da E01.
- e2e verde no Supabase local (`pnpm test:e2e`: 27 suítes, 170 testes).
