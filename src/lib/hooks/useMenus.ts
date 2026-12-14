import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import {
  aplicarMenu,
  rutaVisible,
  type FilaMenu,
  type OpcionMenu,
  type Rol,
  type RolConfigurable,
} from "@/lib/menus";

// Menús por rol (migración 027).

const clave = (rol: Rol) => ["menus", rol] as const;

/** Lo que el admin guardó para un rol. El admin no tiene filas: su menú es fijo. */
export function useFilasMenu(rol: Rol | undefined) {
  return useQuery({
    queryKey: clave(rol ?? "admin"),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("menus_rol")
        .select("rol, clave, titulo, descripcion, orden, visible")
        .eq("rol", rol!);
      if (error) throw error;
      return data as FilaMenu[];
    },
    enabled: !!rol && rol !== "admin",
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

/**
 * Opciones del menú de un rol, ya ordenadas y renombradas. Si la consulta
 * falla (p. ej. la migración 027 aún no corre) se usa el menú por defecto.
 */
export function useMenu(rol: Rol | undefined): {
  opciones: OpcionMenu[];
  cargando: boolean;
} {
  const q = useFilasMenu(rol);
  if (!rol) return { opciones: [], cargando: true };
  return {
    opciones: aplicarMenu(rol, q.data),
    cargando: rol !== "admin" && q.isLoading,
  };
}

/**
 * Función que dice si una ruta del usuario actual se puede abrir: sirve para
 * no mostrar botones ni enlaces hacia opciones que el admin ocultó (el layout
 * /app las bloquea de todos modos).
 */
export function useRutaVisible(): (to: string) => boolean {
  const { profile } = useAuth();
  const { opciones } = useMenu(profile?.role);
  return (to) => rutaVisible(opciones, to);
}

/** Guarda el menú completo de un rol (todas las opciones, en orden). */
export function useGuardarMenu() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ rol, opciones }: { rol: RolConfigurable; opciones: OpcionMenu[] }) => {
      const ahora = new Date().toISOString();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.from("menus_rol") as any).upsert(
        opciones.map((o, i) => ({
          rol,
          clave: o.to,
          titulo: o.title.trim(),
          descripcion: o.descripcion.trim() || null,
          orden: i,
          visible: o.visible,
          updated_at: ahora,
        })),
        { onConflict: "rol,clave" },
      );
      if (error) throw error;
    },
    onSuccess: (_d, { rol }) => qc.invalidateQueries({ queryKey: clave(rol) }),
  });
}

/** Vuelve al menú por defecto: borra lo guardado para el rol. */
export function useRestaurarMenu() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rol: RolConfigurable) => {
      const { error } = await supabase.from("menus_rol").delete().eq("rol", rol);
      if (error) throw error;
    },
    onSuccess: (_d, rol) => qc.invalidateQueries({ queryKey: clave(rol) }),
  });
}
