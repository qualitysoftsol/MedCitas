-- ============================================================
-- MedCitas — Migration 034: mensajes del admin con empresas y particulares
-- (punto 15 de la revisión general)
-- Run in: Supabase Dashboard → SQL Editor → New query
--
-- Requiere: 024. Después, desplegar la Edge Function notify-mensajes
-- (supabase functions deploy notify-mensajes) y la app. Entre esta migración y
-- el despliegue de la app, la pantalla de Mensajes de la IPS da error: hacerlo
-- seguido.
--
-- 1. Las conversaciones ya no son solo con IPS: la contraparte del admin puede
--    ser una IPS, una Empresa o un Particular. conversaciones.ips_id pasa a
--    llamarse cuenta_id. Las conversaciones y mensajes que ya existen siguen
--    igual.
-- 2. Cualquiera de los dos lados abre un tema. Cada cuenta solo enlaza sus
--    propias citas y resultados: la IPS, los de su sede; la Empresa y el
--    Particular, los que solicitaron.
-- 3. Mismas reglas de 024: solo texto, nadie edita ni borra, aviso en la
--    campanita y correo si no se lee en 1 hora (sin el texto del mensaje).
-- 4. El botón de WhatsApp queda para soporte técnico e información de la
--    plataforma: su mensaje inicial cambia si nadie lo había personalizado.
--
-- Idempotente: se puede ejecutar más de una vez.
-- ============================================================

BEGIN;

-- ─── 1. Columna de la contraparte ────────────────────────────────────────────

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'conversaciones' AND column_name = 'ips_id') THEN
    ALTER TABLE public.conversaciones RENAME COLUMN ips_id TO cuenta_id;
  END IF;
END;
$$;

ALTER INDEX IF EXISTS public.conversaciones_ips RENAME TO conversaciones_cuenta;

COMMENT ON COLUMN public.conversaciones.cuenta_id IS
  'IPS, Empresa o Particular con quien conversa el administrador.';
COMMENT ON COLUMN public.mensajes.de_admin IS
  'Lado que escribió: true = administrador, false = la cuenta de la conversación.';

-- ─── 2. Quién ve qué ─────────────────────────────────────────────────────────

DROP POLICY IF EXISTS "conversaciones_leer" ON public.conversaciones;
CREATE POLICY "conversaciones_leer" ON public.conversaciones
  FOR SELECT USING (cuenta_id = auth.uid() OR is_admin());

DROP POLICY IF EXISTS "mensajes_leer" ON public.mensajes;
CREATE POLICY "mensajes_leer" ON public.mensajes
  FOR SELECT USING (
    is_admin()
    OR EXISTS (SELECT 1 FROM public.conversaciones c
               WHERE c.id = mensajes.conversacion_id AND c.cuenta_id = auth.uid())
  );

-- ─── 3. Funciones ────────────────────────────────────────────────────────────

-- Lado del usuario actual: su rol ('admin', 'ips', 'empresa' o 'particular'),
-- que también es la carpeta de su pantalla de mensajes (/app/<rol>/mensajes).
CREATE OR REPLACE FUNCTION public._lado_chat()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE WHEN role IN ('admin', 'ips', 'empresa', 'particular') THEN role::text END
  FROM profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public._conversacion_del_usuario(p_conversacion_id uuid, p_lado text)
RETURNS conversaciones
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _conv conversaciones;
BEGIN
  IF p_lado IS NULL THEN
    RAISE EXCEPTION 'Tu cuenta no puede usar los mensajes.';
  END IF;
  SELECT * INTO _conv FROM conversaciones WHERE id = p_conversacion_id;
  IF NOT FOUND OR (p_lado <> 'admin' AND _conv.cuenta_id <> auth.uid()) THEN
    RAISE EXCEPTION 'La conversación no existe.';
  END IF;
  RETURN _conv;
END;
$$;

-- El nombre de un parámetro no se cambia con CREATE OR REPLACE: se recrean.
DROP FUNCTION IF EXISTS public._insertar_mensaje(uuid, uuid, text, text, uuid, uuid);
CREATE FUNCTION public._insertar_mensaje(
  p_conversacion_id uuid,
  p_cuenta_id uuid,
  p_lado text,
  p_cuerpo text,
  p_appointment_id uuid,
  p_resultado_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _cuerpo text := trim(coalesce(p_cuerpo, ''));
  _id uuid;
BEGIN
  IF _cuerpo = '' THEN
    RAISE EXCEPTION 'Escribe un mensaje.';
  END IF;
  IF length(_cuerpo) > 4000 THEN
    RAISE EXCEPTION 'El mensaje no puede tener más de 4.000 caracteres.';
  END IF;
  IF p_appointment_id IS NOT NULL AND p_resultado_id IS NOT NULL THEN
    RAISE EXCEPTION 'Un mensaje solo puede enlazar una cita o un resultado.';
  END IF;
  -- Una cuenta es IPS o solicitante: la cita o el resultado debe ser suyo.
  IF p_appointment_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM appointments
                    WHERE id = p_appointment_id AND p_cuenta_id IN (ips_id, solicitante_id)) THEN
    RAISE EXCEPTION 'La cita enlazada no es de esta cuenta.';
  END IF;
  IF p_resultado_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM resultados
                    WHERE id = p_resultado_id AND p_cuenta_id IN (ips_id, solicitante_id)) THEN
    RAISE EXCEPTION 'El resultado enlazado no es de esta cuenta.';
  END IF;

  INSERT INTO mensajes (conversacion_id, autor_id, de_admin, cuerpo, appointment_id, resultado_id)
  VALUES (p_conversacion_id, auth.uid(), p_lado = 'admin', _cuerpo, p_appointment_id, p_resultado_id)
  RETURNING id INTO _id;

  UPDATE conversaciones SET ultimo_mensaje_at = now() WHERE id = p_conversacion_id;
  RETURN _id;
END;
$$;

-- Abre un tema con su primer mensaje. El administrador elige la cuenta; para
-- las demás cuentas siempre es la propia (p_cuenta_id se ignora).
DROP FUNCTION IF EXISTS public.iniciar_conversacion(text, text, uuid, uuid, uuid);
CREATE FUNCTION public.iniciar_conversacion(
  p_asunto text,
  p_cuerpo text,
  p_cuenta_id uuid DEFAULT NULL,
  p_appointment_id uuid DEFAULT NULL,
  p_resultado_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _lado text := _lado_chat();
  _asunto text := trim(coalesce(p_asunto, ''));
  _cuenta uuid;
  _id uuid;
BEGIN
  IF _lado IS NULL THEN
    RAISE EXCEPTION 'Tu cuenta no puede usar los mensajes.';
  END IF;
  IF _lado <> 'admin' THEN
    _cuenta := auth.uid();
  ELSIF p_cuenta_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM profiles WHERE id = p_cuenta_id AND role IN ('ips', 'empresa', 'particular')
  ) THEN
    RAISE EXCEPTION 'Elige la cuenta con la que quieres hablar.';
  ELSE
    _cuenta := p_cuenta_id;
  END IF;
  IF _asunto = '' THEN
    RAISE EXCEPTION 'Escribe el asunto de la conversación.';
  END IF;
  IF length(_asunto) > 150 THEN
    RAISE EXCEPTION 'El asunto no puede tener más de 150 caracteres.';
  END IF;

  INSERT INTO conversaciones (cuenta_id, asunto, creada_por)
  VALUES (_cuenta, _asunto, auth.uid())
  RETURNING id INTO _id;

  PERFORM _insertar_mensaje(_id, _cuenta, _lado, p_cuerpo, p_appointment_id, p_resultado_id);
  RETURN _id;
END;
$$;

CREATE OR REPLACE FUNCTION public.enviar_mensaje(
  p_conversacion_id uuid,
  p_cuerpo text,
  p_appointment_id uuid DEFAULT NULL,
  p_resultado_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _lado text := _lado_chat();
  _conv conversaciones;
BEGIN
  _conv := _conversacion_del_usuario(p_conversacion_id, _lado);
  -- Bloquea la fila: nadie cierra la conversación mientras se guarda el mensaje.
  PERFORM 1 FROM conversaciones WHERE id = _conv.id FOR UPDATE;
  IF (SELECT estado FROM conversaciones WHERE id = _conv.id) <> 'abierta' THEN
    RAISE EXCEPTION 'La conversación está cerrada. Reábrela para escribir.';
  END IF;
  RETURN _insertar_mensaje(_conv.id, _conv.cuenta_id, _lado, p_cuerpo, p_appointment_id, p_resultado_id);
END;
$$;

-- Marca como leídos los mensajes del otro lado y el aviso de la campanita.
CREATE OR REPLACE FUNCTION public.marcar_conversacion_leida(p_conversacion_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _lado text := _lado_chat();
  _conv conversaciones;
  _n integer;
BEGIN
  _conv := _conversacion_del_usuario(p_conversacion_id, _lado);

  UPDATE mensajes SET leido_at = now()
  WHERE conversacion_id = _conv.id AND leido_at IS NULL AND de_admin = (_lado <> 'admin');
  GET DIAGNOSTICS _n = ROW_COUNT;

  UPDATE notifications SET read = true
  WHERE user_id = auth.uid() AND enlace = _enlace_conversacion(_lado, _conv.id) AND NOT read;

  RETURN _n;
END;
$$;

-- ─── 4. Aviso en la campanita ────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.notificar_mensaje_nuevo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _conv    conversaciones;
  _cuenta  profiles;
  _destino text;
  _enlace  text;
  _autor   text;
  _texto   text := left(NEW.cuerpo, 140) || CASE WHEN length(NEW.cuerpo) > 140 THEN '…' ELSE '' END;
BEGIN
  SELECT * INTO _conv FROM conversaciones WHERE id = NEW.conversacion_id;
  SELECT * INTO _cuenta FROM profiles WHERE id = _conv.cuenta_id;
  _destino := CASE WHEN NEW.de_admin THEN _cuenta.role::text ELSE 'admin' END;
  _enlace  := _enlace_conversacion(_destino, NEW.conversacion_id);
  _autor   := CASE WHEN NEW.de_admin THEN 'Administrador MedCitas' ELSE _cuenta.nombre END;

  DELETE FROM notifications n
  USING profiles p
  WHERE n.user_id = p.id AND n.enlace = _enlace AND NOT n.read
    AND CASE WHEN NEW.de_admin THEN p.id = _conv.cuenta_id ELSE p.role = 'admin' END;

  INSERT INTO notifications (user_id, tipo, titulo, mensaje, enlace)
  SELECT p.id, 'mensaje_nuevo', 'Mensaje nuevo — ' || _conv.asunto, _autor || ': ' || _texto, _enlace
  FROM profiles p
  WHERE CASE WHEN NEW.de_admin THEN p.id = _conv.cuenta_id ELSE p.role = 'admin' END;

  RETURN NEW;
END;
$$;

-- ─── 5. Permisos de las funciones recreadas ──────────────────────────────────

REVOKE ALL ON FUNCTION public._insertar_mensaje(uuid, uuid, text, text, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.iniciar_conversacion(text, text, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.iniciar_conversacion(text, text, uuid, uuid, uuid) TO authenticated;

-- ─── 6. Botón de WhatsApp: soporte técnico e información ─────────────────────

ALTER TABLE public.configuracion
  ALTER COLUMN whatsapp_mensaje SET DEFAULT 'Hola, tengo una duda técnica o quiero información sobre MedCitas';
UPDATE public.configuracion
SET whatsapp_mensaje = 'Hola, tengo una duda técnica o quiero información sobre MedCitas'
WHERE whatsapp_mensaje = 'Hola, deseo obtener información';

COMMIT;

-- Para revisar: conversaciones por tipo de cuenta.
SELECT p.role AS tipo_de_cuenta, count(*) AS conversaciones
FROM public.conversaciones c JOIN public.profiles p ON p.id = c.cuenta_id
GROUP BY p.role;
