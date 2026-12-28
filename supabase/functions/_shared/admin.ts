import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * ¿Quien llama es admin? Usa is_admin() de la base de datos con la sesión de
 * quien llama, así aplica la misma regla que en todas partes: si el admin
 * activó el segundo factor, su sesión debe haber pasado el código (migración 033).
 */
export async function esAdmin(authorization: string | null): Promise<boolean> {
  if (!authorization) return false;
  const cliente = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data, error } = await cliente.rpc("is_admin");
  return !error && data === true;
}
