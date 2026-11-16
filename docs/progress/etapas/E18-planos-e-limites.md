# E18: Planos e limites (billing)

- **Responsável:** Tachini (feita pelo Gabriel, a pedido dele)
- **Status:** concluída (limites); a cobrança pela loja fica para depois
- **Tamanho:** G
- **Branch:** direto na `main` (desde 27/10/2026 não usamos PR)
- **Depende de:** decisão de produto de 27/10/2026 (abaixo); a compra pela loja depende do
  development build do app
- **Especificação:** abaixo

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

> **Assistente único (16/11/2026):** a turma de assistentes saiu. O chat é só o **Lobo Guará**,
> com todas as tools; não há escolha de assistentes no plano (`plan_assistants`,
> `PUT /v1/me/plan/assistants`, `limits.specialists` e `assistants` do `GET /v1/me/plan`
> foram removidos), nem `@menção`, nem `call_assistant` (migração `0040_single_assistant`).
> O texto abaixo é o registro da época.

## Decisão de produto (27/10/2026)

Todos os planos são pagos. O Private (plano 4) fica fora do lançamento.

|                                 | Básico          | Plus         | Pro               | Private (fora)              |
| ------------------------------- | --------------- | ------------ | ----------------- | --------------------------- |
| Preço/mês                       | R$ 15,90        | R$ 39,90     | R$ 69,90          | sob consulta                |
| Conexões bancárias              | 1               | 4            | 6                 | 10                          |
| Agentes (Capivara sempre ativa) | 2, à escolha    | 5, à escolha | todos             | todos                       |
| Perguntas à IA                  | 20/mês          | 40/mês       | 70/mês            | a definir                   |
| Tetos de gasto                  | 2               | 4            | ilimitados        | ilimitados                  |
| Alertas de preço                | 2               | 4            | ilimitados        | ilimitados                  |
| Histórico                       | 3 meses         | 12 meses     | completo          | completo                    |
| Relatórios                      | só o mês atual  | completos    | completos         | completos                   |
| Exportação (PDF, CSV)           | —               | ilimitada    | ilimitada         | ilimitada                   |
| Simulador                       | 1 simulação/mês | ilimitado    | ilimitado         | ilimitado                   |
| Metas e salvar simulação        | —               | ✓            | ✓                 | ✓                           |
| Página do ativo                 | bloqueada       | completa     | completa          | completa                    |
| Suporte                         | e-mail          | e-mail       | e-mail + WhatsApp | e-mail + WhatsApp + advisor |

Sem assinatura, o usuário fica bloqueado até assinar (escolha do Gabriel). A cobrança vem
depois: por enquanto o plano só muda pela conexão de serviço (seed de dev, e2e, manual).

## Entregue

- **Catálogo** em `src/shared/plans/catalog.ts` (ids `basic`, `plus`, `pro`, `private`), com
  `historyStartMonth`, `blockedMonthReason` e `activeSpecialists`.
- **Migração `0023_plans`**: `plan_subscriptions` (uma por usuário; `canceled` vale até
  `current_period_end`; sem vencimento só `manual`/`dev`),
  `plan_assistants` (especialistas escolhidos, na ordem) e `plan_usage` (contadores do mês
  `ai_questions` e `simulation_runs`, incremento atômico com o limite no `where`).
- **`PlanLimitsService`** (`common/plans`): `current`, `limits`, `check`/`assert`,
  `assertMonth`, `historyStart`, `consume`, `usage`, `activeSpecialists`, `chooseSpecialists`.
- **Guard global `ActivePlanGuard`**: sem plano em vigor, 402 `SUBSCRIPTION_REQUIRED` (código
  novo). Livres com `@WithoutPlan()`: `/v1/me` (perfil e exclusão), `/v1/plans`, `/v1/me/plan`,
  aparelhos, preferências e caixa de avisos, onboarding.
- **Rotas**: `GET /v1/plans` (os três à venda), `GET /v1/me/plan` (plano, assinatura, uso do mês
  e assistentes; tudo `null` sem plano), `PUT /v1/me/plan/assistants`.
- **Limites aplicados** (403 `PLAN_LIMIT_REACHED` com `details.feature` e, quando há,
  `details.limit`):
  - chat: cada mensagem conta uma pergunta do mês, antes de gravar (`ai_questions`); o evento
    `done` traz `questionsUsed` e `questionsLimit`. Assistente fora do plano (por @menção ou
    pelo campo `assistant`): a Capivara atende. A tool `call_assistant` só lista os
    especialistas do plano, e a Capivara recebe no fim do contexto quais estão fora, para
    responder de forma simples, sem dados da conta;
  - tetos (`budgets`) e alertas de preço (`price_alerts`, que já usava o service);
  - metas (`goals`, o controller inteiro), salvar/listar simulações (`saved_simulations`;
    apagar continua livre), página do ativo (`asset_page`, detalhe e histórico);
  - simulações calculadas no mês (`simulation_runs`, pela rota e pela tool do Pacu; entrada
    inválida não conta);
  - relatório de gastos de mês anterior (`reports` no Básico, `history` fora dos 12 meses do
    Plus), na rota e na tool `get_spending_summary`; o gráfico mês a mês encurta para o
    histórico do plano;
  - lançamentos (`GET /v1/transactions` e a tool `search_transactions`): o começo do período é
    cortado pelo histórico do plano, sem erro;
  - exportação (`exports`), dentro do histórico do plano. A cópia completa dos dados (LGPD)
    vale em qualquer plano.
- **Ativar sem pagamento (só ambiente de teste)**: `POST /v1/me/plan` com `{ planId }` ativa o
  plano na hora, sem vencimento (`source: manual`), quando `ALLOW_PLAN_SELF_SERVICE=true` (ligada
  no `render.yaml`). Sem a variável, como em produção, 403. Migração `0024_plan_self_service`:
  o papel da API passa a ter INSERT e UPDATE em `plan_subscriptions` (as policies de dono
  continuam valendo). O app usa essa rota na etapa de plano do cadastro.
- **Seed de dev**: o `dev@guara.local` ganha o Pro se ainda não tiver plano.
- **Testes**: unitários do catálogo e do service; e2e `test/plans.e2e-spec.ts` e dois casos
  novos no `chat.e2e-spec.ts`. O `users.create()` do e2e dá o Pro por padrão.

## Decisões tomadas sem perguntar

- 402 para "sem plano" (código novo `SUBSCRIPTION_REQUIRED`) e 403 `PLAN_LIMIT_REACHED` para
  recurso fora do plano, como já era.
- "3 meses de histórico" conta o mês atual (em outubro: agosto, setembro e outubro).
- A pergunta conta assim que a mensagem é aceita, mesmo se o modelo falhar depois.
- Ao descer de plano nada é apagado: tetos, alertas, metas e simulações ficam guardados (só não
  dá para criar mais nem abrir o que o plano não tem). Dos especialistas escolhidos, valem os
  primeiros, até o limite do novo plano.
- Quem tem tetos ilimitados continua com o teto técnico de 30 (`MAX_BUDGETS_PER_USER`).
- `/v1/onboarding`, avisos e aparelhos ficam livres sem plano; as outras rotas do onboarding
  (perfil de investidor, conectar banco) exigem plano.

## Provisório para revisar

- **Capivara escolhida como os outros** (decisão de 27/10/2026): ela vira o agente de dúvidas
  gerais e conta dentro dos assistentes do plano (migração `0025`). Quem encaminha no chat agora
  é o "chat do Guará" (`guara`, sem bicho, modelo menor); a Capivara virou assistente com as
  tools de resumo de gastos e da carteira.
- **Quantidade de agentes por plano**: ainda não fechada. Está 2 / 5 / todos, além da
  Capivara, como na tabela (`specialists` no catálogo). Com 5 especialistas, o Plus já tem
  todos, igual ao Pro. Mudar é só trocar o número no catálogo.
- **Perguntas do Private**: "a definir"; está igual ao Pro (70).
- **Simulador do Básico**: conta cada cálculo (`POST /v1/simulations/run`). Se o app recalcular a
  cada mexida nos controles, 1 por mês acaba no primeiro toque; aí a regra precisa contar por
  sessão do simulador, não por cálculo.
- **Avisos do worker** (tetos, alertas de preço, fora do padrão) continuam saindo mesmo para
  quem está sem plano em vigor. Decidir se param.
- **Cópia completa dos dados (LGPD)** exige plano em vigor, como qualquer rota de relatório.
  Talvez deva ficar livre também.

## Depende de outra etapa ou da Malvo

- **Conexões bancárias**: o limite já existe (`check(OPEN_FINANCE_CONNECTIONS)`); quem cria a
  conexão (E01) precisa conferir antes de abrir a sessão da Malvo. Ao descer de plano, decidir
  o que acontece com as conexões além do limite (o app antigo pausava as excedentes).
- **Cobrança**: compra pela App Store e pelo Google Play (provável RevenueCat) gravando em
  `plan_subscriptions` com a conexão de serviço, por webhook. Depende do development build do
  app (o Expo Go não faz compra dentro do app). Ainda em aberto: teste grátis, plano anual,
  pacotes extras de perguntas.
- **App**: as telas de plano do mobile ainda mostram o desenho antigo (Essencial, Completo,
  Ampliado); precisam passar a ler `/v1/plans` e `/v1/me/plan`.
