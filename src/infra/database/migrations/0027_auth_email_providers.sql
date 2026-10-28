-- "Criar conta" com um e-mail que já tem conta (ex.: criada pelo Google): o Supabase manda um
-- código de ENTRADA sem avisar. A API precisa perguntar antes se o e-mail já tem conta, mas o
-- guara_api não lê o schema auth. Esta função `security definer`, bem restrita, responde só
-- isso:
--   - recebe o e-mail e devolve os meios de entrada da conta ('email', 'google', 'apple'), ou
--     vazio se não há conta confirmada (um "Criar conta" abandonado antes do código não conta);
--   - não devolve id, nome nem nada além dos provedores;
--   - search_path vazio (todo nome qualificado) e execução só para guara_api.
CREATE OR REPLACE FUNCTION public.auth_email_providers(p_email text) RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
	SELECT coalesce(array_agg(DISTINCT i.provider ORDER BY i.provider), '{}'::text[])
	FROM auth.users u
	JOIN auth.identities i ON i.user_id = u.id
	WHERE lower(u.email) = lower(trim(p_email))
		AND u.deleted_at IS NULL
		AND (u.email_confirmed_at IS NOT NULL OR i.provider <> 'email');
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.auth_email_providers(text) FROM PUBLIC, anon, authenticated, service_role;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.auth_email_providers(text) TO guara_api;
