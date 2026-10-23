# Fase 2: mercado (concluída)

Branch `feat/api-market`, merge na `main`.

## Entregue

- **Integrações reais** (`src/integrations`):
  - `http.ts`: `fetch` injetável (`HTTP_FETCH`) e `UpstreamError` com o tipo da falha (`plan`,
    `not_found`, `rate_limited`, `auth`, `bad_request`, `unavailable`). Em `NODE_ENV=test` o
    `fetch` injetado recusa qualquer chamada: nenhum teste chega a um serviço real.
  - `HttpBrapiClient` (API v2): cotações de ações e cripto, catálogo de tickers paginado,
    histórico diário, proventos, último balanço anual. Preço vira centavos (via texto, sem
    float), datas viram dia de São Paulo. Respeita o plano (`BRAPI_PLAN`): tickers por chamada,
    chamadas simultâneas (semáforo por processo), histórico máximo; recurso fora do plano falha
    com `kind=plan` sem chamar a Brapi.
  - `HttpBcbSgsClient`: séries do SGS do Banco Central com datas obrigatórias e divisão em
    janelas de 10 anos.
- **Tabela global `asset_catalog`** (migração `0003_asset_catalog`): ticker, nome, tipo
  (`stock`, `unit`, `fii`, `etf`, `bdr`, `fund`, `index`, `crypto`), setor, logo, ativo/inativo.
  `authenticated` só lê; o worker escreve. Rodei a migração antes do bloco manual e o teste de
  saúde do schema acusou as três falhas (escrita, TRUNCATE etc., trigger), como deveria.
- **Rotas** (`modules/market`), todas autenticadas:
  - `GET /v1/market/assets?q=&type=&limit=`: busca no catálogo (ticker exato, prefixo, nome);
  - `GET /v1/market/quotes?symbols=` (até 20): uma entrada por ticker pedido, na ordem; fora do
    catálogo ou sem cotação vem com os campos `null`; traz `marketOpen`;
  - `GET /v1/market/assets/:symbol/history?range=1mo|3mo|6mo|1y|5y`: fechamento diário; se o
    plano não cobre a janela, serve a maior possível com `limitedByPlan: true`;
  - `GET /v1/market/assets/:symbol`: cotação (com mínima e máxima de 52 semanas), desempenho
    em 1, 3, 6 e 12 meses (retorno pelo fechamento ajustado, CDI acumulado no mesmo período,
    volatilidade anualizada e Sharpe), último balanço anual, proventos com data com nos
    últimos 12 meses (soma por ação e dividend yield), eventos societários, e
    `dataPlanLimits` dizendo o que veio `null` por causa do plano.
- **Cache** em Redis (`market:*`): cotação e histórico com TTL pelo pregão (intervalo de
  atualização do plano com o pregão aberto, mais um ciclo depois do fechamento, depois até a
  próxima abertura, no máximo 24 h); proventos 12 h, balanço 24 h, CDI 6 h. Cada valor tem uma
  cópia de segurança de 7 dias, servida quando a fonte falha.
- **Worker** (`MarketWorkerModule`, fila `market`):
  - `sync-asset-catalog` todo dia às 7h de SP, e na subida se o catálogo estiver vazio;
  - `refresh-quotes` no intervalo do plano: atualiza os tickers que outros módulos registram em
    `QuotedSymbolsRegistry` e avisa os ouvintes (os alertas da fase 5 entram aí). Ações só
    durante o pregão; cripto sempre;
  - agenda desligável por `SCHEDULER_ENABLED` (os testes desligam).
- **Helpers puros** em `shared/`: calendário da B3 (feriados, horário de verão dos EUA,
  janela do pregão), decimal (`decimal.js`, arredondamento bancário), métricas (retorno,
  volatilidade, Sharpe, acumulação de taxas diárias), desempenho por janela, aritmética de dia.
- Erro novo: `UPSTREAM_UNAVAILABLE` (503), só no histórico quando a fonte falha sem cópia.
- Variáveis novas: `BRAPI_BASE_URL`, `BRAPI_PLAN`, `BCB_SGS_BASE_URL`, `SCHEDULER_ENABLED`.
- Fixtures em `test/fixtures` (respostas reais da Brapi com os tickers de teste liberados sem
  token, aparadas, e respostas montadas a partir do OpenAPI quando a rota exige token).
- Testes: 213 unitários e 42 e2e passando no fim da fase.

## Recursos da Brapi por plano (para decidir se vale assinar)

Conferido em 2026-10-20 na página de preços (https://brapi.dev/pricing), na documentação
(https://brapi.dev/docs) e no OpenAPI (https://brapi.dev/swagger/latest.json).

|                        | Free    | Startup (R$ 99,99/mês no anual) | Pro (R$ 116,66/mês no anual) |
| ---------------------- | ------- | ------------------------------- | ---------------------------- |
| Requisições/mês        | 15 mil  | 150 mil                         | 500 mil                      |
| Chamadas simultâneas   | 1       | 4                               | 16                           |
| Tickers por chamada    | 1       | 10                              | 20                           |
| Atualização da cotação | 30 min  | 15 min                          | 5 min                        |
| Histórico diário       | 3 meses | 1 ano                           | 10+ anos                     |

O que o Guará usa e só funciona pago:

- **Proventos de ações** (`/v2/stocks/dividends`): Startup. Sem eles, a página do ativo não
  mostra dividendos, dividend yield nem desdobramentos/grupamentos.
- **Balanço anual** (`/v2/stocks/balance-sheet`): Startup.
- **Histórico de 6 e 12 meses**: Startup (1 ano). No free, só os períodos de 1 e 3 meses saem
  na página do ativo e o gráfico para em 3 meses. 5 anos: Pro.
- **Criptomoedas** (cotação, histórico e lista): Startup.
- **Proventos de FII** (`/v2/fii/dividends`): Pro. Ainda não implementado; FII sai com
  `dividends: null`.

Pago e não usado por enquanto: indicadores macro do BCB pela Brapi, inflação, Selic e câmbio
(Startup); balanço trimestral, fluxo de caixa, intraday, fundos, Tesouro, opções e futuros
(Pro). O CDI vem direto do SGS do Banco Central, que é gratuito.

Com o free, a cota (15 mil chamadas, 1 ticker por chamada) aguenta o uso de desenvolvimento,
mas não a carteira de muitos usuários com atualização a cada 30 min.

## Decisões tomadas sem perguntar

- **CDI pelo SGS do BCB** (série 12, CDI diário em % ao dia), não pela Brapi: é a fonte
  oficial, é gratuita e a rota macro da Brapi é paga.
- **Plano da Brapi por variável** (`BRAPI_PLAN=free|startup|pro`, padrão `free`): trocar de
  plano é mudar a variável; o que o plano não cobre vira `null` com o motivo em
  `dataPlanLimits`, sem gastar chamada.
- **Ticker fora do catálogo não chega à Brapi**: cotação vem `null` e página/histórico dão 404.
  Protege a cota contra texto arbitrário. O catálogo é sincronizado na subida do worker se
  estiver vazio.
- **Quem some da lista da Brapi fica inativo, não é apagado** (posições e alertas futuros podem
  apontar para ele). Se a lista vier com menos da metade dos ativos atuais, nada é desativado
  (parece resposta incompleta).
- **Página do ativo nunca falha por um bloco**: se a fonte de um bloco cair, ele vem `null` e o
  resto sai. Só o histórico responde 503, porque sem pontos não há gráfico.
- **Mínima e máxima do ano = de 52 semanas**, como a Brapi entrega na cotação.
- **Proventos dos últimos 12 meses pela data com** (sem ela, ex-data ou pagamento); anunciado
  com data com no futuro ainda não entra. Valor por ação é string decimal em reais com as casas
  da fonte (ex.: `"0.47156696"`), não centavos: é exceção documentada à regra de dinheiro,
  porque arredondar para centavos distorce a soma e o yield.
- **Desempenho**: base é o último pregão até o início da janela (ou o primeiro ponto, se até 7
  dias depois); sem isso, o período vem `null`. Sharpe = (retorno anualizado − CDI anualizado)
  ÷ volatilidade anualizada, ano de 252 pregões. Para cripto, volatilidade e Sharpe vêm `null`
  (a convenção de 252 pregões não vale para quem negocia todo dia).
- **Calendário da B3 próprio** em `shared/dates` (pregão 10h–17h com horário de verão nos EUA,
  10h–18h fora dele, conforme o Ofício Circular 005/2026-PRE; feriados nacionais, Carnaval,
  Sexta-feira Santa, Corpus Christi, 24 e 31/12). Serve para TTL e agenda; pregões especiais
  (ex.: Quarta-feira de Cinzas à tarde) não estão modelados.
- O limite de chamadas simultâneas é por processo (HTTP e worker contam separados). Com várias
  instâncias da API no plano free, pode haver 429; aí a cotação cai na cópia de segurança.

## Provisório para revisar

- Horário do job do catálogo (7h) e TTLs de proventos (12 h), balanço (24 h) e CDI (6 h).
- Períodos da página do ativo (1, 3, 6 e 12 meses) e o limite de 20 eventos societários.

## Depende da Malvo (fora desta fase)

- Nada. O mercado é todo Brapi + BCB.
