import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  cargarPlantilla,
  enviarCorreo,
  escapar,
  htmlCorreo,
  rellenar,
  sitio,
} from "../_shared/plantillas.ts";

serve(async (req) => {
  const payload = await req.json();
  const record = payload.record;
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const { data: ips } = await supabase
    .from("profiles")
    .select("nombre")
    .eq("id", record.ips_id)
    .single();
  const {
    data: { user: solUser },
  } = await supabase.auth.admin.getUserById(record.solicitante_id);

  const aptoLabel =
    record.apto === "apto"
      ? "Apto"
      : record.apto === "apto_restricciones"
        ? "Apto con restricciones"
        : "No apto";

  // Texto de la plantilla "Resultado disponible" (Configuración) + aptitud y diagnóstico.
  const { data: solicitante } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", record.solicitante_id)
    .single();
  const plantilla = await cargarPlantilla(supabase, "resultado_disponible");
  const enlace = `${sitio()}/app/${solicitante?.role === "particular" ? "particular" : "empresa"}/resultados`;
  const texto = rellenar(plantilla.texto, {
    paciente: record.empleado_nombre,
    ips: ips?.nombre ?? "La IPS",
    enlace,
  });
  const extra = `
      <p>Aptitud: <strong>${aptoLabel}</strong></p>
      <p>Diagnóstico: ${escapar(record.diagnostico ?? "")}</p>`;

  if (solUser?.email && plantilla.canales.includes("correo")) {
    await enviarCorreo(
      solUser.email,
      `Resultado disponible — ${record.empleado_nombre}`,
      htmlCorreo(texto, extra, "Ver resultado completo", enlace),
      "notify-resultado",
    );
  }

  // Insert in-app notification for solicitante
  await supabase.from("notifications").insert([
    {
      user_id: record.solicitante_id,
      tipo: "resultado_cargado",
      titulo: `Resultado disponible — ${record.empleado_nombre}`,
      mensaje: `${ips?.nombre} ha cargado el resultado de ${record.empleado_nombre}. Aptitud: ${aptoLabel}.`,
    },
  ]);

  return new Response("ok");
});
