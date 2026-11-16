# E12: Tools do Tamanduá e do Quero-quero

- **Responsável:** Gabriel
- **Status:** em revisão (PR aberto)
- **Tamanho:** M
- **Branch:** `feat/api-ai-spending`
- **Depende de:** E06; E08; E09; tool de lançamentos da E04
- **Especificação:** [`docs/guia-socio.md`, E12](../../guia-socio.md#e12)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

> **Assistente único (16/11/2026):** a turma de assistentes saiu. O chat é só o **Lobo Guará**,
> com todas as tools; não há escolha de assistentes no plano (`plan_assistants`,
> `PUT /v1/me/plan/assistants`, `limits.specialists` e `assistants` do `GET /v1/me/plan`
> foram removidos), nem `@menção`, nem `call_assistant` (migração `0040_single_assistant`).
> O texto abaixo é o registro da época.

## Entregue

- Tools (uma por módulo, `<módulo>.ai-tools.ts`, entrada em zod, dinheiro e porcentagem já
  formatados):
  - `get_spending_summary` (insights, E06): gasto, receita e saldo do mês, por categoria com a
    média dos 3 meses e a variação, maiores estabelecimentos;
  - `search_transactions` (insights): lançamentos por período (padrão: 90 dias), categoria (com
    as subcategorias; `uncategorized`), trecho do texto e sentido, até 50;
  - `list_budgets` (budgets, E08): tetos do mês com gasto, restante, % usado, projeção e status;
  - `list_subscriptions` (subscriptions, E07): valor, período, por mês, cobranças, aumento de
    preço e status;
  - `list_unusual_transactions` (anomalies, E09): compras marcadas, motivos e status.
- Catálogo: Tamanduá com as quatro primeiras e Quero-quero com `list_unusual_transactions` e
  `search_transactions`; os dois saíram do `unavailable`.
- Prompts do Tamanduá e do Quero-quero reescritos; a Capivara deixou de dizer que os dois não
  estão disponíveis e descreve quando chamar cada um.
- `InsightsService.search` e o filtro `search` (trecho da descrição ou do estabelecimento, sem
  diferenciar caixa, `%` e `_` literais) no `TransactionsService.list` do C1.
- Testes (e2e no `chat.e2e-spec.ts`, só com o `FakeAnthropicClient`, em cima do seed do C1):
  encaminhamento da Capivara ao Tamanduá com as quatro tools, Quero-quero com as três compras do
  seed, entrada inválida e categoria inexistente virando `is_error`, usuário sem banco
  (`hasAccounts: false`, nada de zero) e uma descrição de lançamento com ordens chegando só no
  `tool_result`.

## Decisões tomadas sem perguntar

- **`search_transactions` entrou aqui**, no módulo `insights`, em vez de esperar a E04 (Tachini):
  as tools ficam nos módulos só do HTTP (o `TransactionsModule` também sobe no worker, que não
  tem o `ToolRegistry`). Se a E04 trouxer a dela, esta sai.
- Sentido na tool é `out`/`in` (não `debit`/`credit`), mais claro para o modelo.
- A tool de compras fora do padrão não manda os `details` crus (centavos sem formatar): só os
  motivos, que o prompt explica.
- O mecanismo de `unavailable` no catálogo continua (nenhum assistente usa hoje).

## Provisório para revisar

- Os textos dos prompts e as descrições das tools; a janela padrão de 90 dias e o máximo de 50
  lançamentos por busca.

## Depende de outra etapa ou da Malvo

- Nada além do C1, E06, E07, E08 e E09 (PRs empilhados). Nenhuma chamada real à Anthropic. e2e
  verde no Supabase local (`pnpm test:e2e`: 23 suítes, 145 testes).
