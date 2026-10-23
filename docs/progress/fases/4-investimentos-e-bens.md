# Fase 4: investimentos e bens (concluída)

Branch `feat/api-investments`, merge na `main`.

## Entregue

- **Contas puras** em `shared/portfolio` (com testes):
  - `valuation.ts`: custo, valor, ganho e % da carteira por posição; totais por classe e país;
  - `allocation.ts`: alocação atual × alvo com texto neutro e os avisos da prévia;
  - `evolution.ts`: evolução por cotas (time-weighted) × CDI acumulado;
  - `movements.ts`: efeito de aporte e resgate na posição;
  - `instruments.ts`: instrumentos e os padrões de classe, risco e país de cada um.
- **Tabelas** (migração `0005_investments_and_belongings`):
  - `investment_positions`: classe, instrumento, nome, ticker (opcional), risco, quantidade
    (`numeric(28,8)`), preço médio, valor e data informados, país, `source` (`manual` |
    `malvo`) e `external_id` (único por usuário e origem; obrigatório só para `malvo`);
  - `investment_movements`: aporte e resgate (evento, só inserção: `authenticated` tem
    SELECT e INSERT);
  - `portfolio_snapshots`: foto diária do patrimônio (só o worker grava; `authenticated` só
    lê; o e2e tem controle negativo do DELETE);
  - `belongings`: imóveis e veículos, com valor, data, saldo devedor e colunas FIPE prontas
    (`fipe_vehicle_type`, `fipe_code`, `fipe_year_code`, `fipe_reference`), ainda sem uso.
- **Rotas de posições** (`/v1/investments/positions`):
  - CRUD completo;
  - `POST /preview`: alocação antes e depois, `misaligned` e avisos, sem gravar nada;
  - `POST /:id/movements`: aporte ou resgate (valor, quantidade, data). Atualiza quantidade e
    preço médio e grava o evento na mesma transação, com a posição travada (`FOR UPDATE`);
  - o PATCH é só correção e não gera evento.
- **Rotas de leitura** (`/v1/investments/...`):
  - `summary`: investido, custo, ganho, rentabilidade, posições sem valor, aportes e resgates
    do ano (soma dos eventos), `dividendsYearCents: null`, bens e patrimônio total;
  - `evolution?period=6m|12m|all`: fotos diárias mais o dia de hoje ao vivo, com rentabilidade
    por cotas e CDI acumulado nas mesmas datas;
  - `positions?groupBy=none|class&sortBy=value|portfolio_pct|return_pct&order=asc|desc`;
  - `allocation`: atual × alvo do perfil, com diferença em p.p. e texto neutro;
  - `exposure`: Brasil, exterior e sem país.
- **Bens** (`/v1/belongings`):
  - CRUD com valor e saldo devedor informados (imóvel e veículo);
  - lista com os totais;
  - entram no patrimônio total do resumo, nunca na alocação.
- **Worker:**
  - fila `portfolio`, job `snapshot-portfolio` todo dia às 21h de SP. Usuários em páginas de
    200; a falha de um não para os outros; rodar de novo no mesmo dia não sobrescreve
    (`on conflict do nothing`);
  - os tickers das posições entram no `refresh-quotes` (fonte `investments` no
    `QuotedSymbolsRegistry`).
- `MarketService.cdiDailySince(from)` serve o CDI para períodos além da janela de 400 dias.
- Testes: 268 unitários e 57 e2e passando no fim da fase.

## FIPE: pesquisa e escolha

Opções públicas pesquisadas em 2026-10-20 (não existe API oficial):

- **Parallelum v2** (`fipe.parallelum.com.br/api/v2`, código aberto `deividfortuna/fipe`):
  - OpenAPI com marcas, modelos, anos, preço por código FIPE + ano, histórico e meses de
    referência;
  - 500 req/dia sem token, 1.000/dia com token gratuito (`X-Subscription-Token`), plano pago
    ilimitado;
  - um mantenedor só, sem SLA.
- **BrasilAPI** (`/api/fipe/...`):
  - gratuita, sem token e sem limite publicado; preço por código FIPE;
  - projeto comunitário em beta que consulta o site da FIPE na hora e pede para não fazer
    varredura automatizada.
- **Site da FIPE** (endpoints internos do `veiculos.fipe.org.br`): sem documentação e bloqueia
  IP; descartado.

Recomendei a Parallelum v2 com token gratuito e cache de 30 dias. **O dono escolheu "só valor
manual por ora"**: o veículo entra com valor informado e as colunas FIPE ficam prontas. Para
integrar depois, implemente o `FipeClient` (stub em `src/integrations/fipe`), preencha
`value_source = 'fipe'` e os campos FIPE, e use cache longo no `MarketCache`.

## Decisões tomadas sem perguntar

- **Quantidade em todas as posições.** Para CDB e previdência, o front manda `"1"` e o preço
  médio é o valor aplicado.
- **Aporte e resgate sem quantidade** (só para ativo sem cotação):
  - a quantidade fica;
  - o aporte soma ao custo;
  - o resgate tira do custo a mesma fração que tirou do valor atual;
  - o valor informado anda junto (± o valor) e a data dele vira a da movimentação (nunca
    volta para trás).
- **Ativo com ticker exige quantidade na movimentação.** Resgate acima do que tem vira
  `VALIDATION_ERROR`, e a posição zerada continua existindo.
- **Com ticker, o instrumento tem que bater com o tipo no catálogo** (PETR4 não pode ser FII).
  Índice não vira posição, fundo listado pode ter ticker e o nome padrão é o do catálogo.
- **Valor atual:**
  - ativo com ticker usa a cotação; sem cotação, cai no valor informado (se houver);
  - sem nenhum dos dois, fica `null` e é contado em `unvaluedPositions`, nunca o custo;
  - a rentabilidade usa só o custo das posições com valor.
- **Prévia:** avisa quando a posição nova aumenta a distância de uma classe ao alvo e ela
  termina a mais de 5 p.p. dele. "Dentro do alvo" é até 2 p.p.
- **"Ordenar por %"** virou duas opções: % da carteira (igual a ordenar por valor) e % de
  rentabilidade. Sem valor, a posição vai para o fim; o grupo por classe ordena pelo valor do
  grupo.
- **Evolução:**
  - usa só o investido (bens fora), para comparar com o CDI;
  - o dia de hoje vem da avaliação ao vivo;
  - "tudo" começa na primeira foto.
  - Limitação conhecida: movimentação de posição sem valor distorce o retorno daquele dia.
- **Foto diária:** só para usuário com pelo menos uma posição, às 21h. `authenticated` não
  grava.
- **Valor informado "antigo"** (`manualValueStale`) depois de 30 dias, para o front sugerir
  atualizar.
- **Datas:** a data de movimentação ou de valor não pode ser futura. Sem data, vale hoje (SP).

## Provisório para revisar

- Padrões de classe, risco e país por instrumento (`shared/portfolio/instruments.ts`). Exemplos:
  ETF e BDR sem país; cripto como "alternativos"; previdência como renda fixa de risco médio.
- Textos da alocação e da prévia (`shared/portfolio/allocation.ts`) e as tolerâncias de 2 e
  5 p.p.
- Rótulos dos instrumentos e dos grupos de país.
- Prazo de 30 dias para o valor informado ser considerado antigo.
- Horário do `snapshot-portfolio` (21h).

## Depende da Malvo (fora desta fase)

- Posições vindas do Open Finance (`source = 'malvo'` e `external_id` já existem) e a regra de
  duplicidade com as manuais.
- Proventos do ano (`dividendsYearCents` fica `null`; dá para calcular por Brapi paga só com o
  histórico de posições).

## Correções de segurança depois da fase 4 (`fix/investments-hardening`)

A revisão automática dos commits da fase 4 falhou com HTTP 429 e foi refeita à mão sobre
`bbcfdfa..a546bfe`. Grants, RLS e filtros por `userId` estavam corretos. Dois achados, ambos de
severidade baixa, corrigidos com o aval do dono:

1. **Movimento apontando para posição de outra conta.** A policy de INSERT de
   `investment_movements` só checava `user_id`. Pelo PostgREST (o schema `public` fica
   exposto), um usuário com o próprio JWT gravava um movimento ligado à posição de outro: a
   checagem de FK não passa pelo RLS. Confirmado numa transação com rollback. Correção:
   `ownedParentPolicies()` em `_shared.ts`, policies RESTRITIVAS de INSERT e UPDATE exigindo
   que o pai seja do usuário (migração `0006`). O e2e tem controle negativo (a posição da
   vítima é recusada com `42501`; a própria passa). A regra foi para o `CLAUDE.md`.
2. **Estouro do `bigint`.** Quantidade × preço médio podia passar do limite e dar 500 (e
   derrubar a foto diária daquele usuário). Correção: teto de R$ 100 bilhões por posição
   (`MAX_AMOUNT_CENTS`) para custo, preço médio, valor informado e valores dos bens, e
   quantidade com até 12 dígitos inteiros. Passar do teto é `VALIDATION_ERROR`.
