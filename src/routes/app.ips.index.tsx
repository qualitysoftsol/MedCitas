import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import {
  ArrowRight,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  CalendarX2,
  ClipboardList,
  FileUp,
  Hourglass,
  MessagesSquare,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useAppointments, type AppointmentWithNames } from "@/lib/hooks/useAppointments";
import { useRutaVisible } from "@/lib/hooks/useMenus";
import { useSlots } from "@/lib/hooks/useSlots";
import { totalNoLeidos, useNoLeidos } from "@/lib/hooks/useMensajes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/app/StatCard";
import { AppointmentStatusBadge } from "@/components/app/StatusBadge";
import { EmptyState } from "@/components/app/EmptyState";
import {
  AccesosRapidos,
  Avisos,
  InicioEncabezado,
  NotificacionesRecientes,
  type Aviso,
} from "@/components/app/Inicio";
import { ResenasIpsCard } from "@/components/resenas/ResenasIps";
import { PasosIps } from "@/components/app/PasosIps";
import { capitalizar, diasHasta, formatFechaLarga, formatHora, hoyISO } from "@/lib/format";

export const Route = createFileRoute("/app/ips/")({
  component: IpsInicio,
});

/** Por debajo de este número de horarios libres en 7 días se avisa. */
const POCOS_HORARIOS = 5;

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);
const porHora = (x: AppointmentWithNames, y: AppointmentWithNames) =>
  `${x.fecha}T${x.hora}`.localeCompare(`${y.fecha}T${y.hora}`);

function IpsInicio() {
  const { profile } = useAuth();
  const puedeVer = useRutaVisible();
  const citasQ = useAppointments(profile?.id, profile?.role);
  const slotsQ = useSlots(profile?.id);
  const { data: noLeidos, isLoading: mensajesLoading } = useNoLeidos(profile?.id, "ips");

  const citas = useMemo(() => citasQ.data ?? [], [citasQ.data]);
  const activas = useMemo(() => citas.filter((a) => a.estado !== "cancelada"), [citas]);

  const deHoy = useMemo(
    () => activas.filter((a) => diasHasta(a.fecha) === 0).sort(porHora),
    [activas],
  );
  const semana = activas.filter((a) => {
    const d = diasHasta(a.fecha);
    return a.estado === "agendada" && d >= 0 && d <= 6;
  });
  // Al cargar el resultado la cita pasa a "atendida": las que siguen
  // agendadas de hoy o antes esperan resultado.
  const porCargar = activas.filter((a) => a.estado === "agendada" && diasHasta(a.fecha) <= 0);
  const atrasados = porCargar.filter((a) => diasHasta(a.fecha) < 0).length;
  const proxima = activas
    .filter((a) => a.estado === "agendada" && diasHasta(a.fecha) > 0)
    .sort(porHora)[0];

  const sinLeer = totalNoLeidos(noLeidos);
  const libres = (slotsQ.data ?? []).filter((s) => {
    const d = diasHasta(s.fecha);
    return !s.taken && d >= 0 && d <= 6;
  }).length;

  const loading = citasQ.isLoading;

  const avisos: Aviso[] = [];
  if (atrasados > 0) {
    avisos.push({
      icon: Hourglass,
      tone: "warning",
      title: `${atrasados} ${plural(atrasados, "resultado atrasado", "resultados atrasados")}`,
      text: "Hay citas de días anteriores sin resultado. Cárgalos para que el solicitante pueda consultarlos. Si el paciente no llegó, márcala como “No asistió” en Citas agendadas.",
    });
  }
  if (sinLeer > 0) {
    avisos.push({
      icon: MessagesSquare,
      tone: "info",
      title: `${sinLeer} ${plural(sinLeer, "mensaje sin leer", "mensajes sin leer")}`,
      text: "El administrador te escribió. Revisa tus conversaciones.",
    });
  }
  if (!slotsQ.isLoading && !slotsQ.isError && libres < POCOS_HORARIOS) {
    avisos.push({
      icon: CalendarX2,
      tone: libres === 0 ? "danger" : "warning",
      title:
        libres === 0
          ? "Sin horarios disponibles"
          : `Solo ${libres} ${plural(libres, "horario disponible", "horarios disponibles")}`,
      text: "En los próximos 7 días. Publica más horarios en el calendario para recibir citas.",
    });
  }

  return (
    <div className="space-y-6 lg:space-y-8">
      <InicioEncabezado
        descripcion="Aquí puedes revisar la agenda del día y lo que tienes pendiente."
        accion={
          puedeVer("/app/ips/resultados") && (
            <Link to="/app/ips/resultados" className={buttonVariants({ size: "lg" })}>
              <FileUp /> Cargar resultados
            </Link>
          )
        }
      />

      <section aria-label="Resumen" className="grid gap-3 sm:grid-cols-2 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Citas de hoy"
          icon={CalendarClock}
          tone="primary"
          loading={loading}
          value={deHoy.length}
          hint={
            deHoy.length > 0
              ? `${deHoy.filter((a) => a.estado === "atendida").length} atendidas`
              : undefined
          }
        />
        <StatCard
          label="Próximos 7 días"
          icon={CalendarRange}
          tone="success"
          loading={loading}
          value={semana.length}
          hint={plural(semana.length, "cita agendada", "citas agendadas")}
        />
        <StatCard
          label="Resultados por cargar"
          icon={FileUp}
          tone={atrasados > 0 ? "warning" : "info"}
          loading={loading}
          value={porCargar.length}
          hint={atrasados > 0 ? `${atrasados} de días anteriores` : "Citas de hoy"}
        />
        <StatCard
          label="Mensajes sin leer"
          icon={MessagesSquare}
          tone={sinLeer > 0 ? "info" : "neutral"}
          loading={mensajesLoading}
          value={sinLeer}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {profile && <PasosIps profile={profile} slots={slotsQ.data} />}
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-4">
              <CardTitle className="flex items-center gap-2 text-lg">
                <ClipboardList className="size-5 text-accent-foreground" aria-hidden /> Agenda de
                hoy
                <span className="text-sm font-normal text-muted-foreground">
                  · {formatFechaLarga(hoyISO())}
                </span>
              </CardTitle>
              {citas.length > 0 && puedeVer("/app/ips/citas") && (
                <Link
                  to="/app/ips/citas"
                  className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-accent-foreground hover:underline"
                >
                  Ver todas <ArrowRight className="size-4" aria-hidden />
                </Link>
              )}
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-3">
                  {[0, 1, 2].map((i) => (
                    <Skeleton key={i} className="h-14 w-full" />
                  ))}
                </div>
              ) : citasQ.isError ? (
                <p role="alert" className="text-sm text-danger-foreground">
                  No pudimos cargar las citas. Recarga la página para intentarlo de nuevo.
                </p>
              ) : deHoy.length === 0 ? (
                <EmptyState
                  compact
                  icon={CalendarDays}
                  title="No tienes citas hoy"
                  description={
                    proxima
                      ? `La próxima es el ${formatFechaLarga(proxima.fecha)} a las ${formatHora(proxima.hora)}.`
                      : "Cuando una empresa o un particular agende, la cita aparecerá aquí."
                  }
                />
              ) : (
                <ul className="divide-y">
                  {deHoy.map((a) => (
                    <li key={a.id} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
                      <span className="w-20 shrink-0 font-semibold tabular-nums">
                        {formatHora(a.hora)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{a.empleado_nombre}</p>
                        <p className="truncate text-sm text-muted-foreground">
                          {capitalizar(a.tipo_examen.toLowerCase())}
                          {a.servicio && ` · ${a.servicio}`}
                        </p>
                      </div>
                      <AppointmentStatusBadge estado={a.estado} className="shrink-0" />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <AccesosRapidos rol="ips" inicio="/app/ips" />
        </div>

        <aside className="space-y-6 lg:col-span-4" aria-label="Novedades">
          <Avisos avisos={avisos} />
          <ResenasIpsCard ipsId={profile?.id} />
          <NotificacionesRecientes />
        </aside>
      </div>
    </div>
  );
}
