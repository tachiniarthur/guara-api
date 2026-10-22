-- Escrito à mão. Pelo PostgREST (schema public exposto), authenticated poderia gravar direto o
-- status e os campos de disparo do próprio alerta. Quem dispara é o worker (conexão de
-- serviço); pelo papel authenticated, o alerta nasce ativo e só muda direção e alvo.
-- Grant por coluna não serve: o drizzle lista todas as colunas no INSERT (com DEFAULT).
CREATE FUNCTION public.price_alerts_guard() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = ''
AS $$
BEGIN
  IF current_user = 'authenticated' THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.status <> 'active' OR NEW.triggered_at IS NOT NULL OR NEW.triggered_price_cents IS NOT NULL THEN
        RAISE EXCEPTION 'price_alerts: status e disparo são do worker' USING ERRCODE = '42501';
      END IF;
    ELSIF NEW.status IS DISTINCT FROM OLD.status
      OR NEW.triggered_at IS DISTINCT FROM OLD.triggered_at
      OR NEW.triggered_price_cents IS DISTINCT FROM OLD.triggered_price_cents
      OR NEW.symbol IS DISTINCT FROM OLD.symbol THEN
      RAISE EXCEPTION 'price_alerts: só direção e alvo podem mudar' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.price_alerts_guard() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER "price_alerts_guard" BEFORE INSERT OR UPDATE ON "price_alerts" FOR EACH ROW EXECUTE FUNCTION public.price_alerts_guard();
