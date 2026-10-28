-- Valores gravados no banco: inglês, minúsculo e snake_case (decisão de 28/10/2026). O
-- Quero-quero era o único id com hífen ("quero-quero") e passa a "quero_quero" em todo lugar
-- que guarda o id de um assistente.
ALTER TABLE "plan_assistants" DROP CONSTRAINT "plan_assistants_assistant_check";--> statement-breakpoint
UPDATE "plan_assistants" SET "assistant" = 'quero_quero' WHERE "assistant" = 'quero-quero';--> statement-breakpoint
UPDATE "chat_messages" SET "assistant" = 'quero_quero' WHERE "assistant" = 'quero-quero';--> statement-breakpoint
UPDATE "chat_messages" SET "called_by" = 'quero_quero' WHERE "called_by" = 'quero-quero';--> statement-breakpoint
UPDATE "chat_messages" SET "blocks" = replace("blocks"::text, '"quero-quero"', '"quero_quero"')::jsonb WHERE "blocks"::text LIKE '%"quero-quero"%';--> statement-breakpoint
UPDATE "ai_usage" SET "assistant" = 'quero_quero' WHERE "assistant" = 'quero-quero';--> statement-breakpoint
ALTER TABLE "plan_assistants" ADD CONSTRAINT "plan_assistants_assistant_check" CHECK ("plan_assistants"."assistant" in ('capivara', 'pacu', 'caramelo', 'onca', 'tamandua', 'quero_quero'));
