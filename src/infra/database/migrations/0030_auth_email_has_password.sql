-- "Criar conta" com um e-mail que já tem conta: o "Entrar" precisa saber se ela tem senha. Contas
-- criadas antes da senha (só com o código no e-mail) aparecem com o provedor 'email' como as
-- outras, mas não têm senha; para elas o caminho é "Esqueci minha senha". Mesmas regras da
-- `auth_email_providers` (0027): só um booleano, search_path vazio, execução só para guara_api.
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
	);
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.auth_email_has_password(text) FROM PUBLIC, anon, authenticated, service_role;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.auth_email_has_password(text) TO guara_api;
