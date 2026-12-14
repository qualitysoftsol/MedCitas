-- ============================================================
-- MedCitas — Migration 030: correcciones críticas de seguridad
--
-- 1. Registro: solo se crean cuentas IPS, Empresa o Particular. Hasta ahora
--    handle_new_user tomaba el rol que mandaba el navegador, así que llamando
--    el registro directamente con role = 'admin' se creaba un administrador.
-- 2. Estados de las citas por rol. Antes solo se protegían los datos de la
--    cita, no el paso de un estado a otro:
--      · Solicitante (empresa o particular): solo agendada → cancelada.
--        Ambos hasta las horas configuradas antes de la cita (la regla que ya
--        tenía el Particular; la Empresa antes podía cancelar en cualquier
--        momento, incluso una cita pasada para sacarla de la factura).
--      · IPS: agendada → atendida (desde el día de la cita) o → cancelada.
--      · Una cita atendida o cancelada solo la cambia el admin.
-- 3. Resultados: se cargan solo con cargar_resultado(), que toma paciente,
--    solicitante e IPS de la propia cita, exige que el PDF esté en la carpeta
--    de esa IPS y de esa cita, permite un resultado por cita y marca la cita
--    como atendida en la misma transacción. La IPS ya no inserta en la tabla
--    directamente ni puede sobrescribir ni borrar un PDF ya subido.
--
-- Requiere: 028 y 029 en producción.
-- Idempotente: se puede ejecutar más de una vez.
-- Ejecutar en: Supabase Dashboard → SQL Editor → New query
-- ============================================================

BEGIN;

-- ─── 1. Registro: solo roles permitidos ──────────────────────────────────────
-- Igual que en la 025, más la validación del rol. Las cuentas que crea el
-- admin (Edge Function create-user) ya solo admiten estos tres roles.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  _rol text := meta->>'role';
  servicios_arr text[];
BEGIN
  IF _rol IS NULL OR _rol NOT IN ('ips', 'empresa', 'particular') THEN
    RAISE EXCEPTION 'Tipo de cuenta no válido.' USING ERRCODE = '22023';
  END IF;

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
    _rol::public.user_role,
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

-- ─── 2. Cambios de estado permitidos por rol ─────────────────────────────────
-- Igual que en la 028 (campos protegidos, citas de pago y regla de horas del
-- particular), más las transiciones por rol.

CREATE OR REPLACE FUNCTION validar_cambio_cita()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _rol   text;
  _horas integer;
  _hoy   date := (now() AT TIME ZONE 'America/Bogota')::date;
  _inicio timestamptz;
BEGIN
  IF auth.uid() IS NULL OR current_setting('medcitas.renombrando_servicio', true) = 'on' THEN
    RETURN NEW;
  END IF;
  SELECT role::text INTO _rol FROM profiles WHERE id = NEW.solicitante_id;

  IF TG_OP = 'INSERT' THEN
    IF _rol = 'particular' THEN
      RAISE EXCEPTION 'Las citas de particulares se agendan con pago en línea.'
        USING HINT = 'REQUIERE_PAGO';
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW.slot_id, NEW.ips_id, NEW.solicitante_id, NEW.empleado_nombre, NEW.empleado_cedula, NEW.tipo_examen,
      NEW.tipo_evaluacion, NEW.fecha, NEW.hora, NEW.ciudad, NEW.servicio, NEW.datos_evaluacion, NEW.enfasis,
      NEW.cargo, NEW.politica_aceptada_at, NEW.empleado_id, NEW.avisar_empleado, NEW.created_at)
     IS DISTINCT FROM
     (OLD.slot_id, OLD.ips_id, OLD.solicitante_id, OLD.empleado_nombre, OLD.empleado_cedula, OLD.tipo_examen,
      OLD.tipo_evaluacion, OLD.fecha, OLD.hora, OLD.ciudad, OLD.servicio, OLD.datos_evaluacion, OLD.enfasis,
      OLD.cargo, OLD.politica_aceptada_at, OLD.empleado_id, OLD.avisar_empleado, OLD.created_at) THEN
    RAISE EXCEPTION 'Solo se puede cambiar el estado de la cita.' USING HINT = 'CAMPO_PROTEGIDO';
  END IF;

  IF NEW.estado IS NOT DISTINCT FROM OLD.estado THEN
    RETURN NEW;
  END IF;

  IF OLD.estado IN ('pendiente_pago', 'expirada') THEN
    RAISE EXCEPTION 'Esta cita se confirma o vence automáticamente según el pago.'
      USING HINT = 'ESTADO_DE_PAGO';
  END IF;

  -- El admin puede corregir cualquier estado (salvo los de pago, arriba).
  IF is_admin() THEN
    RETURN NEW;
  END IF;

  _inicio := (OLD.fecha + OLD.hora) AT TIME ZONE 'America/Bogota';

  IF auth.uid() = OLD.ips_id THEN
    IF OLD.estado <> 'agendada' OR NEW.estado NOT IN ('atendida', 'cancelada') THEN
      RAISE EXCEPTION 'Solo puedes marcar como atendida o cancelar una cita agendada.'
        USING HINT = 'TRANSICION_NO_PERMITIDA';
    END IF;
    IF NEW.estado = 'atendida' AND OLD.fecha > _hoy THEN
      RAISE EXCEPTION 'Una cita se marca como atendida a partir del día de la cita.'
        USING HINT = 'CITA_FUTURA';
    END IF;
    RETURN NEW;
  END IF;

  IF auth.uid() = OLD.solicitante_id THEN
    IF OLD.estado <> 'agendada' OR NEW.estado <> 'cancelada' THEN
      RAISE EXCEPTION 'Solo puedes cancelar una cita agendada.'
        USING HINT = 'TRANSICION_NO_PERMITIDA';
    END IF;
    _horas := COALESCE(OLD.horas_cancelacion, 12);
    IF _inicio < now() + make_interval(hours => _horas) THEN
      RAISE EXCEPTION 'Solo puedes cancelar hasta % horas antes de la cita.', _horas
        USING HINT = 'CANCELACION_TARDIA';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'No puedes cambiar el estado de esta cita.' USING ERRCODE = '42501';
END;
$$;

-- ─── 3. Carga de resultados ──────────────────────────────────────────────────

-- La IPS ya no inserta directamente: solo con cargar_resultado().
DROP POLICY IF EXISTS "ips_inserts_resultado" ON resultados;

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
  -- El PDF va en la carpeta de la IPS y lleva el id de la cita: así nadie puede
  -- apuntar un resultado al archivo de otra IPS o de otra cita.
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
    (now() AT TIME ZONE 'America/Bogota')::date, btrim(p_diagnostico), p_apto,
    COALESCE(btrim(p_observaciones), ''), p_pdf_path
  )
  RETURNING id INTO _id;

  -- Pasa por validar_cambio_cita con las reglas de la IPS: una cita futura no
  -- se marca como atendida y todo el cargue se deshace.
  IF _cita.estado = 'agendada' THEN
    UPDATE appointments SET estado = 'atendida' WHERE id = _cita.id;
  END IF;

  RETURN _id;
END;
$$;

REVOKE ALL ON FUNCTION public.cargar_resultado(uuid, text, apto_status, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cargar_resultado(uuid, text, apto_status, text, text) TO authenticated;

-- PDFs de resultados: la IPS sube a su carpeta pero no sobrescribe ni borra.
-- La lectura (resultados_pdf_read, resultados_pdf_solicitante_read) no cambia.
DROP POLICY IF EXISTS "resultados_pdf_ips_write" ON storage.objects;

DROP POLICY IF EXISTS "resultados_pdf_ips_insert" ON storage.objects;
CREATE POLICY "resultados_pdf_ips_insert" ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'resultados-pdfs'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'ips')
  );

DROP POLICY IF EXISTS "resultados_pdf_admin" ON storage.objects;
CREATE POLICY "resultados_pdf_admin" ON storage.objects
  FOR ALL
  USING (
    bucket_id = 'resultados-pdfs'
    AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
  )
  WITH CHECK (
    bucket_id = 'resultados-pdfs'
    AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
  );

COMMIT;
