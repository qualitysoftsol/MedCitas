-- ============================================================
-- MedCitas — Migration 025: trigger handle_new_user tolerante
-- Run in: Supabase Dashboard → SQL Editor → New query
--
-- El registro de Empresa/Particular fallaba con "Database error saving new
-- user": el formulario enviaba `servicios: null`, y en el trigger
-- `raw_user_meta_data->'servicios'` es el jsonb 'null' (no un NULL de SQL),
-- así que pasaba el `IS NOT NULL` y jsonb_array_elements_text() fallaba con
-- "cannot extract elements from a scalar".
--
-- Ahora solo se leen arrays (jsonb_typeof = 'array'), y la función fija su
-- search_path para no depender del de Supabase Auth.
-- Se puede ejecutar más de una vez.
-- ============================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  servicios_arr text[];
BEGIN
  -- 'servicios' (actual) o 'departamentos_medicos' (heredado), solo si es un array
  servicios_arr := CASE
    WHEN jsonb_typeof(meta->'servicios') = 'array'
      THEN ARRAY(SELECT jsonb_array_elements_text(meta->'servicios'))
    WHEN jsonb_typeof(meta->'departamentos_medicos') = 'array'
      THEN ARRAY(SELECT jsonb_array_elements_text(meta->'departamentos_medicos'))
    ELSE NULL
  END;

  INSERT INTO public.profiles (
    id, role, nombre, telefono, nit, cedula,
    departamento, ciudad, lat, lng, direccion, servicios
  ) VALUES (
    NEW.id,
    (meta->>'role')::public.user_role,
    COALESCE(NULLIF(meta->>'nombre', ''), 'Sin nombre'),
    meta->>'telefono',
    meta->>'nit',
    meta->>'cedula',
    meta->>'departamento',
    meta->>'ciudad',
    NULLIF(meta->>'lat', '')::float8,
    NULLIF(meta->>'lng', '')::float8,
    meta->>'direccion',
    servicios_arr
  );
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
