CREATE TABLE "planned_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"category_id" text,
	"start_month" date NOT NULL,
	"end_month" date,
	"source" text NOT NULL,
	"merchant_key" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planned_expenses_user_merchant_key" UNIQUE("user_id","merchant_key"),
	CONSTRAINT "planned_expenses_amount_check" CHECK ("planned_expenses"."amount_cents" > 0),
	CONSTRAINT "planned_expenses_name_check" CHECK (char_length("planned_expenses"."name") between 1 and 80),
	CONSTRAINT "planned_expenses_months_check" CHECK (extract(day from "planned_expenses"."start_month") = 1 and ("planned_expenses"."end_month" is null or (extract(day from "planned_expenses"."end_month") = 1 and "planned_expenses"."end_month" >= "planned_expenses"."start_month"))),
	CONSTRAINT "planned_expenses_source_check" CHECK ("planned_expenses"."source" in ('manual', 'detected')),
	CONSTRAINT "planned_expenses_merchant_key_check" CHECK (("planned_expenses"."source" = 'detected') = ("planned_expenses"."merchant_key" is not null)),
	CONSTRAINT "planned_expenses_status_check" CHECK ("planned_expenses"."status" in ('active', 'dismissed'))
);
--> statement-breakpoint
ALTER TABLE "planned_expenses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "planned_expenses" ADD CONSTRAINT "planned_expenses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_expenses" ADD CONSTRAINT "planned_expenses_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "planned_expenses_user_id_status_idx" ON "planned_expenses" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "planned_expenses_category_id_idx" ON "planned_expenses" USING btree ("category_id");--> statement-breakpoint
CREATE POLICY "planned_expenses_select_own" ON "planned_expenses" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("planned_expenses"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "planned_expenses_insert_own" ON "planned_expenses" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("planned_expenses"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "planned_expenses_update_own" ON "planned_expenses" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("planned_expenses"."user_id" = (select auth.uid())) WITH CHECK ("planned_expenses"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "planned_expenses_delete_own" ON "planned_expenses" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("planned_expenses"."user_id" = (select auth.uid()));--> statement-breakpoint
-- Escrito à mão. Tabela de usuário: trigger de updated_at e grants para o papel da API.
CREATE TRIGGER "planned_expenses_set_updated_at" BEFORE UPDATE ON "planned_expenses" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "planned_expenses" TO guara_api;
