-- ============================================================
-- MedCitas — Migration 029: reseñas de las IPS
--
-- 1. resenas: una calificación de 1 a 5 estrellas, con comentario opcional,
--    por cada cita atendida. La deja quien solicitó la cita (el particular o
--    la empresa). No se edita ni se borra.
-- 2. Lo público no lleva nombre: las vistas resenas_publicas e
--    ips_calificaciones muestran estrellas, comentario, fecha y si la dejó un
--    particular o una empresa. La tabla (con el autor) solo la leen el autor
--    y el administrador.
-- 3. El navegador no escribe en la tabla: califica con calificar_cita y el
--    administrador oculta o vuelve a mostrar una reseña con moderar_resena.
--    Una reseña oculta no cuenta en el promedio.
--
-- Solo agrega. Idempotente: se puede ejecutar más de una vez.
-- Ejecutar en: Supabase Dashboard → SQL Editor → New query
-- ============================================================

-- ─── 1. Tabla ────────────────────────────────────────────────────────────────

-- Sin ON DELETE CASCADE, igual que las citas y los resultados: el historial
-- se conserva.
CREATE TABLE IF NOT EXISTS resenas (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL UNIQUE REFERENCES appointments(id),
  ips_id         uuid NOT NULL REFERENCES profiles(id),
  autor_id       uuid NOT NULL REFERENCES profiles(id),
  autor_rol      text NOT NULL CHECK (autor_rol IN ('empresa', 'particular')),
  estrellas      smallint NOT NULL CHECK (estrellas BETWEEN 1 AND 5),
  comentario     text CHECK (char_length(comentario) BETWEEN 1 AND 500),
  oculta         boolean NOT NULL DEFAULT false,
  oculta_por     uuid REFERENCES profiles(id) ON DELETE SET NULL,
  oculta_at      timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS resenas_ips ON resenas (ips_id, created_at DESC);
CREATE INDEX IF NOT EXISTS resenas_autor ON resenas (autor_id);

-- ─── 2. Quién ve qué ─────────────────────────────────────────────────────────

ALTER TABLE resenas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "resenas_leer" ON resenas;
CREATE POLICY "resenas_leer" ON resenas
  FOR SELECT USING (autor_id = auth.uid() OR is_admin());

-- Sin políticas de INSERT, UPDATE ni DELETE: el navegador solo lee.

-- Las dos vistas se leen con los permisos de quien las creó (no aplican la
-- regla de arriba) a propósito: publican las reseñas visibles sin el autor.
CREATE OR REPLACE VIEW resenas_publicas WITH (security_invoker = false) AS
  SELECT id, ips_id, autor_rol, estrellas, comentario, created_at
  FROM resenas
  WHERE NOT oculta;

CREATE OR REPLACE VIEW ips_calificaciones WITH (security_invoker = false) AS
  SELECT ips_id,
         round(avg(estrellas), 1)::float8 AS promedio,
         count(*)::int AS total
  FROM resenas
  WHERE NOT oculta
  GROUP BY ips_id;

GRANT SELECT ON resenas_publicas, ips_calificaciones TO anon, authenticated;

-- ─── 3. Funciones ────────────────────────────────────────────────────────────

-- Califica una cita propia ya atendida (o con resultado cargado). Una sola vez.
CREATE OR REPLACE FUNCTION public.calificar_cita(
  p_appointment_id uuid,
  p_estrellas integer,
  p_comentario text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _cita appointments;
  _rol text;
  _comentario text := nullif(btrim(coalesce(p_comentario, '')), '');
  _id uuid;
BEGIN
  SELECT * INTO _cita FROM appointments WHERE id = p_appointment_id;
  IF NOT FOUND OR auth.uid() IS NULL OR _cita.solicitante_id <> auth.uid() THEN
    RAISE EXCEPTION 'La cita no existe.';
  END IF;
  SELECT role::text INTO _rol FROM profiles WHERE id = auth.uid();
  IF _rol IS NULL OR _rol NOT IN ('empresa', 'particular') THEN
    RAISE EXCEPTION 'Solo quien solicitó la cita puede calificar a la IPS.';
  END IF;
  IF _cita.estado::text <> 'atendida'
     AND NOT EXISTS (SELECT 1 FROM resultados WHERE appointment_id = _cita.id) THEN
    RAISE EXCEPTION 'Solo puedes calificar una cita que ya fue atendida.'
      USING HINT = 'CITA_NO_ATENDIDA';
  END IF;
  IF p_estrellas IS NULL OR p_estrellas NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'Elige de 1 a 5 estrellas.';
  END IF;
  IF char_length(_comentario) > 500 THEN
    RAISE EXCEPTION 'El comentario no puede tener más de 500 caracteres.';
  END IF;
  IF EXISTS (SELECT 1 FROM resenas WHERE appointment_id = _cita.id) THEN
    RAISE EXCEPTION 'Ya calificaste esta cita.' USING HINT = 'YA_CALIFICADA';
  END IF;

  INSERT INTO resenas (appointment_id, ips_id, autor_id, autor_rol, estrellas, comentario)
  VALUES (_cita.id, _cita.ips_id, auth.uid(), _rol, p_estrellas, _comentario)
  RETURNING id INTO _id;
  RETURN _id;
EXCEPTION
  -- Dos envíos al mismo tiempo: gana el primero.
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Ya calificaste esta cita.' USING HINT = 'YA_CALIFICADA';
END;
$$;

-- El administrador oculta una reseña (deja de verse y de contar en el
-- promedio) o la vuelve a mostrar.
CREATE OR REPLACE FUNCTION public.moderar_resena(p_resena_id uuid, p_oculta boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador puede ocultar o mostrar reseñas.'
      USING ERRCODE = '42501';
  END IF;
  UPDATE resenas
  SET oculta     = coalesce(p_oculta, false),
      oculta_por = CASE WHEN coalesce(p_oculta, false) THEN auth.uid() END,
      oculta_at  = CASE WHEN coalesce(p_oculta, false) THEN now() END
  WHERE id = p_resena_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La reseña no existe.';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.calificar_cita(uuid, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.moderar_resena(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.calificar_cita(uuid, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.moderar_resena(uuid, boolean) TO authenticated;
