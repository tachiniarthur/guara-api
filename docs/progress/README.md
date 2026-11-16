# Progresso do desenvolvimento

Ponto de retomada entre sessões. Quem retomar: leia o `CLAUDE.md`, o `README.md`, o
`docs/architecture.md` e o [`docs/guia-socio.md`](../guia-socio.md). Depois abra o arquivo da
sua etapa em [`etapas/`](etapas/).

## Como este registro funciona

- **Um arquivo por etapa** em `etapas/` (`E01-...md` a `E19-...md`). O status fica no topo do
  arquivo da etapa, não neste índice, para duas pessoas não editarem a mesma linha.
- **Só o responsável edita o arquivo da etapa.** Ele vai junto no PR da etapa: o que foi
  entregue, as decisões tomadas sem perguntar, o que ficou provisório e o que depende de outra
  etapa ou da Malvo.
- **Este índice muda pouco**: só quando uma etapa nova é criada, muda de responsável ou o estado
  geral muda (por exemplo, o banco remoto definido). Se os dois mexerem nele ao mesmo tempo, o
  conflito é de uma linha.
- **Fases concluídas** (o trabalho até a fase 7) ficam em `fases/`, como registro histórico; não
  se edita mais.
- **Deploy**: o que falta antes de subir para produção está em [`deploy.md`](deploy.md).

## Estado

- Fases 1 a 7 concluídas e na `main` (perfil, mercado, notificações, investimentos e bens,
  alertas, simulador e metas, chat e assistentes, com o teste real da Anthropic feito em
  2026-10-23).
- **Assistente único (16/11/2026)**: o chat passou a ser só o Lobo Guará, sem a turma de
  assistentes, sem escolha no plano e sem `@menção` (migração `0040_single_assistant`; veja
  "Chat (Lobo Guará)" no [`architecture.md`](../architecture.md)). Os registros das fases e da
  E12/E18 descrevem o desenho antigo.
- **Banco remoto ainda não definido**: veja [`deploy.md`](deploy.md). Ninguém cria tabela direto
  no Supabase; todo schema sai das migrações do drizzle-kit, pelo `guara-api`.
- Daqui em diante a API é feita por duas pessoas (Tachini e Gabriel), cada uma com o próprio
  Claude Code, pelas etapas abaixo.

## Fases concluídas

| Fase | Assunto                            | Registro                                                             |
| ---- | ---------------------------------- | -------------------------------------------------------------------- |
| —    | Plano aprovado e ajustes pedidos   | [`fases/plano-aprovado.md`](fases/plano-aprovado.md)                 |
| 1    | Perfil e conta                     | [`fases/1-perfil-e-conta.md`](fases/1-perfil-e-conta.md)             |
| 2    | Mercado (Brapi)                    | [`fases/2-mercado.md`](fases/2-mercado.md)                           |
| 3    | Notificações                       | [`fases/3-notificacoes.md`](fases/3-notificacoes.md)                 |
| 4    | Investimentos e bens               | [`fases/4-investimentos-e-bens.md`](fases/4-investimentos-e-bens.md) |
| 5    | Alertas de preço                   | [`fases/5-alertas-de-preco.md`](fases/5-alertas-de-preco.md)         |
| —    | Correção: banco só pela API        | [`fases/correcao-db-api-role.md`](fases/correcao-db-api-role.md)     |
| 6    | Simulador e metas (com os ajustes) | [`fases/6-simulador-e-metas.md`](fases/6-simulador-e-metas.md)       |
| 7    | Chat e assistentes                 | [`fases/7-chat-e-assistentes.md`](fases/7-chat-e-assistentes.md)     |

## Etapas da V1

Tamanho: P (até uns 2 dias), M (uns 3 a 5 dias), G (uma a duas semanas). Pesos para dividir:
P = 1, M = 2, G = 3; cada pessoa tem 20.

| Etapa | Assunto                                      | Tam. | Responsável | Arquivo                                         |
| ----- | -------------------------------------------- | ---- | ----------- | ----------------------------------------------- |
| E01   | Conexões de Open Finance (Malvo)             | G    | Tachini     | [E01](etapas/E01-conexoes-open-finance.md)      |
| E02   | Sincronização de contas e lançamentos        | G    | Tachini     | [E02](etapas/E02-sync-contas-lancamentos.md)    |
| E03   | Contas e cartões                             | P    | Tachini     | [E03](etapas/E03-contas-e-cartoes.md)           |
| E04   | Lançamentos (rotas e tool)                   | M    | Tachini     | [E04](etapas/E04-lancamentos.md)                |
| E05   | Categorias e regras de categorização         | M    | Gabriel     | [E05](etapas/E05-categorias.md)                 |
| E06   | Gráficos e análises de gastos                | M    | Gabriel     | [E06](etapas/E06-graficos-de-gastos.md)         |
| E07   | Assinaturas recorrentes                      | M    | Gabriel     | [E07](etapas/E07-assinaturas.md)                |
| E08   | Tetos de gasto (orçamentos) e avisos         | M    | Gabriel     | [E08](etapas/E08-tetos-de-gasto.md)             |
| E09   | Compras fora do padrão e avisos              | M    | Gabriel     | [E09](etapas/E09-compras-fora-do-padrao.md)     |
| E10   | Investimentos do Open Finance e duplicidade  | M    | Tachini     | [E10](etapas/E10-investimentos-open-finance.md) |
| E11   | Aviso de consentimento vencendo              | P    | Tachini     | [E11](etapas/E11-consentimento-vencendo.md)     |
| E12   | Tools do Tamanduá e do Quero-quero           | M    | Gabriel     | [E12](etapas/E12-tools-tamandua-quero-quero.md) |
| E13   | Painel (tela inicial)                        | M    | Gabriel     | [E13](etapas/E13-painel.md)                     |
| E14   | Relatórios e exportação                      | G    | Gabriel     | [E14](etapas/E14-relatorios-exportacao.md)      |
| E15   | Integração FIPE (removida em 05/11/2026)     | M    | Gabriel     | [E15](etapas/E15-fipe.md)                       |
| E16   | Simulador "cortar um gasto" com gastos reais | P    | Gabriel     | [E16](etapas/E16-simulador-com-gastos.md)       |
| E17   | Exclusão de conta (LGPD)                     | M    | Tachini     | [E17](etapas/E17-exclusao-de-conta.md)          |
| E18   | Planos e limites (billing)                   | G    | Tachini     | [E18](etapas/E18-planos-e-limites.md)           |
| E19   | Preparação do deploy                         | G    | Tachini     | [E19](etapas/E19-preparacao-deploy.md)          |

## Contratos entre as metades

Cada contrato é a primeira tarefa de quem fornece: um PR só com a interface do service
exportado, os tipos, a migração das tabelas (quando houver) e um stub que devolve vazio ou
`null`. Quem consome desenvolve contra o stub e testa com um fake. Detalhes em
`docs/guia-socio.md`, seção 8.

O C1 vem com um **seed de desenvolvimento** (só local, nunca em produção, documentado no
`README.md`): um usuário de teste com conta corrente e cartão de crédito e uns 6 meses de
lançamentos (salário, contas fixas, assinaturas com aumento de preço, gastos variáveis e
compras fora do padrão). É a primeira entrega do Tachini, antes do resto da E01. Com ele na
`main`, o Gabriel desenvolve e testa a E06, E07, E08, E09, E12, E14 e E16 em cima do seed, sem
esperar a Malvo; os e2e usam o helper de `test/utils` que grava o mesmo conjunto.

| Contrato | Fornece | Consome | O quê                                                                                                                                                                              |
| -------- | ------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1       | Tachini | Gabriel | `TransactionsService` e `AccountsService` (leitura), tabelas `bank_accounts` e `transactions`, job `transactions-synced`, `ConnectionsService.summary` e o seed de desenvolvimento |
| C2       | Gabriel | Tachini | tabela `categories` e `CategorizationService.categorize` (usado no sync)                                                                                                           |
| C3       | Gabriel | Tachini | `ReportsService.purgeUser` (apagar arquivos de exportação na exclusão de conta)                                                                                                    |

## Regras do trabalho

- **Uma branch por etapa** (a do arquivo da etapa), saindo da `main` atualizada. Commits
  pequenos em Conventional Commits com escopo (`feat(api): ...`), em inglês.
- **PR para a `main`** com o CI verde e a aprovação do outro. Ninguém dá push direto na `main`.
  A proteção da `main` é ligada logo depois do merge do guia; a ordem está no
  `docs/guia-socio.md`, seção 3.
  Antes de abrir o PR: `pnpm lint && pnpm typecheck && pnpm test && pnpm build` e
  `pnpm test:e2e` (o CI ainda não roda o e2e; entra na E19).
- **Uma migração por PR.** Se os dois criaram migração ao mesmo tempo, quem fizer o merge
  depois faz rebase, apaga a própria migração (o `.sql`, o snapshot e a entrada do
  `_journal.json`), roda `pnpm db:generate` de novo, refaz o bloco manual (trigger e grants) e
  roda o e2e.
- **Contratos entram primeiro** (tabela acima).
- Testes nunca chamam serviço externo real (fakes ou fixtures salvas a partir da documentação).
  Chamada real à Anthropic só com autorização do Tachini, mostrando antes as chamadas e o
  custo.
- Parar para perguntar só diante de decisão de produto que não dê para deixar provisória.
  Decisões provisórias vão para o arquivo da etapa.
- Banco: tabela de usuário no padrão do `0000_init`; tabela global com `globalReadPolicy()` e só
  SELECT para `guara_api`; tabela só de inserção com `createdAtOnly` e entrada justificada em
  `UPDATED_AT_EXEMPT`. Dinheiro em centavos; juros e porcentagens com biblioteca decimal,
  arredondando para centavos só no fim. Ausente = `null`.
- Segredos só no `.env` local e no gerenciador de senhas; nunca no git, em PR ou em log.
