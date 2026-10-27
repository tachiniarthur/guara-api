# E19: Preparação do deploy

- **Responsável:** Tachini (feita pelo Gabriel, a pedido dele)
- **Status:** em andamento (ambiente de teste pronto para criar no Render)
- **Tamanho:** G
- **Branch:** direto na `main` (desde 27/10/2026 não usamos PR)
- **Depende de:** banco remoto (resolvido em 27/10/2026: `GuaraDados`); conta do Render com
  acesso ao repositório
- **Especificação:** abaixo e em [`deploy.md`](../deploy.md)

<!-- Status: não iniciada | em andamento | em revisão (PR aberto) | concluída. Só o responsável
edita este arquivo. Ao concluir, preencha as seções abaixo e o PR da etapa leva junto. -->

## Entregue

- **Banco remoto**: `GuaraDados` com as migrações `0000` a `0023` (veja `deploy.md`).
- **Imagem**: `Dockerfile` em etapas (Node 24 alpine, pnpm, só dependências de produção na
  final, usuário `node`) e `.dockerignore`. Testada localmente em modo produção contra a stack
  local: health ok, cerca de 190 MB com API e worker no mesmo processo.
- **Render gratuito** (`render.yaml`): serviço web com o worker no processo da API e Redis Key
  Value gratuito com `noeviction`, só na rede interna. Passo a passo e limites em `deploy.md`.
- **Env novas**: `RUN_WORKER_IN_PROCESS` (worker junto da API, só para teste numa máquina) e
  `REQUIRE_EXTERNAL_KEYS` (`false` sobe em produção sem Brapi, Anthropic, Resend e Expo).
- **API**: `enableShutdownHooks()` no processo HTTP (o Render manda SIGTERM no deploy).
- **CI com e2e**: job `e2e` no `ci.yml` (sobe o Supabase local e o Redis no runner, migra e roda
  o `pnpm test:e2e`) em commit separado, esperando o token do GitHub ganhar o escopo `workflow`.

## Decisões tomadas sem perguntar

- Região Virgínia (não há América do Sul no Render; é a mais perto do Supabase de São Paulo).
- Imagem Docker em vez do runtime Node do Render: o mesmo artefato serve para qualquer host
  depois.
- As migrações continuam fora da subida (passo próprio, antes do deploy), como já estava
  combinado no `deploy.md`.
- `CORS_ORIGINS` no teste fica `http://localhost:3000`: o app mobile não usa CORS e o web ainda
  não existe.

## Provisório para revisar

- Tudo do Render gratuito é para teste: dorme em 15 minutos, Redis só em memória, ida e volta
  Virgínia ↔ São Paulo em cada consulta. Para produção: API e worker separados, Redis
  persistente, host perto de São Paulo (o Render não tem região na América do Sul).
- Observabilidade (Sentry, métricas, alertas) ainda não entrou.

## Depende de outra etapa ou da Malvo

- **Criar o ambiente**: o Render precisa de acesso ao repositório `tachiniarthur/guara-api`
  (instalação do app do Render no GitHub, aprovada pelo Tachini) e dos valores do Supabase
  (`DATABASE_URL`, `SUPABASE_URL`, secret key).
- **Itens de produção** do `deploy.md` (Data API fechada, chaves legadas, SMTP e URLs do Auth,
  plano da Brapi, chave de produção da Anthropic, domínio do Resend).
- **Webhook da Malvo** (E01) precisa de URL pública: o serviço do Render serve, mas dormindo
  leva cerca de 1 minuto para acordar, o que pode estourar o prazo do webhook.
