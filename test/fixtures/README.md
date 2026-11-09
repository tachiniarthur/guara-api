# Fixtures

Respostas dos serviços externos usadas pelos testes (nenhum teste chama serviço real).

- `brapi/quote-*.json`, `historical-petr4.json`, `dividends-petr4.json`, `balance-sheet-petr4.json`,
  `tickers-search-petr.json`: respostas reais da Brapi v2 com os tickers de teste liberados sem
  token (2026-10-20), aparadas para manter só alguns itens e campos.
- `brapi/tickers-page-*.json`, `crypto-*.json`: montadas a partir do OpenAPI da Brapi
  (`https://brapi.dev/swagger/latest.json`), porque sem token essas rotas não respondem ou não
  paginam.
- `brapi/macro-cdi.json`, `macro-selic.json`, `macro-ipca12m.json`: formato de `/v2/macro` da
  Brapi (OpenAPI e documentação, 2026-11-05), com os valores reais que o SGS do Banco Central
  publicou em 2026-10-22 (CDI diário, meta da Selic e IPCA de 12 meses), a fonte anterior.
- `brapi/currency-usd-brl.json`, `currency-historical-usd-brl.json`: formato de `/v2/currency` e
  `/v2/currency/historical` da documentação da Brapi (`https://brapi.dev/docs/moedas.md` e
  `/docs/moedas/historico.md`, 2026-11-09); os valores são ilustrativos (sem token essas rotas
  não respondem). O histórico pula o fim de semana e o feriado de 02/11.
- `expo/*.json`: formatos de ticket, recibo e erro de requisição da documentação do Expo Push
  (`https://docs.expo.dev/push-notifications/sending-notifications/`).
- `resend/*.json`: resposta de envio e erro de limite da documentação do Resend
  (`https://resend.com/docs/api-reference/emails/send-email` e `/errors`).
- `anthropic/message-stream.json`: eventos de streaming da Messages API (um texto e um tool use)
  no formato da documentação (`https://platform.claude.com/docs/en/build-with-claude/streaming`).
  O client falso (`src/integrations/anthropic/testing.ts`) gera eventos nesse formato e o teste
  dele confere; o mesmo arquivo alimenta o SDK real por um `fetch` falso.
- `twelve-data/quote-aapl.json`, `symbol-search-aapl.json`, `symbol-search-spy.json`: respostas
  reais da Twelve Data com a chave pública `demo` (2026-11-09), as buscas aparadas para alguns
  itens. `quote-spy.json`, `quote-nulls.json`, `error-429.json` e `error-404-symbol.json` foram
  montadas no mesmo formato (a chave `demo` só cota AAPL), com o corpo de erro da documentação
  (`https://twelvedata.com/docs/introduction/errors`).
