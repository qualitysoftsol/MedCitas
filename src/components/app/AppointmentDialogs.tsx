import {
  CalendarDays,
  Clock,
  Stethoscope,
  Building2,
  MapPin,
  Phone,
  ClipboardList,
  Navigation,
  XCircle,
  Loader2,
  Wallet,
  CreditCard,
  CalendarClock,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { AppointmentStatusBadge } from "./StatusBadge";
import { useMemo, useState } from "react";
import {
  mensajeErrorCita,
  useCambiarEstadoCita,
  useCancelAppointment,
  useReprogramarCita,
  type AppointmentWithNames,
  type AppointmentIps,
} from "@/lib/hooks/useAppointments";
import { useAvailableSlots } from "@/lib/hooks/useSlots";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "./FormField";
import { useValoresCitas } from "@/lib/hooks/usePrecios";
import { useIniciarPago, usePagosDeCitas } from "@/lib/hooks/usePagos";
import type { Reembolso, Slot } from "@/lib/database.types";
import {
  capitalizar,
  diasHasta,
  formatFecha,
  formatFechaCorta,
  formatHora,
  formatPesos,
  parseFecha,
  relativoDias,
} from "@/lib/format";
import { cn } from "@/lib/utils";

/** Horas que faltan para la cita (negativo si ya pasó). */
export function horasHasta(a: Pick<AppointmentWithNames, "fecha" | "hora">) {
  const d = parseFecha(a.fecha);
  const [h, m] = a.hora.split(":").map(Number);
  d.setHours(h, m);
  return (d.getTime() - Date.now()) / 3_600_000;
}

/**
 * Horas antes de la cita hasta las que el particular puede cancelar. Cada cita
 * guarda la regla vigente al crearla (migración 028); las anteriores usan 12.
 * La base de datos aplica la misma regla.
 */
const horasCancelacion = (a: Pick<AppointmentWithNames, "horas_cancelacion">) =>
  a.horas_cancelacion ?? 12;
export function puedeCancelar(
  a: Pick<AppointmentWithNames, "estado" | "fecha" | "hora" | "horas_cancelacion">,
) {
  return a.estado === "agendada" && horasHasta(a) >= horasCancelacion(a);
}

/** Botón para pagar una reserva pendiente: crea una nueva página de pago de Rapyd. */
export function PagarReservaButton({
  appointmentId,
  monto,
  size = "sm",
}: {
  appointmentId: string;
  monto?: number;
  size?: "sm" | "default";
}) {
  const iniciar = useIniciarPago();
  return (
    <Button
      size={size}
      disabled={iniciar.isPending}
      onClick={() =>
        iniciar.mutate(
          { appointment_id: appointmentId },
          {
            onSuccess: ({ redirect_url }) => window.location.assign(redirect_url),
            onError: (err) => toast.error(err.message),
          },
        )
      }
    >
      {iniciar.isPending ? <Loader2 className="animate-spin" /> : <CreditCard />} Pagar
      {monto != null ? ` ${formatPesos(monto)}` : ""}
    </Button>
  );
}

const REEMBOLSO_TEXTO: Record<Reembolso["estado"], string> = {
  solicitado: "Solicitado: el administrador lo está revisando",
  en_proceso: "En proceso: puede tardar unos días hábiles",
  completado: "Completado",
  fallido: "En revisión: hubo un problema y el administrador lo está gestionando",
  denegado: "No aprobado",
};

/** Enlace a Google Maps: coordenadas de la IPS si existen, si no la dirección. */
export function ubicacionUrl(ips: AppointmentIps | null, ciudad?: string): string | null {
  if (ips?.lat != null && ips?.lng != null) {
    return `https://www.google.com/maps/search/?api=1&query=${ips.lat},${ips.lng}`;
  }
  if (ips?.direccion) {
    const q = encodeURIComponent(
      `${ips.nombre}, ${ips.direccion}${ciudad ? `, ${ciudad}` : ""}, Colombia`,
    );
    return `https://www.google.com/maps/search/?api=1&query=${q}`;
  }
  return null;
}

function InfoRow({
  icon: Icon,
  label,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="size-[18px]" aria-hidden />
      </div>
      <div className="min-w-0">
        <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </dt>
        <dd className="mt-0.5 text-sm font-medium text-foreground break-words">{children}</dd>
      </div>
    </div>
  );
}

export function AppointmentDetailDialog({
  appointment: a,
  onOpenChange,
  onRequestCancel,
  onRequestReprogramar,
}: {
  appointment: AppointmentWithNames | null;
  onOpenChange: (open: boolean) => void;
  onRequestCancel: (a: AppointmentWithNames) => void;
  onRequestReprogramar?: (a: AppointmentWithNames) => void;
}) {
  const mapa = a ? ubicacionUrl(a.ips, a.ciudad) : null;
  const { data: valores } = useValoresCitas(!!a);
  const valor = a ? valores?.get(a.id) : undefined;
  const { data: pagos } = usePagosDeCitas(!!a);
  const pago = a ? pagos?.get(a.id) : undefined;
  const futura = !!a && horasHasta(a) > 0;
  return (
    <Dialog open={!!a} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {a && (
          <>
            <DialogHeader className="text-left">
              <div className="flex flex-wrap items-center gap-2">
                <AppointmentStatusBadge estado={a.estado} />
                {a.estado === "agendada" && diasHasta(a.fecha) >= 0 && (
                  <span className="text-xs font-medium text-muted-foreground">
                    {relativoDias(a.fecha)}
                  </span>
                )}
              </div>
              <DialogTitle className="pt-1 text-xl">
                Examen de {a.tipo_examen.toLowerCase()}
              </DialogTitle>
              <DialogDescription>Detalle de tu cita médica.</DialogDescription>
            </DialogHeader>

            <dl className="grid gap-4 rounded-xl border bg-surface p-4 sm:grid-cols-2">
              <InfoRow icon={CalendarDays} label="Fecha">
                {capitalizar(formatFecha(a.fecha))}
              </InfoRow>
              <InfoRow icon={Clock} label="Hora">
                {formatHora(a.hora)}
              </InfoRow>
              <InfoRow icon={ClipboardList} label="Tipo de examen">
                {capitalizar(a.tipo_examen)}
              </InfoRow>
              <InfoRow icon={Stethoscope} label="Pruebas">
                {a.servicio || "—"}
              </InfoRow>
              {valor != null && (
                <InfoRow icon={Wallet} label="Valor">
                  <span className="tabular-nums">{formatPesos(valor)}</span>
                </InfoRow>
              )}
              <div className="sm:col-span-2">
                <InfoRow icon={Building2} label="IPS">
                  {a.ips?.nombre ?? "—"}
                </InfoRow>
              </div>
              <div className="sm:col-span-2">
                <InfoRow icon={MapPin} label="Dirección">
                  {a.ips?.direccion ? `${a.ips.direccion} · ${a.ciudad}` : a.ciudad}
                </InfoRow>
              </div>
              {a.ips?.telefono && (
                <InfoRow icon={Phone} label="Teléfono IPS">
                  <a
                    href={`tel:${a.ips.telefono}`}
                    className="text-accent-foreground underline-offset-2 hover:underline"
                  >
                    {a.ips.telefono}
                  </a>
                </InfoRow>
              )}
            </dl>

            {a.estado === "agendada" && futura && (
              <p className="rounded-lg bg-info-soft px-3 py-2 text-[13px] text-info-foreground">
                Llega 15 minutos antes y lleva tu documento de identidad.
                {!puedeCancelar(a) &&
                  pago &&
                  ` Ya no se puede cancelar: faltan menos de ${horasCancelacion(a)} horas.`}
              </p>
            )}
            {a.estado === "pendiente_pago" && pago && (
              <p className="rounded-lg bg-warning-soft px-3 py-2 text-[13px] text-warning-foreground">
                El horario está apartado hasta las{" "}
                {formatHora(new Date(pago.expira_at).toTimeString().slice(0, 5))}. Si no se paga a
                tiempo, se libera.
              </p>
            )}
            {a.estado === "cancelada" && (
              <MotivoCancelacion a={a} className="rounded-lg border px-3 py-2 text-[13px]" />
            )}
            {pago?.reembolso && (
              <p className="rounded-lg border px-3 py-2 text-[13px]">
                <span className="font-semibold">Reembolso de {formatPesos(pago.monto)}:</span>{" "}
                {REEMBOLSO_TEXTO[pago.reembolso.estado]}
              </p>
            )}

            <DialogFooter className="gap-2 sm:justify-between">
              {puedeCancelar(a) ? (
                <div className="flex flex-wrap gap-2">
                  <Button variant="destructive-outline" onClick={() => onRequestCancel(a)}>
                    <XCircle /> Cancelar cita
                  </Button>
                  {onRequestReprogramar && (
                    <Button variant="outline" onClick={() => onRequestReprogramar(a)}>
                      <CalendarClock /> Reprogramar
                    </Button>
                  )}
                </div>
              ) : a.estado === "pendiente_pago" ? (
                <PagarReservaButton appointmentId={a.id} monto={pago?.monto} size="default" />
              ) : (
                <span className="hidden sm:block" />
              )}
              {mapa && (
                <a
                  href={mapa}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants()}
                >
                  <Navigation /> Ver ubicación
                  <span className="sr-only"> (se abre en una pestaña nueva)</span>
                </a>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Quién está cancelando: cambia el texto del diálogo y si el motivo es obligatorio. */
export type QuienCancela = "particular" | "empresa" | "ips" | "admin";

/**
 * Confirmación de cancelación con motivo (cancelar_cita, migración 032). El
 * motivo es obligatorio para la IPS y el admin, y opcional para el solicitante.
 * Lo recibe la otra parte en el correo de cancelación.
 */
export function CancelAppointmentDialog({
  appointment: a,
  quien = "particular",
  onOpenChange,
  onCancelled,
}: {
  appointment: AppointmentWithNames | null;
  quien?: QuienCancela;
  onOpenChange: (open: boolean) => void;
  onCancelled?: () => void;
}) {
  const cancel = useCancelAppointment();
  const { data: pagos } = usePagosDeCitas(!!a && quien === "particular");
  const pagado = a && quien === "particular" ? pagos?.get(a.id)?.estado === "aprobado" : false;
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const obligatorio = quien === "ips" || quien === "admin";

  const cerrar = (o: boolean) => {
    if (cancel.isPending) return;
    if (!o) {
      setMotivo("");
      setError(null);
    }
    onOpenChange(o);
  };

  const confirmar = (e: React.MouseEvent) => {
    e.preventDefault(); // mantener el diálogo abierto mientras se procesa
    if (!a) return;
    if (obligatorio && !motivo.trim()) {
      setError("Escribe el motivo: lo recibe quien solicitó la cita.");
      return;
    }
    cancel.mutate(
      { id: a.id, motivo },
      {
        onSuccess: () => {
          toast.success("Cita cancelada", {
            description: "El horario quedó libre para otras personas.",
          });
          setMotivo("");
          setError(null);
          onOpenChange(false);
          onCancelled?.();
        },
        onError: (err: unknown) =>
          toast.error("No se pudo cancelar la cita", { description: mensajeErrorCita(err) }),
      },
    );
  };

  const deQuien =
    quien === "particular" ? (
      <>
        tu examen de <strong className="text-foreground">{a?.tipo_examen.toLowerCase()}</strong>
      </>
    ) : (
      <>
        la cita de <strong className="text-foreground">{a?.empleado_nombre}</strong>
      </>
    );

  return (
    <AlertDialog open={!!a} onOpenChange={cerrar}>
      <AlertDialogContent>
        {a && (
          <>
            <AlertDialogHeader>
              <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-danger-soft text-danger-foreground sm:mx-0">
                <XCircle className="size-6" aria-hidden />
              </div>
              <AlertDialogTitle>¿Cancelar esta cita?</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-3">
                  <p>
                    Vas a cancelar {deQuien} del{" "}
                    <strong className="text-foreground">{formatFecha(a.fecha)}</strong> a las{" "}
                    <strong className="text-foreground">{formatHora(a.hora)}</strong>
                    {quien === "ips" ? "" : ` en ${a.ips?.nombre ?? "la IPS"}`}.
                  </p>
                  {pagado && (
                    <p>
                      Te devolveremos el valor total pagado. El administrador revisa el reembolso y,
                      una vez aprobado, puede tardar unos días hábiles en verse en tu medio de pago.
                    </p>
                  )}
                  {(quien === "ips" || quien === "admin") && (
                    <p>
                      Quien solicitó la cita recibe un correo con el motivo. Si el paciente pagó en
                      línea, se le devuelve el valor.
                    </p>
                  )}
                  <p>Esta acción no se puede deshacer.</p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <FormField
              id="motivo-cancelacion"
              label={obligatorio ? "Motivo" : "Motivo (opcional)"}
              required={obligatorio}
              error={error ?? undefined}
              hint={obligatorio ? undefined : "Ayuda a la IPS a entender la cancelación."}
            >
              <Textarea
                value={motivo}
                maxLength={500}
                rows={3}
                onChange={(e) => {
                  setMotivo(e.target.value);
                  if (error) setError(null);
                }}
              />
            </FormField>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={cancel.isPending}>Volver</AlertDialogCancel>
              <AlertDialogAction
                onClick={confirmar}
                disabled={cancel.isPending}
                className={cn(buttonVariants({ variant: "destructive" }))}
              >
                {cancel.isPending ? (
                  <>
                    <Loader2 className="animate-spin" /> Cancelando…
                  </>
                ) : (
                  "Sí, cancelar cita"
                )}
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Motivo de cancelación y quién canceló, para mostrar junto a la cita. */
export function MotivoCancelacion({
  a,
  className,
}: {
  a: Pick<
    AppointmentWithNames,
    "estado" | "motivo_cancelacion" | "cancelada_por" | "ips_id" | "solicitante_id"
  >;
  className?: string;
}) {
  if (a.estado !== "cancelada" || (!a.motivo_cancelacion && !a.cancelada_por)) return null;
  const quien =
    a.cancelada_por === a.ips_id
      ? "la IPS"
      : a.cancelada_por === a.solicitante_id
        ? "el solicitante"
        : a.cancelada_por
          ? "el administrador"
          : null;
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      {quien && <>Cancelada por {quien}. </>}
      {a.motivo_cancelacion && <>Motivo: {a.motivo_cancelacion}</>}
    </p>
  );
}

/**
 * Reprogramar: elegir otro horario libre de la misma IPS (reprogramar_cita,
 * migración 032). No se paga de nuevo; la IPS recibe un aviso.
 */
export function ReprogramarDialog({
  appointment: a,
  onOpenChange,
}: {
  appointment: AppointmentWithNames | null;
  onOpenChange: (open: boolean) => void;
}) {
  const reprogramar = useReprogramarCita();
  const { data: slots = [], isLoading } = useAvailableSlots(a?.ips_id ?? null);
  const [fecha, setFecha] = useState<string | null>(null);
  const [slotId, setSlotId] = useState<string | null>(null);

  // Horarios libres futuros, sin repetir la misma hora (puede haber varios cupos).
  const porFecha = useMemo(() => {
    const mapa = new Map<string, Slot[]>();
    for (const s of slots) {
      if (!a || s.id === a.slot_id || horasHasta(s) <= 0) continue;
      const lista = mapa.get(s.fecha) ?? [];
      if (!lista.some((x) => x.hora === s.hora)) lista.push(s);
      mapa.set(s.fecha, lista);
    }
    return [...mapa.entries()].sort(([x], [y]) => x.localeCompare(y));
  }, [slots, a]);
  const fechaElegida = fecha ?? porFecha[0]?.[0] ?? null;
  const horas = porFecha.find(([f]) => f === fechaElegida)?.[1] ?? [];

  const cerrar = (o: boolean) => {
    if (reprogramar.isPending) return;
    if (!o) {
      setFecha(null);
      setSlotId(null);
    }
    onOpenChange(o);
  };

  const confirmar = () => {
    if (!a || !slotId) return;
    reprogramar.mutate(
      { id: a.id, slotId },
      {
        onSuccess: () => {
          const s = slots.find((x) => x.id === slotId);
          toast.success("Cita reprogramada", {
            description: s
              ? `Nueva fecha: ${formatFecha(s.fecha)} a las ${formatHora(s.hora)}.`
              : undefined,
          });
          cerrar(false);
        },
        onError: (err) =>
          toast.error("No se pudo reprogramar", { description: mensajeErrorCita(err) }),
      },
    );
  };

  return (
    <Dialog open={!!a} onOpenChange={cerrar}>
      <DialogContent className="sm:max-w-lg">
        {a && (
          <>
            <DialogHeader>
              <DialogTitle>Reprogramar cita</DialogTitle>
              <DialogDescription>
                {a.empleado_nombre} · hoy está el {formatFecha(a.fecha)} a las {formatHora(a.hora)}{" "}
                en {a.ips?.nombre ?? "la IPS"}. Elige otro horario de la misma IPS: no se cobra de
                nuevo.
              </DialogDescription>
            </DialogHeader>

            {isLoading ? (
              <p className="py-6 text-center text-sm text-muted-foreground" role="status">
                Buscando horarios…
              </p>
            ) : porFecha.length === 0 ? (
              <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning-foreground">
                La IPS no tiene otros horarios libres por ahora. Puedes cancelar la cita y pedir una
                nueva, o intentarlo más tarde.
              </p>
            ) : (
              <div className="space-y-4">
                <fieldset>
                  <legend className="mb-2 text-[13px] font-semibold">Fecha</legend>
                  <div className="flex flex-wrap gap-2">
                    {porFecha.slice(0, 21).map(([f]) => (
                      <Button
                        key={f}
                        type="button"
                        size="sm"
                        variant={f === fechaElegida ? "default" : "outline"}
                        aria-pressed={f === fechaElegida}
                        onClick={() => {
                          setFecha(f);
                          setSlotId(null);
                        }}
                      >
                        {formatFechaCorta(f)}
                      </Button>
                    ))}
                  </div>
                </fieldset>
                <fieldset>
                  <legend className="mb-2 text-[13px] font-semibold">Hora</legend>
                  <div className="flex flex-wrap gap-2">
                    {horas
                      .sort((x, y) => x.hora.localeCompare(y.hora))
                      .map((s) => (
                        <Button
                          key={s.id}
                          type="button"
                          size="sm"
                          variant={s.id === slotId ? "default" : "outline"}
                          aria-pressed={s.id === slotId}
                          className="tabular-nums"
                          onClick={() => setSlotId(s.id)}
                        >
                          {formatHora(s.hora)}
                        </Button>
                      ))}
                  </div>
                </fieldset>
              </div>
            )}

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => cerrar(false)}
                disabled={reprogramar.isPending}
              >
                Volver
              </Button>
              <Button onClick={confirmar} disabled={!slotId || reprogramar.isPending}>
                {reprogramar.isPending ? <Loader2 className="animate-spin" /> : <CalendarClock />}
                Reprogramar
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** La IPS confirma que el paciente no llegó. Se cobra y se paga igual. */
export function NoAsistioDialog({
  appointment: a,
  onOpenChange,
}: {
  appointment: AppointmentWithNames | null;
  onOpenChange: (open: boolean) => void;
}) {
  const cambiar = useCambiarEstadoCita();
  return (
    <AlertDialog open={!!a} onOpenChange={(o) => !cambiar.isPending && onOpenChange(o)}>
      <AlertDialogContent>
        {a && (
          <>
            <AlertDialogHeader>
              <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-warning-soft text-warning-foreground sm:mx-0">
                <UserX className="size-6" aria-hidden />
              </div>
              <AlertDialogTitle>¿{a.empleado_nombre} no asistió?</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-3">
                  <p>
                    Cita del {formatFecha(a.fecha)} a las {formatHora(a.hora)}. Quien la solicitó
                    recibe un aviso.
                  </p>
                  <p>
                    El horario quedó reservado, así que la cita se cobra y se te paga igual. Solo el
                    administrador puede deshacer este cambio.
                  </p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={cambiar.isPending}>Volver</AlertDialogCancel>
              <AlertDialogAction
                disabled={cambiar.isPending}
                onClick={(e) => {
                  e.preventDefault();
                  cambiar.mutate(
                    { id: a.id, estado: "no_asistio" },
                    {
                      onSuccess: () => {
                        toast.success("Cita marcada como No asistió");
                        onOpenChange(false);
                      },
                      onError: (err) =>
                        toast.error("No se pudo marcar", { description: mensajeErrorCita(err) }),
                    },
                  );
                }}
              >
                {cambiar.isPending ? <Loader2 className="animate-spin" /> : <UserX />} Sí, no
                asistió
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** La IPS puede marcar "No asistió" desde la hora de la cita. */
export const puedeMarcarNoAsistio = (a: Pick<AppointmentWithNames, "estado" | "fecha" | "hora">) =>
  a.estado === "agendada" && horasHasta(a) <= 0;
