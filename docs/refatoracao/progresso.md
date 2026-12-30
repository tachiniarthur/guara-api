# Progresso da refatoração e da auditoria (guara-api)

- **Fase atual:** concluída (revisão, refatoração, auditoria e relatório)
- **O que foi feito:** Todos os arquivos revisados, refatorados e auditados; achados corrigidos, justificados ou em pendencias.md
- **Próximo passo:** Nada pendente nesta rodada. Quem publica confere pendencias.md
- **Contagem:** 882 arquivos; qualidade 882; segurança 882

Para continuar: ler este arquivo, conferir `git status` e seguir do próximo passo. Não criar tarefas
agendadas. Fora da lista: documentação, imagens, `pnpm-lock.yaml` e arquivos gerados
(`migrations/meta`, builds, caches).

## Arquivos

### raiz

- [x] qualidade · [x] segurança · `.dockerignore`
- [x] qualidade · [x] segurança · `.env.example`

### .github/workflows

- [x] qualidade · [x] segurança · `.github/workflows/ci.yml`

### raiz

- [x] qualidade · [x] segurança · `.gitignore`

### .husky

- [x] qualidade · [x] segurança · `.husky/commit-msg`
- [x] qualidade · [x] segurança · `.husky/pre-commit`

### raiz

- [x] qualidade · [x] segurança · `.nvmrc`
- [x] qualidade · [x] segurança · `.prettierignore`
- [x] qualidade · [x] segurança · `.swcrc`
- [x] qualidade · [x] segurança · `Dockerfile`
- [x] qualidade · [x] segurança · `commitlint.config.js`
- [x] qualidade · [x] segurança · `docker-compose.yml`
- [x] qualidade · [x] segurança · `drizzle.config.ts`
- [x] qualidade · [x] segurança · `eslint.config.mjs`
- [x] qualidade · [x] segurança · `jest.config.js`
- [x] qualidade · [x] segurança · `jest.contract.config.js`
- [x] qualidade · [x] segurança · `jest.e2e.config.js`
- [x] qualidade · [x] segurança · `jest.manual.config.js`
- [x] qualidade · [x] segurança · `nest-cli.json`
- [x] qualidade · [x] segurança · `package.json`
- [x] qualidade · [x] segurança · `pnpm-workspace.yaml`
- [x] qualidade · [x] segurança · `prettier.config.js`
- [x] qualidade · [x] segurança · `render.yaml`

### src

- [x] qualidade · [x] segurança · `src/app.module.ts`

### src/bootstrap

- [x] qualidade · [x] segurança · `src/bootstrap/configure-http-app.ts`
- [x] qualidade · [x] segurança · `src/bootstrap/openapi-nullable.spec.ts`
- [x] qualidade · [x] segurança · `src/bootstrap/openapi-nullable.ts`
- [x] qualidade · [x] segurança · `src/bootstrap/swagger.ts`
- [x] qualidade · [x] segurança · `src/bootstrap/validate-env.ts`

### src/common/auth

- [x] qualidade · [x] segurança · `src/common/auth/auth-user.ts`
- [x] qualidade · [x] segurança · `src/common/auth/auth.module.ts`
- [x] qualidade · [x] segurança · `src/common/auth/current-user.decorator.ts`
- [x] qualidade · [x] segurança · `src/common/auth/index.ts`
- [x] qualidade · [x] segurança · `src/common/auth/jwt-auth.guard.spec.ts`
- [x] qualidade · [x] segurança · `src/common/auth/jwt-auth.guard.ts`
- [x] qualidade · [x] segurança · `src/common/auth/public.decorator.ts`
- [x] qualidade · [x] segurança · `src/common/auth/testing.ts`
- [x] qualidade · [x] segurança · `src/common/auth/token-verifier.ts`

### src/common/errors

- [x] qualidade · [x] segurança · `src/common/errors/app.exception.ts`
- [x] qualidade · [x] segurança · `src/common/errors/error-code.ts`
- [x] qualidade · [x] segurança · `src/common/errors/global-exception.filter.spec.ts`
- [x] qualidade · [x] segurança · `src/common/errors/global-exception.filter.ts`
- [x] qualidade · [x] segurança · `src/common/errors/index.ts`

### src/common/http

- [x] qualidade · [x] segurança · `src/common/http/idempotency.interceptor.spec.ts`
- [x] qualidade · [x] segurança · `src/common/http/idempotency.interceptor.ts`
- [x] qualidade · [x] segurança · `src/common/http/index.ts`
- [x] qualidade · [x] segurança · `src/common/http/pagination.spec.ts`
- [x] qualidade · [x] segurança · `src/common/http/pagination.ts`
- [x] qualidade · [x] segurança · `src/common/http/rate-limit.module.ts`
- [x] qualidade · [x] segurança · `src/common/http/rate-limiter.spec.ts`
- [x] qualidade · [x] segurança · `src/common/http/rate-limiter.ts`
- [x] qualidade · [x] segurança · `src/common/http/testing.ts`
- [x] qualidade · [x] segurança · `src/common/http/user-rate-limit.guard.spec.ts`
- [x] qualidade · [x] segurança · `src/common/http/user-rate-limit.guard.ts`
- [x] qualidade · [x] segurança · `src/common/http/window-limiter.ts`

### src/common/plans

- [x] qualidade · [x] segurança · `src/common/plans/active-plan.guard.ts`
- [x] qualidade · [x] segurança · `src/common/plans/billing-gateway.ts`
- [x] qualidade · [x] segurança · `src/common/plans/index.ts`
- [x] qualidade · [x] segurança · `src/common/plans/plan-feature.ts`
- [x] qualidade · [x] segurança · `src/common/plans/plan-limits.service.spec.ts`
- [x] qualidade · [x] segurança · `src/common/plans/plan-limits.service.ts`
- [x] qualidade · [x] segurança · `src/common/plans/plans.module.ts`
- [x] qualidade · [x] segurança · `src/common/plans/plans.repository.ts`
- [x] qualidade · [x] segurança · `src/common/plans/requires-feature.spec.ts`
- [x] qualidade · [x] segurança · `src/common/plans/requires-feature.ts`

### src/config

- [x] qualidade · [x] segurança · `src/config/ai-pricing.ts`
- [x] qualidade · [x] segurança · `src/config/config.module.ts`
- [x] qualidade · [x] segurança · `src/config/config.service.ts`
- [x] qualidade · [x] segurança · `src/config/env.schema.spec.ts`
- [x] qualidade · [x] segurança · `src/config/env.schema.ts`
- [x] qualidade · [x] segurança · `src/config/index.ts`
- [x] qualidade · [x] segurança · `src/config/load-env.ts`
- [x] qualidade · [x] segurança · `src/config/local-hosts.spec.ts`
- [x] qualidade · [x] segurança · `src/config/local-hosts.ts`
- [x] qualidade · [x] segurança · `src/config/simulations.config.ts`

### src/database/seeders

- [x] qualidade · [x] segurança · `src/database/seeders/asset-catalog.seeder.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/auth-users.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/banking.seeder.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/belongings.seeder.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/budgets.seeder.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/chat.seeder.ts`

### src/database/seeders/data/banking

- [x] qualidade · [x] segurança · `src/database/seeders/data/banking/bank-accounts.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/banking/banking-ledger.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/banking/banking.catalog.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/banking/banking.types.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/banking/bills-and-balances.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/banking/card-events.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/banking/daily-spending.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/banking/generate-banking.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/banking/household.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/banking/monthly-bills.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/banking/monthly-income.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/banking/own-transfers.ts`

### src/database/seeders/data

- [x] qualidade · [x] segurança · `src/database/seeders/data/chat.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/personas.spec.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/personas.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/portfolio.spec.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/portfolio.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/profiles.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/data/random.ts`

### src/database/seeders

- [x] qualidade · [x] segurança · `src/database/seeders/database.seeder.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/fresh.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/goals.seeder.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/insert-transactions.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/investments.seeder.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/investor-profile.seeder.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/persona-notifications.seeder.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/persona.seeder.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/plan.seeder.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/price-alerts.seeder.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/reference-rates.seeder.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/run-seeders.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/seed.module.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/seeder.ts`
- [x] qualidade · [x] segurança · `src/database/seeders/simulations.seeder.ts`

### src/infra/cache

- [x] qualidade · [x] segurança · `src/infra/cache/cache.module.ts`
- [x] qualidade · [x] segurança · `src/infra/cache/cache.service.ts`
- [x] qualidade · [x] segurança · `src/infra/cache/index.ts`
- [x] qualidade · [x] segurança · `src/infra/cache/redis.provider.ts`

### src/infra/crypto

- [x] qualidade · [x] segurança · `src/infra/crypto/crypto.module.ts`
- [x] qualidade · [x] segurança · `src/infra/crypto/crypto.service.spec.ts`
- [x] qualidade · [x] segurança · `src/infra/crypto/crypto.service.ts`
- [x] qualidade · [x] segurança · `src/infra/crypto/index.ts`

### src/infra/database

- [x] qualidade · [x] segurança · `src/infra/database/database.module.ts`
- [x] qualidade · [x] segurança · `src/infra/database/database.ts`
- [x] qualidade · [x] segurança · `src/infra/database/errors.ts`
- [x] qualidade · [x] segurança · `src/infra/database/index.ts`
- [x] qualidade · [x] segurança · `src/infra/database/locks.ts`

### src/infra/database/migrations

- [x] qualidade · [x] segurança · `src/infra/database/migrations/0000_init.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0001_claim_push_token.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0002_onboarding_and_investor_profile.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0003_asset_catalog.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0004_notifications_inbox.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0005_investments_and_belongings.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0006_movements_parent_owner_policy.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0007_price_alerts.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0008_price_alerts_guard.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0009_api_role.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0010_reference_rates.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0011_simulations_and_goals.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0012_goal_target_conversion.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0013_chat.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0014_categories.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0015_category_rules.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0016_banking.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0017_subscriptions.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0018_budgets.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0019_anomalies.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0020_report_exports.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0021_transaction_notes.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0022_consent_notifications.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0023_plans.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0024_plan_self_service.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0025_plan_assistants_capivara.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0026_assistant_quero_quero.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0027_auth_email_providers.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0028_plan_billing_period.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0029_profile_cpf.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0030_auth_email_has_password.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0031_auth_email_password_set.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0032_profile_cpf_verified.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0033_stale_unconfirmed_users.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0034_profile_phone.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0035_open_finance_data.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0036_drop_fipe.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0037_us_quotes.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0038_us_price_alerts.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0039_ui_layouts.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0040_single_assistant.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0041_planned_expenses.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0042_position_kept_separate.sql`
- [x] qualidade · [x] segurança · `src/infra/database/migrations/0043_investor_profile_chosen.sql`

### src/infra/database/schema

- [x] qualidade · [x] segurança · `src/infra/database/schema/_shared.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/anomalies.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/banking.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/budgets.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/categories.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/chat.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/index.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/investments.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/investor-profile.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/layouts.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/market.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/naming.spec.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/notifications.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/onboarding.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/planned-expenses.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/plans.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/price-alerts.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/reports.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/simulations.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/subscriptions.ts`
- [x] qualidade · [x] segurança · `src/infra/database/schema/users.ts`

### src/infra/database

- [x] qualidade · [x] segurança · `src/infra/database/service-database.module.ts`

### src/infra/logger

- [x] qualidade · [x] segurança · `src/infra/logger/index.ts`
- [x] qualidade · [x] segurança · `src/infra/logger/logger.module.ts`
- [x] qualidade · [x] segurança · `src/infra/logger/pino-options.ts`
- [x] qualidade · [x] segurança · `src/infra/logger/redact.spec.ts`
- [x] qualidade · [x] segurança · `src/infra/logger/redact.ts`

### src/infra/queue

- [x] qualidade · [x] segurança · `src/infra/queue/index.ts`
- [x] qualidade · [x] segurança · `src/infra/queue/queue-connection.ts`
- [x] qualidade · [x] segurança · `src/infra/queue/queue-names.ts`
- [x] qualidade · [x] segurança · `src/infra/queue/queue.module.ts`
- [x] qualidade · [x] segurança · `src/infra/queue/queue.options.ts`
- [x] qualidade · [x] segurança · `src/infra/queue/system.processor.ts`
- [x] qualidade · [x] segurança · `src/infra/queue/system.producer.ts`

### src/integrations/anthropic

- [x] qualidade · [x] segurança · `src/integrations/anthropic/anthropic.client.spec.ts`
- [x] qualidade · [x] segurança · `src/integrations/anthropic/anthropic.client.ts`
- [x] qualidade · [x] segurança · `src/integrations/anthropic/testing.ts`

### src/integrations/brapi

- [x] qualidade · [x] segurança · `src/integrations/brapi/brapi.client.spec.ts`
- [x] qualidade · [x] segurança · `src/integrations/brapi/brapi.client.ts`
- [x] qualidade · [x] segurança · `src/integrations/brapi/brapi.mapping.ts`
- [x] qualidade · [x] segurança · `src/integrations/brapi/brapi.responses.ts`
- [x] qualidade · [x] segurança · `src/integrations/brapi/brapi.types.ts`

### src/integrations/email

- [x] qualidade · [x] segurança · `src/integrations/email/email.client.spec.ts`
- [x] qualidade · [x] segurança · `src/integrations/email/email.client.ts`

### src/integrations

- [x] qualidade · [x] segurança · `src/integrations/http.spec.ts`
- [x] qualidade · [x] segurança · `src/integrations/http.ts`
- [x] qualidade · [x] segurança · `src/integrations/index.ts`
- [x] qualidade · [x] segurança · `src/integrations/integrations.module.spec.ts`
- [x] qualidade · [x] segurança · `src/integrations/integrations.module.ts`

### src/integrations/malvo

- [x] qualidade · [x] segurança · `src/integrations/malvo/malvo.client.ts`
- [x] qualidade · [x] segurança · `src/integrations/malvo/malvo.mapping.spec.ts`
- [x] qualidade · [x] segurança · `src/integrations/malvo/malvo.mapping.ts`
- [x] qualidade · [x] segurança · `src/integrations/malvo/malvo.types.ts`

### src/integrations

- [x] qualidade · [x] segurança · `src/integrations/not-implemented.error.ts`

### src/integrations/push

- [x] qualidade · [x] segurança · `src/integrations/push/push.client.spec.ts`
- [x] qualidade · [x] segurança · `src/integrations/push/push.client.ts`

### src/integrations

- [x] qualidade · [x] segurança · `src/integrations/semaphore.spec.ts`
- [x] qualidade · [x] segurança · `src/integrations/semaphore.ts`

### src/integrations/storage

- [x] qualidade · [x] segurança · `src/integrations/storage/storage.client.spec.ts`
- [x] qualidade · [x] segurança · `src/integrations/storage/storage.client.ts`
- [x] qualidade · [x] segurança · `src/integrations/storage/testing.ts`

### src/integrations/supabase-auth

- [x] qualidade · [x] segurança · `src/integrations/supabase-auth/auth-admin.client.spec.ts`
- [x] qualidade · [x] segurança · `src/integrations/supabase-auth/auth-admin.client.ts`
- [x] qualidade · [x] segurança · `src/integrations/supabase-auth/auth-sign-in.client.spec.ts`
- [x] qualidade · [x] segurança · `src/integrations/supabase-auth/auth-sign-in.client.ts`

### src/integrations/twelve-data

- [x] qualidade · [x] segurança · `src/integrations/twelve-data/twelve-data.client.spec.ts`
- [x] qualidade · [x] segurança · `src/integrations/twelve-data/twelve-data.client.ts`

### src

- [x] qualidade · [x] segurança · `src/main.ts`

### src/modules/account-deletion

- [x] qualidade · [x] segurança · `src/modules/account-deletion/account-deletion-worker.module.ts`
- [x] qualidade · [x] segurança · `src/modules/account-deletion/account-deletion.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/account-deletion/account-deletion.module.ts`
- [x] qualidade · [x] segurança · `src/modules/account-deletion/account-deletion.service.ts`
- [x] qualidade · [x] segurança · `src/modules/account-deletion/accounts.processor.ts`
- [x] qualidade · [x] segurança · `src/modules/account-deletion/accounts.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/account-deletion/accounts.scheduler.ts`
- [x] qualidade · [x] segurança · `src/modules/account-deletion/unconfirmed-cleanup.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/account-deletion/unconfirmed-cleanup.service.ts`

### src/modules/accounts

- [x] qualidade · [x] segurança · `src/modules/accounts/account-view.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/accounts/account-view.ts`
- [x] qualidade · [x] segurança · `src/modules/accounts/accounts-http.module.ts`
- [x] qualidade · [x] segurança · `src/modules/accounts/accounts-read.service.ts`
- [x] qualidade · [x] segurança · `src/modules/accounts/accounts.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/accounts/accounts.module.ts`
- [x] qualidade · [x] segurança · `src/modules/accounts/accounts.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/accounts/accounts.service.ts`

### src/modules/ai

- [x] qualidade · [x] segurança · `src/modules/ai/ai-tool.ts`
- [x] qualidade · [x] segurança · `src/modules/ai/ai.module.ts`
- [x] qualidade · [x] segurança · `src/modules/ai/guara.ts`
- [x] qualidade · [x] segurança · `src/modules/ai/index.ts`

### src/modules/ai/prompts

- [x] qualidade · [x] segurança · `src/modules/ai/prompts/guara.ts`
- [x] qualidade · [x] segurança · `src/modules/ai/prompts/index.ts`

### src/modules/ai

- [x] qualidade · [x] segurança · `src/modules/ai/tool-registry.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/ai/tool-registry.ts`

### src/modules/anomalies

- [x] qualidade · [x] segurança · `src/modules/anomalies/anomalies-detector.ts`
- [x] qualidade · [x] segurança · `src/modules/anomalies/anomalies-worker.module.ts`
- [x] qualidade · [x] segurança · `src/modules/anomalies/anomalies.ai-tools.ts`
- [x] qualidade · [x] segurança · `src/modules/anomalies/anomalies.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/anomalies/anomalies.module.ts`
- [x] qualidade · [x] segurança · `src/modules/anomalies/anomalies.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/anomalies/anomalies.service.ts`

### src/modules/belongings

- [x] qualidade · [x] segurança · `src/modules/belongings/belongings-totals.service.ts`
- [x] qualidade · [x] segurança · `src/modules/belongings/belongings-worker.module.ts`
- [x] qualidade · [x] segurança · `src/modules/belongings/belongings.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/belongings/belongings.module.ts`
- [x] qualidade · [x] segurança · `src/modules/belongings/belongings.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/belongings/belongings.scheduler.ts`
- [x] qualidade · [x] segurança · `src/modules/belongings/belongings.service.ts`

### src/modules/budgets

- [x] qualidade · [x] segurança · `src/modules/budgets/budget-spending.ts`
- [x] qualidade · [x] segurança · `src/modules/budgets/budgets-detector.ts`
- [x] qualidade · [x] segurança · `src/modules/budgets/budgets-worker.module.ts`
- [x] qualidade · [x] segurança · `src/modules/budgets/budgets.ai-tools.ts`
- [x] qualidade · [x] segurança · `src/modules/budgets/budgets.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/budgets/budgets.module.ts`
- [x] qualidade · [x] segurança · `src/modules/budgets/budgets.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/budgets/budgets.service.ts`

### src/modules/categories

- [x] qualidade · [x] segurança · `src/modules/categories/categories-worker.module.ts`
- [x] qualidade · [x] segurança · `src/modules/categories/categories.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/categories/categories.module.ts`
- [x] qualidade · [x] segurança · `src/modules/categories/categories.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/categories/categories.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/categories/categories.service.ts`
- [x] qualidade · [x] segurança · `src/modules/categories/categorization.service.ts`
- [x] qualidade · [x] segurança · `src/modules/categories/category-rule-applier.ts`
- [x] qualidade · [x] segurança · `src/modules/categories/category-rule.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/categories/category-rules.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/categories/category-rules.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/categories/category-rules.service.ts`
- [x] qualidade · [x] segurança · `src/modules/categories/category-tree.service.ts`

### src/modules/chat

- [x] qualidade · [x] segurança · `src/modules/chat/chat-labels.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/chat/chat-labels.ts`
- [x] qualidade · [x] segurança · `src/modules/chat/chat-runner.ts`
- [x] qualidade · [x] segurança · `src/modules/chat/chat-stream.ts`
- [x] qualidade · [x] segurança · `src/modules/chat/chat.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/chat/chat.module.ts`
- [x] qualidade · [x] segurança · `src/modules/chat/chat.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/chat/chat.service.ts`
- [x] qualidade · [x] segurança · `src/modules/chat/chat.views.ts`

### src/modules/connections

- [x] qualidade · [x] segurança · `src/modules/connections/connections-worker.module.ts`
- [x] qualidade · [x] segurança · `src/modules/connections/connections.module.ts`
- [x] qualidade · [x] segurança · `src/modules/connections/connections.processor.ts`
- [x] qualidade · [x] segurança · `src/modules/connections/connections.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/connections/connections.scheduler.ts`
- [x] qualidade · [x] segurança · `src/modules/connections/connections.service.ts`
- [x] qualidade · [x] segurança · `src/modules/connections/consent-expiry.service.ts`
- [x] qualidade · [x] segurança · `src/modules/connections/holder-cpf.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/connections/holder-cpf.service.ts`

### src/modules/dashboard

- [x] qualidade · [x] segurança · `src/modules/dashboard/dashboard-blocks.ts`
- [x] qualidade · [x] segurança · `src/modules/dashboard/dashboard.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/dashboard/dashboard.module.ts`
- [x] qualidade · [x] segurança · `src/modules/dashboard/dashboard.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/dashboard/dashboard.service.ts`

### src/modules/goals

- [x] qualidade · [x] segurança · `src/modules/goals/goals.ai-tools.ts`
- [x] qualidade · [x] segurança · `src/modules/goals/goals.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/goals/goals.module.ts`
- [x] qualidade · [x] segurança · `src/modules/goals/goals.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/goals/goals.service.ts`

### src/modules/health

- [x] qualidade · [x] segurança · `src/modules/health/health.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/health/health.module.ts`
- [x] qualidade · [x] segurança · `src/modules/health/health.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/health/health.service.ts`

### src/modules/insights

- [x] qualidade · [x] segurança · `src/modules/insights/insights.ai-tools.ts`
- [x] qualidade · [x] segurança · `src/modules/insights/insights.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/insights/insights.module.ts`
- [x] qualidade · [x] segurança · `src/modules/insights/insights.service.ts`

### src/modules/investments

- [x] qualidade · [x] segurança · `src/modules/investments/investments-worker.module.ts`
- [x] qualidade · [x] segurança · `src/modules/investments/investments.ai-tools.ts`
- [x] qualidade · [x] segurança · `src/modules/investments/investments.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/investments/investments.module.ts`
- [x] qualidade · [x] segurança · `src/modules/investments/investments.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/investments/investments.service.ts`
- [x] qualidade · [x] segurança · `src/modules/investments/movements.service.ts`
- [x] qualidade · [x] segurança · `src/modules/investments/portfolio-loader.service.ts`
- [x] qualidade · [x] segurança · `src/modules/investments/portfolio-snapshot.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/investments/portfolio-snapshot.service.ts`
- [x] qualidade · [x] segurança · `src/modules/investments/portfolio-valuation.ts`
- [x] qualidade · [x] segurança · `src/modules/investments/portfolio.processor.ts`
- [x] qualidade · [x] segurança · `src/modules/investments/portfolio.scheduler.ts`
- [x] qualidade · [x] segurança · `src/modules/investments/position-errors.ts`
- [x] qualidade · [x] segurança · `src/modules/investments/position-registration.service.ts`
- [x] qualidade · [x] segurança · `src/modules/investments/position.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/investments/positions.service.ts`

### src/modules/investor-profile

- [x] qualidade · [x] segurança · `src/modules/investor-profile/investor-profile.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/investor-profile/investor-profile.module.ts`
- [x] qualidade · [x] segurança · `src/modules/investor-profile/investor-profile.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/investor-profile/investor-profile.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/investor-profile/investor-profile.service.ts`

### src/modules/layouts

- [x] qualidade · [x] segurança · `src/modules/layouts/layouts.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/layouts/layouts.module.ts`
- [x] qualidade · [x] segurança · `src/modules/layouts/layouts.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/layouts/layouts.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/layouts/layouts.service.ts`

### src/modules/market

- [x] qualidade · [x] segurança · `src/modules/market/market-cache.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/market/market-cache.ts`
- [x] qualidade · [x] segurança · `src/modules/market/market-data.service.ts`
- [x] qualidade · [x] segurança · `src/modules/market/market-jobs.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/market/market-jobs.service.ts`
- [x] qualidade · [x] segurança · `src/modules/market/market-ttl.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/market/market-ttl.ts`
- [x] qualidade · [x] segurança · `src/modules/market/market-worker.module.ts`
- [x] qualidade · [x] segurança · `src/modules/market/market.ai-tools.ts`
- [x] qualidade · [x] segurança · `src/modules/market/market.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/market/market.module.ts`
- [x] qualidade · [x] segurança · `src/modules/market/market.processor.ts`
- [x] qualidade · [x] segurança · `src/modules/market/market.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/market/market.scheduler.ts`
- [x] qualidade · [x] segurança · `src/modules/market/market.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/market/market.service.ts`

### src/modules/market/prices

- [x] qualidade · [x] segurança · `src/modules/market/prices/access.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/brapi.provider.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/convert.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/convert.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/credit-budget.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/credit-budget.service.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/fetch-prices.job.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/foreign-assets.service.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/foreign-listings.registry.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/foreign-search.memory.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/fx-rates.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/fx-rates.service.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/fx-rates.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/index.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/price-fetch.requester.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/price-fetch.requester.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/price-provider.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/price-router.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/price-router.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/prices.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/prices.service.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/queued-fx.source.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/queued-us.provider.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/queued.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/refresh-foreign-quotes.job.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/refresh-foreign-quotes.job.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/testing.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/twelve-data.provider.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/twelve-data.provider.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/us-quote-freshness.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/us-quote-freshness.ts`
- [x] qualidade · [x] segurança · `src/modules/market/prices/us-quotes-license.ts`

### src/modules/market

- [x] qualidade · [x] segurança · `src/modules/market/quoted-symbols.registry.ts`
- [x] qualidade · [x] segurança · `src/modules/market/quotes.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/market/quotes.service.ts`
- [x] qualidade · [x] segurança · `src/modules/market/testing.ts`

### src/modules/notifications

- [x] qualidade · [x] segurança · `src/modules/notifications/delivery.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/notifications/delivery.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/notifications/delivery.service.ts`
- [x] qualidade · [x] segurança · `src/modules/notifications/inbox.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/notifications/inbox.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/notifications/inbox.service.ts`
- [x] qualidade · [x] segurança · `src/modules/notifications/notifications-worker.module.ts`
- [x] qualidade · [x] segurança · `src/modules/notifications/notifications.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/notifications/notifications.module.ts`
- [x] qualidade · [x] segurança · `src/modules/notifications/notifications.processor.ts`
- [x] qualidade · [x] segurança · `src/modules/notifications/notifications.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/notifications/notifications.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/notifications/notifications.service.ts`
- [x] qualidade · [x] segurança · `src/modules/notifications/notifier.module.ts`
- [x] qualidade · [x] segurança · `src/modules/notifications/notifier.service.ts`

### src/modules/onboarding

- [x] qualidade · [x] segurança · `src/modules/onboarding/onboarding.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/onboarding/onboarding.module.ts`
- [x] qualidade · [x] segurança · `src/modules/onboarding/onboarding.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/onboarding/onboarding.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/onboarding/onboarding.service.ts`

### src/modules/planned-expenses

- [x] qualidade · [x] segurança · `src/modules/planned-expenses/planned-expenses.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/planned-expenses/planned-expenses.module.ts`
- [x] qualidade · [x] segurança · `src/modules/planned-expenses/planned-expenses.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/planned-expenses/planned-expenses.service.ts`

### src/modules/plans

- [x] qualidade · [x] segurança · `src/modules/plans/plans.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/plans/plans.module.ts`
- [x] qualidade · [x] segurança · `src/modules/plans/plans.service.ts`

### src/modules/price-alerts

- [x] qualidade · [x] segurança · `src/modules/price-alerts/price-alerts-worker.module.ts`
- [x] qualidade · [x] segurança · `src/modules/price-alerts/price-alerts.ai-tools.ts`
- [x] qualidade · [x] segurança · `src/modules/price-alerts/price-alerts.checker.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/price-alerts/price-alerts.checker.ts`
- [x] qualidade · [x] segurança · `src/modules/price-alerts/price-alerts.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/price-alerts/price-alerts.module.ts`
- [x] qualidade · [x] segurança · `src/modules/price-alerts/price-alerts.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/price-alerts/price-alerts.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/price-alerts/price-alerts.service.ts`

### src/modules/reports

- [x] qualidade · [x] segurança · `src/modules/reports/full-export.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/reports/full-export.ts`
- [x] qualidade · [x] segurança · `src/modules/reports/report-files.ts`
- [x] qualidade · [x] segurança · `src/modules/reports/report-generator.ts`
- [x] qualidade · [x] segurança · `src/modules/reports/reports-purger.ts`
- [x] qualidade · [x] segurança · `src/modules/reports/reports-worker.module.ts`
- [x] qualidade · [x] segurança · `src/modules/reports/reports.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/reports/reports.module.ts`
- [x] qualidade · [x] segurança · `src/modules/reports/reports.processor.ts`
- [x] qualidade · [x] segurança · `src/modules/reports/reports.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/reports/reports.scheduler.ts`
- [x] qualidade · [x] segurança · `src/modules/reports/reports.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/reports/reports.service.ts`

### src/modules/screens/account

- [x] qualidade · [x] segurança · `src/modules/screens/account/account-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/account/account-screen.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/account/account-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/account/account-screen.module.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/account/account-screen.service.ts`

### src/modules/screens/alerts

- [x] qualidade · [x] segurança · `src/modules/screens/alerts/alerts-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/alerts/alerts-screen.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/alerts/alerts-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/alerts/alerts-screen.module.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/alerts/alerts-screen.service.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/alerts/price-alert-row.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/alerts/price-alert-screen.mapper.ts`

### src/modules/screens/budgets

- [x] qualidade · [x] segurança · `src/modules/screens/budgets/budget-detail.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/budgets/budget-preview.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/budgets/budget-preview.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/budgets/budget-progress.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/budgets/budgets-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/budgets/budgets-screen.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/budgets/budgets-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/budgets/budgets-screen.module.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/budgets/budgets-screen.service.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/budgets/category-average.ts`

### src/modules/screens/goals

- [x] qualidade · [x] segurança · `src/modules/screens/goals/goal-view.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/goals/goals-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/goals/goals-screen.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/goals/goals-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/goals/goals-screen.module.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/goals/goals-screen.service.ts`

### src/modules/screens/home

- [x] qualidade · [x] segurança · `src/modules/screens/home/home-cash-flow.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/home/home-overview.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/home/home-pending-items.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/home/home-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/home/home-screen.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/home/home-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/home/home-screen.module.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/home/home-screen.service.ts`

### src/modules/screens/investments

- [x] qualidade · [x] segurança · `src/modules/screens/investments/allocation-view.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/belonging-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/belonging-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/belonging-screen.service.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/country-exposure.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/investments-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/investments-screen.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/investments-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/investments-screen.module.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/investments-screen.service.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/month-change.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/performance.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/position-details.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/position-item.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/position-market.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/position-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/position-screen.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/position-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/position-screen.service.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investments/testing.ts`

### src/modules/screens/investor-profile

- [x] qualidade · [x] segurança · `src/modules/screens/investor-profile/investor-profile-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investor-profile/investor-profile-screen.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investor-profile/investor-profile-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investor-profile/investor-profile-screen.module.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/investor-profile/investor-profile-screen.service.ts`

### src/modules/screens/notifications

- [x] qualidade · [x] segurança · `src/modules/screens/notifications/notifications-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/notifications/notifications-screen.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/notifications/notifications-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/notifications/notifications-screen.module.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/notifications/notifications-screen.service.ts`

### src/modules/screens/planned-expenses

- [x] qualidade · [x] segurança · `src/modules/screens/planned-expenses/planned-expenses-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/planned-expenses/planned-expenses-screen.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/planned-expenses/planned-expenses-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/planned-expenses/planned-expenses-screen.module.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/planned-expenses/planned-expenses-screen.service.ts`

### src/modules/screens/plans

- [x] qualidade · [x] segurança · `src/modules/screens/plans/plans-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/plans/plans-screen.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/plans/plans-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/plans/plans-screen.module.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/plans/plans-screen.service.ts`

### src/modules/screens/report

- [x] qualidade · [x] segurança · `src/modules/screens/report/report-balance.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/report/report-comparison.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/report/report-flow.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/report/report-period.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/report/report-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/report/report-screen.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/report/report-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/report/report-screen.module.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/report/report-screen.service.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/report/report-timeline.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/report/report-units.ts`

### src/modules/screens

- [x] qualidade · [x] segurança · `src/modules/screens/screens.module.ts`

### src/modules/screens/simulator

- [x] qualidade · [x] segurança · `src/modules/screens/simulator/goal-plan.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/simulator/goal-simulator.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/simulator/retirement-plan.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/simulator/retirement-simulator.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/simulator/saved-simulations.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/simulator/simulator-context.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/simulator/simulator-math.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/simulator/simulator-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/simulator/simulator-screen.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/simulator/simulator-screen.module.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/simulator/simulator-screen.service.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/simulator/simulator-view.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/simulator/spending-cut-plan.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/simulator/spending-cut-simulator.mapper.ts`

### src/modules/screens/spending

- [x] qualidade · [x] segurança · `src/modules/screens/spending/category-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/spending/category-screen.service.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/spending/month-forecast.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/spending/spending-by-category.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/spending/spending-charts.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/spending/spending-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/spending/spending-screen.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/spending/spending-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/spending/spending-screen.module.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/spending/spending-screen.service.ts`

### src/modules/screens/subscriptions

- [x] qualidade · [x] segurança · `src/modules/screens/subscriptions/subscription-calendar.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/subscriptions/subscription-detail.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/subscriptions/subscription-labels.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/subscriptions/subscriptions-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/subscriptions/subscriptions-screen.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/subscriptions/subscriptions-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/subscriptions/subscriptions-screen.module.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/subscriptions/subscriptions-screen.service.ts`

### src/modules/screens/transactions

- [x] qualidade · [x] segurança · `src/modules/screens/transactions/transaction-days.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/transactions/transaction-detail.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/transactions/transactions-screen.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/transactions/transactions-screen.mapper.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/transactions/transactions-screen.mapper.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/transactions/transactions-screen.module.ts`
- [x] qualidade · [x] segurança · `src/modules/screens/transactions/transactions-screen.service.ts`

### src/modules/simulations

- [x] qualidade · [x] segurança · `src/modules/simulations/simulation-inputs.service.ts`
- [x] qualidade · [x] segurança · `src/modules/simulations/simulations.ai-tools.ts`
- [x] qualidade · [x] segurança · `src/modules/simulations/simulations.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/simulations/simulations.module.ts`
- [x] qualidade · [x] segurança · `src/modules/simulations/simulations.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/simulations/simulations.service.ts`

### src/modules/spending

- [x] qualidade · [x] segurança · `src/modules/spending/spending-detection.module.ts`
- [x] qualidade · [x] segurança · `src/modules/spending/spending-detection.service.ts`
- [x] qualidade · [x] segurança · `src/modules/spending/spending-worker.module.ts`
- [x] qualidade · [x] segurança · `src/modules/spending/spending.processor.ts`

### src/modules/subscriptions

- [x] qualidade · [x] segurança · `src/modules/subscriptions/subscriptions-detector.ts`
- [x] qualidade · [x] segurança · `src/modules/subscriptions/subscriptions-worker.module.ts`
- [x] qualidade · [x] segurança · `src/modules/subscriptions/subscriptions.ai-tools.ts`
- [x] qualidade · [x] segurança · `src/modules/subscriptions/subscriptions.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/subscriptions/subscriptions.module.ts`
- [x] qualidade · [x] segurança · `src/modules/subscriptions/subscriptions.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/subscriptions/subscriptions.service.ts`

### src/modules/transactions/dev-seed

- [x] qualidade · [x] segurança · `src/modules/transactions/dev-seed/dev-seed.module.ts`
- [x] qualidade · [x] segurança · `src/modules/transactions/dev-seed/dev-seed.service.ts`
- [x] qualidade · [x] segurança · `src/modules/transactions/dev-seed/generator.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/transactions/dev-seed/generator.ts`

### src/modules/transactions

- [x] qualidade · [x] segurança · `src/modules/transactions/transaction-view.ts`
- [x] qualidade · [x] segurança · `src/modules/transactions/transactions-http.module.ts`
- [x] qualidade · [x] segurança · `src/modules/transactions/transactions-read.service.ts`
- [x] qualidade · [x] segurança · `src/modules/transactions/transactions-synced.producer.ts`
- [x] qualidade · [x] segurança · `src/modules/transactions/transactions.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/transactions/transactions.module.ts`
- [x] qualidade · [x] segurança · `src/modules/transactions/transactions.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/transactions/transactions.service.ts`

### src/modules/users

- [x] qualidade · [x] segurança · `src/modules/users/auth.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/users/cpf-hash.ts`
- [x] qualidade · [x] segurança · `src/modules/users/email-status.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/users/email-status.service.ts`
- [x] qualidade · [x] segurança · `src/modules/users/login.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/users/login.service.ts`
- [x] qualidade · [x] segurança · `src/modules/users/users-worker.module.ts`
- [x] qualidade · [x] segurança · `src/modules/users/users.controller.ts`
- [x] qualidade · [x] segurança · `src/modules/users/users.module.ts`
- [x] qualidade · [x] segurança · `src/modules/users/users.repository.ts`
- [x] qualidade · [x] segurança · `src/modules/users/users.service.spec.ts`
- [x] qualidade · [x] segurança · `src/modules/users/users.service.ts`

### src/scripts

- [x] qualidade · [x] segurança · `src/scripts/export-openapi.ts`
- [x] qualidade · [x] segurança · `src/scripts/seed-common.spec.ts`
- [x] qualidade · [x] segurança · `src/scripts/seed-common.ts`
- [x] qualidade · [x] segurança · `src/scripts/seed-personas.ts`
- [x] qualidade · [x] segurança · `src/scripts/seed.ts`

### src/shared/ai

- [x] qualidade · [x] segurança · `src/shared/ai/format.ts`
- [x] qualidade · [x] segurança · `src/shared/ai/history.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/ai/history.ts`
- [x] qualidade · [x] segurança · `src/shared/ai/index.ts`
- [x] qualidade · [x] segurança · `src/shared/ai/usage.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/ai/usage.ts`

### src/shared/anomalies

- [x] qualidade · [x] segurança · `src/shared/anomalies/detect.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/anomalies/detect.ts`
- [x] qualidade · [x] segurança · `src/shared/anomalies/index.ts`

### src/shared/budgets

- [x] qualidade · [x] segurança · `src/shared/budgets/budgets.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/budgets/budgets.ts`
- [x] qualidade · [x] segurança · `src/shared/budgets/index.ts`

### src/shared/categories

- [x] qualidade · [x] segurança · `src/shared/categories/decide.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/categories/decide.ts`
- [x] qualidade · [x] segurança · `src/shared/categories/index.ts`
- [x] qualidade · [x] segurança · `src/shared/categories/keywords.ts`
- [x] qualidade · [x] segurança · `src/shared/categories/names.ts`
- [x] qualidade · [x] segurança · `src/shared/categories/normalize.ts`
- [x] qualidade · [x] segurança · `src/shared/categories/provider-map.ts`

### src/shared/collections

- [x] qualidade · [x] segurança · `src/shared/collections/chunk.ts`
- [x] qualidade · [x] segurança · `src/shared/collections/index.ts`

### src/shared/connections

- [x] qualidade · [x] segurança · `src/shared/connections/consent.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/connections/consent.ts`
- [x] qualidade · [x] segurança · `src/shared/connections/index.ts`
- [x] qualidade · [x] segurança · `src/shared/connections/statuses.ts`

### src/shared/cpf

- [x] qualidade · [x] segurança · `src/shared/cpf/cpf.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/cpf/cpf.ts`
- [x] qualidade · [x] segurança · `src/shared/cpf/index.ts`

### src/shared/dates

- [x] qualidade · [x] segurança · `src/shared/dates/b3-calendar.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/dates/b3-calendar.ts`
- [x] qualidade · [x] segurança · `src/shared/dates/dates.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/dates/dates.ts`
- [x] qualidade · [x] segurança · `src/shared/dates/day-key.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/dates/day-key.ts`
- [x] qualidade · [x] segurança · `src/shared/dates/index.ts`
- [x] qualidade · [x] segurança · `src/shared/dates/month-key.ts`
- [x] qualidade · [x] segurança · `src/shared/dates/us-calendar.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/dates/us-calendar.ts`

### src/shared/finance

- [x] qualidade · [x] segurança · `src/shared/finance/decimal.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/finance/decimal.ts`
- [x] qualidade · [x] segurança · `src/shared/finance/index.ts`
- [x] qualidade · [x] segurança · `src/shared/finance/metrics.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/finance/metrics.ts`
- [x] qualidade · [x] segurança · `src/shared/finance/performance.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/finance/performance.ts`

### src/shared/format

- [x] qualidade · [x] segurança · `src/shared/format/dates.ts`
- [x] qualidade · [x] segurança · `src/shared/format/index.ts`
- [x] qualidade · [x] segurança · `src/shared/format/money.ts`
- [x] qualidade · [x] segurança · `src/shared/format/months.ts`
- [x] qualidade · [x] segurança · `src/shared/format/percent.ts`
- [x] qualidade · [x] segurança · `src/shared/format/text.ts`
- [x] qualidade · [x] segurança · `src/shared/format/values.ts`

### src/shared/investor-profile

- [x] qualidade · [x] segurança · `src/shared/investor-profile/index.ts`
- [x] qualidade · [x] segurança · `src/shared/investor-profile/questionnaire.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/investor-profile/questionnaire.ts`

### src/shared/money

- [x] qualidade · [x] segurança · `src/shared/money/index.ts`
- [x] qualidade · [x] segurança · `src/shared/money/money.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/money/money.ts`

### src/shared/notifications

- [x] qualidade · [x] segurança · `src/shared/notifications/index.ts`
- [x] qualidade · [x] segurança · `src/shared/notifications/templates.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/notifications/templates.ts`

### src/shared/phone

- [x] qualidade · [x] segurança · `src/shared/phone/index.ts`
- [x] qualidade · [x] segurança · `src/shared/phone/phone.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/phone/phone.ts`

### src/shared/planned-expenses

- [x] qualidade · [x] segurança · `src/shared/planned-expenses/detect.ts`
- [x] qualidade · [x] segurança · `src/shared/planned-expenses/index.ts`
- [x] qualidade · [x] segurança · `src/shared/planned-expenses/planned-expenses.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/planned-expenses/projection.ts`

### src/shared/plans

- [x] qualidade · [x] segurança · `src/shared/plans/catalog.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/plans/catalog.ts`
- [x] qualidade · [x] segurança · `src/shared/plans/index.ts`
- [x] qualidade · [x] segurança · `src/shared/plans/texts.ts`

### src/shared/portfolio

- [x] qualidade · [x] segurança · `src/shared/portfolio/allocation.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/portfolio/allocation.ts`
- [x] qualidade · [x] segurança · `src/shared/portfolio/asset-classes.ts`
- [x] qualidade · [x] segurança · `src/shared/portfolio/duplicates.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/portfolio/duplicates.ts`
- [x] qualidade · [x] segurança · `src/shared/portfolio/evolution.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/portfolio/evolution.ts`
- [x] qualidade · [x] segurança · `src/shared/portfolio/exchanges.ts`
- [x] qualidade · [x] segurança · `src/shared/portfolio/index.ts`
- [x] qualidade · [x] segurança · `src/shared/portfolio/instruments.ts`
- [x] qualidade · [x] segurança · `src/shared/portfolio/movements.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/portfolio/movements.ts`
- [x] qualidade · [x] segurança · `src/shared/portfolio/valuation.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/portfolio/valuation.ts`

### src/shared/price-alerts

- [x] qualidade · [x] segurança · `src/shared/price-alerts/conditions.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/price-alerts/conditions.ts`
- [x] qualidade · [x] segurança · `src/shared/price-alerts/index.ts`

### src/shared/reports

- [x] qualidade · [x] segurança · `src/shared/reports/builders.ts`
- [x] qualidade · [x] segurança · `src/shared/reports/csv.ts`
- [x] qualidade · [x] segurança · `src/shared/reports/index.ts`
- [x] qualidade · [x] segurança · `src/shared/reports/labels.ts`
- [x] qualidade · [x] segurança · `src/shared/reports/pdf.ts`
- [x] qualidade · [x] segurança · `src/shared/reports/reports.spec.ts`

### src/shared/schemas

- [x] qualidade · [x] segurança · `src/shared/schemas/account-deletion.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/accounts.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/anomalies.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/belongings.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/budgets.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/categories.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/chat.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/common.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/dashboard.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/goals.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/health.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/index.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/insights.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/investments.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/investor-profile.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/layouts.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/market.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/notifications.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/onboarding.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/pagination.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/planned-expenses.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/plans.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/price-alerts.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/reports.schema.ts`

### src/shared/schemas/screens

- [x] qualidade · [x] segurança · `src/shared/schemas/screens/account.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/alerts.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/allocation.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/assets.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/belongings.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/budgets.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/formatted.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/goals.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/home.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/index.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/investments.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/investor-profile.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/notifications.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/planned-expenses.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/plans.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/report.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/simulator.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/spending.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/subscriptions.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/screens/transactions.schema.ts`

### src/shared/schemas

- [x] qualidade · [x] segurança · `src/shared/schemas/simulations.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/subscriptions.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/transactions.schema.ts`
- [x] qualidade · [x] segurança · `src/shared/schemas/users.schema.ts`

### src/shared/simulations

- [x] qualidade · [x] segurança · `src/shared/simulations/assumptions.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/simulations/assumptions.ts`
- [x] qualidade · [x] segurança · `src/shared/simulations/goal-progress.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/simulations/goal-progress.ts`
- [x] qualidade · [x] segurança · `src/shared/simulations/index.ts`
- [x] qualidade · [x] segurança · `src/shared/simulations/modes.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/simulations/modes.ts`
- [x] qualidade · [x] segurança · `src/shared/simulations/projection.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/simulations/projection.ts`
- [x] qualidade · [x] segurança · `src/shared/simulations/texts.ts`

### src/shared/spending

- [x] qualidade · [x] segurança · `src/shared/spending/history.ts`
- [x] qualidade · [x] segurança · `src/shared/spending/index.ts`
- [x] qualidade · [x] segurança · `src/shared/spending/insights.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/spending/insights.ts`
- [x] qualidade · [x] segurança · `src/shared/spending/spending.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/spending/spending.ts`

### src/shared/subscriptions

- [x] qualidade · [x] segurança · `src/shared/subscriptions/detect.spec.ts`
- [x] qualidade · [x] segurança · `src/shared/subscriptions/detect.ts`
- [x] qualidade · [x] segurança · `src/shared/subscriptions/index.ts`

### src

- [x] qualidade · [x] segurança · `src/worker.module.ts`
- [x] qualidade · [x] segurança · `src/worker.ts`

### supabase

- [x] qualidade · [x] segurança · `supabase/.gitignore`
- [x] qualidade · [x] segurança · `supabase/config.toml`

### test

- [x] qualidade · [x] segurança · `test/access-control.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/account-deletion.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/accounts.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/anomalies.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/budgets.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/categories.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/category-rules-apply.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/chat.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/consent-expiry.e2e-spec.ts`

### test/contract

- [x] qualidade · [x] segurança · `test/contract/twelve-data.contract-spec.ts`

### test

- [x] qualidade · [x] segurança · `test/dashboard.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/data-api.e2e-spec.ts`

### test/fixtures/anthropic

- [x] qualidade · [x] segurança · `test/fixtures/anthropic/message-stream.json`

### test/fixtures/brapi

- [x] qualidade · [x] segurança · `test/fixtures/brapi/balance-sheet-petr4.json`
- [x] qualidade · [x] segurança · `test/fixtures/brapi/crypto-available.json`
- [x] qualidade · [x] segurança · `test/fixtures/brapi/crypto-btc.json`
- [x] qualidade · [x] segurança · `test/fixtures/brapi/currency-historical-usd-brl.json`
- [x] qualidade · [x] segurança · `test/fixtures/brapi/currency-usd-brl.json`
- [x] qualidade · [x] segurança · `test/fixtures/brapi/dividends-petr4.json`
- [x] qualidade · [x] segurança · `test/fixtures/brapi/historical-petr4.json`
- [x] qualidade · [x] segurança · `test/fixtures/brapi/macro-cdi.json`
- [x] qualidade · [x] segurança · `test/fixtures/brapi/macro-ipca12m.json`
- [x] qualidade · [x] segurança · `test/fixtures/brapi/macro-selic.json`
- [x] qualidade · [x] segurança · `test/fixtures/brapi/quote-petr4.json`
- [x] qualidade · [x] segurança · `test/fixtures/brapi/quote-vale3-itub4.json`
- [x] qualidade · [x] segurança · `test/fixtures/brapi/tickers-page-1.json`
- [x] qualidade · [x] segurança · `test/fixtures/brapi/tickers-page-2.json`
- [x] qualidade · [x] segurança · `test/fixtures/brapi/tickers-search-petr.json`

### test/fixtures/expo

- [x] qualidade · [x] segurança · `test/fixtures/expo/receipts.json`
- [x] qualidade · [x] segurança · `test/fixtures/expo/send-ok-and-unregistered.json`
- [x] qualidade · [x] segurança · `test/fixtures/expo/too-many-notifications.json`

### test/fixtures

- [x] qualidade · [x] segurança · `test/fixtures/index.ts`

### test/fixtures/resend

- [x] qualidade · [x] segurança · `test/fixtures/resend/rate-limit.json`
- [x] qualidade · [x] segurança · `test/fixtures/resend/send-ok.json`

### test/fixtures/twelve-data

- [x] qualidade · [x] segurança · `test/fixtures/twelve-data/error-404-symbol.json`
- [x] qualidade · [x] segurança · `test/fixtures/twelve-data/error-429.json`
- [x] qualidade · [x] segurança · `test/fixtures/twelve-data/quote-aapl.json`
- [x] qualidade · [x] segurança · `test/fixtures/twelve-data/quote-nulls.json`
- [x] qualidade · [x] segurança · `test/fixtures/twelve-data/quote-spy.json`
- [x] qualidade · [x] segurança · `test/fixtures/twelve-data/symbol-search-aapl.json`
- [x] qualidade · [x] segurança · `test/fixtures/twelve-data/symbol-search-spy.json`

### test

- [x] qualidade · [x] segurança · `test/goals.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/health.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/insights.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/investments.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/layouts.e2e-spec.ts`

### test/manual

- [x] qualidade · [x] segurança · `test/manual/ai-real.manual-spec.ts`

### test

- [x] qualidade · [x] segurança · `test/market.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/me.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/notifications-inbox.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/notifications.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/onboarding-profile.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/planned-expenses.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/plans.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/pooler.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/price-alerts.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/queue.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/reports.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/schema-health.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/screens.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/seeders.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/setup-env.ts`
- [x] qualidade · [x] segurança · `test/simulations-spending.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/simulations.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/subscriptions.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/transactions-contract.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/transactions.e2e-spec.ts`
- [x] qualidade · [x] segurança · `test/us-quotes.e2e-spec.ts`

### test/utils

- [x] qualidade · [x] segurança · `test/utils/catalog.ts`
- [x] qualidade · [x] segurança · `test/utils/dev-seed.ts`
- [x] qualidade · [x] segurança · `test/utils/fixture-fetch.ts`
- [x] qualidade · [x] segurança · `test/utils/market.ts`
- [x] qualidade · [x] segurança · `test/utils/reports.ts`
- [x] qualidade · [x] segurança · `test/utils/simulations.ts`
- [x] qualidade · [x] segurança · `test/utils/spending.ts`
- [x] qualidade · [x] segurança · `test/utils/sse.ts`
- [x] qualidade · [x] segurança · `test/utils/test-app.ts`

### raiz

- [x] qualidade · [x] segurança · `tsconfig.build.json`
- [x] qualidade · [x] segurança · `tsconfig.json`
