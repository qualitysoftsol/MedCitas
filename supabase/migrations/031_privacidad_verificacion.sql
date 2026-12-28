-- ============================================================
-- MedCitas — Migration 031: privacidad del resultado, consentimiento
-- y verificación de IPS (puntos 5, 6 y 7 de la revisión general)
--
-- 5. Diagnóstico privado. El diagnóstico pasa a la tabla
--    resultados_diagnostico, que solo leen la IPS que lo escribió, el admin y
--    el paciente cuando es Particular. La Empresa ve la aptitud, las
--    restricciones y recomendaciones y el certificado (PDF). Los diagnósticos
--    que ya existen se copian a la tabla nueva y se borran de resultados.
-- 6. Consentimiento. profiles.politica_aceptada_at guarda cuándo aceptó la
--    política de datos al registrarse. profiles.autorizacion_empleados_at
--    guarda cuándo la Empresa declaró que tiene la autorización de sus
--    empleados (función registrar_autorizacion_empleados).
-- 7. Verificación de IPS. Las IPS que se registran solas quedan inactivas
--    hasta que el admin las apruebe (profiles.aprobada_at), y el admin recibe
--    un aviso; la IPS recibe otro cuando queda aprobada. Se guarda el código
--    de habilitación REPS (profiles.codigo_reps).
--    Las IPS que ya existen quedan aprobadas. Solo el admin cambia el NIT, el
--    código REPS y la aprobación.
--
-- Requiere: 030. Después, desplegar las Edge Functions create-user y
-- notify-resultado, y la app.
-- Idempotente: se puede ejecutar más de una vez.
-- Ejecutar en: Supabase Dashboard → SQL Editor → New query
-- ============================================================

-- Tipos de aviso nuevos. Van antes del BEGIN: un valor nuevo de un enum no se
-- puede usar en la misma transacción en que se crea.
ALTER TYPE notification_tipo ADD VALUE IF NOT EXISTS 'ips_por_aprobar';
ALTER TYPE notification_tipo ADD VALUE IF NOT EXISTS 'ips_aprobada';

BEGIN;

-- ─── 1. Columnas nuevas de profiles ─────────────────────────────────────────

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS codigo_reps text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS aprobada_at timestamptz;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS politica_aceptada_at timestamptz;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS autorizacion_empleados_at timestamptz;

-- Las IPS que ya existen quedan aprobadas (también las que el admin desactivó).
UPDATE profiles SET aprobada_at = COALESCE(created_at, now())
WHERE role = 'ips' AND aprobada_at IS NULL;

-- ─── 2. Diagnóstico privado ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS resultados_diagnostico (
  resultado_id uuid PRIMARY KEY REFERENCES resultados(id) ON DELETE CASCADE,
  diagnostico  text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE resultados_diagnostico ENABLE ROW LEVEL SECURITY;

-- Sin políticas de escritura: solo se escribe con cargar_resultado().
DROP POLICY IF EXISTS "resultados_diagnostico_read" ON resultados_diagnostico;
CREATE POLICY "resultados_diagnostico_read" ON resultados_diagnostico
  FOR SELECT USING (
    is_admin()
    OR EXISTS (
      SELECT 1 FROM resultados r
      WHERE r.id = resultados_diagnostico.resultado_id
        AND (r.ips_id = auth.uid()
             OR (r.solicitante_id = auth.uid()
                 AND EXISTS (SELECT 1 FROM profiles s
                             WHERE s.id = auth.uid() AND s.role = 'particular')))
    )
  );

INSERT INTO resultados_diagnostico (resultado_id, diagnostico, created_at)
SELECT id, diagnostico, COALESCE(created_at, now())
FROM resultados
WHERE btrim(diagnostico) <> ''
ON CONFLICT (resultado_id) DO NOTHING;

-- Se borra de resultados, que sí lee la Empresa. Los triggers de usuario
-- (como un webhook de "Resultado disponible") se apagan mientras tanto para
-- no reenviar avisos.
ALTER TABLE resultados DISABLE TRIGGER USER;
UPDATE resultados SET diagnostico = '' WHERE diagnostico <> '';
ALTER TABLE resultados ENABLE TRIGGER USER;
ALTER TABLE resultados ALTER COLUMN diagnostico SET DEFAULT '';

-- ─── 3. Carga de resultados con diagnóstico privado ─────────────────────────
-- Igual que en la 030, más: restricciones obligatorias si es "apto con
-- restricciones", y el diagnóstico va a resultados_diagnostico.

CREATE OR REPLACE FUNCTION public.cargar_resultado(
  p_appointment_id uuid,
  p_diagnostico    text,
  p_apto           apto_status,
  p_observaciones  text,
  p_pdf_path       text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _cita appointments;
  _id   uuid;
BEGIN
  SELECT * INTO _cita FROM appointments WHERE id = p_appointment_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR _cita.ips_id <> auth.uid() THEN
    RAISE EXCEPTION 'La cita no existe.' USING ERRCODE = '42501';
  END IF;
  IF _cita.estado NOT IN ('agendada', 'atendida') THEN
    RAISE EXCEPTION 'Solo se carga el resultado de una cita agendada o atendida.'
      USING HINT = 'CITA_NO_VALIDA';
  END IF;
  IF EXISTS (SELECT 1 FROM resultados WHERE appointment_id = _cita.id) THEN
    RAISE EXCEPTION 'Esta cita ya tiene un resultado cargado.' USING HINT = 'YA_TIENE_RESULTADO';
  END IF;
  IF p_apto IS NULL OR COALESCE(btrim(p_diagnostico), '') = '' THEN
    RAISE EXCEPTION 'Faltan la aptitud o el diagnóstico.' USING HINT = 'DATOS_INVALIDOS';
  END IF;
  IF p_apto = 'apto_restricciones' AND COALESCE(btrim(p_observaciones), '') = '' THEN
    RAISE EXCEPTION 'Escribe las restricciones y recomendaciones.' USING HINT = 'DATOS_INVALIDOS';
  END IF;
  IF p_pdf_path IS NULL
     OR p_pdf_path !~ ('^' || auth.uid()::text || '/' || _cita.id::text || '(-[0-9a-f-]{36})?\.pdf$')
     OR NOT EXISTS (
       SELECT 1 FROM storage.objects WHERE bucket_id = 'resultados-pdfs' AND name = p_pdf_path
     ) THEN
    RAISE EXCEPTION 'No encontramos el PDF del resultado. Vuelve a subirlo.' USING HINT = 'PDF_INVALIDO';
  END IF;

  INSERT INTO resultados (
    appointment_id, solicitante_id, ips_id, empleado_nombre, empleado_cedula,
    fecha, diagnostico, apto, observaciones, pdf_url
  ) VALUES (
    _cita.id, _cita.solicitante_id, _cita.ips_id, _cita.empleado_nombre, _cita.empleado_cedula,
    (now() AT TIME ZONE 'America/Bogota')::date, '', p_apto,
    COALESCE(btrim(p_observaciones), ''), p_pdf_path
  )
  RETURNING id INTO _id;

  INSERT INTO resultados_diagnostico (resultado_id, diagnostico)
  VALUES (_id, btrim(p_diagnostico));

  IF _cita.estado = 'agendada' THEN
    UPDATE appointments SET estado = 'atendida' WHERE id = _cita.id;
  END IF;

  RETURN _id;
END;
$$;

REVOKE ALL ON FUNCTION public.cargar_resultado(uuid, text, apto_status, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cargar_resultado(uuid, text, apto_status, text, text) TO authenticated;

-- ─── 4. Registro: IPS por aprobar, REPS y aceptación de la política ─────────

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  _rol text := meta->>'role';
  _nombre text := COALESCE(NULLIF(meta->>'nombre', ''), 'Sin nombre');
  servicios_arr text[];
BEGIN
  IF _rol IS NULL OR _rol NOT IN ('ips', 'empresa', 'particular') THEN
    RAISE EXCEPTION 'Tipo de cuenta no válido.' USING ERRCODE = '22023';
  END IF;

  servicios_arr := CASE
    WHEN jsonb_typeof(meta->'servicios') = 'array'
      THEN ARRAY(SELECT jsonb_array_elements_text(meta->'servicios'))
    WHEN jsonb_typeof(meta->'departamentos_medicos') = 'array'
      THEN ARRAY(SELECT jsonb_array_elements_text(meta->'departamentos_medicos'))
    ELSE NULL
  END;

  -- Toda IPS nace inactiva. Si la crea el admin, la Edge Function create-user
  -- la activa enseguida (y eso la aprueba).
  INSERT INTO public.profiles (
    id, role, nombre, telefono, nit, codigo_reps, cedula,
    departamento, ciudad, lat, lng, direccion, servicios,
    activa, politica_aceptada_at
  ) VALUES (
    NEW.id,
    _rol::public.user_role,
    _nombre,
    meta->>'telefono',
    NULLIF(btrim(meta->>'nit'), ''),
    NULLIF(btrim(meta->>'codigo_reps'), ''),
    meta->>'cedula',
    meta->>'departamento',
    meta->>'ciudad',
    NULLIF(meta->>'lat', '')::float8,
    NULLIF(meta->>'lng', '')::float8,
    meta->>'direccion',
    servicios_arr,
    _rol <> 'ips',
    CASE WHEN meta->>'acepta_politica' = 'true' THEN now() END
  );

  IF _rol = 'ips' AND COALESCE(meta->>'creada_por_admin', '') <> 'true' THEN
    INSERT INTO public.notifications (user_id, tipo, titulo, mensaje, enlace)
    SELECT p.id, 'ips_por_aprobar', 'IPS por aprobar',
           _nombre || ' se registró. Revisa su NIT y su código REPS antes de aprobarla.',
           '/app/admin/directorio'
    FROM public.profiles p
    WHERE p.role = 'admin';
  END IF;

  RETURN NEW;
END;
$$;

-- ─── 5. Campos que solo cambia el admin ──────────────────────────────────────
-- Igual que en la 026, más: NIT, código REPS, aprobación y las dos
-- declaraciones. Las declaraciones solo se registran con
-- registrar_autorizacion_empleados() (o al registrarse). Activar por primera
-- vez una IPS la aprueba y le avisa (salvo si la creó el admin: create-user
-- la activa apenas nace, antes de que entre).

CREATE OR REPLACE FUNCTION public.proteger_perfil()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role = 'ips' AND NEW.activa AND NEW.aprobada_at IS NULL THEN
    NEW.aprobada_at := now();
    IF auth.uid() IS NOT NULL THEN
      INSERT INTO notifications (user_id, tipo, titulo, mensaje, enlace)
      VALUES (NEW.id, 'ips_aprobada', 'Tu IPS fue aprobada',
              'Ya apareces en Solicitar cita. Revisa que tus servicios, precios y horarios estén al día.',
              '/app/ips');
    END IF;
  END IF;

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
    IF NEW.nit IS DISTINCT FROM OLD.nit
       OR NEW.codigo_reps IS DISTINCT FROM OLD.codigo_reps
       OR NEW.aprobada_at IS DISTINCT FROM OLD.aprobada_at THEN
      RAISE EXCEPTION 'Solo el administrador puede cambiar el NIT, el código REPS o la aprobación'
        USING ERRCODE = '42501';
    END IF;
    IF (NEW.politica_aceptada_at IS DISTINCT FROM OLD.politica_aceptada_at
        OR NEW.autorizacion_empleados_at IS DISTINCT FROM OLD.autorizacion_empleados_at)
       AND COALESCE(current_setting('medcitas.declaracion', true), '') <> 'on' THEN
      RAISE EXCEPTION 'Las declaraciones se registran desde la plataforma'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  NEW.editado_at := now();
  NEW.editado_por := auth.uid();
  RETURN NEW;
END;
$$;

-- ─── 6. Declaración de la Empresa sobre los datos de sus empleados ──────────

CREATE OR REPLACE FUNCTION public.registrar_autorizacion_empleados()
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _ahora timestamptz := now();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'empresa') THEN
    RAISE EXCEPTION 'Solo una Empresa hace esta declaración.' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('medcitas.declaracion', 'on', true);
  UPDATE profiles SET autorizacion_empleados_at = _ahora WHERE id = auth.uid();
  PERFORM set_config('medcitas.declaracion', 'off', true);
  RETURN _ahora;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_autorizacion_empleados() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_autorizacion_empleados() TO authenticated;

COMMIT;
