import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { Appointment, Profile } from "@/lib/database.types";

// Directorio del administrador (migración 026): cuentas, conteos para los
// avisos de "Incompleta" y accesos (Edge Function admin-usuarios).

/** Todas las cuentas. Misma clave que el Panel para compartir caché e invalidaciones. */
export function useCuentas() {
  return useQuery({
    queryKey: ["admin", "users"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("*").order("nombre");
      if (error) throw error;
      return data as Profile[];
    },
  });
}

/** Precios de todas las IPS: ips_id → (servicio_id → precio). */
export function usePreciosTodos() {
  return useQuery({
    queryKey: ["admin", "precios"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("precios_ips")
        .select("ips_id, servicio_id, precio");
      if (error) throw error;
      const porIps = new Map<string, Map<string, number>>();
      for (const p of data as { ips_id: string; servicio_id: string; precio: number }[]) {
        if (!porIps.has(p.ips_id)) porIps.set(p.ips_id, new Map());
        porIps.get(p.ips_id)!.set(p.servicio_id, p.precio);
      }
      return porIps;
    },
  });
}

/** Número de fotos de cada IPS. */
export function useFotosConteo() {
  return useQuery({
    queryKey: ["admin", "fotos-conteo"],
    queryFn: async () => {
      const { data, error } = await supabase.from("ips_fotos").select("ips_id");
      if (error) throw error;
      const conteo = new Map<string, number>();
      for (const f of data as { ips_id: string }[])
        conteo.set(f.ips_id, (conteo.get(f.ips_id) ?? 0) + 1);
      return conteo;
    },
  });
}

export interface ConteoCitas {
  total: number;
  /** Agendadas o pendientes de pago, de hoy en adelante. */
  proximas: number;
}

/** Citas por cuenta (como IPS o como solicitante). */
export function useCitasConteo() {
  return useQuery({
    queryKey: ["admin", "citas-conteo"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("appointments")
        .select("ips_id, solicitante_id, estado, fecha");
      if (error) throw error;
      const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
      const conteo = new Map<string, ConteoCitas>();
      const sumar = (id: string, proxima: boolean) => {
        const c = conteo.get(id) ?? { total: 0, proximas: 0 };
        c.total++;
        if (proxima) c.proximas++;
        conteo.set(id, c);
      };
      for (const a of data as Pick<
        Appointment,
        "ips_id" | "solicitante_id" | "estado" | "fecha"
      >[]) {
        const proxima =
          (a.estado === "agendada" || a.estado === "pendiente_pago") && a.fecha >= hoy;
        sumar(a.ips_id, proxima);
        sumar(a.solicitante_id, proxima);
      }
      return conteo;
    },
  });
}

/** Guarda cambios del perfil de cualquier cuenta (RLS: el admin puede). */
export function useGuardarCuenta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Profile> }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.from("profiles") as any).update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "users"] }),
  });
}

// ─── Crear cuentas (Edge Function create-user) ───────────────────────────────

export interface NuevaCuenta {
  email: string;
  password: string;
  role: "ips" | "empresa" | "particular";
  nombre: string;
  telefono?: string;
  nit?: string;
  /** IPS: código de habilitación del REPS. */
  codigo_reps?: string;
  cedula?: string;
  departamento?: string;
  ciudad?: string;
  direccion?: string;
  lat?: number;
  lng?: number;
  servicios?: string[];
}

export function useCrearCuenta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (cuenta: NuevaCuenta) => {
      const { data, error } = await supabase.functions.invoke("create-user", { body: cuenta });
      if (error) throw new Error(await mensajeDeFuncion(error, "No se pudo crear la cuenta"));
      return data as { user: { id: string } };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "users"] });
      qc.invalidateQueries({ queryKey: ["admin", "usuarios-auth"] });
    },
  });
}

// ─── Accesos (Edge Function admin-usuarios) ──────────────────────────────────

export interface UsuarioAuth {
  id: string;
  email: string | null;
  ultimo_ingreso: string | null;
  bloqueado: boolean;
  creado: string;
}

/** Correo, último ingreso y bloqueo de cada usuario, por id. */
export function useUsuariosAuth() {
  return useQuery({
    queryKey: ["admin", "usuarios-auth"],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("admin-usuarios", {
        body: { accion: "listar" },
      });
      if (error)
        throw new Error(await mensajeDeFuncion(error, "No se pudieron cargar los accesos"));
      const usuarios = (data as { usuarios: UsuarioAuth[] }).usuarios;
      return new Map(usuarios.map((u) => [u.id, u]));
    },
    retry: false,
    staleTime: 60_000,
  });
}

export function useBloquearUsuario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, bloquear }: { userId: string; bloquear: boolean }) => {
      const { error } = await supabase.functions.invoke("admin-usuarios", {
        body: { accion: bloquear ? "bloquear" : "desbloquear", user_id: userId },
      });
      if (error) throw new Error(await mensajeDeFuncion(error, "No se pudo cambiar el acceso"));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "usuarios-auth"] }),
  });
}

/** Envía al usuario el correo para crear una contraseña nueva (misma función que "Olvidé mi contraseña"). */
export function useEnviarRestablecer() {
  return useMutation({
    mutationFn: async (email: string) => {
      const { error } = await supabase.functions.invoke("reset-password", {
        body: { email, redirectTo: `${window.location.origin}/reset-password` },
      });
      if (error) throw new Error(await mensajeDeFuncion(error, "No se pudo enviar el correo"));
    },
  });
}

/** Mensaje legible del error de una Edge Function (su cuerpo trae `{ error }`). */
async function mensajeDeFuncion(error: unknown, porDefecto: string): Promise<string> {
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === "function") {
    try {
      const body = await ctx.json();
      if (typeof body?.error === "string") return body.error;
    } catch {
      /* cuerpo no JSON */
    }
  }
  const msg = (error as Error)?.message ?? "";
  if (/Failed to fetch|Failed to send a request/i.test(msg))
    return `${porDefecto}: no se pudo contactar al servidor.`;
  return porDefecto;
}
