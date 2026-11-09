CREATE TABLE "ui_layouts" (
	"user_id" uuid NOT NULL,
	"screen" text NOT NULL,
	"version" integer NOT NULL,
	"blocks" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ui_layouts_pkey" PRIMARY KEY("user_id","screen"),
	CONSTRAINT "ui_layouts_screen_check" CHECK ("ui_layouts"."screen" in ('home', 'spending')),
	CONSTRAINT "ui_layouts_version_check" CHECK ("ui_layouts"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "ui_layouts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ui_layouts" ADD CONSTRAINT "ui_layouts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "ui_layouts_select_own" ON "ui_layouts" AS PERMISSIVE FOR SELECT TO "guara_api" USING ("ui_layouts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "ui_layouts_insert_own" ON "ui_layouts" AS PERMISSIVE FOR INSERT TO "guara_api" WITH CHECK ("ui_layouts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "ui_layouts_update_own" ON "ui_layouts" AS PERMISSIVE FOR UPDATE TO "guara_api" USING ("ui_layouts"."user_id" = (select auth.uid())) WITH CHECK ("ui_layouts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "ui_layouts_delete_own" ON "ui_layouts" AS PERMISSIVE FOR DELETE TO "guara_api" USING ("ui_layouts"."user_id" = (select auth.uid()));--> statement-breakpoint
-- Escrito à mão. Tabela de usuário: trigger de updated_at e grants para o papel da API.
CREATE TRIGGER "ui_layouts_set_updated_at" BEFORE UPDATE ON "ui_layouts" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ui_layouts" TO guara_api;
