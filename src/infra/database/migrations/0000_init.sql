CREATE TABLE "notification_settings" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"push_enabled" boolean DEFAULT true NOT NULL,
	"email_enabled" boolean DEFAULT true NOT NULL,
	"budget_alerts_enabled" boolean DEFAULT true NOT NULL,
	"price_alerts_enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notification_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "user_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"expo_push_token" text NOT NULL,
	"platform" text NOT NULL,
	"last_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_devices_user_id_expo_push_token_key" UNIQUE("user_id","expo_push_token"),
	CONSTRAINT "user_devices_platform_check" CHECK ("user_devices"."platform" in ('ios', 'android', 'web'))
);
--> statement-breakpoint
ALTER TABLE "user_devices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"display_name" text,
	"avatar_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_devices" ADD CONSTRAINT "user_devices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "notification_settings_select_own" ON "notification_settings" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("notification_settings"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "notification_settings_insert_own" ON "notification_settings" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("notification_settings"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "notification_settings_update_own" ON "notification_settings" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("notification_settings"."user_id" = (select auth.uid())) WITH CHECK ("notification_settings"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "notification_settings_delete_own" ON "notification_settings" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("notification_settings"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "user_devices_select_own" ON "user_devices" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("user_devices"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "user_devices_insert_own" ON "user_devices" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("user_devices"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "user_devices_update_own" ON "user_devices" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("user_devices"."user_id" = (select auth.uid())) WITH CHECK ("user_devices"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "user_devices_delete_own" ON "user_devices" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("user_devices"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "profiles_select_own" ON "profiles" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("profiles"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "profiles_insert_own" ON "profiles" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("profiles"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "profiles_update_own" ON "profiles" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("profiles"."user_id" = (select auth.uid())) WITH CHECK ("profiles"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "profiles_delete_own" ON "profiles" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("profiles"."user_id" = (select auth.uid()));--> statement-breakpoint
-- ---------------------------------------------------------------------------------------------
-- Escrito à mão (o drizzle-kit não gera): permissões e trigger de updated_at.
-- Toda tabela de usuário nova precisa repetir este bloco na migração em que for criada.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
	NEW.updated_at = now();
	RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "profiles_set_updated_at" BEFORE UPDATE ON "profiles" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER "user_devices_set_updated_at" BEFORE UPDATE ON "user_devices" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER "notification_settings_set_updated_at" BEFORE UPDATE ON "notification_settings" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
-- withUser() faz `set local role authenticated`: o papel precisa de uso do schema e das
-- permissões de tabela. O RLS (policies acima) restringe às linhas do próprio usuário.
GRANT USAGE ON SCHEMA public TO authenticated;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "profiles", "user_devices", "notification_settings" TO authenticated;--> statement-breakpoint
-- Os privilégios padrão do Supabase também dão TRUNCATE/REFERENCES/TRIGGER. TRUNCATE ignora o RLS.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE "profiles", "user_devices", "notification_settings" FROM authenticated;--> statement-breakpoint
-- O front nunca fala direto com o banco: o papel anon não tem nada nestas tabelas.
REVOKE ALL ON TABLE "profiles", "user_devices", "notification_settings" FROM anon;--> statement-breakpoint
-- A conexão de serviço (worker) usa o dono das tabelas e não depende destes grants.
GRANT EXECUTE ON FUNCTION public.set_updated_at() TO authenticated;
