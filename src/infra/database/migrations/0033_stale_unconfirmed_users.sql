-- Limpeza de cadastros abandonados: o "Criar conta" cria o usuário no Supabase Auth antes do
-- código de 6 dígitos, e quem nunca confirma fica lá para sempre. O worker apaga esses usuários
-- (pela API de administração do Supabase) e esta função diz quais são, com as mesmas regras da
-- `auth_email_providers` (0027): `security definer`, search_path vazio, execução só da API.
--   - nunca confirmou o e-mail nem o telefone, não é anônimo e não foi apagado;
--   - foi criado há mais de `p_days` dias;
--   - por garantia, não tem perfil no Guará (perfil só existe depois do código).
-- Devolve só os ids, no máximo `p_limit` por vez (os mais antigos primeiro).
CREATE OR REPLACE FUNCTION public.stale_unconfirmed_users(p_days integer, p_limit integer)
RETURNS TABLE (id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
	SELECT u.id
	FROM auth.users u
	WHERE u.email_confirmed_at IS NULL
		AND u.phone_confirmed_at IS NULL
		AND u.deleted_at IS NULL
		AND coalesce(u.is_anonymous, false) = false
		AND u.created_at < now() - make_interval(days => p_days)
		AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = u.id)
	ORDER BY u.created_at
	LIMIT p_limit;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.stale_unconfirmed_users(integer, integer) FROM PUBLIC, anon, authenticated, service_role;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.stale_unconfirmed_users(integer, integer) TO guara_api;
