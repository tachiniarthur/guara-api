CREATE TABLE "report_exports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"format" text NOT NULL,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"storage_path" text,
	"file_name" text,
	"size_bytes" bigint,
	"error" text,
	"ready_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_exports_type_check" CHECK ("report_exports"."type" in ('transactions', 'monthly_spending', 'portfolio', 'full_export')),
	CONSTRAINT "report_exports_format_check" CHECK ("report_exports"."format" in ('csv', 'pdf', 'json')),
	CONSTRAINT "report_exports_type_format_check" CHECK (("report_exports"."type" = 'transactions' and "report_exports"."format" = 'csv')
        or ("report_exports"."type" in ('monthly_spending', 'portfolio') and "report_exports"."format" in ('csv', 'pdf'))
        or ("report_exports"."type" = 'full_export' and "report_exports"."format" = 'json')),
	CONSTRAINT "report_exports_status_check" CHECK ("report_exports"."status" in ('queued', 'processing', 'ready', 'failed', 'expired')),
	CONSTRAINT "report_exports_ready_check" CHECK (("report_exports"."status" = 'ready') = ("report_exports"."storage_path" is not null)
        and ("report_exports"."status" <> 'ready' or ("report_exports"."size_bytes" is not null and "report_exports"."expires_at" is not null and "report_exports"."ready_at" is not null)))
);
--> statement-breakpoint
ALTER TABLE "report_exports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_type_check";--> statement-breakpoint
ALTER TABLE "report_exports" ADD CONSTRAINT "report_exports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "report_exports_user_id_created_at_idx" ON "report_exports" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "report_exports_expires_at_idx" ON "report_exports" USING btree ("expires_at") WHERE "report_exports"."status" = 'ready';--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_check" CHECK ("notifications"."type" in ('price_alert_triggered', 'test', 'budget_threshold_reached', 'budget_exceeded', 'unusual_transaction', 'report_ready'));--> statement-breakpoint
CREATE POLICY "report_exports_select_own" ON "report_exports" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("report_exports"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "report_exports_insert_own" ON "report_exports" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("report_exports"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "report_exports_update_own" ON "report_exports" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("report_exports"."user_id" = (select auth.uid())) WITH CHECK ("report_exports"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "report_exports_delete_own" ON "report_exports" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("report_exports"."user_id" = (select auth.uid()));--> statement-breakpoint
-- Escrito à mão: trigger de updated_at e permissões. A API cria, lê e apaga os pedidos; o
-- worker gera o arquivo e muda o status pela conexão de serviço.
CREATE TRIGGER "report_exports_set_updated_at" BEFORE UPDATE ON "report_exports" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON TABLE "report_exports" TO guara_api;
