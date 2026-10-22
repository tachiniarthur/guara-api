-- Papel próprio da API. O withUser() faz `set local role guara_api`; anon e authenticated, os
-- papéis que o PostgREST e o GraphQL do Supabase usam, ficam sem nenhum privilégio no public.
-- NOLOGIN: só se chega a ele pelo usuário da DATABASE_URL (quem roda esta migração), que pode
-- virar guara_api (SET) sem herdar os privilégios dele (INHERIT FALSE).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'guara_api') THEN
    CREATE ROLE guara_api NOLOGIN;
  END IF;
  EXECUTE format('GRANT guara_api TO %I WITH SET TRUE, INHERIT FALSE', current_user);
END $$;--> statement-breakpoint
-- auth.uid() precisa de USAGE no schema auth, que o Supabase dá a authenticated e que o postgres
-- não consegue repassar. guara_api herda de authenticated (INHERIT) sem poder virar
-- authenticated (SET FALSE). Por isso authenticated não pode ter nada no public: o teste de
-- saúde do schema garante.
GRANT authenticated TO guara_api WITH INHERIT TRUE, SET FALSE;--> statement-breakpoint
-- As policies passam de authenticated para guara_api (geradas pelo drizzle-kit).
ALTER POLICY "belongings_select_own" ON "belongings" TO guara_api USING ("belongings"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "belongings_insert_own" ON "belongings" TO guara_api WITH CHECK ("belongings"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "belongings_update_own" ON "belongings" TO guara_api USING ("belongings"."user_id" = (select auth.uid())) WITH CHECK ("belongings"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "belongings_delete_own" ON "belongings" TO guara_api USING ("belongings"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "investment_movements_select_own" ON "investment_movements" TO guara_api USING ("investment_movements"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "investment_movements_insert_own" ON "investment_movements" TO guara_api WITH CHECK ("investment_movements"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "investment_movements_update_own" ON "investment_movements" TO guara_api USING ("investment_movements"."user_id" = (select auth.uid())) WITH CHECK ("investment_movements"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "investment_movements_delete_own" ON "investment_movements" TO guara_api USING ("investment_movements"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "investment_movements_insert_parent_own" ON "investment_movements" TO guara_api WITH CHECK (exists (select 1 from public.investment_positions p where p.id = "investment_movements"."position_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
ALTER POLICY "investment_movements_update_parent_own" ON "investment_movements" TO guara_api WITH CHECK (exists (select 1 from public.investment_positions p where p.id = "investment_movements"."position_id" and p.user_id = (select auth.uid())));--> statement-breakpoint
ALTER POLICY "investment_positions_select_own" ON "investment_positions" TO guara_api USING ("investment_positions"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "investment_positions_insert_own" ON "investment_positions" TO guara_api WITH CHECK ("investment_positions"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "investment_positions_update_own" ON "investment_positions" TO guara_api USING ("investment_positions"."user_id" = (select auth.uid())) WITH CHECK ("investment_positions"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "investment_positions_delete_own" ON "investment_positions" TO guara_api USING ("investment_positions"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "portfolio_snapshots_select_own" ON "portfolio_snapshots" TO guara_api USING ("portfolio_snapshots"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "portfolio_snapshots_insert_own" ON "portfolio_snapshots" TO guara_api WITH CHECK ("portfolio_snapshots"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "portfolio_snapshots_update_own" ON "portfolio_snapshots" TO guara_api USING ("portfolio_snapshots"."user_id" = (select auth.uid())) WITH CHECK ("portfolio_snapshots"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "portfolio_snapshots_delete_own" ON "portfolio_snapshots" TO guara_api USING ("portfolio_snapshots"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "investor_profile_assessments_select_own" ON "investor_profile_assessments" TO guara_api USING ("investor_profile_assessments"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "investor_profile_assessments_insert_own" ON "investor_profile_assessments" TO guara_api WITH CHECK ("investor_profile_assessments"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "investor_profile_assessments_update_own" ON "investor_profile_assessments" TO guara_api USING ("investor_profile_assessments"."user_id" = (select auth.uid())) WITH CHECK ("investor_profile_assessments"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "investor_profile_assessments_delete_own" ON "investor_profile_assessments" TO guara_api USING ("investor_profile_assessments"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "asset_catalog_select_all" ON "asset_catalog" TO guara_api USING (true);--> statement-breakpoint
ALTER POLICY "notification_deliveries_select_own" ON "notification_deliveries" TO guara_api USING ("notification_deliveries"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "notification_deliveries_insert_own" ON "notification_deliveries" TO guara_api WITH CHECK ("notification_deliveries"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "notification_deliveries_update_own" ON "notification_deliveries" TO guara_api USING ("notification_deliveries"."user_id" = (select auth.uid())) WITH CHECK ("notification_deliveries"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "notification_deliveries_delete_own" ON "notification_deliveries" TO guara_api USING ("notification_deliveries"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "notification_settings_select_own" ON "notification_settings" TO guara_api USING ("notification_settings"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "notification_settings_insert_own" ON "notification_settings" TO guara_api WITH CHECK ("notification_settings"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "notification_settings_update_own" ON "notification_settings" TO guara_api USING ("notification_settings"."user_id" = (select auth.uid())) WITH CHECK ("notification_settings"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "notification_settings_delete_own" ON "notification_settings" TO guara_api USING ("notification_settings"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "notifications_select_own" ON "notifications" TO guara_api USING ("notifications"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "notifications_insert_own" ON "notifications" TO guara_api WITH CHECK ("notifications"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "notifications_update_own" ON "notifications" TO guara_api USING ("notifications"."user_id" = (select auth.uid())) WITH CHECK ("notifications"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "notifications_delete_own" ON "notifications" TO guara_api USING ("notifications"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "user_devices_select_own" ON "user_devices" TO guara_api USING ("user_devices"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "user_devices_insert_own" ON "user_devices" TO guara_api WITH CHECK ("user_devices"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "user_devices_update_own" ON "user_devices" TO guara_api USING ("user_devices"."user_id" = (select auth.uid())) WITH CHECK ("user_devices"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "user_devices_delete_own" ON "user_devices" TO guara_api USING ("user_devices"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "onboarding_steps_select_own" ON "onboarding_steps" TO guara_api USING ("onboarding_steps"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "onboarding_steps_insert_own" ON "onboarding_steps" TO guara_api WITH CHECK ("onboarding_steps"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "onboarding_steps_update_own" ON "onboarding_steps" TO guara_api USING ("onboarding_steps"."user_id" = (select auth.uid())) WITH CHECK ("onboarding_steps"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "onboarding_steps_delete_own" ON "onboarding_steps" TO guara_api USING ("onboarding_steps"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "price_alerts_select_own" ON "price_alerts" TO guara_api USING ("price_alerts"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "price_alerts_insert_own" ON "price_alerts" TO guara_api WITH CHECK ("price_alerts"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "price_alerts_update_own" ON "price_alerts" TO guara_api USING ("price_alerts"."user_id" = (select auth.uid())) WITH CHECK ("price_alerts"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "price_alerts_delete_own" ON "price_alerts" TO guara_api USING ("price_alerts"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "profiles_select_own" ON "profiles" TO guara_api USING ("profiles"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "profiles_insert_own" ON "profiles" TO guara_api WITH CHECK ("profiles"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "profiles_update_own" ON "profiles" TO guara_api USING ("profiles"."user_id" = (select auth.uid())) WITH CHECK ("profiles"."user_id" = (select auth.uid()));--> statement-breakpoint
ALTER POLICY "profiles_delete_own" ON "profiles" TO guara_api USING ("profiles"."user_id" = (select auth.uid()));--> statement-breakpoint
-- Mesmos grants que authenticated tinha (fases 1 a 5), agora para guara_api.
GRANT USAGE ON SCHEMA public TO guara_api;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "profiles", "user_devices", "notification_settings", "onboarding_steps", "notifications", "investment_positions", "belongings", "price_alerts" TO guara_api;--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "investor_profile_assessments", "investment_movements" TO guara_api;--> statement-breakpoint
GRANT SELECT ON TABLE "asset_catalog", "notification_deliveries", "portfolio_snapshots" TO guara_api;--> statement-breakpoint
-- Os papéis do PostgREST perdem tudo no public: tabelas, views, sequências e funções. Função de
-- trigger (set_updated_at, price_alerts_guard) não precisa de EXECUTE para disparar.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated, service_role;--> statement-breakpoint
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated, service_role;--> statement-breakpoint
REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM PUBLIC, anon, authenticated, service_role;--> statement-breakpoint
-- claim_push_token (0001, security definer): continua necessária, porque o RLS não deixa
-- guara_api apagar o token de outra conta. Antes o authenticated podia chamá-la pelo RPC do
-- PostgREST; agora só guara_api executa, e o auth.uid() dela vem das claims que o withUser()
-- grava a partir do JWT já verificado pela API.
GRANT EXECUTE ON FUNCTION public.claim_push_token(text) TO guara_api;--> statement-breakpoint
-- Default privileges do Supabase: o que o usuário da migração criar no public não nasce mais
-- com grant para anon, authenticated e service_role. O último vale para qualquer schema:
-- função nova não é mais executável por PUBLIC; dê EXECUTE para guara_api na migração.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated, service_role;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated, service_role;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;--> statement-breakpoint
-- Guarda dos alertas (0008): agora quem não pode mexer em status e disparo é guara_api.
CREATE OR REPLACE FUNCTION public.price_alerts_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user = 'guara_api' THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.status <> 'active' OR NEW.triggered_at IS NOT NULL OR NEW.triggered_price_cents IS NOT NULL THEN
        RAISE EXCEPTION 'price_alerts: status e disparo são do worker' USING ERRCODE = '42501';
      END IF;
    ELSIF NEW.status IS DISTINCT FROM OLD.status OR NEW.triggered_at IS DISTINCT FROM OLD.triggered_at
      OR NEW.triggered_price_cents IS DISTINCT FROM OLD.triggered_price_cents OR NEW.symbol IS DISTINCT FROM OLD.symbol THEN
      RAISE EXCEPTION 'price_alerts: só direção e alvo podem mudar' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END; $$;
