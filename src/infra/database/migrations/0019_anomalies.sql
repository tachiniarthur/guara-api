CREATE TABLE "unusual_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"reasons" text[] NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"notification_id" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "unusual_transactions_transaction_id_key" UNIQUE("transaction_id"),
	CONSTRAINT "unusual_transactions_reasons_check" CHECK (cardinality("unusual_transactions"."reasons") >= 1 and "unusual_transactions"."reasons" <@ array['amount', 'night', 'new_category', 'duplicate']::text[]),
	CONSTRAINT "unusual_transactions_status_check" CHECK ("unusual_transactions"."status" in ('pending', 'recognized', 'not_recognized')),
	CONSTRAINT "unusual_transactions_resolved_check" CHECK (("unusual_transactions"."status" = 'pending') = ("unusual_transactions"."resolved_at" is null))
);
--> statement-breakpoint
ALTER TABLE "unusual_transactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_type_check";--> statement-breakpoint
ALTER TABLE "notification_settings" ADD COLUMN "unusual_spending_alerts_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "unusual_transactions" ADD CONSTRAINT "unusual_transactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unusual_transactions" ADD CONSTRAINT "unusual_transactions_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unusual_transactions" ADD CONSTRAINT "unusual_transactions_notification_id_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "unusual_transactions_user_id_status_idx" ON "unusual_transactions" USING btree ("user_id","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "unusual_transactions_notification_id_idx" ON "unusual_transactions" USING btree ("notification_id");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_check" CHECK ("notifications"."type" in ('price_alert_triggered', 'test', 'budget_threshold_reached', 'budget_exceeded', 'unusual_transaction'));--> statement-breakpoint
CREATE POLICY "unusual_transactions_select_own" ON "unusual_transactions" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("unusual_transactions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "unusual_transactions_insert_own" ON "unusual_transactions" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("unusual_transactions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "unusual_transactions_update_own" ON "unusual_transactions" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("unusual_transactions"."user_id" = (select auth.uid())) WITH CHECK ("unusual_transactions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "unusual_transactions_delete_own" ON "unusual_transactions" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("unusual_transactions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "unusual_transactions_insert_parent_own" ON "unusual_transactions" AS RESTRICTIVE FOR INSERT TO "guara_api" WITH CHECK (exists (select 1 from public.transactions p where p.id = "unusual_transactions"."transaction_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "unusual_transactions_update_parent_own" ON "unusual_transactions" AS RESTRICTIVE FOR UPDATE TO "guara_api" WITH CHECK (exists (select 1 from public.transactions p where p.id = "unusual_transactions"."transaction_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
-- Escrito à mão: trigger de updated_at e permissões. O worker grava as compras marcadas; pela
-- API o usuário só lê e responde (status).
CREATE TRIGGER "unusual_transactions_set_updated_at" BEFORE UPDATE ON "unusual_transactions" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
GRANT SELECT, UPDATE ON TABLE "unusual_transactions" TO guara_api;
