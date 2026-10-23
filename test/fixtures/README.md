# Fixtures

Respostas dos serviços externos usadas pelos testes (nenhum teste chama serviço real).

- `brapi/quote-*.json`, `historical-petr4.json`, `dividends-petr4.json`, `balance-sheet-petr4.json`,
  `tickers-search-petr.json`: respostas reais da Brapi v2 com os tickers de teste liberados sem
  token (2026-10-20), aparadas para manter só alguns itens e campos.
- `brapi/tickers-page-*.json`, `crypto-*.json`: montadas a partir do OpenAPI da Brapi
  (`https://brapi.dev/swagger/latest.json`), porque sem token essas rotas não respondem ou não
  paginam.
- `bcb/sgs-12-cdi.json`: formato da API do SGS do Banco Central (série 12, CDI diário).
- `bcb/sgs-4389-cdi-annualized.json`, `sgs-432-selic-target.json`, `sgs-13522-ipca-12-months.json`:
  respostas reais do SGS (públicas, sem chave) de 2026-10-22: CDI anualizado, meta da Selic e
  IPCA de 12 meses.
- `expo/*.json`: formatos de ticket, recibo e erro de requisição da documentação do Expo Push
  (`https://docs.expo.dev/push-notifications/sending-notifications/`).
- `resend/*.json`: resposta de envio e erro de limite da documentação do Resend
  (`https://resend.com/docs/api-reference/emails/send-email` e `/errors`).
- `anthropic/message-stream.json`: eventos de streaming da Messages API (um texto e um tool use)
  no formato da documentação (`https://platform.claude.com/docs/en/build-with-claude/streaming`).
  O client falso (`src/integrations/anthropic/testing.ts`) gera eventos nesse formato e o teste
  dele confere; o mesmo arquivo alimenta o SDK real por um `fetch` falso.
- `fipe/*.json`: montadas a partir do OpenAPI da Parallelum v2
  (`https://deividfortuna.github.io/fipe/v2/`): marcas, modelos e anos (`{ code, name }`) e o
  detalhe do veículo (`price` em texto "R$ 92.345,00", `referenceMonth` como "outubro de 2026").
