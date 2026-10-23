# Fase 5: alertas de preço (concluída)

Branch `feat/api-price-alerts`, merge na `main`.

## Entregue

- **Regras puras** em `shared/price-alerts` (com testes):
  - condição: compra dispara com preço ≤ alvo, venda com preço ≥ alvo;
  - distância até o alvo: alvo − preço, em centavos e em % do preço atual, com sinal
    (negativo = o preço precisa cair).
- **Tabela** `price_alerts` (migração `0007`): ticker, direção, preço-alvo, status (`active` |
  `triggered`), `triggered_at` e `triggered_price_cents`, com índice parcial dos ativos por
  ticker.
- **Rotas** (`/v1/price-alerts`):
  - `GET` lista (`?status=active|triggered`), com `limit` do plano e `activeCount`;
  - `POST` cria; `GET /:id`; `PATCH /:id` muda direção ou alvo; `DELETE /:id`;
  - toda resposta traz `currentPriceCents`, `quotedAt`, `distanceCents` e `distancePct`
    (`null` sem cotação).
- **Condição já satisfeita na criação** (e na edição) é `VALIDATION_ERROR`, com
  `issues[].code = "condition_already_met"` e mensagem em pt-BR. Exemplo: "O preço atual de
  PETR4 (R$ 58,00) já está igual ou abaixo do seu alvo de compra (R$ 58,00). Escolha um alvo
  menor que o preço atual." Sem cotação no momento, aceita.
- **Limite por plano** via `PlanLimitsService.check(PRICE_ALERTS)`: recurso fora do plano ou
  alertas ativos no limite viram `PLAN_LIMIT_REACHED`. A contagem roda sob
  `pg_advisory_xact_lock` por usuário, para duas criações simultâneas não passarem do limite.
  Hoje os planos liberam tudo (`limit: null`).
- **Disparo no worker** (`PriceAlertsChecker`):
  - os tickers com alerta ativo entram no `refresh-quotes` (fonte `price-alerts`);
  - depois de cada atualização, o ouvinte busca os alertas ativos cuja condição o preço novo
    satisfaz. Cada disparo é uma transação: `UPDATE ... SET status = 'triggered' WHERE status =
'active' RETURNING` e `notify()` com `dedupeKey` `price-alert:{id}`;
  - quem perde a corrida não notifica. O e2e dispara o mesmo alerta 5 vezes em paralelo e
    confere uma notificação só;
  - se o `notify()` falhar, a transação desfaz o status e o alerta tenta de novo no próximo
    ciclo.
- **Guarda no banco** (migração `0008`, achado da revisão de segurança automática): pelo papel
  `authenticated` (PostgREST), o alerta só nasce `active` e só muda direção e alvo. O trigger
  `price_alerts_guard` recusa com `42501` gravar `status`, `triggered_*` ou trocar o ticker; o
  worker (conexão de serviço) não é afetado. Grant por coluna não serviu, porque o drizzle lista
  todas as colunas no INSERT. O e2e tem controle negativo.
- Testes: 284 unitários e 62 e2e passando no fim da fase.

## Decisões tomadas sem perguntar

- **Alerta disparado não volta a ficar ativo.** Editar um disparado é `CONFLICT` (409); para
  avisar de novo, cria outro. Isso mantém a `dedupeKey` `price-alert:{id}` simples e garante um
  aviso por alerta.
- **Cópia antiga não dispara.** Se a Brapi falha, o `refresh-quotes` repassa a última cotação
  conhecida; o checker ignora cotação buscada há mais de 2 ciclos do plano.
- **Qualquer ativo do catálogo**, inclusive índice (ex.: `^BVSP`). Ticker fora do catálogo é
  `VALIDATION_ERROR`.
- **Preço-alvo entre R$ 0,01 e R$ 100 milhões.** Lista sem paginação (são poucos por usuário),
  da mais nova para a mais antiga.
- **Ações só disparam no horário em que o `refresh-quotes` busca** (pregão e um ciclo depois);
  cripto, a qualquer hora.
- O aviso respeita as preferências da fase 3: a inbox sempre recebe; push e e-mail seguem
  `priceAlertsEnabled`.

## Risco resolvido: acesso direto pelo PostgREST

- Era: o `public` ficava exposto no PostgREST e `authenticated` tinha escrita nas tabelas de
  usuário, então quem chamasse o PostgREST com o próprio JWT pulava as regras do service
  (limite do plano, condição já satisfeita, ticker no catálogo, teto da fase 4). Resolvido em
  `fix/db-api-role` (abaixo), por decisão do dono.
