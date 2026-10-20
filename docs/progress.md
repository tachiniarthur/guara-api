# Progresso do desenvolvimento

Arquivo de retomada entre sessões. Quem retomar: leia o `CLAUDE.md`, o `README.md` e o
`docs/architecture.md`, depois continue pela **próxima fase** indicada abaixo. O plano já foi
aprovado; não precisa pedir aprovação de novo.

## Estado

- **Fase concluída mais recente:** 1 (perfil e conta), na `main`.
- **Próxima fase:** 2, mercado (Brapi), na branch `feat/api-market`.

## Regras do trabalho (combinadas com o dono do projeto)

- Uma branch por fase (`feat/api-<fase>`) saindo da `main`; commits pequenos em Conventional
  Commits com escopo; no fim, lint, typecheck, build, `pnpm test` e `pnpm test:e2e`, merge
  `--no-ff` na `main` e atualização deste arquivo. Sem push.
- Testes nunca chamam serviço externo real (fakes ou fixtures montadas a partir da documentação).
- Parar para perguntar só: na escolha da API da FIPE (fase 4), antes de qualquer chamada real à
  Anthropic e diante de decisão de produto que não dê para deixar provisória.
- Nada pode depender da Malvo (Open Finance) por enquanto.
- Banco: tabela de usuário no padrão do `0000_init`; tabela global com `globalReadPolicy()` e só
  SELECT para `authenticated`; tabela só de inserção com `createdAtOnly` e entrada justificada
  em `UPDATED_AT_EXEMPT`. Dinheiro em centavos; juros, rentabilidade e porcentagens com
  biblioteca decimal, arredondando para centavos só no fim. Ausente = `null`.

## Plano aprovado (resumo) e ajustes pedidos

1. **Perfil e conta**: aparelhos, preferências, onboarding, perfil de investidor. ✅
2. **Mercado (Brapi)**: client real, `asset_catalog` global, cache por pregão, busca, cotação,
   histórico, página do ativo (mín./máx. do ano, rentabilidade, volatilidade, Sharpe, CDI,
   balanço, dividendos, eventos), CDI pela Brapi ou SGS do BCB, job `refresh-quotes`.
   **Ajuste:** registrar aqui quais recursos da Brapi exigem plano pago.
3. **Notificações**: inbox, `notify()`, job `send-notification` (Expo e Resend reais),
   idempotência, remoção de token inválido, textos pt-BR num lugar só.
4. **Investimentos (manual) e bens**: posições com `source`/`external_id`, prévia, resumo,
   evolução × CDI, listas, alocação × alvo, exposição por país, `snapshot-portfolio`, imóveis e
   veículos (FIPE; **parar para a escolha da API**).
   **Ajuste:** aporte e resgate são uma rota de movimentação (valor e data) que atualiza
   quantidade e preço médio e grava o evento; o PATCH da posição é correção e não gera evento.
   Aporte do ano = soma dos eventos de aporte. Proventos = `null`.
5. **Alertas de preço**: compra/venda, preço atual e distância, checagem após
   `refresh-quotes`, disparo transacional + `notify()`, limite por `PlanFeature.PRICE_ALERTS`.
   **Ajuste:** criar alerta com a condição já satisfeita é `VALIDATION_ERROR` com mensagem clara
   em pt-BR; sem cotação disponível no momento, aceita normalmente.
6. **Simulador e metas**: três modos em funções puras no `shared/`, premissas com padrões das
   taxas atuais, salvar simulação, metas com vínculo opcional.
7. **Chat e assistentes**: conversas, SSE, blocos `jsonb`, Capivara + Pacu, Caramelo e Onça
   (Tamanduá e Quero-quero registrados, indisponíveis), tools por módulo, prompt caching,
   `ai_usage`, `PlanFeature.AI_ASSISTANT`, client falso nos testes.

Decisões aprovadas no plano: token de push pertence a uma conta só (função `security definer`
restrita); tabela global sem escrita para `authenticated` (com regra no teste de schema);
"conectar bancos" só pulável por enquanto.

## Fase 1: perfil e conta (concluída)

Branch `feat/api-profile`, merge na `main`.

### Entregue

- **Teste de saúde do schema** (`test/schema-health.e2e-spec.ts`), com controle negativo para
  cada regra nova:
  - tabela global (sem `user_id`) precisa de policy de SELECT para `authenticated` e não pode
    dar INSERT/UPDATE/DELETE a ele;
  - lista explícita `UPDATED_AT_EXEMPT` para tabelas só de inserção, com justificativa; a lista
    também acusa exceção para tabela que não existe ou que tem `updated_at`;
  - função `security definer` do `public` precisa de `search_path` fixo e não pode ser
    executável por `anon`.
- Helpers de schema: `globalReadPolicy()` e `createdAtOnly` em `schema/_shared.ts`.
- **Aparelhos** (`modules/notifications`): `GET/POST /v1/me/devices` e
  `DELETE /v1/me/devices/:id`. O POST cria ou renova pelo token e chama
  `public.claim_push_token(token)` na mesma transação: tira esse token exato das outras contas.
  A função é `security definer`, usa `auth.uid()` (não recebe `user_id`), recusa sessão sem
  usuário, tem `search_path = ''` e só `authenticated` executa. O token não volta nas respostas.
- **Preferências**: `GET/PATCH /v1/me/notification-settings`, criadas com os padrões (tudo
  ligado) na primeira leitura.
- **Onboarding** (`modules/onboarding`): `GET /v1/onboarding` e
  `PATCH /v1/onboarding/steps/:step` (`completed` ou `skipped`). Tabela `onboarding_steps`, uma
  linha por etapa; sem linha = pendente. `finished` quando nada está pendente.
- **Perfil de investidor** (`modules/investor-profile`):
  `GET /v1/investor-profile/questionnaire`, `GET /v1/investor-profile` (`{ profile: null }` se
  nunca respondeu) e `POST /v1/investor-profile` (responde ou refaz). Cada envio é uma linha
  nova em `investor_profile_assessments` (só de inserção; `authenticated` só tem SELECT e
  INSERT), com a versão do questionário e a alocação-alvo da época. O envio conclui a etapa do
  onboarding na mesma transação. `InvestorProfileService.getCurrentTarget(tx, userId)` fica
  pronto para a carteira (fase 4).
- Migrações: `0001_claim_push_token` e `0002_onboarding_and_investor_profile`.
- Testes: 147 unitários e 31 e2e passando no fim da fase.

### Decisões tomadas sem perguntar

- As rotas de aparelhos e preferências ficam no módulo `notifications` (o mesmo da inbox da
  fase 3), sob `/v1/me/...`.
- `POST /v1/me/devices` responde 200 (é um upsert idempotente pelo token), não 201.
- Regras do onboarding: `bank_connection` só aceita `skipped`; `investor_profile` só é
  concluída pelo envio do questionário (a rota recusa `completed` com mensagem explicando);
  etapa concluída não volta a ser pulada; etapa pulada pode ser concluída depois.
- O `POST /v1/investor-profile` exige `questionnaireVersion` igual à versão atual: se o
  questionário mudar, um front com a versão antiga recebe `VALIDATION_ERROR` e precisa buscar
  de novo, em vez de ter respostas pontuadas com regras diferentes.
- Alocações-alvo guardadas como `numeric(5,2)` em quatro colunas, com `CHECK` de soma 100.
  Na API, porcentagem é string decimal com duas casas (`"80.00"`).
- Classes de ativo (`fixed_income`, `equities`, `real_estate`, `alternatives`) em
  `shared/portfolio/asset-classes.ts`, para a carteira usar as mesmas.
- `AppException.validation(message, issues)` para erros de regra no formato de
  `details.issues` do zod.

### Provisório para revisar

- **Questionário inteiro** em `src/shared/investor-profile/questionnaire.ts`
  (versão `2026-10-provisional-1`, `provisional: true`):
  - 6 perguntas: horizonte, objetivo, reação a queda de 15%, experiência, reserva de
    emergência, quanto da renda consegue investir; 4 opções cada, de 1 a 4 pontos;
  - faixas: 6–11 conservador, 12–18 moderado, 19–24 arrojado;
  - alocações-alvo (renda fixa / renda variável / imobiliário / alternativos):
    conservador 80/10/10/0, moderado 50/30/15/5, arrojado 25/50/15/10;
  - textos de cada perfil.
- Nomes das colunas de `notification_settings` (`budget_alerts_enabled` etc.) continuam os
  provisórios aprovados no bootstrap.

### Depende da Malvo (fora desta fase)

- Concluir a etapa "conectar bancos" do onboarding (hoje só pode ser pulada).

## Fase 2: mercado (próxima)

Checklist de partida: conferir a documentação atual da Brapi (endpoints, limites e o que cada
plano libera), o horário atual do pregão da B3 e a API SGS do BCB; escolher a fonte do CDI;
registrar aqui os recursos da Brapi que exigem plano pago.
