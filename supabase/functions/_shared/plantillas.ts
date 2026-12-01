// Plantillas de mensajes (migración 028), compartidas por las Edge Functions.
// El admin edita el texto en Configuración; las palabras entre corchetes se
// reemplazan con los datos de cada mensaje. Por ahora solo se envía correo.
// deno-lint-ignore-file no-explicit-any
/* eslint-disable @typescript-eslint/no-explicit-any */

export type ClavePlantilla =
  "cita_confirmada" | "recordatorio_24h" | "resultado_disponible" | "factura_emitida";

export interface Plantilla {
  texto: string;
  canales: string[];
}

/** Textos por defecto: se usan si la tabla no existe o la fila falta. */
export const PLANTILLAS_POR_DEFECTO: Record<ClavePlantilla, Plantilla> = {
  cita_confirmada: {
    texto:
      "Hola [paciente], tu evaluación médica ocupacional quedó confirmada para el [fecha] a las [hora] en [ips], [direccion]. Pruebas: [pruebas]. Lleva tu documento de identidad.",
    canales: ["correo"],
  },
  recordatorio_24h: {
    texto:
      "Hola [paciente], te recordamos tu evaluación mañana [fecha] a las [hora] en [ips], [direccion]. Antes de ir: [preparacion]. Si no puedes asistir, cancela aquí: [enlace]",
    canales: ["correo"],
  },
  resultado_disponible: {
    texto:
      "[ips] cargó el resultado de la evaluación de [paciente]. Puedes verlo en MedCitas: [enlace]",
    canales: ["correo"],
  },
  factura_emitida: {
    texto:
      "Hola [empresa], ya está disponible la factura [numero] de [periodo] por [total]. Vence el [vence]. Puedes verla en MedCitas: [enlace]",
    canales: ["correo"],
  },
};

export const ASUNTO: Record<ClavePlantilla, string> = {
  cita_confirmada: "Tu cita quedó confirmada",
  recordatorio_24h: "Recordatorio: tu cita es mañana",
  resultado_disponible: "Resultado disponible",
  factura_emitida: "Nueva factura disponible",
};

export async function cargarPlantilla(supabase: any, clave: ClavePlantilla): Promise<Plantilla> {
  const { data } = await supabase
    .from("plantillas_mensaje")
    .select("texto, canales")
    .eq("clave", clave)
    .maybeSingle();
  return data ?? PLANTILLAS_POR_DEFECTO[clave];
}

/** Reemplaza [variable] por su valor. Las variables sin valor quedan vacías. */
export function rellenar(texto: string, vars: Record<string, string | null | undefined>): string {
  return texto
    .replace(/\[([a-z_]+)\]/g, (todo, nombre) => (nombre in vars ? (vars[nombre] ?? "") : todo))
    .replace(/[ \t]+([.,;:])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export const escapar = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const sitio = () => (Deno.env.get("SITE_URL") ?? "https://medcitas.co").replace(/\/$/, "");

/** Correo con el estilo de siempre: el texto (con enlaces activos), un bloque extra y un botón. */
export function htmlCorreo(texto: string, extra = "", boton = "Ver en MedCitas", url = sitio()) {
  const cuerpo = escapar(texto).replace(
    /https?:\/\/[^\s<]+/g,
    (u) => `<a href="${u}" style="color:#0891b2">${u}</a>`,
  );
  return `
    <div style="font-family:sans-serif;max-width:600px;margin:0 auto">
      <h2 style="color:#0891b2">MedCitas</h2>
      <p style="white-space:pre-line">${cuerpo}</p>
      ${extra}
      <a href="${url}" style="display:inline-block;margin-top:16px;padding:10px 20px;background:#0891b2;color:white;border-radius:6px;text-decoration:none">
        ${escapar(boton)}
      </a>
    </div>
  `;
}

/** Envía un correo con Resend. En modo prueba todo va a RESEND_TEST_EMAIL. */
export async function enviarCorreo(to: string, subject: string, html: string, origen: string) {
  const destino = Deno.env.get("RESEND_TEST_EMAIL") ?? to;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from: "MedCitas <onboarding@resend.dev>", to: destino, subject, html }),
  });
  console.log(`[${origen}] Resend`, destino, res.status, await res.text());
  return res.ok;
}

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** '2026-12-03' → '3 de diciembre de 2026'. */
export function fechaLarga(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} de ${MESES[m - 1]} de ${y}`;
}

/** '2026-12-01' → 'diciembre de 2026'. */
export function mesLargo(iso: string): string {
  const [y, m] = iso.slice(0, 10).split("-").map(Number);
  return `${MESES[m - 1]} de ${y}`;
}

/** '14:30:00' → '2:30 p. m.' */
export function horaCorta(hora: string): string {
  const [h, m] = hora.split(":").map(Number);
  const sufijo = h < 12 ? "a. m." : "p. m.";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${sufijo}`;
}

export const pesos = (v: number) => `$ ${Math.round(v).toLocaleString("es-CO")}`;
