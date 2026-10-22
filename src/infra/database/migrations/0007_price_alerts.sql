CREATE TABLE "price_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"direction" text NOT NULL,
	"target_price_cents" bigint NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"triggered_at" timestamp with time zone,
	"triggered_price_cents" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_alerts_direction_check" CHECK ("price_alerts"."direction" in ('buy', 'sell')),
	CONSTRAINT "price_alerts_status_check" CHECK ("price_alerts"."status" in ('active', 'triggered')),
	CONSTRAINT "price_alerts_target_check" CHECK ("price_alerts"."target_price_cents" > 0),
	CONSTRAINT "price_alerts_triggered_check" CHECK (("price_alerts"."status" = 'triggered') = ("price_alerts"."triggered_at" is not null and "price_alerts"."triggered_price_cents" is not null))
);
--> statement-breakpoint
ALTER TABLE "price_alerts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "price_alerts" ADD CONSTRAINT "price_alerts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "price_alerts_user_id_created_at_idx" ON "price_alerts" USING btree ("user_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "price_alerts_active_symbol_idx" ON "price_alerts" USING btree ("symbol") WHERE "price_alerts"."status" = 'active';--> statement-breakpoint
CREATE POLICY "price_alerts_select_own" ON "price_alerts" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("price_alerts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "price_alerts_insert_own" ON "price_alerts" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("price_alerts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "price_alerts_update_own" ON "price_alerts" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("price_alerts"."user_id" = (select auth.uid())) WITH CHECK ("price_alerts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "price_alerts_delete_own" ON "price_alerts" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("price_alerts"."user_id" = (select auth.uid()));--> statement-breakpoint
-- ---------------------------------------------------------------------------------------------
-- Escrito à mão (o drizzle-kit não gera): trigger de updated_at e permissões.
-- O disparo (status, triggered_*) é do worker; pelo HTTP o service só cria, edita alerta ativo
-- e apaga. authenticated tem as quatro operações nas próprias linhas (RLS).
-- ---------------------------------------------------------------------------------------------
CREATE TRIGGER "price_alerts_set_updated_at" BEFORE UPDATE ON "price_alerts" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
REVOKE ALL ON TABLE "price_alerts" FROM authenticated, anon;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "price_alerts" TO authenticated;
