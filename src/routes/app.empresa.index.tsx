import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import {
  ArrowRight,
  BellRing,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  FileCheck2,
  Hourglass,
  Receipt,
  Users,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useAppointments, type AppointmentWithNames } from "@/lib/hooks/useAppointments";
import { useRutaVisible } from "@/lib/hooks/useMenus";
import { useResultados } from "@/lib/hooks/useResultados";
import { useEmpleados } from "@/lib/hooks/useEmpresa";
import { useFacturas } from "@/lib/hooks/useFacturacion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/app/StatCard";
import { EmptyState } from "@/components/app/EmptyState";
import {
  AccesosRapidos,
  Avisos,
  InicioEncabezado,
  NotificacionesRecientes,
  type Aviso,
} from "@/components/app/Inicio";
import { construirResultados } from "@/lib/resultados";
import {
  capitalizar,
  diasHasta,
  fechaPartes,
  formatFechaCorta,
  formatHora,
  formatPesos,
  relativoDias,
} from "@/lib/format";

export const Route = createFileRoute("/app/empresa/")({
  component: EmpresaInicio,
});

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

function EmpresaInicio() {
  const { profile } = useAuth();
  const puedeVer = useRutaVisible();
  const citasQ = useAppointments(profile?.id, profile?.role);
  const resultadosQ = useResultados(profile?.id, profile?.role);
  const empleadosQ = useEmpleados(profile?.id);
  const facturasQ = useFacturas();

  const citas = useMemo(() => citasQ.data ?? [], [citasQ.data]);
  const resultados = useMemo(() => resultadosQ.data ?? [], [resultadosQ.data]);
  const facturas = facturasQ.data ?? [];

  // Citas agendadas de hoy en adelante, la más cercana primero.
  const proximas = useMemo(
    () =>
      citas
        .filter((a) => a.estado === "agendada" && diasHasta(a.fecha) >= 0)
        .sort((x, y) => `${x.fecha}T${x.hora}`.localeCompare(`${y.fecha}T${y.hora}`)),
    [citas],
  );
  const enProceso = useMemo(
    () => construirResultados(resultados, citas).filter((i) => i.estado === "procesamiento").length,
    [resultados, citas],
  );
  const pendientes = facturas.filter((f) => f.estado === "pendiente");
  const totalPendiente = pendientes.reduce((s, f) => s + Number(f.total), 0);
  const vencidas = pendientes.filter((f) => f.vence_el && diasHasta(f.vence_el) < 0);

  const loading = citasQ.isLoading || resultadosQ.isLoading;
  const hoy = proximas.filter((a) => diasHasta(a.fecha) === 0).length;
  const manana = proximas.filter((a) => diasHasta(a.fecha) === 1).length;

  const avisos: Aviso[] = [];
  if (hoy + manana > 0) {
    const partes = [hoy > 0 && `${hoy} hoy`, manana > 0 && `${manana} mañana`].filter(Boolean);
    avisos.push({
      icon: BellRing,
      tone: "warning",
      title: `${hoy + manana} ${plural(hoy + manana, "empleado tiene cita", "empleados tienen cita")} pronto`,
      text: `${capitalizar(partes.join(" y "))}. Recuérdales llegar 15 minutos antes con su documento.`,
    });
  }
  if (enProceso > 0) {
    avisos.push({
      icon: Hourglass,
      tone: "info",
      title: `${enProceso} ${plural(enProceso, "resultado en procesamiento", "resultados en procesamiento")}`,
      text: "Las IPS están preparando los resultados. Te avisaremos cuando estén disponibles.",
    });
  }
  if (vencidas.length > 0) {
    avisos.push({
      icon: Receipt,
      tone: "danger",
      title: `${vencidas.length} ${plural(vencidas.length, "factura vencida", "facturas vencidas")}`,
      text: "Revisa tus facturas y realiza el pago para mantener tu cuenta al día.",
    });
  } else if (pendientes.length > 0) {
    avisos.push({
      icon: Receipt,
      tone: "warning",
      title: `${pendientes.length} ${plural(pendientes.length, "factura por pagar", "facturas por pagar")}`,
      text: `Total pendiente: ${formatPesos(totalPendiente)}.`,
    });
  }

  return (
    <div className="space-y-6 lg:space-y-8">
      <InicioEncabezado
        descripcion="Aquí puedes agendar las evaluaciones de tus empleados y seguir sus resultados."
        accion={
          puedeVer("/app/empresa/solicitar") && (
            <Link to="/app/empresa/solicitar" className={buttonVariants({ size: "lg" })}>
              <CalendarPlus /> Solicitar cita
            </Link>
          )
        }
      />

      <section aria-label="Resumen" className="grid gap-3 sm:grid-cols-2 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Próximas citas"
          icon={CalendarClock}
          tone="primary"
          loading={loading}
          value={proximas.length}
          hint={
            proximas[0]
              ? `La siguiente: ${formatFechaCorta(proximas[0].fecha)}`
              : "Sin citas agendadas"
          }
        />
        <StatCard
          label="Empleados registrados"
          icon={Users}
          tone="success"
          loading={empleadosQ.isLoading}
          value={empleadosQ.data?.length ?? 0}
        />
        <StatCard
          label="Resultados disponibles"
          icon={FileCheck2}
          tone="info"
          loading={loading}
          value={resultados.length}
          hint={enProceso > 0 ? `${enProceso} en procesamiento` : undefined}
        />
        <StatCard
          label="Facturas pendientes"
          icon={Receipt}
          tone={vencidas.length > 0 ? "danger" : "warning"}
          loading={facturasQ.isLoading}
          value={pendientes.length}
          hint={pendientes.length > 0 ? formatPesos(totalPendiente) : "Estás al día"}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-4">
              <CardTitle className="flex items-center gap-2 text-lg">
                <CalendarCheck className="size-5 text-accent-foreground" aria-hidden /> Próximas
                citas de empleados
              </CardTitle>
              {citas.length > 0 && puedeVer("/app/empresa/citas") && (
                <Link
                  to="/app/empresa/citas"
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
                    <Skeleton key={i} className="h-16 w-full" />
                  ))}
                </div>
              ) : citasQ.isError ? (
                <p role="alert" className="text-sm text-danger-foreground">
                  No pudimos cargar las citas. Recarga la página para intentarlo de nuevo.
                </p>
              ) : proximas.length === 0 ? (
                <EmptyState
                  compact
                  icon={CalendarDays}
                  title="No hay citas próximas"
                  description="Agenda la evaluación de uno o varios empleados y aparecerán aquí."
                  action={
                    puedeVer("/app/empresa/solicitar") && (
                      <Link to="/app/empresa/solicitar" className={buttonVariants()}>
                        <CalendarPlus /> Solicitar cita
                      </Link>
                    )
                  }
                />
              ) : (
                <ul className="divide-y">
                  {proximas.slice(0, 5).map((a) => (
                    <FilaCita key={a.id} cita={a} />
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <AccesosRapidos rol="empresa" inicio="/app/empresa" />
        </div>

        <aside className="space-y-6 lg:col-span-4" aria-label="Novedades">
          <Avisos avisos={avisos} />
          <NotificacionesRecientes />
        </aside>
      </div>
    </div>
  );
}

function FilaCita({ cita }: { cita: AppointmentWithNames }) {
  const p = fechaPartes(cita.fecha);
  return (
    <li className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
      <div
        className="flex w-14 shrink-0 flex-col items-center rounded-lg bg-primary-soft py-1.5 text-accent-foreground"
        aria-hidden
      >
        <span className="text-[11px] font-semibold uppercase">{p.mes}</span>
        <span className="text-xl font-bold leading-none">{p.dia}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{cita.empleado_nombre}</p>
        <p className="truncate text-sm text-muted-foreground">
          {capitalizar(cita.tipo_examen.toLowerCase())}
          <span className="sr-only">, </span>
          <span aria-hidden> · </span>
          <Building2 className="mb-0.5 inline size-3.5" aria-hidden /> {cita.ips?.nombre ?? "—"}
        </p>
      </div>
      <div className="shrink-0 text-right text-sm">
        <p className="font-medium tabular-nums">{formatHora(cita.hora)}</p>
        <p className="text-xs text-muted-foreground">{relativoDias(cita.fecha)}</p>
      </div>
    </li>
  );
}
