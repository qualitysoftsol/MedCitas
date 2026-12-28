import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { Resultado } from "@/lib/database.types";
import { traerTodo } from "@/lib/paginar";

type DiagnosticoPrivado = { diagnostico: string };

export type ResultadoConDetalle = Resultado & {
  ips: { nombre: string; direccion: string | null } | null;
  appointment: { servicio: string; tipo_examen: string; hora: string; ciudad: string } | null;
  /** Solo llega a la IPS, al admin y al paciente Particular (migración 031). */
  privado: DiagnosticoPrivado | DiagnosticoPrivado[] | null;
};

/** Diagnóstico privado del resultado, o "" si este usuario no lo puede ver. */
export function diagnosticoDe(r: Pick<ResultadoConDetalle, "privado">): string {
  const p = Array.isArray(r.privado) ? r.privado[0] : r.privado;
  return p?.diagnostico ?? "";
}

export function useResultados(userId: string | undefined, role: string | undefined) {
  return useQuery({
    queryKey: ["resultados", userId],
    queryFn: async () => {
      if (!userId) return [];
      const data = await traerTodo(() =>
        supabase
          .from("resultados")
          .select(
            "*, ips:profiles!ips_id(nombre, direccion), appointment:appointments(servicio, tipo_examen, hora, ciudad), privado:resultados_diagnostico(diagnostico)",
          )
          .eq(role === "ips" ? "ips_id" : "solicitante_id", userId)
          .order("created_at", { ascending: false })
          .order("id"),
      );
      return data as unknown as ResultadoConDetalle[];
    },
    enabled: !!userId,
  });
}

/**
 * URL firmada (1 h) del PDF de un resultado, pedida en el momento del clic.
 * Con `download` el navegador descarga el archivo en vez de abrirlo.
 */
export async function getResultadoPdfUrl(path: string, download?: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from("resultados-pdfs")
    .createSignedUrl(path, 3600, download ? { download } : undefined);
  if (error) throw error;
  return data.signedUrl;
}

type NewResultado = Pick<
  Resultado,
  "appointment_id" | "ips_id" | "diagnostico" | "apto" | "observaciones"
> & { pdfFile: File };

export function useAddResultado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (r: NewResultado) => {
      // Nombre único: un PDF subido no se sobrescribe (migración 030), así que
      // un reintento tras un fallo sube un archivo nuevo en vez de chocar.
      const path = `${r.ips_id}/${r.appointment_id}-${crypto.randomUUID()}.pdf`;

      const { error: uploadError } = await supabase.storage
        .from("resultados-pdfs")
        .upload(path, r.pdfFile, { upsert: false, contentType: "application/pdf" });

      if (uploadError) throw new Error(`Error al subir el PDF: ${uploadError.message}`);

      // Paciente, solicitante y fecha los toma la base de datos de la cita, y en
      // la misma transacción la marca como atendida.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.rpc as any)("cargar_resultado", {
        p_appointment_id: r.appointment_id,
        p_diagnostico: r.diagnostico,
        p_apto: r.apto,
        p_observaciones: r.observaciones,
        p_pdf_path: path,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["resultados"] });
      qc.invalidateQueries({ queryKey: ["appointments"] });
    },
  });
}

export interface CorreccionResultado {
  resultado: Pick<Resultado, "id" | "ips_id" | "appointment_id">;
  diagnostico: string;
  apto: Resultado["apto"];
  observaciones: string;
  motivo: string;
  /** PDF corregido; sin archivo se conserva el actual. */
  pdfFile: File | null;
}

/**
 * Corrige un resultado ya cargado (corregir_resultado, migración 032). La
 * versión anterior queda guardada y el solicitante recibe un aviso.
 */
export function useCorregirResultado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (c: CorreccionResultado) => {
      let path: string | null = null;
      if (c.pdfFile) {
        path = `${c.resultado.ips_id}/${c.resultado.appointment_id}-${crypto.randomUUID()}.pdf`;
        const { error: uploadError } = await supabase.storage
          .from("resultados-pdfs")
          .upload(path, c.pdfFile, { upsert: false, contentType: "application/pdf" });
        if (uploadError) throw new Error(`Error al subir el PDF: ${uploadError.message}`);
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.rpc as any)("corregir_resultado", {
        p_resultado_id: c.resultado.id,
        p_diagnostico: c.diagnostico,
        p_apto: c.apto,
        p_observaciones: c.observaciones,
        p_pdf_path: path,
        p_motivo: c.motivo,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["resultados"] });
      qc.invalidateQueries({ queryKey: ["resultado-pdf-url"] });
    },
  });
}

export function useResultadoPdfUrl(path: string | undefined) {
  return useQuery({
    queryKey: ["resultado-pdf-url", path],
    queryFn: async () => {
      if (!path) return null;
      const { data, error } = await supabase.storage
        .from("resultados-pdfs")
        .createSignedUrl(path, 3600);
      if (error) throw error;
      return data.signedUrl;
    },
    enabled: !!path,
    staleTime: 50 * 60 * 1000, // refrescar antes de que expire (50 min)
  });
}
