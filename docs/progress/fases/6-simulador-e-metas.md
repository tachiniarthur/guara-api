# Fase 6: simulador e metas (concluída)

Branch `feat/api-simulations`, merge na `main`.

## Entregue

- **Contas puras** em `shared/simulations` (decimal.js, com testes de prazo zero, taxa zero,
  taxa real negativa e valores grandes):
  - juros compostos mensais, com a taxa anual convertida por `(1+a)^(1/12) − 1`;
  - a conta roda em valores de hoje, com a taxa real `(1+n)/(1+i) − 1`; o nominal é o de hoje
    × `(1+i)^meses`. Toda resposta traz os dois;
  - o aporte mensal é informado em reais de hoje e corrigido pela inflação todo mês (no fim do
    mês). Na resposta, o primeiro e o último aporte nominais;
  - centavos só no fim (meio para o par); aporte necessário arredondado para cima;
  - limites: prazo até 1.200 meses; resultado acima de `Number.MAX_SAFE_INTEGER` centavos
    (~R$ 90 trilhões) é `VALIDATION_ERROR`, nunca 500.
- **Três modos** (`modes.ts`):
  - aposentadoria: patrimônio até a idade de aposentar e renda que dura até `incomeUntilAge`
    (padrão 90), mais a renda perpétua (só o rendimento real; `null` se a taxa real for ≤ 0).
    Com renda desejada: patrimônio necessário, quanto falta e aporte necessário. O valor
    inicial padrão é o investido hoje (`InvestmentsService.investedValue()`);
  - objetivo com valor (em reais de hoje) e prazo: aporte necessário e, com um aporte
    informado, se chega e em quantos meses;
  - cortar um gasto: quanto o valor viraria investido × parado. O valor é informado; a resposta
    traz `sourceNote` dizendo que virá dos gastos quando a conexão com os bancos existir.
  - cada modo devolve `goalSuggestion` (alvo em reais de hoje, nominal e prazo) para virar meta.
- **Textos** (`texts.ts`): resumo pt-BR de cada modo e das premissas, sempre como estimativa, e
  `disclaimer` fixo em toda resposta ("Estimativa a partir das premissas informadas, não
  promessa de retorno ... não considera imposto de renda nem taxas e não é recomendação de
  nenhum investimento."). Nenhum texto cita ativo.
- **Taxas de referência**: tabela global `reference_rates` (migração `0010`), gravada pelo job
  `sync-reference-rates` da fila `market` (9h30 de SP, e na subida do worker se faltar taxa ou
  a última tiver mais de 24 h). Séries do SGS: CDI anualizado (4389), Selic meta (432) e IPCA
  12 meses (13522), com o último valor da janela. Série que falha não apaga o valor salvo; o
  job só falha se todas falharem.
  - Na resposta: `pct`, `referenceDate` (data do dado no BCB), `syncedAt` e `stale` (mais de
    48 h sem atualizar). Taxa que nunca foi salva volta `null` em tudo.
- **Tabelas** (migração `0011`): `simulations` (entrada e premissas resolvidas em `jsonb`),
  `goals` e `goal_positions` (só inserção e remoção; `position_id` único). `goals` e
  `goal_positions` têm `ownedParentPolicies()` para a simulação e para a meta e a posição; a
  opção `nullable` cobre `simulation_id` nulo e `name` dá nome às policies quando há dois pais.
- **Rotas** `/v1/simulations`:
  - `GET defaults`: premissas padrão, as três taxas, valor investido e `maxMonths`;
  - `POST run`: calcula sem salvar (body com `kind`, `input` e `assumptions` opcionais);
  - `POST /`, `GET /`, `GET /:id`, `PATCH /:id` (nome), `DELETE /:id`. A simulação salva
    guarda entrada e premissas e é recalculada na leitura, então dá sempre o mesmo número.
- **Rotas** `/v1/goals`: CRUD. Criar a partir de `simulationId` usa o nome, o
  `goalSuggestion.targetCents` e hoje + prazo; o que vier no body vale por cima. A resposta
  traz `targetTodayCents`, `progress` (`currentCents`, `pct`, `remainingCents`, `achieved`,
  `monthsLeft`, `unvaluedPositions`, `requiredContribution`) e as premissas usadas.
- **OpenAPI**: os bodies e respostas por `kind` saem como `oneOf`. Os DTOs dessas uniões são
  valores (`createZodDto` sem subclasse, com nome dado à mão) e o body é validado pelo pipe do
  parâmetro; o e2e confere o documento.
- Testes: 328 unitários e 79 e2e passando no fim da fase.

## Decisões tomadas sem perguntar

- **Rentabilidade padrão = CDI anualizado** (SGS 4389), não a Selic meta: é o que um
  investimento conservador rende de fato (depois do ajuste, só até o limite de prazo; veja
  "Ajustes na fase 6"). A Selic meta aparece no `defaults` para referência.
  **Inflação padrão = IPCA acumulado em 12 meses.**
- **Fonte fora do ar**: vale o último valor salvo, com `referenceDate` e `stale: true`. Sem
  valor salvo e sem premissa do usuário, `VALIDATION_ERROR` com `assumptions.<campo>` e mensagem
  pedindo o valor; nada é inventado. O usuário pode trocar só uma das premissas.
- **Aporte em reais de hoje, corrigido pela inflação**: sem isso, um aporte fixo por 30 anos
  perde boa parte do valor e o resultado engana.
- **Objetivo: alvo em reais de hoje** no simulador; **meta: alvo nominal** (o valor que a
  pessoa quer ter na data). A meta mostra também o alvo em valores de hoje.
- **Simulação salva guarda as premissas da época**, não as atuais; o resultado é recalculado
  com elas.
- **Sem limite por plano** no simulador e nas metas.
- Data da meta no passado é recusada (criar ou mudar). Lista de metas pela data, sem paginação.
- Apagar a simulação mantém a meta (o vínculo vira `null`); apagar a posição tira o vínculo.

## Provisório para revisar

- **Como medir o progresso da meta**: dois modos, escolhidos por meta em `progressSource`:
  - `manual` (padrão): valor informado pelo usuário, com a data em que informou;
  - `positions`: soma do valor atual das posições vinculadas. Cada posição conta para uma meta
    só (409 se já estiver em outra), para o mesmo dinheiro não aparecer duas vezes. Posição sem
    valor fica fora da soma e entra em `unvaluedPositions`; sem nenhuma com valor,
    `currentCents` é `null`.
  - Mudar para `manual` tira as posições; mudar para `positions` apaga o valor informado.
  - Aporte estimado da meta: do valor atual até a data, pelas premissas padrão de agora; `null`
    sem taxa, sem valor atual ou com o prazo vencido.
  - Alternativas: progresso pelos aportes registrados nas movimentações, ou fatia de uma
    posição (hoje é a posição inteira).
- Renda da aposentadoria até os 90 anos por padrão.
- `stale` com 48 h e nova tentativa na subida com 24 h.
- Imposto de renda e taxas fora da conta (dito no `disclaimer`).
- Textos dos resumos, do `disclaimer` e da nota do corte de gasto (`shared/simulations/texts.ts`).
- Rentabilidade padrão por prazo (ajuste depois da fase): limite de 5 anos e taxa real de longo
  prazo de 4% ao ano, em `src/config/simulations.config.ts`.

## Depende da Malvo (fora desta fase)

- O valor do gasto no modo "cortar um gasto" virá das transações (Open Finance). Nada bloqueia
  agora: o valor é informado.

## Ajustes na fase 6 (`fix/simulations-assumptions`, concluídos)

Pedidos pelo dono do projeto antes da fase 7.

### Decisão 1: rentabilidade padrão por prazo

- Até `shortHorizonMaxMonths` meses (inclusive), o padrão é o **CDI atual**. Acima disso, uma
  **taxa real de longo prazo** composta com a inflação em uso: `(1 + real) × (1 + inflação) −
1`, com 4 casas (4% e IPCA de 4,58% dão 8,7632%). A inflação é a do usuário, se ele informou,
  ou o IPCA de 12 meses. O CDI de hoje não deve durar décadas; usá-lo em 30 anos infla o
  resultado.
- Valores em `src/config/simulations.config.ts` (`RETURN_BY_HORIZON`), marcados PROVISÓRIO:
  limite de **60 meses (5 anos)** e taxa real de **4% ao ano**.
- Prazo usado para escolher: aposentadoria = da idade atual até `incomeUntilAge` (acumulação e
  renda, porque o patrimônio segue aplicado enquanto paga a renda); objetivo e corte de gasto =
  `months`. Metas: os meses até a data, meta a meta.
- A resposta diz qual premissa foi usada e por quê: `annualReturnSource` (`user`, `cdi` ou
  `long_term_real`), `annualReturnReason` e `annualInflationReason` (texto pt-BR),
  `horizonMonths`, `shortHorizonMaxMonths` e `longTermRealReturnPct`. O `GET defaults` traz
  `returnByHorizon` com o limite, a taxa real e ela somada ao IPCA. Nas metas, `assumptions`
  traz `annualReturnSource` e `annualReturnReason`.
- O usuário continua sobrescrevendo rentabilidade e inflação em qualquer prazo.
- Sem taxa: no prazo curto falta o CDI; no longo, só a inflação (a rentabilidade sai dela).
- A simulação salva guarda o limite e a taxa real da época. As salvas antes do ajuste valem
  com os valores atuais da config.

### Decisão 2: simulação vira meta com conversão explícita

- O alvo da simulação é em reais de hoje; a meta guarda o valor nominal na data. Na criação a
  partir de `simulationId` sem `targetCents`, o alvo de hoje é corrigido pela **inflação das
  premissas salvas na simulação**, capitalizada ao mês, pelos meses inteiros de hoje até a data
  da meta (`goalTargetFromSimulation`, em `shared/simulations/goal-progress.ts`).
- `goalSuggestion` passa a ter `targetTodayCents`, `targetNominalCents` e `months` (antes só o
  nominal, em `targetCents`).
- A meta guarda a conversão (coluna `goals.target_conversion`, migração `0012`) e responde
  `fromSimulation` com `targetTodayCents`, `annualInflationPct`, `months` e
  `targetNominalCents`, ao lado do `targetCents`. Com `targetCents` no body não há conversão
  (`null`); mudar o valor ou a data apaga a conversão, que deixaria de descrever o alvo.
- Testes que provam a conta: unitário (R$ 100 mil, 4% ao ano, 60 meses = 100.000 × 1,04^5 =
  R$ 121.665,29) e e2e (simulação salva → meta com `targetCents` 12.166.529 e os dois valores
  na resposta; outra data, 39 meses, dá 11.359.477).
