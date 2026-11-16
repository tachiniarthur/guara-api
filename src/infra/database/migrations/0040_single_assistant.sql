-- Assistente único (16/11/2026): o chat passa a ser só o Lobo Guará. Sai a escolha de
-- assistentes do plano (`plan_assistants`), quem respondeu e quem encaminhou em cada mensagem
-- (`chat_messages.assistant`/`called_by`), o assistente de cada chamada em `ai_usage`, o status
-- `unavailable` (assistente ainda não disponível) e a etapa `assistants_and_channels` do
-- onboarding, que vira `notification_channels`.
DROP POLICY "plan_assistants_select_own" ON "plan_assistants" CASCADE;--> statement-breakpoint
DROP POLICY "plan_assistants_insert_own" ON "plan_assistants" CASCADE;--> statement-breakpoint
DROP POLICY "plan_assistants_update_own" ON "plan_assistants" CASCADE;--> statement-breakpoint
DROP POLICY "plan_assistants_delete_own" ON "plan_assistants" CASCADE;--> statement-breakpoint
DROP TABLE "plan_assistants" CASCADE;--> statement-breakpoint
ALTER TABLE "chat_messages" DROP CONSTRAINT "chat_messages_status_check";--> statement-breakpoint
ALTER TABLE "onboarding_steps" DROP CONSTRAINT "onboarding_steps_step_check";--> statement-breakpoint
UPDATE "chat_messages" SET "status" = 'error' WHERE "status" = 'unavailable';--> statement-breakpoint
UPDATE "onboarding_steps" SET "step" = 'notification_channels' WHERE "step" = 'assistants_and_channels';--> statement-breakpoint
ALTER TABLE "ai_usage" DROP COLUMN "assistant";--> statement-breakpoint
ALTER TABLE "chat_messages" DROP COLUMN "assistant";--> statement-breakpoint
ALTER TABLE "chat_messages" DROP COLUMN "called_by";--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_status_check" CHECK ("chat_messages"."status" in ('complete', 'interrupted', 'truncated', 'limit_reached', 'refused', 'error'));--> statement-breakpoint
ALTER TABLE "onboarding_steps" ADD CONSTRAINT "onboarding_steps_step_check" CHECK ("onboarding_steps"."step" in ('bank_connection', 'investor_profile', 'notification_channels'));