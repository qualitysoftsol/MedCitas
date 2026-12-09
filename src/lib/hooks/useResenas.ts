import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { CalificacionIps, Resena, ResenaPublica } from "@/lib/database.types";

// Reseñas de las IPS (migración 029). Lo público sale de dos vistas sin el
// autor; la tabla solo la leen el autor y el admin. Se escribe con funciones SQL.

export const MAX_COMENTARIO = 500;

/** 4.6 → "4,6" */
export function formatPromedio(promedio: number) {
  return promedio.toLocaleString("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Fecha de una reseña: "12 nov 2026" */
export function fechaResena(iso: string) {
  return new Date(iso)
    .toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" })
    .replace(/\./g, "");
}

export type Calificaciones = Map<string, Pick<CalificacionIps, "promedio" | "total">>;

/** Promedio y número de reseñas de cada IPS que tiene al menos una. */
export function useCalificaciones() {
  return useQuery({
    queryKey: ["resenas", "calificaciones"],
    queryFn: async () => {
      const { data, error } = await supabase.from("ips_calificaciones").select("*");
      if (error) throw error;
      const map: Calificaciones = new Map();
      for (const c of data as CalificacionIps[]) {
        map.set(c.ips_id, { promedio: Number(c.promedio), total: c.total });
      }
      return map;
    },
    staleTime: 60_000,
  });
}

/** Reseñas visibles de una IPS, de la más reciente a la más antigua. */
export function useResenasIps(ipsId: string | undefined, limite = 20) {
  return useQuery({
    queryKey: ["resenas", "ips", ipsId, limite],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("resenas_publicas")
        .select("*")
        .eq("ips_id", ipsId!)
        .order("created_at", { ascending: false })
        .limit(limite);
      if (error) throw error;
      return data as ResenaPublica[];
    },
    enabled: !!ipsId,
  });
}

/** Reseñas que dejó el usuario, por cita. */
export function useMisResenas(userId: string | undefined) {
  return useQuery({
    queryKey: ["resenas", "mias", userId],
    queryFn: async () => {
      const { data, error } = await supabase.from("resenas").select("*").eq("autor_id", userId!);
      if (error) throw error;
      return new Map((data as Resena[]).map((r) => [r.appointment_id, r]));
    },
    enabled: !!userId,
  });
}

export type ResenaAdmin = Resena & { autor: { nombre: string } | null };

/** Admin: todas las reseñas de una IPS, también las ocultas, con quién las dejó. */
export function useResenasAdmin(ipsId: string | undefined) {
  return useQuery({
    queryKey: ["resenas", "admin", ipsId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("resenas")
        .select("*, autor:profiles!autor_id(nombre)")
        .eq("ips_id", ipsId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as ResenaAdmin[];
    },
    enabled: !!ipsId,
  });
}

export function useCalificarCita() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { appointmentId: string; estrellas: number; comentario: string }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.rpc as any)("calificar_cita", {
        p_appointment_id: v.appointmentId,
        p_estrellas: v.estrellas,
        p_comentario: v.comentario.trim() || null,
      });
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["resenas"] }),
  });
}

export function useModerarResena() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; oculta: boolean }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.rpc as any)("moderar_resena", {
        p_resena_id: v.id,
        p_oculta: v.oculta,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["resenas"] }),
  });
}
