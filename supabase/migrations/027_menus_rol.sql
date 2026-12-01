-- ============================================================
-- MedCitas — Migration 027: Menús por rol
--
-- El admin renombra, reordena y oculta las opciones del menú lateral de
-- IPS, Empresa y Particular. La lista de opciones que existen vive en el
-- código (src/lib/menus.ts); esta tabla solo guarda lo que el admin cambió.
-- Sin filas para un rol, ese rol ve el menú por defecto.
--
-- Ocultar una opción no quita el permiso: cada página sigue protegida por
-- rol. "Mi perfil" no se configura: siempre visible y al final.
--
-- Solo agrega una tabla: la versión publicada de la app no la usa.
-- Idempotente: se puede ejecutar más de una vez.
-- Ejecutar en: Supabase Dashboard → SQL Editor → New query
-- ============================================================

CREATE TABLE IF NOT EXISTS menus_rol (
  rol         text NOT NULL CHECK (rol IN ('ips', 'empresa', 'particular')),
  -- Ruta de la opción, p. ej. '/app/empresa/citas'.
  clave       text NOT NULL CHECK (clave LIKE '/app/%'),
  titulo      text NOT NULL CHECK (char_length(btrim(titulo)) BETWEEN 1 AND 40),
  descripcion text CHECK (descripcion IS NULL OR char_length(descripcion) <= 120),
  orden       smallint NOT NULL CHECK (orden >= 0),
  visible     boolean NOT NULL DEFAULT true,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rol, clave)
);

ALTER TABLE menus_rol ENABLE ROW LEVEL SECURITY;

-- Cualquier usuario con sesión lee los menús (solo nombres y orden).
DROP POLICY IF EXISTS "menus_rol_lectura" ON menus_rol;
CREATE POLICY "menus_rol_lectura" ON menus_rol
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- Solo el admin los cambia.
DROP POLICY IF EXISTS "menus_rol_admin" ON menus_rol;
CREATE POLICY "menus_rol_admin" ON menus_rol
  FOR ALL USING (is_admin()) WITH CHECK (is_admin());
