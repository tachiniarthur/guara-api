# Decisões da refatoração (guara-api)

Dúvidas resolvidas pela opção mais simples e segura, sem parar o trabalho.

## Base

- **Ponto de partida:** a `main` (`f9d2735`). As outras 20 branches do repositório já estão contidas
  nela. Trabalho na branch local `refactor/full-review-and-security-audit`, sem push.
- **Versões** (vale a documentação delas): Node 24, pnpm 12.10, NestJS 11.2, TypeScript 6.0, Drizzle
  ORM 0.45 com postgres-js, zod 4.6 com nestjs-zod 5.5, BullMQ 6.9, Jest.
- **Linha de base:** lint, tipos, build e formatação passando; 645 testes unitários; 223 de 224 de
  ponta a ponta (a falha, nos dados fictícios, já existia).
- **Skills que não existem neste ambiente** (`nestjs-best-practices`, `react-best-practices`,
  `composition-patterns`, `next-dev-loop` e as de segurança): os padrões foram seguidos à mão, pela
  documentação oficial. `simplify` e `code-review` rodaram.

## Contrato

- **Rotas por tela, sem mexer nas antigas.** Cada tela do site lê uma rota em `/v1/screens/...`
  (`src/modules/screens`), com valor bruto e texto pronto. As 119 rotas que já existiam continuam
  iguais, porque o app mobile usa.
- **Formatação num lugar só:** moeda, porcentagem, data e fuso em `src/shared/format`.
- **Tipos do site gerados do OpenAPI.** O site nunca importa código da API.
- **Nada de cor, classe ou layout na resposta.** A API manda o significado (`status`, `kind`) e o
  site escolhe a aparência.
- **Os envelopes da integração de Open Finance foram mantidos** como o fornecedor manda.

## Estrutura

- `AiModule` deixou de ser global; só infraestrutura é (`@Global` em config, banco, cache, fila,
  integrações, login, planos e limite de pedidos).
- Os detectores de gasto ficam no `SpendingDetectionService`, usado pela fila, pelos dados fictícios e
  pelos testes. `NotifierModule` separa quem avisa de quem lê a caixa de avisos.
- `src/modules/transactions/dev-seed` continua onde está: só testes e scripts usam.
- O cache de 60 s do painel saiu: a leitura leva cerca de 50 ms e o cache mostrava dado velho logo
  depois de uma mudança. O `docs/guia-socio.md` ainda cita esse cache como provisório; o arquivo é o
  plano do sócio e não foi alterado.
- `docs/progress/etapas` não foi alterado: só o responsável de cada etapa edita.

## Regras de negócio

- **Lançamento por id abre qualquer lançamento da própria pessoa.** O histórico do plano limita
  listas e buscas; um aviso antigo precisa abrir o lançamento.
- **Meses fora do plano encurtam comparações e médias**, e o texto diz com quantos meses foi feita.
- **Posição do Open Finance não é editada à mão** (409): o valor seria sobrescrito na sincronização.
- **Variação do mês** não conta aporte, resgate nem posição cadastrada depois da última foto.
- **Saldo passado do Relatório** é reconstruído só com contas; compra no cartão não muda saldo.
- **Meta criada da simulação de aposentadoria** usa o valor corrigido pela inflação.
- **Assinatura cadastrada à mão** só casa com cobrança que tem o nome como palavra inteira e valor
  até duas vezes diferente.
- **Tetos técnicos** (não são do plano; respondem 409): 500 posições, 100 bens, 100 alertas ativos,
  100 simulações, 200 gastos futuros, 200 assinaturas manuais. Aparelhos: ficam os 20 mais recentes.
- **A tela do alerta de preço mostra 30 dias de cotação também no Básico**: é o contexto do próprio
  alerta, não a página do ativo.
- **O simulador da tela não gasta a cota do mês**: recalcula a cada ajuste. A cota vale na rota
  antiga e no assistente.

## Segurança

- **Limite por usuário virou guard global**, entre o de login e o de plano, para contar também o que
  o plano recusa. `@DailyUserLimit(nome, máximo)` dá um teto diário a uma rota cara.
- **Login:** 6 erros em 5 minutos por conta e IP, 30 por conta em qualquer IP e 20 pedidos por
  minuto por IP. Assim ninguém trava a conta de outra pessoa com 6 tentativas.
- **Idempotência** guardada por usuário e endereço real, só com login, até 1.000 chaves por dia.
- **TLS obrigatório** para banco fora da máquina local (`isLocalUrl`, em `src/config/local-hosts.ts`).
- **Troca de plano sem cobrança é recusada** quando `REQUIRE_EXTERNAL_KEYS=true` (produção).
- **Testes de ponta a ponta e dados fictícios** só rodam em endereço local; em remoto os scripts
  exigem confirmações explícitas.
- **Três migrações foram propostas e não criadas** (API-138, API-140 e API-214): o pedido proíbe
  rodar migração em banco real. O SQL está em [pendencias.md](pendencias.md).
- **Ações do CI fixadas por SHA**, com a versão no comentário.

## Simplificações avaliadas e não feitas

Do passe final de simplificação, dois itens foram pulados porque a mudança seria maior que o ganho.
Nada foi trocado de versão major.
