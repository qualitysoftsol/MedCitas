-- ============================================================
-- MedCitas — Migration 026: Directorio del administrador
--
-- 1. profiles.activa: el admin puede desactivar una IPS. Una IPS inactiva
--    no aparece en Solicitar cita y no recibe citas nuevas; sus citas
--    existentes se mantienen y la IPS puede seguir entrando a atenderlas.
-- 2. profiles.editado_at / editado_por: "Última edición: hace 3 días por…".
-- 3. Solo el admin cambia `role` y `activa`. Hasta ahora la política
--    "user_updates_own_profile" permitía que cualquier usuario cambiara su
--    propio `role` (incluso a 'admin') llamando la API directamente.
--
-- Solo agrega: la versión publicada de la app sigue funcionando igual.
-- Idempotente: se puede ejecutar más de una vez.
-- Ejecutar en: Supabase Dashboard → SQL Editor → New query
-- ============================================================

-- ─── 1. Columnas nuevas ──────────────────────────────────────────────────────

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS activa boolean NOT NULL DEFAULT true;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS editado_at timestamptz;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS editado_por uuid
  REFERENCES profiles(id) ON DELETE SET NULL;

-- ─── 2. Campos que solo cambia el admin + registro de la última edición ──────
-- auth.uid() es NULL cuando escribe el sistema (service role, triggers de
-- auth): en ese caso no se restringe ni se registra edición.

CREATE OR REPLACE FUNCTION public.proteger_perfil()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT is_admin() THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Solo el administrador puede cambiar el tipo de cuenta'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.activa IS DISTINCT FROM OLD.activa THEN
      RAISE EXCEPTION 'Solo el administrador puede activar o desactivar una cuenta'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  NEW.editado_at := now();
  NEW.editado_por := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profile_proteger ON profiles;
CREATE TRIGGER profile_proteger
  BEFORE UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.proteger_perfil();

-- ─── 3. Una IPS inactiva no recibe citas nuevas ──────────────────────────────
-- Cubre todas las vías de agendar (agendar_cita_empresa, agendar_lote_empresa,
-- crear_cita_interna): todas insertan en appointments. Las citas existentes
-- no se tocan.

CREATE OR REPLACE FUNCTION public.cita_ips_activa()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM profiles WHERE id = NEW.ips_id AND NOT activa) THEN
    RAISE EXCEPTION 'Esta IPS no está recibiendo citas en este momento'
      USING HINT = 'IPS_INACTIVA';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS appointment_ips_activa ON appointments;
CREATE TRIGGER appointment_ips_activa
  BEFORE INSERT ON appointments
  FOR EACH ROW
  EXECUTE FUNCTION public.cita_ips_activa();
