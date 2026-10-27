# E14: Relatórios e exportação

- **Responsável:** Gabriel
- **Status:** em revisão (PR aberto)
- **Tamanho:** G
- **Branch:** `feat/api-reports` (contrato C3 em `feat/api-reports-contract`)
- **Depende de:** C1; E05; investimentos (já existe)
- **Especificação:** [`docs/guia-socio.md`, E14](../../guia-socio.md#e14)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

## Entregue

- **Contrato C3** (primeiro PR): módulo `reports` com o `ReportsService.purgeUser(userId)`
  exportado. Agora de verdade: apaga a pasta do usuário no bucket.
- Migração `0020_report_exports`: `report_exports` (tipo, formato, `params` em `jsonb`, status
  `queued` | `processing` | `ready` | `failed` | `expired`, caminho, nome, tamanho, erro,
  `ready_at`, `expires_at`), com `check` de tipo × formato e de "pronto tem arquivo";
  `ownerPolicies()`, trigger e `SELECT, INSERT, DELETE` para `guara_api`. A mesma migração
  acrescenta o tipo `report_ready` no `notifications_type_check`.
- Tipos: extrato de lançamentos (CSV), gastos do mês (CSV e PDF), carteira (CSV e PDF) e a cópia
  completa dos dados (JSON, portabilidade da LGPD).
- Rotas: `POST /v1/reports/exports` (202), `GET /v1/reports/exports`, `GET .../:id`,
  `GET .../:id/download` (só o dono; ainda gerando ou vencido: 409) e `DELETE .../:id`.
- Fila nova `reports`: `generate-report` (gera, grava no Storage, marca pronto e avisa com
  `report_ready` na mesma transação) e `purge-expired-reports` (todo dia às 4h, apaga os
  arquivos vencidos e marca `expired`).
- `StorageClient` em `src/integrations/storage` (API REST do Supabase Storage com a service
  role) e o `InMemoryStorageClient` dos testes. Bucket privado `report-exports` no
  `supabase/config.toml` local.
- Geradores puros em `shared/reports`: CSV em UTF-8 com BOM, `;`, CRLF, valores "1234,56" e
  proteção contra fórmula; PDF com `pdfkit`.
- Testes: unitários do CSV (acento, separador, aspas, fórmula, centavos), dos relatórios e do
  PDF, do client do Storage e do C3; e2e do fluxo completo com o seed do C1 e o Storage falso
  (extrato com o número certo de linhas e o aviso, PDF, carteira, JSON sem a outra conta nem o
  token do aparelho, validações, limite de 2, outra conta recusada, expiração e limpeza, apagar
  durante a geração, falha e nova tentativa, C3, login).

## Decisões tomadas sem perguntar

- **O worker usa os services da API** (`InsightsService`, `InvestmentsService`...), lendo como
  o usuário pelo `Database.withUser` (com RLS): o `ReportsWorkerModule` abre o `DatabaseModule`
  e o `AiModule` no worker. Evita reescrever os cálculos de gastos e da carteira para a conexão
  de serviço. O status do pedido muda pela conexão de serviço.
- **A cópia completa lê toda tabela com `user_id`** do schema do Drizzle pela conexão de
  serviço (`where user_id = $1` em cada uma; tabela nova entra sozinha), sem a coluna do dono e
  sem o token do Expo dos aparelhos.
- O body do pedido é um objeto só (`type`, `format`, `from`, `to`, `month`) validado por tipo,
  em vez de uma união: o `createZodDto` não aceita união.
- Limite: no máximo 2 pedidos `queued`/`processing` criados na última hora (um pedido preso
  por queda do worker não trava o usuário para sempre); `failed` não conta. Estourar é 409.
- Extrato até 366 dias e até hoje; gastos do mês até o mês atual.
- Ao gerar: até 3 tentativas; só a última marca `failed` (com "Tente pedir de novo"). Pedido
  apagado durante a geração não deixa arquivo no bucket.
- Pronto e vencido aparece como `expired` na hora, mesmo antes do job de limpeza passar.
- O aviso `report_ready` é só push e inbox (categoria `general`, sem e-mail): o arquivo só se
  baixa pelo app.
- Valores no CSV sem separador de milhar ("1234,56"), para o Excel ler como número; datas
  dd/mm/aaaa.

## Provisório para revisar

- Os tipos de relatório, as colunas, o layout do PDF, a biblioteca (`pdfkit`), os 7 dias, o
  limite de 2 e o horário da limpeza.

## Depende de outra etapa ou da Malvo

- Produção: criar o bucket privado `report-exports` no Supabase.
- A exclusão de conta (E17) chama o `purgeUser`.
- e2e verde no Supabase local (`pnpm test:e2e`: 24 suítes, 155 testes).
