-- ============================================================
-- MedCitas — Migration 033: segundo factor del admin y aviso de resultados
-- (puntos 19 y 20 de la revisión general)
--
-- 19. Segundo factor (opcional): un admin que activó la verificación en dos
--     pasos solo actúa como admin si su sesión pasó el código (aal2). Así una
--     contraseña robada no basta. Un admin sin segundo factor sigue igual.
-- 20. Aviso de "Resultado disponible": hasta ahora nada en el repositorio
--     llamaba a la Edge Function notify-resultado. Si en el panel de Supabase
--     ya hay un webhook que la llama, se deja como está; si no, se crea un
--     trigger que la llama al cargar un resultado.
--
-- Requiere: 032. Después, desplegar las Edge Functions create-user,
-- admin-usuarios, notify-plantilla y rapyd-reembolso, y la app.
-- Idempotente: se puede ejecutar más de una vez.
-- Ejecutar en: Supabase Dashboard → SQL Editor → New query
-- ============================================================

BEGIN;

-- ─── 1. is_admin exige el segundo factor a quien lo activó ──────────────────
-- Todas las políticas y funciones del admin pasan por aquí.

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    AND (
      COALESCE(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      OR NOT EXISTS (
        SELECT 1 FROM auth.mfa_factors f
        WHERE f.user_id = auth.uid() AND f.status = 'verified'
      )
    );
$$;

-- ─── 2. Aviso de "Resultado disponible" ─────────────────────────────────────

CREATE OR REPLACE FUNCTION notify_resultado_on_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Misma clave anon que notify_appointment_on_change (migración 018): la
  -- función solo usa el id y lee todo lo demás de la base de datos.
  PERFORM net.http_post(
    url     := 'https://qjujxdgtmmubvfrfrtax.supabase.co/functions/v1/notify-resultado',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFqdWp4ZGd0bW11YnZmcmZydGF4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5Nzk2NDUsImV4cCI6MjEwMTU1NTY0NX0.8Ab7OisH6krvPRtMw7-foHNbOOfYbcEzyDxc4WL13EI'
    ),
    body    := jsonb_build_object('record', jsonb_build_object('id', NEW.id))
  );
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  _webhook text;
BEGIN
  -- ¿Hay otro trigger en resultados que ya llame a notify-resultado (p. ej. un
  -- webhook creado en el panel)? Los webhooks guardan la URL en sus argumentos.
  SELECT t.tgname INTO _webhook
  FROM pg_trigger t
  WHERE t.tgrelid = 'public.resultados'::regclass
    AND NOT t.tgisinternal
    AND t.tgname <> 'resultado_notify'
    AND encode(t.tgargs, 'escape') LIKE '%notify-resultado%'
  LIMIT 1;

  IF _webhook IS NOT NULL THEN
    DROP TRIGGER IF EXISTS resultado_notify ON public.resultados;
    RAISE NOTICE 'notify-resultado ya lo llama el trigger "%" (webhook del panel). No se crea otro.', _webhook;
  ELSE
    DROP TRIGGER IF EXISTS resultado_notify ON public.resultados;
    CREATE TRIGGER resultado_notify
      AFTER INSERT ON public.resultados
      FOR EACH ROW EXECUTE FUNCTION notify_resultado_on_insert();
    RAISE NOTICE 'Se creó el trigger resultado_notify: al cargar un resultado se llama a notify-resultado.';
  END IF;
END;
$$;

COMMIT;

-- Para revisar qué quedó: triggers de la tabla resultados.
SELECT tgname AS trigger, encode(tgargs, 'escape') LIKE '%notify-resultado%' AS es_webhook_resultado
FROM pg_trigger
WHERE tgrelid = 'public.resultados'::regclass AND NOT tgisinternal;
