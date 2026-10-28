ALTER TABLE "plan_subscriptions" ADD COLUMN "billing_period" text DEFAULT 'monthly' NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_subscriptions" ADD COLUMN "pending_billing_period" text;--> statement-breakpoint
ALTER TABLE "plan_subscriptions" ADD COLUMN "started_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_subscriptions" ADD COLUMN "ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "plan_subscriptions" ADD CONSTRAINT "plan_subscriptions_billing_period_check" CHECK ("plan_subscriptions"."billing_period" in ('monthly', 'annual'));--> statement-breakpoint
ALTER TABLE "plan_subscriptions" ADD CONSTRAINT "plan_subscriptions_pending_billing_period_check" CHECK ("plan_subscriptions"."pending_billing_period" is null or "plan_subscriptions"."pending_billing_period" in ('monthly', 'annual'));--> statement-breakpoint
-- Assinaturas que já existiam começaram quando foram criadas (não na data desta migração).
UPDATE "plan_subscriptions" SET "started_at" = "created_at";
