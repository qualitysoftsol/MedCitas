-- ============================================================
-- MedCitas — Migration 032: procesos de citas, resultados y pagos
-- (puntos 8 a 14 de la revisión general)
--
--  8. Pagos a la IPS: la IPS lee sus liquidaciones y el detalle por cita.
--  9. "No asistió": la IPS lo marca desde la hora de la cita. Se cobra a la
--     Empresa y se le paga a la IPS (el horario quedó reservado); el
--     Particular no recibe reembolso.
-- 10. Reprogramar: el solicitante mueve la cita a otro horario libre de la
--     misma IPS, dentro del plazo de cancelación y sin pagar de nuevo
--     (reprogramar_cita). El admin también puede, sin plazo. Queda el historial
--     en citas_reprogramaciones y se avisa a la otra parte.
-- 11. Cancelar con motivo: cancelar_cita() guarda motivo, quién y cuándo. El
--     motivo es obligatorio para la IPS y el admin.
-- 12. Corregir un resultado: la IPS lo corrige con motivo
--     (corregir_resultado). La versión anterior queda en resultados_versiones,
--     que solo leen la IPS y el admin, y se avisa al solicitante.
-- 13. Panel del admin: conteo de citas confirmadas (conteo_citas_admin).
-- 14. Conteos del Directorio calculados en la base de datos
--     (conteo_citas_por_cuenta), sin el límite de 1.000 filas.
--
-- Requiere: 031. Después, desplegar la Edge Function notify-appointment y la app.
-- Idempotente: se puede ejecutar más de una vez.
-- Ejecutar en: Supabase Dashboard → SQL Editor → New query
-- ============================================================

-- Valores nuevos de enums: van antes del BEGIN (no se pueden usar en la misma
-- transacción en que se crean).
ALTER TYPE appointment_estado ADD VALUE IF NOT EXISTS 'no_asistio';
ALTER TYPE notification_tipo ADD VALUE IF NOT EXISTS 'cita_reprogramada';
ALTER TYPE notification_tipo ADD VALUE IF NOT EXISTS 'cita_no_asistio';
ALTER TYPE notification_tipo ADD VALUE IF NOT EXISTS 'resultado_corregido';

BEGIN;

-- ─── 1. Columnas nuevas ──────────────────────────────────────────────────────

ALTER TABLE appointments ADD COLUMN IF NOT EXISTS motivo_cancelacion text;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS cancelada_por uuid REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS cancelada_at timestamptz;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS reprogramada_at timestamptz;

ALTER TABLE resultados ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
ALTER TABLE resultados ADD COLUMN IF NOT EXISTS corregido_at timestamptz;
ALTER TABLE resultados ADD COLUMN IF NOT EXISTS motivo_correccion text;

-- ─── 2. Historial de reprogramaciones ───────────────────────────────────────

CREATE TABLE IF NOT EXISTS citas_reprogramaciones (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  slot_anterior  uuid REFERENCES slots(id) ON DELETE SET NULL,
  fecha_anterior date NOT NULL,
  hora_anterior  time NOT NULL,
  slot_nuevo     uuid REFERENCES slots(id) ON DELETE SET NULL,
  fecha_nueva    date NOT NULL,
  hora_nueva     time NOT NULL,
  por            uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS citas_reprogramaciones_cita_idx ON citas_reprogramaciones (appointment_id);

ALTER TABLE citas_reprogramaciones ENABLE ROW LEVEL SECURITY;

-- Lo leen quienes leen la cita. Solo se escribe con reprogramar_cita().
DROP POLICY IF EXISTS "citas_reprogramaciones_read" ON citas_reprogramaciones;
CREATE POLICY "citas_reprogramaciones_read" ON citas_reprogramaciones
  FOR SELECT USING (
    is_admin()
    OR EXISTS (
      SELECT 1 FROM appointments a
      WHERE a.id = citas_reprogramaciones.appointment_id
        AND (a.solicitante_id = auth.uid() OR a.ips_id = auth.uid())
    )
  );

-- ─── 3. Versiones anteriores de un resultado ────────────────────────────────

CREATE TABLE IF NOT EXISTS resultados_versiones (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resultado_id  uuid NOT NULL REFERENCES resultados(id) ON DELETE CASCADE,
  version       integer NOT NULL,
  apto          apto_status NOT NULL,
  observaciones text NOT NULL DEFAULT '',
  diagnostico   text NOT NULL DEFAULT '',
  pdf_url       text,
  fecha         date,
  -- Por qué se reemplazó esta versión, quién y cuándo.
  motivo        text NOT NULL,
  corregido_por uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (resultado_id, version)
);

ALTER TABLE resultados_versiones ENABLE ROW LEVEL SECURITY;

-- Guarda el diagnóstico anterior: solo la IPS que lo escribió y el admin.
DROP POLICY IF EXISTS "resultados_versiones_read" ON resultados_versiones;
CREATE POLICY "resultados_versiones_read" ON resultados_versiones
  FOR SELECT USING (
    is_admin()
    OR EXISTS (
      SELECT 1 FROM resultados r
      WHERE r.id = resultados_versiones.resultado_id AND r.ips_id = auth.uid()
    )
  );

-- ─── 4. Reglas de cambio de una cita ─────────────────────────────────────────
-- Igual que en la 030, más:
--  · la IPS marca "No asistió" en una cita agendada cuya hora ya pasó;
--  · motivo, quién y cuándo de la cancelación solo los escribe cancelar_cita();
--  · el horario, la fecha y la hora solo cambian con reprogramar_cita().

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
  -- reprogramar_cita() ya validó el cambio de horario (y reinicia el recordatorio).
  IF current_setting('medcitas.reprogramando', true) = 'on' THEN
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
      NEW.cargo, NEW.politica_aceptada_at, NEW.empleado_id, NEW.avisar_empleado, NEW.created_at,
      NEW.reprogramada_at)
     IS DISTINCT FROM
     (OLD.slot_id, OLD.ips_id, OLD.solicitante_id, OLD.empleado_nombre, OLD.empleado_cedula, OLD.tipo_examen,
      OLD.tipo_evaluacion, OLD.fecha, OLD.hora, OLD.ciudad, OLD.servicio, OLD.datos_evaluacion, OLD.enfasis,
      OLD.cargo, OLD.politica_aceptada_at, OLD.empleado_id, OLD.avisar_empleado, OLD.created_at,
      OLD.reprogramada_at) THEN
    RAISE EXCEPTION 'Solo se puede cambiar el estado de la cita.' USING HINT = 'CAMPO_PROTEGIDO';
  END IF;

  IF (NEW.motivo_cancelacion, NEW.cancelada_por, NEW.cancelada_at)
       IS DISTINCT FROM (OLD.motivo_cancelacion, OLD.cancelada_por, OLD.cancelada_at)
     AND COALESCE(current_setting('medcitas.cancelando', true), '') <> 'on' THEN
    RAISE EXCEPTION 'La cancelación se registra desde la plataforma.' USING HINT = 'CAMPO_PROTEGIDO';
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
    IF OLD.estado <> 'agendada' OR NEW.estado NOT IN ('atendida', 'cancelada', 'no_asistio') THEN
      RAISE EXCEPTION 'Solo puedes marcar como atendida, como "No asistió" o cancelar una cita agendada.'
        USING HINT = 'TRANSICION_NO_PERMITIDA';
    END IF;
    IF NEW.estado = 'atendida' AND OLD.fecha > _hoy THEN
      RAISE EXCEPTION 'Una cita se marca como atendida a partir del día de la cita.'
        USING HINT = 'CITA_FUTURA';
    END IF;
    IF NEW.estado = 'no_asistio' AND _inicio > now() THEN
      RAISE EXCEPTION 'Una cita se marca como "No asistió" a partir de su hora.'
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

-- Aviso en la campana al solicitante cuando la IPS marca "No asistió".
CREATE OR REPLACE FUNCTION avisar_no_asistio()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _rol text;
BEGIN
  IF NEW.estado::text = 'no_asistio' AND OLD.estado::text IS DISTINCT FROM 'no_asistio' THEN
    SELECT role::text INTO _rol FROM profiles WHERE id = NEW.solicitante_id;
    INSERT INTO notifications (user_id, tipo, titulo, mensaje, enlace)
    VALUES (
      NEW.solicitante_id, 'cita_no_asistio', 'Cita sin asistencia',
      'La IPS registró que ' || NEW.empleado_nombre || ' no asistió a la cita del '
        || to_char(NEW.fecha, 'DD/MM/YYYY') || ' a las ' || to_char(NEW.hora, 'HH24:MI') || '.',
      CASE WHEN _rol = 'particular' THEN '/app/particular/citas' ELSE '/app/empresa/citas' END
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS appointment_no_asistio ON appointments;
CREATE TRIGGER appointment_no_asistio
  AFTER UPDATE OF estado ON appointments
  FOR EACH ROW
  EXECUTE FUNCTION avisar_no_asistio();

-- ─── 5. Cancelar con motivo ──────────────────────────────────────────────────
-- Pasa por validar_cambio_cita con las reglas de cada rol. El horario se libera
-- (sync_slot_taken), el Particular pide su reembolso
-- (solicitar_reembolso_al_cancelar) y llega el correo (notify-appointment).

CREATE OR REPLACE FUNCTION public.cancelar_cita(p_appointment_id uuid, p_motivo text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _cita   appointments;
  _motivo text := NULLIF(btrim(COALESCE(p_motivo, '')), '');
BEGIN
  SELECT * INTO _cita FROM appointments WHERE id = p_appointment_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL
     OR NOT (auth.uid() IN (_cita.ips_id, _cita.solicitante_id) OR is_admin()) THEN
    RAISE EXCEPTION 'La cita no existe.' USING ERRCODE = '42501';
  END IF;
  IF _cita.estado = 'cancelada' THEN
    RAISE EXCEPTION 'Esta cita ya está cancelada.' USING HINT = 'TRANSICION_NO_PERMITIDA';
  END IF;
  IF _motivo IS NULL AND auth.uid() <> _cita.solicitante_id THEN
    RAISE EXCEPTION 'Escribe el motivo de la cancelación.' USING HINT = 'MOTIVO_REQUERIDO';
  END IF;
  IF length(_motivo) > 500 THEN
    RAISE EXCEPTION 'El motivo es muy largo (máximo 500 caracteres).' USING HINT = 'DATOS_INVALIDOS';
  END IF;

  PERFORM set_config('medcitas.cancelando', 'on', true);
  UPDATE appointments
  SET estado = 'cancelada',
      motivo_cancelacion = _motivo,
      cancelada_por = auth.uid(),
      cancelada_at = now()
  WHERE id = _cita.id;
  PERFORM set_config('medcitas.cancelando', 'off', true);
END;
$$;

REVOKE ALL ON FUNCTION public.cancelar_cita(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancelar_cita(uuid, text) TO authenticated;

-- ─── 6. Reprogramar ──────────────────────────────────────────────────────────

-- Igual que en la 028, salvo que reprogramar_cita() sí reinicia el recordatorio.
CREATE OR REPLACE FUNCTION public.cita_reglas_vigentes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.horas_cancelacion := (SELECT horas_cancelacion FROM configuracion WHERE id);
    NEW.recordatorio_enviado_at := NULL;
  ELSIF auth.uid() IS NOT NULL THEN
    NEW.horas_cancelacion := OLD.horas_cancelacion;
    IF COALESCE(current_setting('medcitas.reprogramando', true), '') <> 'on' THEN
      NEW.recordatorio_enviado_at := OLD.recordatorio_enviado_at;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


CREATE OR REPLACE FUNCTION public.reprogramar_cita(p_appointment_id uuid, p_slot_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _cita   appointments;
  _slot   slots;
  _admin  boolean := is_admin();
  _horas  integer;
  _rol    text;
  _texto  text;
BEGIN
  SELECT * INTO _cita FROM appointments WHERE id = p_appointment_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT (auth.uid() = _cita.solicitante_id OR _admin) THEN
    RAISE EXCEPTION 'La cita no existe.' USING ERRCODE = '42501';
  END IF;
  IF _cita.estado <> 'agendada' THEN
    RAISE EXCEPTION 'Solo se reprograma una cita agendada.' USING HINT = 'TRANSICION_NO_PERMITIDA';
  END IF;
  IF NOT _admin THEN
    _horas := COALESCE(_cita.horas_cancelacion, 12);
    IF ((_cita.fecha + _cita.hora) AT TIME ZONE 'America/Bogota') < now() + make_interval(hours => _horas) THEN
      RAISE EXCEPTION 'Solo puedes reprogramar hasta % horas antes de la cita.', _horas
        USING HINT = 'CANCELACION_TARDIA';
    END IF;
  END IF;

  SELECT * INTO _slot FROM slots WHERE id = p_slot_id FOR UPDATE;
  IF NOT FOUND OR _slot.ips_id <> _cita.ips_id OR _slot.id = _cita.slot_id OR _slot.taken
     OR (_slot.fecha + _slot.hora) <= (now() AT TIME ZONE 'America/Bogota') THEN
    RAISE EXCEPTION 'Ese horario ya no está disponible.' USING HINT = 'HORARIO_TOMADO';
  END IF;

  INSERT INTO citas_reprogramaciones (
    appointment_id, slot_anterior, fecha_anterior, hora_anterior, slot_nuevo, fecha_nueva, hora_nueva, por
  ) VALUES (
    _cita.id, _cita.slot_id, _cita.fecha, _cita.hora, _slot.id, _slot.fecha, _slot.hora, auth.uid()
  );

  PERFORM set_config('medcitas.reprogramando', 'on', true);
  UPDATE appointments
  SET slot_id = _slot.id, fecha = _slot.fecha, hora = _slot.hora, reprogramada_at = now(),
      -- El recordatorio de 24 h se vuelve a enviar para la fecha nueva.
      recordatorio_enviado_at = NULL
  WHERE id = _cita.id;
  PERFORM set_config('medcitas.reprogramando', 'off', true);

  UPDATE slots SET taken = false WHERE id = _cita.slot_id;
  UPDATE slots SET taken = true WHERE id = _slot.id;

  _texto := 'La cita de ' || _cita.empleado_nombre || ' del '
    || to_char(_cita.fecha, 'DD/MM/YYYY') || ' a las ' || to_char(_cita.hora, 'HH24:MI')
    || ' pasó al ' || to_char(_slot.fecha, 'DD/MM/YYYY') || ' a las ' || to_char(_slot.hora, 'HH24:MI') || '.';

  INSERT INTO notifications (user_id, tipo, titulo, mensaje, enlace)
  VALUES (_cita.ips_id, 'cita_reprogramada', 'Cita reprogramada', _texto, '/app/ips/citas');

  IF auth.uid() <> _cita.solicitante_id THEN
    SELECT role::text INTO _rol FROM profiles WHERE id = _cita.solicitante_id;
    INSERT INTO notifications (user_id, tipo, titulo, mensaje, enlace)
    VALUES (
      _cita.solicitante_id, 'cita_reprogramada', 'Cita reprogramada', _texto,
      CASE WHEN _rol = 'particular' THEN '/app/particular/citas' ELSE '/app/empresa/citas' END
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.reprogramar_cita(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reprogramar_cita(uuid, uuid) TO authenticated;

-- ─── 7. Corregir un resultado ────────────────────────────────────────────────
-- p_pdf_path NULL conserva el PDF actual. El PDF nuevo sigue la misma regla
-- que en cargar_resultado (carpeta de la IPS e id de la cita).

CREATE OR REPLACE FUNCTION public.corregir_resultado(
  p_resultado_id  uuid,
  p_diagnostico   text,
  p_apto          apto_status,
  p_observaciones text,
  p_pdf_path      text,
  p_motivo        text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _r      resultados;
  _diag   text;
  _motivo text := NULLIF(btrim(COALESCE(p_motivo, '')), '');
  _rol    text;
BEGIN
  SELECT * INTO _r FROM resultados WHERE id = p_resultado_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR _r.ips_id <> auth.uid() THEN
    RAISE EXCEPTION 'El resultado no existe.' USING ERRCODE = '42501';
  END IF;
  IF _motivo IS NULL THEN
    RAISE EXCEPTION 'Escribe el motivo de la corrección.' USING HINT = 'MOTIVO_REQUERIDO';
  END IF;
  IF p_apto IS NULL OR COALESCE(btrim(p_diagnostico), '') = '' THEN
    RAISE EXCEPTION 'Faltan la aptitud o el diagnóstico.' USING HINT = 'DATOS_INVALIDOS';
  END IF;
  IF p_apto = 'apto_restricciones' AND COALESCE(btrim(p_observaciones), '') = '' THEN
    RAISE EXCEPTION 'Escribe las restricciones y recomendaciones.' USING HINT = 'DATOS_INVALIDOS';
  END IF;
  IF p_pdf_path IS NOT NULL AND (
       p_pdf_path = _r.pdf_url
       OR p_pdf_path !~ ('^' || auth.uid()::text || '/' || _r.appointment_id::text || '(-[0-9a-f-]{36})?\.pdf$')
       OR NOT EXISTS (
         SELECT 1 FROM storage.objects WHERE bucket_id = 'resultados-pdfs' AND name = p_pdf_path
       )) THEN
    RAISE EXCEPTION 'No encontramos el PDF corregido. Vuelve a subirlo.' USING HINT = 'PDF_INVALIDO';
  END IF;

  SELECT diagnostico INTO _diag FROM resultados_diagnostico WHERE resultado_id = _r.id;

  INSERT INTO resultados_versiones (
    resultado_id, version, apto, observaciones, diagnostico, pdf_url, fecha, motivo, corregido_por
  ) VALUES (
    _r.id, _r.version, _r.apto, COALESCE(_r.observaciones, ''), COALESCE(_diag, ''), _r.pdf_url, _r.fecha,
    _motivo, auth.uid()
  );

  UPDATE resultados
  SET apto = p_apto,
      observaciones = COALESCE(btrim(p_observaciones), ''),
      pdf_url = COALESCE(p_pdf_path, _r.pdf_url),
      version = _r.version + 1,
      corregido_at = now(),
      motivo_correccion = _motivo
  WHERE id = _r.id;

  INSERT INTO resultados_diagnostico (resultado_id, diagnostico)
  VALUES (_r.id, btrim(p_diagnostico))
  ON CONFLICT (resultado_id) DO UPDATE SET diagnostico = EXCLUDED.diagnostico;

  SELECT role::text INTO _rol FROM profiles WHERE id = _r.solicitante_id;
  INSERT INTO notifications (user_id, tipo, titulo, mensaje, enlace)
  VALUES (
    _r.solicitante_id, 'resultado_corregido', 'Resultado corregido',
    'La IPS corrigió el resultado de ' || _r.empleado_nombre || '. Motivo: ' || _motivo,
    CASE WHEN _rol = 'particular' THEN '/app/particular/resultados' ELSE '/app/empresa/resultados' END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.corregir_resultado(uuid, text, apto_status, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.corregir_resultado(uuid, text, apto_status, text, text, text) TO authenticated;

-- ─── 8. Pagos a la IPS: lectura de sus liquidaciones ────────────────────────

DROP POLICY IF EXISTS "liquidaciones_ips_read" ON liquidaciones_ips;
CREATE POLICY "liquidaciones_ips_read" ON liquidaciones_ips
  FOR SELECT USING (ips_id = auth.uid());

DROP POLICY IF EXISTS "liquidaciones_items_ips_read" ON liquidaciones_ips_items;
CREATE POLICY "liquidaciones_items_ips_read" ON liquidaciones_ips_items
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM liquidaciones_ips l
      WHERE l.id = liquidaciones_ips_items.liquidacion_id AND l.ips_id = auth.uid()
    )
  );

-- ─── 9. Facturas y liquidaciones incluyen "No asistió" ──────────────────────
-- Igual que en la 022 (facturas) y la 018 (liquidaciones), con el estado nuevo.

CREATE OR REPLACE FUNCTION public.generar_facturas_empresas(p_periodo date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _inicio date := date_trunc('month', p_periodo)::date;
  _fin    date := (date_trunc('month', p_periodo) + interval '1 month')::date;
  _hoy    date := (now() AT TIME ZONE 'America/Bogota')::date;
  _n      integer;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador puede generar facturas.';
  END IF;

  -- Citas que se cancelaron (o cambiaron de mes) después de generar la factura.
  DELETE FROM facturas_empresa_items i
  USING facturas_empresa f, appointments a
  WHERE i.factura_id = f.id AND f.periodo = _inicio AND f.estado = 'pendiente'
    AND a.id = i.appointment_id
    AND (a.estado::text NOT IN ('agendada', 'atendida', 'no_asistio') OR a.fecha < _inicio OR a.fecha >= _fin);

  INSERT INTO facturas_empresa (empresa_id, periodo, vence_el)
  SELECT DISTINCT a.solicitante_id, _inicio, _hoy + pr.dias_credito
  FROM appointments a
  JOIN profiles pr ON pr.id = a.solicitante_id AND pr.role = 'empresa'
  JOIN citas_precios cp ON cp.appointment_id = a.id
  WHERE a.fecha >= _inicio AND a.fecha < _fin AND a.estado::text IN ('agendada', 'atendida', 'no_asistio')
    AND NOT EXISTS (SELECT 1 FROM facturas_empresa_items i WHERE i.appointment_id = a.id)
  ON CONFLICT (empresa_id, periodo) DO NOTHING;

  INSERT INTO facturas_empresa_items (factura_id, appointment_id, valor)
  SELECT f.id, a.id, cp.precio_total
  FROM appointments a
  JOIN citas_precios cp ON cp.appointment_id = a.id
  JOIN facturas_empresa f ON f.empresa_id = a.solicitante_id AND f.periodo = _inicio AND f.estado = 'pendiente'
  WHERE a.fecha >= _inicio AND a.fecha < _fin AND a.estado::text IN ('agendada', 'atendida', 'no_asistio')
  ON CONFLICT (appointment_id) DO NOTHING;

  UPDATE facturas_empresa f
  SET num_citas  = (SELECT count(*) FROM facturas_empresa_items i WHERE i.factura_id = f.id),
      total      = COALESCE((SELECT sum(valor) FROM facturas_empresa_items i WHERE i.factura_id = f.id), 0),
      updated_at = now()
  WHERE f.periodo = _inicio AND f.estado = 'pendiente';

  SELECT count(*) INTO _n FROM facturas_empresa WHERE periodo = _inicio;
  RETURN _n;
END;
$$;

CREATE OR REPLACE FUNCTION public.generar_liquidaciones_ips(p_periodo date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _inicio date := date_trunc('month', p_periodo)::date;
  _fin    date := (date_trunc('month', p_periodo) + interval '1 month')::date;
  _n      integer;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador puede generar los pagos a las IPS.';
  END IF;

  DELETE FROM liquidaciones_ips_items i
  USING liquidaciones_ips l, appointments a
  WHERE i.liquidacion_id = l.id AND l.periodo = _inicio AND l.estado = 'pendiente'
    AND a.id = i.appointment_id
    AND (a.estado::text NOT IN ('agendada', 'atendida', 'no_asistio') OR a.fecha < _inicio OR a.fecha >= _fin);

  INSERT INTO liquidaciones_ips (ips_id, periodo)
  SELECT DISTINCT a.ips_id, _inicio
  FROM appointments a
  JOIN citas_precios cp ON cp.appointment_id = a.id
  WHERE a.fecha >= _inicio AND a.fecha < _fin AND a.estado::text IN ('agendada', 'atendida', 'no_asistio')
    AND NOT EXISTS (SELECT 1 FROM liquidaciones_ips_items i WHERE i.appointment_id = a.id)
  ON CONFLICT (ips_id, periodo) DO NOTHING;

  INSERT INTO liquidaciones_ips_items (liquidacion_id, appointment_id, valor)
  SELECT l.id, a.id, cp.precio_ips
  FROM appointments a
  JOIN citas_precios cp ON cp.appointment_id = a.id
  JOIN liquidaciones_ips l ON l.ips_id = a.ips_id AND l.periodo = _inicio AND l.estado = 'pendiente'
  WHERE a.fecha >= _inicio AND a.fecha < _fin AND a.estado::text IN ('agendada', 'atendida', 'no_asistio')
  ON CONFLICT (appointment_id) DO NOTHING;

  UPDATE liquidaciones_ips l
  SET num_citas  = (SELECT count(*) FROM liquidaciones_ips_items i WHERE i.liquidacion_id = l.id),
      total      = COALESCE((SELECT sum(valor) FROM liquidaciones_ips_items i WHERE i.liquidacion_id = l.id), 0),
      updated_at = now()
  WHERE l.periodo = _inicio AND l.estado = 'pendiente';

  SELECT count(*) INTO _n FROM liquidaciones_ips WHERE periodo = _inicio;
  RETURN _n;
END;
$$;

-- ─── 10. Conteos para el admin ───────────────────────────────────────────────

-- Citas por cuenta (como IPS o como solicitante), para el Directorio.
-- "Próximas": agendadas o pendientes de pago de hoy en adelante.
CREATE OR REPLACE FUNCTION public.conteo_citas_por_cuenta()
RETURNS TABLE (cuenta_id uuid, total bigint, proximas bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _hoy date := (now() AT TIME ZONE 'America/Bogota')::date;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT x.id, count(*), count(*) FILTER (WHERE x.proxima)
  FROM (
    SELECT a.ips_id AS id, (a.estado::text IN ('agendada', 'pendiente_pago') AND a.fecha >= _hoy) AS proxima
    FROM appointments a
    UNION ALL
    SELECT a.solicitante_id, (a.estado::text IN ('agendada', 'pendiente_pago') AND a.fecha >= _hoy)
    FROM appointments a
  ) x
  GROUP BY x.id;
END;
$$;

REVOKE ALL ON FUNCTION public.conteo_citas_por_cuenta() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.conteo_citas_por_cuenta() TO authenticated;

-- Panel: citas confirmadas (sin canceladas ni reservas vencidas o por pagar).
CREATE OR REPLACE FUNCTION public.conteo_citas_admin()
RETURNS TABLE (confirmadas bigint, proximas bigint, canceladas bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _hoy date := (now() AT TIME ZONE 'America/Bogota')::date;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT
    count(*) FILTER (WHERE a.estado::text IN ('agendada', 'atendida', 'no_asistio')),
    count(*) FILTER (WHERE a.estado::text = 'agendada' AND a.fecha >= _hoy),
    count(*) FILTER (WHERE a.estado::text = 'cancelada')
  FROM appointments a;
END;
$$;

REVOKE ALL ON FUNCTION public.conteo_citas_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.conteo_citas_admin() TO authenticated;

COMMIT;
