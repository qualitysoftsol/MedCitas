-- ============================================================
-- MedCitas — Migration 028: Configuración del administrador
--
-- 1. configuracion: una sola fila con las reglas y textos que antes estaban
--    fijos en el código (tiempo que se aparta un horario, horas para cancelar,
--    agendamiento masivo, botón de WhatsApp y dos textos de la app).
-- 2. plantillas_mensaje: texto y canales de los mensajes a pacientes y
--    empresas. Por ahora solo se envía correo; WhatsApp y SMS quedan
--    guardados para cuando exista el proveedor.
-- 3. Cada cita guarda las horas para cancelar vigentes al crearla: cambiar
--    la regla solo afecta las citas nuevas. Las citas anteriores siguen con 12.
-- 4. Recordatorio 24 h antes (nuevo): pg_cron cada 15 min marca las citas y
--    llama a la Edge Function notify-plantilla.
-- 5. Factura emitida: al subir el PDF de una factura se avisa a la empresa.
--
-- Solo agrega (más una versión de validar_cambio_cita que lee la regla de
-- cada cita en lugar de 12 fijo). Idempotente.
-- Ejecutar en: Supabase Dashboard → SQL Editor → New query
-- ============================================================

-- ─── 1. Configuración ────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS configuracion (
  id                      boolean PRIMARY KEY DEFAULT true CHECK (id),
  minutos_reserva         smallint NOT NULL DEFAULT 30 CHECK (minutos_reserva BETWEEN 10 AND 120),
  horas_cancelacion       smallint NOT NULL DEFAULT 12 CHECK (horas_cancelacion BETWEEN 0 AND 168),
  max_filas_archivo       smallint NOT NULL DEFAULT 200 CHECK (max_filas_archivo BETWEEN 10 AND 2000),
  empleados_por_dia       smallint NOT NULL DEFAULT 6 CHECK (empleados_por_dia BETWEEN 1 AND 100),
  whatsapp_numero         text NOT NULL DEFAULT '573203744639' CHECK (whatsapp_numero ~ '^[0-9]{10,15}$'),
  whatsapp_mensaje        text NOT NULL DEFAULT 'Hola, deseo obtener información'
                            CHECK (char_length(whatsapp_mensaje) <= 200),
  whatsapp_ocultar_pago   boolean NOT NULL DEFAULT true,
  texto_privacidad        text NOT NULL
                            DEFAULT 'Solo las personas autorizadas pueden ver tus datos médicos.'
                            CHECK (char_length(btrim(texto_privacidad)) BETWEEN 1 AND 200),
  subtitulo_solicitar     text NOT NULL
                            DEFAULT 'Agenda tu evaluación médica ocupacional en 4 pasos. Puedes volver atrás cuando quieras.'
                            CHECK (char_length(btrim(subtitulo_solicitar)) BETWEEN 1 AND 200),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  updated_by              uuid REFERENCES profiles(id) ON DELETE SET NULL
);

INSERT INTO configuracion (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

ALTER TABLE configuracion ENABLE ROW LEVEL SECURITY;

-- Pública: el botón de WhatsApp se ve también sin sesión. No guarda secretos.
DROP POLICY IF EXISTS "configuracion_lectura" ON configuracion;
CREATE POLICY "configuracion_lectura" ON configuracion FOR SELECT USING (true);

DROP POLICY IF EXISTS "configuracion_admin" ON configuracion;
CREATE POLICY "configuracion_admin" ON configuracion
  FOR UPDATE USING (is_admin()) WITH CHECK (is_admin());

-- ─── 2. Plantillas de mensajes ───────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS plantillas_mensaje (
  clave      text PRIMARY KEY CHECK (clave IN (
               'cita_confirmada', 'recordatorio_24h', 'resultado_disponible', 'factura_emitida')),
  texto      text NOT NULL CHECK (char_length(btrim(texto)) BETWEEN 1 AND 1000),
  canales    text[] NOT NULL DEFAULT '{correo}'
               CHECK (canales <@ ARRAY['whatsapp', 'sms', 'correo']::text[]),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES profiles(id) ON DELETE SET NULL
);

INSERT INTO plantillas_mensaje (clave, texto, canales) VALUES
  ('cita_confirmada',
   'Hola [paciente], tu evaluación médica ocupacional quedó confirmada para el [fecha] a las [hora] en [ips], [direccion]. Pruebas: [pruebas]. Lleva tu documento de identidad.',
   '{correo}'),
  ('recordatorio_24h',
   'Hola [paciente], te recordamos tu evaluación mañana [fecha] a las [hora] en [ips], [direccion]. Antes de ir: [preparacion]. Si no puedes asistir, cancela aquí: [enlace]',
   '{correo}'),
  ('resultado_disponible',
   '[ips] cargó el resultado de la evaluación de [paciente]. Puedes verlo en MedCitas: [enlace]',
   '{correo}'),
  ('factura_emitida',
   'Hola [empresa], ya está disponible la factura [numero] de [periodo] por [total]. Vence el [vence]. Puedes verla en MedCitas: [enlace]',
   '{correo}')
ON CONFLICT (clave) DO NOTHING;

ALTER TABLE plantillas_mensaje ENABLE ROW LEVEL SECURITY;

-- Solo el admin. Las Edge Functions leen con service role.
DROP POLICY IF EXISTS "plantillas_admin" ON plantillas_mensaje;
CREATE POLICY "plantillas_admin" ON plantillas_mensaje
  FOR ALL USING (is_admin()) WITH CHECK (is_admin());

-- Quién y cuándo cambió la configuración o una plantilla.
CREATE OR REPLACE FUNCTION public.marcar_edicion_config()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS configuracion_edicion ON configuracion;
CREATE TRIGGER configuracion_edicion BEFORE UPDATE ON configuracion
  FOR EACH ROW EXECUTE FUNCTION public.marcar_edicion_config();

DROP TRIGGER IF EXISTS plantillas_edicion ON plantillas_mensaje;
CREATE TRIGGER plantillas_edicion BEFORE UPDATE ON plantillas_mensaje
  FOR EACH ROW EXECUTE FUNCTION public.marcar_edicion_config();

-- ─── 3. Horas para cancelar guardadas en cada cita ──────────────────────────

ALTER TABLE appointments ADD COLUMN IF NOT EXISTS horas_cancelacion smallint;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS recordatorio_enviado_at timestamptz;

-- Al crear: toma la regla vigente. Al actualizar: nadie con sesión cambia
-- estas dos columnas (el sistema sí, para marcar el recordatorio).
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
    NEW.recordatorio_enviado_at := OLD.recordatorio_enviado_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS appointment_reglas_vigentes ON appointments;
CREATE TRIGGER appointment_reglas_vigentes
  BEFORE INSERT OR UPDATE ON appointments
  FOR EACH ROW EXECUTE FUNCTION public.cita_reglas_vigentes();

-- Igual que en la 022, salvo la regla de cancelación: usa las horas de la
-- cita (12 para las citas creadas antes de esta migración).
CREATE OR REPLACE FUNCTION validar_cambio_cita()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _rol   text;
  _horas integer;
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

  IF NEW.estado IS DISTINCT FROM OLD.estado THEN
    IF OLD.estado IN ('pendiente_pago', 'expirada') THEN
      RAISE EXCEPTION 'Esta cita se confirma o vence automáticamente según el pago.'
        USING HINT = 'ESTADO_DE_PAGO';
    END IF;
    _horas := COALESCE(OLD.horas_cancelacion, 12);
    IF NEW.estado = 'cancelada' AND _rol = 'particular' AND auth.uid() = OLD.solicitante_id
       AND ((OLD.fecha + OLD.hora) AT TIME ZONE 'America/Bogota') < now() + make_interval(hours => _horas) THEN
      RAISE EXCEPTION 'Solo puedes cancelar hasta % horas antes de la cita.', _horas
        USING HINT = 'CANCELACION_TARDIA';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- ─── 4. Recordatorio 24 h antes ─────────────────────────────────────────────
-- Citas agendadas que empiezan en las próximas 24 h y se crearon con más de
-- 24 h de anticipación (a las demás les acaba de llegar la confirmación).

CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE OR REPLACE FUNCTION public.enviar_recordatorios()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _ids uuid[];
BEGIN
  WITH marcadas AS (
    UPDATE appointments a
    SET recordatorio_enviado_at = now()
    WHERE a.estado = 'agendada'
      AND a.recordatorio_enviado_at IS NULL
      AND ((a.fecha + a.hora) AT TIME ZONE 'America/Bogota') > now()
      AND ((a.fecha + a.hora) AT TIME ZONE 'America/Bogota') <= now() + interval '24 hours'
      AND a.created_at < ((a.fecha + a.hora) AT TIME ZONE 'America/Bogota') - interval '24 hours'
    RETURNING a.id
  )
  SELECT array_agg(id) INTO _ids FROM marcadas;

  IF _ids IS NOT NULL THEN
    PERFORM net.http_post(
      url     := 'https://qjujxdgtmmubvfrfrtax.supabase.co/functions/v1/notify-plantilla',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFqdWp4ZGd0bW11YnZmcmZydGF4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5Nzk2NDUsImV4cCI6MjEwMTU1NTY0NX0.8Ab7OisH6krvPRtMw7-foHNbOOfYbcEzyDxc4WL13EI'
      ),
      body    := jsonb_build_object('tipo', 'recordatorio', 'ids', to_jsonb(_ids))
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.enviar_recordatorios() FROM PUBLIC, anon, authenticated;

SELECT cron.unschedule('medcitas-recordatorios')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'medcitas-recordatorios');
SELECT cron.schedule('medcitas-recordatorios', '*/15 * * * *', 'SELECT public.enviar_recordatorios()');

-- ─── 5. Factura emitida ──────────────────────────────────────────────────────
-- Se considera emitida cuando el admin sube su PDF por primera vez.

CREATE OR REPLACE FUNCTION public.avisar_factura_emitida()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM net.http_post(
    url     := 'https://qjujxdgtmmubvfrfrtax.supabase.co/functions/v1/notify-plantilla',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFqdWp4ZGd0bW11YnZmcmZydGF4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5Nzk2NDUsImV4cCI6MjEwMTU1NTY0NX0.8Ab7OisH6krvPRtMw7-foHNbOOfYbcEzyDxc4WL13EI'
    ),
    body    := jsonb_build_object('tipo', 'factura', 'id', NEW.id)
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS factura_emitida ON facturas_empresa;
CREATE TRIGGER factura_emitida
  AFTER UPDATE OF pdf_path ON facturas_empresa
  FOR EACH ROW
  WHEN (OLD.pdf_path IS NULL AND NEW.pdf_path IS NOT NULL)
  EXECUTE FUNCTION public.avisar_factura_emitida();
