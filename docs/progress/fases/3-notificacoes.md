# Fase 3: notificações (concluída)

Branch `feat/api-notifications`, merge na `main`.

## Entregue

- **Clients reais** do Expo Push (`/send` em lotes de 100, `/getReceipts` em lotes de 1000,
  `EXPO_ACCESS_TOKEN` quando existe) e do Resend (`/emails` com `Idempotency-Key`).
  `UpstreamError` agora traz o código do provedor (ex.: `rate_limit_exceeded`,
  `PUSH_TOO_MANY_NOTIFICATIONS`) e há `postJson` no helper HTTP.
- **Tabelas** (migração `0004_notifications_inbox`):
  - `notifications`: a inbox, com título e corpo já renderizados em pt-BR, `data` (jsonb) para
    o front abrir a tela certa, `read_at` e `dedupe_key` única por usuário;
  - `notification_deliveries`: uma linha por canal (push, e-mail) com status (`pending`,
    `sent`, `failed`, `skipped`), motivo do pulo, tickets do Expo ou id do Resend, tentativas e
    data da checagem de recibos. `authenticated` só lê; o worker escreve.
- **`Notifier.notify(db, userId, { type, data, dedupeKey? })`**, exportado pelo
  `NotificationsModule` (HTTP) e pelo `NotificationsWorkerModule` (worker): grava na inbox e
  enfileira `send-notification` (jobId `notification-{id}`). Pode ser chamado dentro da
  transação de quem dispara (o alerta da fase 5): o job tenta de novo até a linha aparecer.
  Com a mesma `dedupeKey`, devolve a notificação existente e não enfileira de novo.
- **Entrega** (fila `notifications`):
  - `send-notification`: por canal, idempotente (só o que está `pending` sai). Respeita as
    preferências (`pushEnabled`, `emailEnabled` e a categoria: `priceAlertsEnabled`,
    `budgetAlertsEnabled`). Push para todos os aparelhos do usuário; ticket com
    `DeviceNotRegistered` remove o aparelho na hora. E-mail para o endereço da conta
    (`auth.users`), com chave de idempotência `notification-{id}-email`. Falha temporária (rede,
    5xx, 429) vai para retentativa; erro definitivo ou última tentativa vira `failed`.
  - `check-push-receipts`: 15 min depois do envio (como a Expo recomenda), lê os recibos,
    remove aparelhos com `DeviceNotRegistered` e anota os demais erros.
- **Rotas**: `GET /v1/notifications` (cursor, `?unread=true`), `GET
/v1/notifications/unread-count`, `POST /v1/notifications/:id/read` (idempotente),
  `POST /v1/notifications/read-all` e `POST /v1/notifications/test` (push de teste; 404 em
  produção).
- **Textos pt-BR num lugar só**: `src/shared/notifications/templates.ts` (tipos, categoria,
  canais e textos de push e e-mail). `formatBRL()` em `shared/money`.
- Variáveis novas: `EMAIL_FROM` (obrigatória em produção), `RESEND_BASE_URL`,
  `EXPO_PUSH_BASE_URL`.
- Bug encontrado e corrigido pelo e2e: o cursor da inbox pulava notificações criadas no mesmo
  instante (o `Date` do JS perde os microssegundos do Postgres). Agora ordena e compara pelo
  valor truncado em milissegundos; o teste tem controle negativo. A regra foi para o
  `CLAUDE.md` e o comentário de `toCursorPage`.
- Testes: 244 unitários e 49 e2e passando no fim da fase.

## Decisões tomadas sem perguntar

- **A inbox sempre recebe**; as preferências decidem só push e e-mail. Desligar "alertas de
  preço" para de avisar no celular e por e-mail, mas o histórico continua no app.
- **Texto gravado na criação**: mudar um template não reescreve o que o usuário já recebeu. O
  e-mail é renderizado de novo a partir de `data` no envio (segundos depois).
- **Canais por tipo**: alerta de preço vai por push e e-mail; a notificação de teste, só push.
- **Aparelho com `DeviceNotRegistered` é apagado** (no ticket e no recibo), não só marcado:
  ele volta sozinho quando o app registrar o token de novo.
- **Sem e-mail configurado** (`RESEND_API_KEY` ou `EMAIL_FROM` vazio), o canal fica `skipped`
  com `email_not_configured`, sem falhar o job. Em produção as duas variáveis são obrigatórias.
- `POST /v1/notifications/test` existe para o time do mobile testar push em desenvolvimento.
- Erros de entrega guardam só códigos (`expo-push: unavailable`, `DeviceNotRegistered x2`),
  nunca token, e-mail ou texto.

## Provisório para revisar

- Todos os textos de `shared/notifications/templates.ts` (título, corpo e rodapé do e-mail do
  alerta de preço; texto da notificação de teste) e o HTML simples do e-mail.
- Remetente: nenhum padrão; definir o endereço e verificar o domínio no Resend.
- Push com `sound: "default"` e `priority: "high"` em todo tipo.

## Depende da Malvo (fora desta fase)

- Avisos de orçamento (`budgetAlertsEnabled` já existe, mas nenhum tipo usa ainda: orçamento
  depende das transações vindas do Open Finance).
