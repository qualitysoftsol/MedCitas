import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type {
  CanalMensaje,
  ClavePlantilla,
  Configuracion,
  PlantillaMensaje,
} from "@/lib/database.types";

// Configuración del administrador (migración 028).

/** Valores por defecto: los mismos de la migración. Se usan mientras carga o si falla. */
export const CONFIG_POR_DEFECTO: Configuracion = {
  id: true,
  minutos_reserva: 30,
  horas_cancelacion: 12,
  max_filas_archivo: 200,
  empleados_por_dia: 6,
  whatsapp_numero: "573203744639",
  whatsapp_mensaje: "Hola, tengo una duda técnica o quiero información sobre MedCitas",
  whatsapp_ocultar_pago: true,
  texto_privacidad: "Solo las personas autorizadas pueden ver tus datos médicos.",
  subtitulo_solicitar:
    "Agenda tu evaluación médica ocupacional en 4 pasos. Puedes volver atrás cuando quieras.",
  updated_at: "",
  updated_by: null,
};

const CLAVE = ["configuracion"] as const;

/** Configuración vigente. Nunca queda vacía: sin datos, usa los valores por defecto. */
export function useConfiguracion() {
  const q = useQuery({
    queryKey: CLAVE,
    queryFn: async () => {
      const { data, error } = await supabase.from("configuracion").select("*").maybeSingle();
      if (error) throw error;
      return (data as Configuracion | null) ?? CONFIG_POR_DEFECTO;
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });
  return { config: q.data ?? CONFIG_POR_DEFECTO, cargando: q.isLoading, error: q.error };
}

export type CambiosConfig = Partial<Omit<Configuracion, "id" | "updated_at" | "updated_by">>;

export function useGuardarConfiguracion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (cambios: CambiosConfig) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.from("configuracion") as any)
        .update(cambios)
        .eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: CLAVE }),
  });
}

// ─── Plantillas ───────────────────────────────────────────────────────────────

export interface InfoPlantilla {
  clave: ClavePlantilla;
  titulo: string;
  /** Para quién es y cuándo sale. */
  cuando: string;
  variables: string[];
}

export const PLANTILLAS: InfoPlantilla[] = [
  {
    clave: "cita_confirmada",
    titulo: "Cita confirmada",
    cuando: "Al paciente (particular o empleado) cuando se confirma la cita.",
    variables: [
      "paciente",
      "fecha",
      "hora",
      "ips",
      "direccion",
      "pruebas",
      "preparacion",
      "enlace",
    ],
  },
  {
    clave: "recordatorio_24h",
    titulo: "Recordatorio 24 h antes",
    cuando:
      "Al paciente el día anterior. No se envía si la cita se agendó con menos de 24 h de anticipación.",
    variables: [
      "paciente",
      "fecha",
      "hora",
      "ips",
      "direccion",
      "pruebas",
      "preparacion",
      "enlace",
    ],
  },
  {
    clave: "resultado_disponible",
    titulo: "Resultado disponible",
    cuando: "A quien solicitó la cita, cuando la IPS carga el resultado.",
    variables: ["paciente", "ips", "enlace"],
  },
  {
    clave: "factura_emitida",
    titulo: "Factura emitida (empresas)",
    cuando: "A la empresa y a su contacto de contabilidad, cuando se sube el PDF de la factura.",
    variables: ["empresa", "numero", "periodo", "total", "vence", "enlace"],
  },
];

export const CANALES: { value: CanalMensaje; label: string; disponible: boolean }[] = [
  { value: "whatsapp", label: "WhatsApp", disponible: false },
  { value: "sms", label: "SMS", disponible: false },
  { value: "correo", label: "Correo", disponible: true },
];

export function usePlantillas() {
  return useQuery({
    queryKey: ["plantillas"],
    queryFn: async () => {
      const { data, error } = await supabase.from("plantillas_mensaje").select("*");
      if (error) throw error;
      return new Map((data as PlantillaMensaje[]).map((p) => [p.clave, p]));
    },
  });
}

export function useGuardarPlantillas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (
      cambios: { clave: ClavePlantilla; texto: string; canales: CanalMensaje[] }[],
    ) => {
      for (const c of cambios) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { error } = await (supabase.from("plantillas_mensaje") as any)
          .update({ texto: c.texto, canales: c.canales })
          .eq("clave", c.clave);
        if (error) throw error;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["plantillas"] }),
  });
}

/** Envía la plantilla, con datos de ejemplo, al correo del admin. */
export function useEnviarPrueba() {
  return useMutation({
    mutationFn: async ({ clave, texto }: { clave: ClavePlantilla; texto: string }) => {
      const { data, error } = await supabase.functions.invoke("notify-plantilla", {
        body: { tipo: "prueba", clave, texto },
      });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const cuerpo = await ctx?.json?.().catch(() => null);
        throw new Error(cuerpo?.error ?? "No se pudo enviar la prueba");
      }
      return data as { to: string };
    },
  });
}
