import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { AlertTriangle, Loader2, Send, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { FormField } from "@/components/app/FormField";
import { PageHeader } from "@/components/app/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type {
  CanalMensaje,
  ClavePlantilla,
  Configuracion,
  PlantillaMensaje,
} from "@/lib/database.types";
import {
  CANALES,
  PLANTILLAS,
  useConfiguracion,
  useEnviarPrueba,
  useGuardarConfiguracion,
  useGuardarPlantillas,
  usePlantillas,
  type CambiosConfig,
} from "@/lib/hooks/useConfiguracion";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/admin/configuracion")({
  component: AdminConfiguracion,
});

// ─── Campos editables y sus límites (los mismos CHECK de la migración 028) ──

type CampoNumero =
  "minutos_reserva" | "horas_cancelacion" | "max_filas_archivo" | "empleados_por_dia";
type CampoTexto =
  "whatsapp_numero" | "whatsapp_mensaje" | "texto_privacidad" | "subtitulo_solicitar";

const RANGOS: Record<CampoNumero, [number, number]> = {
  minutos_reserva: [10, 120],
  horas_cancelacion: [0, 168],
  max_filas_archivo: [10, 2000],
  empleados_por_dia: [1, 100],
};

interface Borrador {
  numeros: Record<CampoNumero, string>;
  textos: Record<CampoTexto, string>;
  ocultarPago: boolean;
}

const borradorDe = (c: Configuracion): Borrador => ({
  numeros: {
    minutos_reserva: String(c.minutos_reserva),
    horas_cancelacion: String(c.horas_cancelacion),
    max_filas_archivo: String(c.max_filas_archivo),
    empleados_por_dia: String(c.empleados_por_dia),
  },
  textos: {
    whatsapp_numero: c.whatsapp_numero,
    whatsapp_mensaje: c.whatsapp_mensaje,
    texto_privacidad: c.texto_privacidad,
    subtitulo_solicitar: c.subtitulo_solicitar,
  },
  ocultarPago: c.whatsapp_ocultar_pago,
});

type Plantillas = Record<ClavePlantilla, { texto: string; canales: CanalMensaje[] }>;

const plantillasDe = (m: Map<ClavePlantilla, PlantillaMensaje>): Plantillas =>
  Object.fromEntries(
    PLANTILLAS.map((p) => [
      p.clave,
      { texto: m.get(p.clave)?.texto ?? "", canales: m.get(p.clave)?.canales ?? ["correo"] },
    ]),
  ) as Plantillas;

// ─── Página ───────────────────────────────────────────────────────────────────

function AdminConfiguracion() {
  const { config, cargando, error } = useConfiguracion();
  const plantillasQ = usePlantillas();

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Settings2}
        title="Configuración"
        description="Reglas y textos que antes estaban fijos en el código, para cambiarlos sin programar."
      />
      {(error || plantillasQ.error) && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2.5 text-sm text-warning-foreground"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          No se pudo cargar la configuración. Revisa que la migración 028 esté ejecutada en
          Supabase. Mientras tanto la app usa los valores por defecto.
        </div>
      )}
      {cargando || plantillasQ.isLoading ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
          <Skeleton className="h-80 lg:col-span-2" />
        </div>
      ) : (
        <Editor
          // Solo se reinicia si la configuración cambió en el servidor (no al volver a la pestaña).
          key={config.updated_at}
          config={config}
          plantillas={plantillasQ.data ?? new Map()}
        />
      )}
    </div>
  );
}

function Editor({
  config,
  plantillas,
}: {
  config: Configuracion;
  plantillas: Map<ClavePlantilla, PlantillaMensaje>;
}) {
  const guardarConfig = useGuardarConfiguracion();
  const guardarPlantillas = useGuardarPlantillas();
  const [base, setBase] = useState(() => borradorDe(config));
  const [borrador, setBorrador] = useState(base);
  const [plBase, setPlBase] = useState(() => plantillasDe(plantillas));
  const [pl, setPl] = useState(plBase);
  const [enviado, setEnviado] = useState(false);

  // ── Validación ──
  const errores = useMemo(() => {
    const e: Partial<Record<CampoNumero | CampoTexto, string>> = {};
    (Object.keys(RANGOS) as CampoNumero[]).forEach((k) => {
      const [min, max] = RANGOS[k];
      const v = borrador.numeros[k];
      if (!/^\d+$/.test(v) || Number(v) < min || Number(v) > max)
        e[k] = `Escribe un número de ${min} a ${max}.`;
    });
    if (!/^\d{10,15}$/.test(borrador.textos.whatsapp_numero))
      e.whatsapp_numero = "Solo dígitos, con indicativo de país (ej. 573001234567).";
    if (!borrador.textos.texto_privacidad.trim())
      e.texto_privacidad = "Este texto no puede quedar vacío.";
    if (!borrador.textos.subtitulo_solicitar.trim())
      e.subtitulo_solicitar = "Este texto no puede quedar vacío.";
    return e;
  }, [borrador]);
  const plantillaVacia = PLANTILLAS.find((p) => !pl[p.clave].texto.trim());

  // ── Cambios ──
  const cambiosConfig = useMemo(() => {
    const c: CambiosConfig = {};
    (Object.keys(RANGOS) as CampoNumero[]).forEach((k) => {
      if (borrador.numeros[k] !== base.numeros[k]) c[k] = Number(borrador.numeros[k]);
    });
    (Object.keys(borrador.textos) as CampoTexto[]).forEach((k) => {
      if (borrador.textos[k] !== base.textos[k]) c[k] = borrador.textos[k].trim();
    });
    if (borrador.ocultarPago !== base.ocultarPago) c.whatsapp_ocultar_pago = borrador.ocultarPago;
    return c;
  }, [borrador, base]);
  const cambiosPlantillas = PLANTILLAS.filter(
    (p) =>
      pl[p.clave].texto !== plBase[p.clave].texto ||
      [...pl[p.clave].canales].sort().join() !== [...plBase[p.clave].canales].sort().join(),
  ).map((p) => ({ clave: p.clave, ...pl[p.clave], texto: pl[p.clave].texto.trim() }));
  const totalCambios = Object.keys(cambiosConfig).length + cambiosPlantillas.length;
  const guardando = guardarConfig.isPending || guardarPlantillas.isPending;

  const setNumero = (k: CampoNumero) => (v: string) =>
    setBorrador((b) => ({
      ...b,
      numeros: { ...b.numeros, [k]: v.replace(/\D/g, "").slice(0, 4) },
    }));
  const setTexto = (k: CampoTexto) => (v: string) =>
    setBorrador((b) => ({ ...b, textos: { ...b.textos, [k]: v } }));
  const err = (k: CampoNumero | CampoTexto) => (enviado ? (errores[k] ?? null) : null);

  const descartar = () => {
    setBorrador(base);
    setPl(plBase);
    setEnviado(false);
  };

  const guardar = async () => {
    setEnviado(true);
    if (Object.keys(errores).length > 0 || plantillaVacia) {
      toast.error(
        plantillaVacia
          ? `La plantilla "${plantillaVacia.titulo}" no puede quedar vacía`
          : "Revisa los campos marcados",
      );
      return;
    }
    try {
      if (Object.keys(cambiosConfig).length > 0) await guardarConfig.mutateAsync(cambiosConfig);
      if (cambiosPlantillas.length > 0) await guardarPlantillas.mutateAsync(cambiosPlantillas);
      setBase(borrador);
      setPlBase(pl);
      setEnviado(false);
      toast.success("Configuración guardada", {
        description: "Las reglas nuevas aplican a las reservas y citas que se creen desde ahora.",
      });
    } catch {
      toast.error("No se pudo guardar la configuración");
    }
  };

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Reservas y cancelaciones</CardTitle>
            <CardDescription>Particulares que pagan en línea.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <CampoNumerico
              id="cf-reserva"
              label="Tiempo que se aparta un horario al pagar"
              unidad="min"
              value={borrador.numeros.minutos_reserva}
              onChange={setNumero("minutos_reserva")}
              error={err("minutos_reserva")}
            />
            <CampoNumerico
              id="cf-cancelacion"
              label="Cancelar con reembolso hasta"
              unidad="h antes"
              value={borrador.numeros.horas_cancelacion}
              onChange={setNumero("horas_cancelacion")}
              error={err("horas_cancelacion")}
            />
            <p className="text-xs text-muted-foreground">
              Estos valores aparecen en el paso "Confirmar y pagar". Un cambio aplica solo a las
              reservas y citas nuevas: las ya agendadas mantienen la regla con la que se crearon.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Agendamiento masivo</CardTitle>
            <CardDescription>Empresas que cargan un archivo de empleados.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <CampoNumerico
              id="cf-filas"
              label="Máximo de empleados por archivo"
              unidad="filas"
              value={borrador.numeros.max_filas_archivo}
              onChange={setNumero("max_filas_archivo")}
              error={err("max_filas_archivo")}
            />
            <CampoNumerico
              id="cf-por-dia"
              label="Empleados por día (valor inicial)"
              unidad="por día"
              value={borrador.numeros.empleados_por_dia}
              onChange={setNumero("empleados_por_dia")}
              error={err("empleados_por_dia")}
            />
            <p className="text-xs text-muted-foreground">
              La empresa puede cambiar los empleados por día al repartir los turnos. El intervalo
              entre empleados no se configura aquí: sale de los horarios que crea cada IPS.
            </p>
          </CardContent>
        </Card>
      </div>

      <PlantillasCard pl={pl} plBase={plBase} onChange={setPl} enviado={enviado} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Contacto</CardTitle>
            <CardDescription>Botón flotante "Escríbenos" de WhatsApp.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <FormField
              id="cf-wa-numero"
              label="Número del botón"
              error={err("whatsapp_numero")}
              hint="Con indicativo de país, solo dígitos."
            >
              <Input
                inputMode="numeric"
                value={borrador.textos.whatsapp_numero}
                onChange={(e) =>
                  setTexto("whatsapp_numero")(e.target.value.replace(/\D/g, "").slice(0, 15))
                }
              />
            </FormField>
            <FormField
              id="cf-wa-mensaje"
              label="Mensaje inicial"
              hint="La persona lo puede editar antes de enviarlo."
            >
              <Input
                value={borrador.textos.whatsapp_mensaje}
                maxLength={200}
                onChange={(e) => setTexto("whatsapp_mensaje")(e.target.value)}
              />
            </FormField>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm">
              <Checkbox
                checked={borrador.ocultarPago}
                onCheckedChange={(v) => setBorrador((b) => ({ ...b, ocultarPago: !!v }))}
              />
              Ocultar el botón en los pasos de pago
            </label>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Textos de la aplicación</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FormField
              id="cf-privacidad"
              label="Aviso de privacidad (menú lateral)"
              error={err("texto_privacidad")}
            >
              <Textarea
                rows={2}
                maxLength={200}
                value={borrador.textos.texto_privacidad}
                onChange={(e) => setTexto("texto_privacidad")(e.target.value)}
              />
            </FormField>
            <FormField
              id="cf-subtitulo"
              label="Subtítulo de Solicitar cita (particulares)"
              error={err("subtitulo_solicitar")}
            >
              <Textarea
                rows={2}
                maxLength={200}
                value={borrador.textos.subtitulo_solicitar}
                onChange={(e) => setTexto("subtitulo_solicitar")(e.target.value)}
              />
            </FormField>
          </CardContent>
        </Card>
      </div>

      <div className="sticky bottom-4 z-30 rounded-xl border bg-card/95 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-card/85">
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 md:px-5">
          <span
            role="status"
            className={cn(
              "text-sm font-medium",
              totalCambios > 0 ? "text-warning-foreground" : "text-muted-foreground",
            )}
          >
            {totalCambios === 0
              ? "Sin cambios"
              : totalCambios === 1
                ? "1 cambio sin guardar"
                : `${totalCambios} cambios sin guardar`}
          </span>
          <div className="ml-auto flex gap-3">
            <Button
              variant="outline"
              onClick={descartar}
              disabled={totalCambios === 0 || guardando}
            >
              Descartar
            </Button>
            <Button onClick={guardar} disabled={totalCambios === 0 || guardando}>
              {guardando && <Loader2 className="animate-spin" />}
              Guardar configuración
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}

function CampoNumerico({
  id,
  label,
  unidad,
  value,
  onChange,
  error,
}: {
  id: string;
  label: string;
  unidad: string;
  value: string;
  onChange: (v: string) => void;
  error: string | null;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-4">
        <label htmlFor={id} className="text-sm text-foreground">
          {label}
        </label>
        <div className="flex shrink-0 items-center gap-2">
          <Input
            id={id}
            inputMode="numeric"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            className="w-24 text-right tabular-nums"
          />
          <span className="w-14 text-sm text-muted-foreground">{unidad}</span>
        </div>
      </div>
      {error && (
        <p id={`${id}-error`} className="text-right text-xs text-danger-foreground">
          {error}
        </p>
      )}
    </div>
  );
}

// ─── Plantillas ───────────────────────────────────────────────────────────────

function PlantillasCard({
  pl,
  plBase,
  onChange,
  enviado,
}: {
  pl: Plantillas;
  plBase: Plantillas;
  onChange: (p: Plantillas) => void;
  enviado: boolean;
}) {
  const [activa, setActiva] = useState<ClavePlantilla>("recordatorio_24h");
  const area = useRef<HTMLTextAreaElement>(null);
  const prueba = useEnviarPrueba();
  const info = PLANTILLAS.find((p) => p.clave === activa)!;
  const actual = pl[activa];

  const set = (cambio: Partial<Plantillas[ClavePlantilla]>) =>
    onChange({ ...pl, [activa]: { ...actual, ...cambio } });

  const insertar = (variable: string) => {
    const el = area.current;
    const token = `[${variable}]`;
    const ini = el?.selectionStart ?? actual.texto.length;
    const fin = el?.selectionEnd ?? actual.texto.length;
    set({ texto: actual.texto.slice(0, ini) + token + actual.texto.slice(fin) });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(ini + token.length, ini + token.length);
    });
  };

  const etiquetaCanales = (canales: CanalMensaje[]) =>
    CANALES.filter((c) => canales.includes(c.value))
      .map((c) => c.label)
      .join(" · ") || "Sin canales";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Plantillas de mensajes</CardTitle>
        <CardDescription>
          Lo que reciben pacientes y empresas. Las palabras entre corchetes se reemplazan solas. Por
          ahora solo se envía por correo: WhatsApp y SMS se activan cuando exista el proveedor.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <div role="tablist" aria-label="Plantillas" className="space-y-2">
          {PLANTILLAS.map((p) => {
            const sel = p.clave === activa;
            const cambiada =
              pl[p.clave].texto !== plBase[p.clave].texto ||
              pl[p.clave].canales.join() !== plBase[p.clave].canales.join();
            return (
              <button
                key={p.clave}
                type="button"
                role="tab"
                aria-selected={sel}
                onClick={() => setActiva(p.clave)}
                className={cn(
                  "w-full rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  sel ? "border-primary bg-primary-soft" : "bg-card hover:bg-muted",
                )}
              >
                <span className="flex items-center justify-between gap-2 font-semibold">
                  {p.titulo}
                  {cambiada && (
                    <span className="size-2 rounded-full bg-warning" aria-label="Con cambios" />
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  {etiquetaCanales(pl[p.clave].canales)}
                </span>
              </button>
            );
          })}
        </div>

        <div role="tabpanel" className="min-w-0 space-y-3">
          <div>
            <label htmlFor="cf-plantilla" className="text-sm font-semibold text-foreground">
              Texto de "{info.titulo}"
            </label>
            <p className="text-xs text-muted-foreground">{info.cuando}</p>
          </div>
          <Textarea
            id="cf-plantilla"
            ref={area}
            rows={5}
            maxLength={1000}
            value={actual.texto}
            onChange={(e) => set({ texto: e.target.value })}
            aria-invalid={enviado && !actual.texto.trim() ? true : undefined}
          />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">Insertar:</span>
            {info.variables.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => insertar(v)}
                className="rounded-full border px-3 py-1 text-sm hover:border-primary/50 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                [{v}]
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-1">
            {CANALES.map((c) => (
              <label
                key={c.value}
                className={cn(
                  "flex items-center gap-2 text-sm",
                  c.disponible ? "cursor-pointer" : "cursor-not-allowed text-muted-foreground",
                )}
                title={c.disponible ? undefined : "Requiere contratar un proveedor de mensajería"}
              >
                <Checkbox
                  checked={actual.canales.includes(c.value)}
                  disabled={!c.disponible}
                  onCheckedChange={(v) =>
                    set({
                      canales: v
                        ? [...actual.canales, c.value]
                        : actual.canales.filter((x) => x !== c.value),
                    })
                  }
                />
                {c.label}
                {!c.disponible && <span className="text-xs">(pendiente)</span>}
              </label>
            ))}
            <Button
              variant="outline"
              className="ml-auto"
              disabled={prueba.isPending || !actual.texto.trim()}
              onClick={() =>
                prueba.mutate(
                  { clave: activa, texto: actual.texto },
                  {
                    onSuccess: (d) => toast.success(`Enviamos la prueba a ${d.to}`),
                    onError: (e) => toast.error(e.message),
                  },
                )
              }
            >
              {prueba.isPending ? <Loader2 className="animate-spin" /> : <Send />}
              Enviarme una prueba
            </Button>
          </div>
          {!actual.canales.includes("correo") && (
            <p className="text-xs text-warning-foreground">
              Sin "Correo" este mensaje no se envía a nadie hasta que se active WhatsApp o SMS.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
