import type { Comision, Profile, Servicio } from "@/lib/database.types";

// ─── Estado de una IPS ────────────────────────────────────────────────────────
// "Incompleta" es solo un aviso para el admin: no cambia lo que ven empresas y
// particulares. Sin servicios con precio la IPS no puede crear horarios; sin
// fotos sigue apareciendo en Solicitar cita.

export type EstadoIps =
  | { tipo: "por_aprobar" }
  | { tipo: "inactiva" }
  | { tipo: "incompleta"; faltas: string[] }
  | { tipo: "activa" };

export function estadoIps(
  ips: Profile,
  precios: Map<string, number> | undefined,
  fotos: number,
  catalogo: Servicio[],
): EstadoIps {
  // Se registró sola y el admin aún no la aprueba (migración 031).
  if (ips.activa === false && !ips.aprobada_at) return { tipo: "por_aprobar" };
  if (ips.activa === false) return { tipo: "inactiva" };
  const faltas: string[] = [];
  const ofrecidos = ips.servicios ?? [];
  if (ofrecidos.length === 0) faltas.push("sin servicios");
  else {
    const sinPrecio = ofrecidos.some((nombre) => {
      const s = catalogo.find((c) => c.nombre === nombre);
      return s != null && !precios?.get(s.id);
    });
    if (sinPrecio) faltas.push("sin precios");
  }
  if (fotos === 0) faltas.push("sin fotos");
  return faltas.length > 0 ? { tipo: "incompleta", faltas } : { tipo: "activa" };
}

export const ESTADO_FILTRO = [
  { value: "todos", label: "Todos los estados" },
  { value: "por_aprobar", label: "Por aprobar" },
  { value: "activa", label: "Activas" },
  { value: "incompleta", label: "Incompletas" },
  { value: "inactiva", label: "Inactivas" },
] as const;

// ─── Comisión (misma regla que comision_aplicable de la migración 016) ──────

/** Gana la regla más específica: IPS pesa 4, servicio 2, tipo de cliente 1. */
export function comisionAplicable(
  comisiones: Comision[],
  ipsId: string,
  servicioId: string,
  rol: "empresa" | "particular",
): number {
  let mejor: Comision | null = null;
  let mejorPeso = -1;
  for (const c of comisiones) {
    if (c.ips_id && c.ips_id !== ipsId) continue;
    if (c.servicio_id && c.servicio_id !== servicioId) continue;
    if (c.rol && c.rol !== rol) continue;
    const peso = (c.ips_id ? 4 : 0) + (c.servicio_id ? 2 : 0) + (c.rol ? 1 : 0);
    if (peso > mejorPeso) {
      mejor = c;
      mejorPeso = peso;
    }
  }
  return mejor ? Number(mejor.porcentaje) : 0;
}

/** Total al cliente redondeado al peso (precio_con_comision). */
export const conComision = (precio: number, pct: number) =>
  Math.round((precio * (100 + pct)) / 100);

// ─── Utilidades de texto ──────────────────────────────────────────────────────

const rtf = new Intl.RelativeTimeFormat("es", { numeric: "auto" });

/** "hace 3 días", "ayer", "hace 5 minutos". */
export function haceTiempo(iso: string): string {
  const seg = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const abs = Math.abs(seg);
  if (abs < 60) return "hace un momento";
  if (abs < 3600) return rtf.format(Math.round(seg / 60), "minute");
  if (abs < 86_400) return rtf.format(Math.round(seg / 3600), "hour");
  if (abs < 30 * 86_400) return rtf.format(Math.round(seg / 86_400), "day");
  if (abs < 365 * 86_400) return rtf.format(Math.round(seg / (30 * 86_400)), "month");
  return rtf.format(Math.round(seg / (365 * 86_400)), "year");
}

/** Compara sin tildes ni mayúsculas. */
export const normalizar = (s: string | null | undefined) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

export const soloDigitos = (v: string) => v.replace(/\D/g, "");

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const ROL_LABEL: Record<Profile["role"], string> = {
  admin: "Administrador",
  ips: "IPS",
  empresa: "Empresa",
  particular: "Particular",
};
