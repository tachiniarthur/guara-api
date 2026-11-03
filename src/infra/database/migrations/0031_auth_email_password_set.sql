-- Correção da 0030: o Supabase grava uma senha aleatória (temporária) em toda conta criada só com
-- o código no e-mail, então `encrypted_password` preenchido não quer dizer que a pessoa escolheu
-- uma senha. O app e o site marcam `password_set` nos metadados do usuário quando a pessoa cria
-- a senha (cadastro, "Esqueci minha senha" e Meu perfil); a função passa a ler essa marca.
CREATE OR REPLACE FUNCTION public.auth_email_has_password(p_email text) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
	SELECT EXISTS (
		SELECT 1
		FROM auth.users u
		WHERE lower(u.email) = lower(trim(p_email))
			AND u.deleted_at IS NULL
			AND u.email_confirmed_at IS NOT NULL
			AND coalesce(u.encrypted_password, '') <> ''
			AND coalesce(u.raw_user_meta_data ->> 'password_set', '') = 'true'
	);
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.auth_email_has_password(text) FROM PUBLIC, anon, authenticated, service_role;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.auth_email_has_password(text) TO guara_api;
