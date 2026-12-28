import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { Appointment, Profile } from "@/lib/database.types";
import type { AppointmentWithNames } from "@/lib/hooks/useAppointments";

// Citas para el admin (punto 13 de la revisión): búsqueda y filtros en la base
// de datos y paginación con el total exacto, sin traer todas las filas.

export const CITAS_POR_PAGINA = 25;

export interface FiltrosCitas {
  /** Nombre o documento del paciente. */
  busqueda: string;
  estado: Appointment["estado"] | "todos";
  ipsId: string | null;
  solicitanteId: string | null;
  desde: string;
  hasta: string;
  pagina: number;
}

export type CitaAdmin = AppointmentWithNames & {
  solicitante: { nombre: string; role: Profile["role"] } | null;
};

/** Quita los caracteres que separan condiciones en un filtro `or` de PostgREST. */
const limpiar = (s: string) => s.replace(/[,()*%\\]/g, " ").trim();

export function useCitasAdmin(f: FiltrosCitas) {
  return useQuery({
    queryKey: ["admin", "citas", f],
    queryFn: async () => {
      let q = supabase
        .from("appointments")
        .select(
          "*, ips:profiles!ips_id(nombre, direccion, telefono, lat, lng), solicitante:profiles!solicitante_id(nombre, role)",
          { count: "exact" },
        );
      if (f.estado !== "todos") q = q.eq("estado", f.estado);
      if (f.ipsId) q = q.eq("ips_id", f.ipsId);
      if (f.solicitanteId) q = q.eq("solicitante_id", f.solicitanteId);
      if (f.desde) q = q.gte("fecha", f.desde);
      if (f.hasta) q = q.lte("fecha", f.hasta);
      const texto = limpiar(f.busqueda);
      if (texto) q = q.or(`empleado_nombre.ilike.*${texto}*,empleado_cedula.ilike.*${texto}*`);

      const desde = (f.pagina - 1) * CITAS_POR_PAGINA;
      const { data, error, count } = await q
        .order("fecha", { ascending: false })
        .order("hora", { ascending: false })
        .order("id")
        .range(desde, desde + CITAS_POR_PAGINA - 1);
      if (error) throw error;
      return { citas: data as unknown as CitaAdmin[], total: count ?? 0 };
    },
    placeholderData: keepPreviousData,
  });
}
