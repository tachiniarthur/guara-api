# Fixtures

Respostas dos serviços externos usadas pelos testes (nenhum teste chama serviço real).

- `brapi/quote-*.json`, `historical-petr4.json`, `dividends-petr4.json`, `balance-sheet-petr4.json`,
  `tickers-search-petr.json`: respostas reais da Brapi v2 com os tickers de teste liberados sem
  token (2026-10-20), aparadas para manter só alguns itens e campos.
- `brapi/tickers-page-*.json`, `crypto-*.json`: montadas a partir do OpenAPI da Brapi
  (`https://brapi.dev/swagger/latest.json`), porque sem token essas rotas não respondem ou não
  paginam.
- `bcb/sgs-12-cdi.json`: formato da API do SGS do Banco Central (série 12, CDI diário).
