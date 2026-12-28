// Accesos de los usuarios para el Directorio del administrador.
// Los correos, el último ingreso y el bloqueo viven en auth.users, que el
// navegador no puede leer: esta función los expone solo al admin.
//
// POST { accion: "listar" }                       → { usuarios: UsuarioAuth[] }
// POST { accion: "bloquear" | "desbloquear", user_id } → { ok: true }
//
// Restablecer la contraseña no pasa por aquí: el cliente usa `reset-password`.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { esAdmin } from "../_shared/admin.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Bloqueo "indefinido": Supabase exige una duración (100 años).
const BLOQUEO = "876000h";

interface UsuarioAuth {
  id: string;
  email: string | null;
  ultimo_ingreso: string | null;
  bloqueado: boolean;
  creado: string;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser(token);
  if (authError || !user) return json({ error: "No autorizado" }, 401);

  const { data: caller } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  // Con segundo factor activado, la sesión debe haber pasado el código (migración 033).
  if (caller?.role !== "admin" || !(await esAdmin(req.headers.get("Authorization"))))
    return json({ error: "Solo el administrador" }, 403);

  const body = await req.json().catch(() => ({}));
  const accion = body?.accion;

  if (accion === "listar") {
    const usuarios: UsuarioAuth[] = [];
    const ahora = Date.now();
    for (let page = 1; ; page++) {
      const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) return json({ error: error.message }, 500);
      for (const u of data.users) {
        const hasta = (u as { banned_until?: string | null }).banned_until;
        usuarios.push({
          id: u.id,
          email: u.email ?? null,
          ultimo_ingreso: u.last_sign_in_at ?? null,
          bloqueado: !!hasta && new Date(hasta).getTime() > ahora,
          creado: u.created_at,
        });
      }
      if (data.users.length < 1000) break;
    }
    return json({ usuarios });
  }

  if (accion === "bloquear" || accion === "desbloquear") {
    const userId = body?.user_id;
    if (typeof userId !== "string" || !userId) return json({ error: "Falta user_id" }, 400);
    if (userId === user.id) return json({ error: "No puedes bloquear tu propia cuenta" }, 400);

    const { data: destino } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .single();
    if (destino?.role === "admin")
      return json({ error: "No se puede bloquear a un administrador" }, 400);

    const { error } = await supabase.auth.admin.updateUserById(userId, {
      ban_duration: accion === "bloquear" ? BLOQUEO : "none",
    });
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  }

  return json({ error: "Acción no válida" }, 400);
});
