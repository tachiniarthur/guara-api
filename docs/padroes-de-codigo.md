# Padrões de código (guara-api)

Curtos e com exemplos do próprio projeto. Na dúvida, copie o exemplo citado. O site tem o dele em
`guara-web/docs/padroes-de-codigo.md`; a arquitetura está em [`architecture.md`](architecture.md).

## Camadas

```
controller   rota, DTO, uma chamada ao service, resposta
service      regra e coordenação; a única coisa que outros módulos importam
repository   SQL com Drizzle, sempre com user_id; nenhuma regra
mapper       função pura que monta a resposta da tela
```

- **Controller** só trata HTTP. Exemplo: `modules/goals/goals.controller.ts`.
- **Service** decide. Várias escritas ficam em uma transação do `withUser`. Exemplo:
  `modules/goals/goals.service.ts` (`create`).
- **Repository** recebe a transação e não abre outra. Não existe repository genérico. Outro módulo
  nunca o importa.
- **Mapper** é puro e testado sem banco. Exemplo: `modules/screens/goals/goals-screen.mapper.ts`.
- **Regra de cálculo** que serve a mais de um módulo fica em `shared/`, em TS puro.
- `@Global()` só em infraestrutura. Sem `forwardRef`: dois módulos que se chamam pedem um terceiro
  (ex.: `modules/spending/spending-detection.module.ts`).

## Contrato

- **Uma tela, uma rota:** `modules/screens/<tela>`, schema em `shared/schemas/screens`.
- **Valor bruto e texto pronto**, com a formatação de `shared/format`:

  ```ts
  saved: wholeMoneyValue(savedCents), // { cents: 124990, formatted: "R$ 1.250" }
  ```

- A resposta diz o significado (`status: "overdue"`), nunca cor, classe ou posição na tela.
- Dinheiro em centavos inteiros; data em ISO 8601; ausente é `null`, nunca `0` nem `""`.
- Só sai o que o schema declara (`@ZodResponse`). Linha do banco nunca é devolvida direto.
- **As rotas antigas são do app mobile:** acrescente campo, nunca tire nem renomeie.

## Nomes e TypeScript

- Código, rotas e tabelas em inglês; mensagens para a pessoa em português.
- Nome completo; função começa com verbo; booleano com `is`, `has`, `can` ou `should`.
- Sem `any`, `@ts-ignore` nem `as` para calar erro. Função exportada declara o retorno.
- Mais de três parâmetros viram um objeto. Número com significado vira constante com nome
  (`MAX_MANUAL_SUBSCRIPTIONS`).
- Passou de umas 50 linhas ou de 15 caminhos, divida. Comentário explica o porquê.

## Erros

- Lance `AppException` com um `ErrorCode`; o filtro central monta a resposta. Erro de um campo:
  `AppException.invalidField("targetDate", "...")`.
- Falha de serviço externo chega como `UpstreamError`, e o service escolhe entre `null`, cópia em
  cache ou 503. Nunca engula um erro sem registrar.

## Segurança

- **Quem é a pessoa sai do token** (`@CurrentUser()`), nunca do corpo, da consulta ou do caminho.
- **Dado de pessoa** só por `Database.withUser`, com `where user_id` no SQL também. No worker,
  `ServiceDatabase` e o filtro à mão. Id de outra pessoa responde 404.
- **Rota aberta ou sem plano** precisa de `@Public()` ou `@WithoutPlan()` e de entrar nas listas de
  `test/access-control.e2e-spec.ts`. O teste falha se você esquecer.
- **Entrada:** `z.strictObject`, com tamanho, faixa e formato. Data tem limite nos dois lados: um laço
  mês a mês com uma data do ano 100 já parou a API.
- **Nada sem teto.** Lista tem página ou limite. Criação conta na mesma transação, depois de travar:

  ```ts
  await this.repository.lockUserSubscriptions(tx, userId); // lockUserResource por dentro
  if ((await this.repository.countManual(tx, userId)) >= MAX_MANUAL_SUBSCRIPTIONS)
    throw AppException.conflict("...");
  ```

- **Rota cara** leva `@DailyUserLimit("report-export", 20)`.
- **Log** nunca leva descrição, texto do chat, busca, token, CPF ou parâmetro de SQL.
- **Texto da pessoa em HTML, CSV ou prompt** é dado: escape no HTML, neutralize fórmula no CSV e diga
  ao assistente que aquilo não é instrução.
- **Tabela nova:** RLS, policies, trigger e grants, como em `CLAUDE.md`.
  `test/schema-health.e2e-spec.ts` confere.
- **Segredo** só em variável de ambiente, validada em `config/env.schema.ts`. Banco fora da máquina
  exige TLS.
- **Script que apaga ou cria dados** passa por `scripts/seed-common.ts`, que recusa endereço remoto sem
  confirmação.

## Testes

- Regra pura e mapper: `*.spec.ts` ao lado do código. Rota, posse e banco: `test/*.e2e-spec.ts`.
- Rota que recebe um id tem um caso com duas contas: a segunda não vê nem muda o dado da primeira.
- Nenhum teste chama serviço externo (`HTTP_FETCH` recusa). O chat usa o `FakeAnthropicClient`.
- Antes do commit: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`; mexeu em banco ou rota,
  `pnpm test:e2e`.
