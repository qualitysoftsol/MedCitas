// Mensajes con plantilla que no salen de otra función (migración 028):
//
// POST { tipo: "recordatorio", ids: uuid[] }  ← pg_cron (enviar_recordatorios)
// POST { tipo: "factura", id: uuid }          ← trigger factura_emitida
// POST { tipo: "prueba", clave }              ← admin, "Enviarme una prueba"
//
// Las llamadas de la base de datos traen la clave anon (pública). Por eso cada
// tipo vuelve a leer y validar los datos con service role antes de enviar:
// solo citas recién marcadas por el cron y facturas con PDF.
// deno-lint-ignore-file no-explicit-any
/* eslint-disable @typescript-eslint/no-explicit-any */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { esAdmin } from "../_shared/admin.ts";
import {
  ASUNTO,
  type ClavePlantilla,
  PLANTILLAS_POR_DEFECTO,
  cargarPlantilla,
  enviarCorreo,
  fechaLarga,
  horaCorta,
  htmlCorreo,
  mesLargo,
  pesos,
  rellenar,
  sitio,
} from "../_shared/plantillas.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uno = <T>(v: T | T[] | null | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const body = await req.json().catch(() => ({}));

  if (body?.tipo === "recordatorio") {
    const ids = (Array.isArray(body.ids) ? body.ids : []).filter(
      (x: unknown) => typeof x === "string" && UUID.test(x),
    );
    return json({ enviados: await recordatorios(supabase, ids) });
  }

  if (body?.tipo === "factura") {
    if (typeof body.id !== "string" || !UUID.test(body.id)) return json({ error: "id" }, 400);
    return json({ enviados: await facturaEmitida(supabase, body.id) });
  }

  if (body?.tipo === "prueba") {
    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const {
      data: { user },
    } = await supabase.auth.getUser(token);
    if (!user) return json({ error: "No autorizado" }, 401);
    const { data: yo } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (yo?.role !== "admin" || !(await esAdmin(req.headers.get("Authorization"))))
      return json({ error: "Solo el administrador" }, 403);
    const clave = body.clave as ClavePlantilla;
    if (!(clave in PLANTILLAS_POR_DEFECTO)) return json({ error: "Plantilla no válida" }, 400);
    if (!user.email) return json({ error: "Tu cuenta no tiene correo" }, 400);
    // Se prueba el texto que el admin tiene en pantalla, aunque no lo haya guardado.
    const texto =
      typeof body.texto === "string" && body.texto.trim()
        ? body.texto.slice(0, 1000)
        : (await cargarPlantilla(supabase, clave)).texto;
    const ok = await enviarCorreo(
      user.email,
      `[Prueba] ${ASUNTO[clave]}`,
      htmlCorreo(rellenar(texto, EJEMPLO)),
      "notify-plantilla:prueba",
    );
    return ok ? json({ ok: true, to: user.email }) : json({ error: "No se pudo enviar" }, 502);
  }

  return json({ error: "Tipo no válido" }, 400);
});

/** Datos de ejemplo para "Enviarme una prueba". */
const EJEMPLO: Record<string, string> = {
  paciente: "María Pérez",
  fecha: fechaLarga(new Date(Date.now() + 86_400_000).toISOString()),
  hora: "8:30 a. m.",
  ips: "IPS de ejemplo",
  direccion: "Cra 49 #91-25, Bogotá",
  pruebas: "Medicina general, Audiometría",
  preparacion: "Ayuno de 8 horas. Lleva tu documento de identidad.",
  enlace: `${sitio()}/app/particular/citas`,
  empresa: "Empresa de ejemplo S.A.S.",
  numero: "FE-1024",
  periodo: mesLargo(new Date().toISOString()),
  total: pesos(1250000),
  vence: fechaLarga(new Date(Date.now() + 30 * 86_400_000).toISOString()),
};

async function correoDe(supabase: any, userId: string): Promise<string | null> {
  const {
    data: { user },
  } = await supabase.auth.admin.getUserById(userId);
  return user?.email ?? null;
}

// ─── Recordatorio 24 h antes ─────────────────────────────────────────────────

async function recordatorios(supabase: any, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const plantilla = await cargarPlantilla(supabase, "recordatorio_24h");
  if (!plantilla.canales.includes("correo")) return 0;

  // Solo las que el cron marcó en la última hora y siguen agendadas.
  const desde = new Date(Date.now() - 3_600_000).toISOString();
  const { data: citas } = await supabase
    .from("appointments")
    .select(
      "id, ips_id, solicitante_id, empleado_nombre, fecha, hora, servicio, tipo_evaluacion, avisar_empleado, empleado:empleados(correo)",
    )
    .in("id", ids)
    .eq("estado", "agendada")
    .gte("recordatorio_enviado_at", desde);

  let enviados = 0;
  for (const c of citas ?? []) {
    const [{ data: ips }, { data: solicitante }, { data: pruebas }, { data: tipo }] =
      await Promise.all([
        supabase.from("profiles").select("nombre, direccion").eq("id", c.ips_id).single(),
        supabase.from("profiles").select("role").eq("id", c.solicitante_id).single(),
        supabase
          .from("citas_pruebas")
          .select("info:servicios(indicaciones)")
          .eq("appointment_id", c.id),
        supabase
          .from("tipos_evaluacion")
          .select("indicaciones")
          .eq("codigo", c.tipo_evaluacion ?? "")
          .maybeSingle(),
      ]);

    const preparacion = [
      ...(pruebas ?? []).map((p: any) => uno(p.info)?.indicaciones),
      tipo?.indicaciones,
    ]
      .filter((i): i is string => !!i?.trim())
      .map((i) => i.trim().replace(/\.$/, ""))
      .join(". ");

    const esParticular = solicitante?.role === "particular";
    const correoEmpleado = c.avisar_empleado ? (uno(c.empleado as any) as any)?.correo : null;
    // Al paciente: el particular, o el empleado si la empresa pidió avisarle; si no, a la empresa.
    const to = esParticular
      ? await correoDe(supabase, c.solicitante_id)
      : (correoEmpleado ?? (await correoDe(supabase, c.solicitante_id)));
    if (!to) continue;

    const texto = rellenar(plantilla.texto, {
      paciente: c.empleado_nombre,
      fecha: fechaLarga(c.fecha),
      hora: horaCorta(c.hora),
      ips: ips?.nombre ?? "la IPS",
      direccion: ips?.direccion ?? "",
      pruebas: c.servicio ?? "",
      preparacion: preparacion || "lleva tu documento de identidad",
      enlace: `${sitio()}/app/${esParticular ? "particular" : "empresa"}/citas`,
    });
    if (await enviarCorreo(to, ASUNTO.recordatorio_24h, htmlCorreo(texto), "notify-plantilla")) {
      enviados++;
    }
  }
  return enviados;
}

// ─── Factura emitida ─────────────────────────────────────────────────────────

async function facturaEmitida(supabase: any, id: string): Promise<number> {
  const plantilla = await cargarPlantilla(supabase, "factura_emitida");
  if (!plantilla.canales.includes("correo")) return 0;

  const { data: f } = await supabase
    .from("facturas_empresa")
    .select("empresa_id, periodo, total, numero, vence_el, pdf_path")
    .eq("id", id)
    .maybeSingle();
  if (!f?.pdf_path) return 0;

  const { data: empresa } = await supabase
    .from("profiles")
    .select("nombre, contacto_contabilidad_email")
    .eq("id", f.empresa_id)
    .single();

  const texto = rellenar(plantilla.texto, {
    empresa: empresa?.nombre ?? "",
    numero: f.numero ?? "",
    periodo: mesLargo(f.periodo),
    total: pesos(f.total),
    vence: f.vence_el ? fechaLarga(f.vence_el) : "",
    enlace: `${sitio()}/app/empresa/facturas`,
  });
  const html = htmlCorreo(texto, "", "Ver factura", `${sitio()}/app/empresa/facturas`);

  const destinos = new Set(
    [await correoDe(supabase, f.empresa_id), empresa?.contacto_contabilidad_email]
      .filter((e): e is string => !!e?.trim())
      .map((e) => e.trim().toLowerCase()),
  );
  let enviados = 0;
  for (const to of destinos) {
    if (await enviarCorreo(to, ASUNTO.factura_emitida, html, "notify-plantilla")) enviados++;
  }
  return enviados;
}
