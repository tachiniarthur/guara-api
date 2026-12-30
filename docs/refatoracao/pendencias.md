# Pendências (guara-api)

O que depende de produção, de migração, de decisão de produto ou de outra pessoa. As do site estão em
`guara-web/docs/refatoracao/pendencias.md`.

## Para publicar

1. Revisar e subir a branch `refactor/full-review-and-security-audit` (nada foi enviado).
2. **Publicar a API antes do site.** O site novo lê as rotas `/v1/screens/...`.
3. As outras 20 branches do repositório já estão contidas na `main`; podem ser apagadas quando você
   quiser.
4. O app mobile continua nas rotas antigas, que não mudaram. Ele pode receber duas respostas novas:
   409 ao editar uma posição do Open Finance e 429 ao passar de um teto diário.

## Configuração de produção a conferir

- **Proxies (API-125).** `trust proxy = 1` confia só no último salto. Olhe o `X-Forwarded-For` de um
  pedido real no Render; se houver mais de um proxy, ajuste o número em `configure-http-app.ts`. Sem
  isso, o limite por IP do login pode ser dividido entre todos.
- **Limite de login do Supabase (API-120).** Todo login por senha sai com o IP da API. Confira o
  limite por IP do projeto em Authentication > Rate Limits e aumente se for 30 em 5 minutos.
- **Senha e confirmação (API-215).** No projeto remoto: senha mínima de 8, exigência de letras e
  números (`password_requirements`), confirmação de e-mail e `secure_password_change`. Esta última
  pede código de reautenticação, que o site ainda precisa aprender a pedir.
- **Validade do código.** O texto do e-mail diz 10 minutos e `otp_expiry` é de 1 hora: iguale os dois.
- **TLS do banco.** Ligue "Enforce SSL" no Supabase. A API já exige TLS; conferir o certificado
  (`verify-full`) pede o arquivo da autoridade, também nas migrações.
- **`ALLOW_PLAN_SELF_SERVICE`** está ligada no `render.yaml` (ambiente de teste). Em produção use
  `REQUIRE_EXTERNAL_KEYS=true`, que faz a API recusar a combinação.
- **CORS:** o `render.yaml` de teste aceita `localhost`. Tire em produção.
- **Bucket `report-exports`:** precisa existir e ser privado em produção.
- **Contas fictícias no banco de teste remoto** foram criadas com uma senha conhecida, que está na
  documentação. Troque a senha ou apague as contas se esse ambiente ficar aberto ao público. As
  posições delas têm a data do dia do seed, o que distorce a variação do mês.
- **Redis separado para filas** quando houver volume: hoje a fila e o cache dividem o mesmo.
- **Scripts de dados fictícios** vão na imagem de produção. Eles exigem `--allow-remote`; o ideal é
  tirá-los da imagem.

## Migrações propostas (não criadas)

Precisam sair pelo drizzle-kit e ser aplicadas por você.

```sql
-- API-138: o pai de cada referência precisa ser da mesma conta.
-- No schema: ownedParentPolicies(..., { nullable: true, name: "bill" }) em transactions.bill_id e
-- ownedParentPolicies(..., { nullable: true }) em unusual_transactions.notification_id.

-- API-140: a regra de uma conta excluída some junto.
ALTER TABLE category_rules
  ADD CONSTRAINT category_rules_account_id_fkey
  FOREIGN KEY (account_id) REFERENCES bank_accounts (id) ON DELETE CASCADE;
-- Mais ownedParentPolicies em category_rules.account_id. Antes, apague regras com conta inexistente.

-- API-214: na função que procura a conta pelo e-mail, usar o índice de auth.users.
-- Trocar lower(u.email) = lower(trim(p_email)) por u.email = lower(trim(p_email)).
-- Confirme com EXPLAIN no projeto remoto.
```

Depois da primeira, tire as duas entradas de `PARENT_POLICY_PENDING` em `test/schema-health.e2e-spec.ts`.

## Decisões de produto

- **Excluir a conta e baixar todos os dados** não pedem a senha de novo. Recomendo pedir; muda o site
  e o app.
- **`POST /v1/auth/email-status`** diz se um e-mail ou CPF tem conta (API-118). Dá para tirar o
  `cpfRegistered` da resposta, porque `PUT /v1/me/cpf` já avisa.
- **CPF reservado por outra conta:** quem digita primeiro fica com ele. O titular do banco no Open
  Finance pode resolver a disputa.
- **Teto global de tokens de IA por dia:** hoje só há por pessoa.
- **Orçamento mensal global da fonte de cotações** e, antes da licença comercial dos EUA, um limite de
  tickers inexistentes por conta (C4).
- **Corrigir ou apagar o valor de uma posição** conta como ganho ou perda na rentabilidade.
- **Taxas do simulador** são fixas em `simulations.config.ts`; a cota do Básico não vale no simulador
  da tela.
- **`details` de `GET /v1/anomalies`** (API-014) só interessa ao app; tire quando ele não ler mais.
- **Reserva de emergência** é reconhecida pelo nome da meta.

## Dependem de outra etapa

- **Open Finance (E01, do sócio):** API-156 e API-158 só valem com a sincronização ligada. Em
  `HolderCpfService.assertSameHolder`, se a consulta do titular falhar, a conexão não é revogada.
- **Cobrança real de planos** e cancelamento de assinatura.
- **Pausar alerta de preço**, avisos de teto configuráveis e matriz de avisos por tipo e canal.
- **Histórico de saldo das contas** (o Relatório estima a partir do saldo de hoje).
- **Criptomoeda com mais casas decimais** (API-150): preço menor que meio centavo fica sem cotação.
- **Alocação em 5 grupos** e o quarto perfil de investidor.
- **Busca nas conversas** diferencia acento.
- **Aviso push** leva o campo `data` inteiro: confira no app o que ele usa e mande só isso.
- **Agendador antigo da tabela FIPE** (API-015): a limpeza na subida do worker pode sair depois de uma
  publicação em produção.

## Dependências

- **Vulnerabilidades só de desenvolvimento** (5 moderadas): `esbuild` do `drizzle-kit`, `glob` do jest
  e do `@nestjs/cli` e `minimatch` do typescript-eslint. As correções exigem versão major.
- **Versões major disponíveis, não aplicadas:** NestJS 12, helmet 9, postgres 4, ESLint 10 e
  `@anthropic-ai/sdk` 1.x.
