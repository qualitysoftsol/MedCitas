import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Loader2,
  MoreHorizontal,
  RotateCcw,
  Search,
  UserX,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState, ErrorState } from "@/components/app/EmptyState";
import { AppointmentStatusBadge, APPOINTMENT_STATUS } from "@/components/app/StatusBadge";
import {
  CancelAppointmentDialog,
  MotivoCancelacion,
  ReprogramarDialog,
} from "@/components/app/AppointmentDialogs";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { useCuentas } from "@/lib/hooks/useDirectorio";
import {
  CITAS_POR_PAGINA,
  useCitasAdmin,
  type CitaAdmin,
  type FiltrosCitas,
} from "@/lib/hooks/useCitasAdmin";
import { mensajeErrorCita, useCambiarEstadoCita } from "@/lib/hooks/useAppointments";
import type { Appointment } from "@/lib/database.types";
import { capitalizar, formatFecha, formatFechaCorta, formatHora } from "@/lib/format";
import { ROL_LABEL } from "@/components/directorio/estado";

export const Route = createFileRoute("/app/admin/citas")({
  component: AdminCitas,
});

const TODAS = "__todas__";

const ESTADOS: Appointment["estado"][] = [
  "agendada",
  "atendida",
  "no_asistio",
  "cancelada",
  "pendiente_pago",
  "expirada",
];

type CambioEstado = { cita: CitaAdmin; estado: Appointment["estado"] };

function AdminCitas() {
  const { data: cuentas = [] } = useCuentas();
  const [texto, setTexto] = useState("");
  const [filtros, setFiltros] = useState<FiltrosCitas>({
    busqueda: "",
    estado: "todos",
    ipsId: null,
    solicitanteId: null,
    desde: "",
    hasta: "",
    pagina: 1,
  });
  const cambiar = (c: Partial<FiltrosCitas>) => setFiltros((f) => ({ ...f, pagina: 1, ...c }));

  // La búsqueda se aplica cuando se deja de escribir.
  useEffect(() => {
    const t = setTimeout(() => {
      setFiltros((f) => (f.busqueda === texto ? f : { ...f, busqueda: texto, pagina: 1 }));
    }, 350);
    return () => clearTimeout(t);
  }, [texto]);

  const { data, isLoading, isError, isFetching, refetch } = useCitasAdmin(filtros);
  const citas = data?.citas ?? [];
  const total = data?.total ?? 0;
  const paginas = Math.max(1, Math.ceil(total / CITAS_POR_PAGINA));

  const ipsList = useMemo(
    () => cuentas.filter((c) => c.role === "ips").sort((a, b) => a.nombre.localeCompare(b.nombre)),
    [cuentas],
  );
  const solicitantes = useMemo(
    () =>
      cuentas
        .filter((c) => c.role === "empresa" || c.role === "particular")
        .sort((a, b) => a.nombre.localeCompare(b.nombre)),
    [cuentas],
  );

  const [cancelar, setCancelar] = useState<CitaAdmin | null>(null);
  const [reprogramar, setReprogramar] = useState<CitaAdmin | null>(null);
  const [cambio, setCambio] = useState<CambioEstado | null>(null);

  const hayFiltros =
    !!filtros.busqueda ||
    filtros.estado !== "todos" ||
    !!filtros.ipsId ||
    !!filtros.solicitanteId ||
    !!filtros.desde ||
    !!filtros.hasta;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ClipboardList}
        title="Citas"
        description="Busca cualquier cita de la plataforma, revisa su estado y atiende incidencias."
      />

      <Card>
        <CardContent className="grid gap-3 p-4 md:grid-cols-2 md:p-5 xl:grid-cols-6">
          <div className="space-y-1.5 xl:col-span-2">
            <Label htmlFor="citas-buscar" className="text-[13px] font-semibold">
              Paciente
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                id="citas-buscar"
                type="search"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder="Nombre o documento"
                className="pl-9"
              />
            </div>
          </div>
          <FiltroSelect
            id="citas-estado"
            label="Estado"
            value={filtros.estado === "todos" ? TODAS : filtros.estado}
            onChange={(v) =>
              cambiar({ estado: v === TODAS ? "todos" : (v as Appointment["estado"]) })
            }
            opciones={[
              { value: TODAS, label: "Todos los estados" },
              ...ESTADOS.map((e) => ({ value: e, label: APPOINTMENT_STATUS[e].label })),
            ]}
          />
          <FiltroSelect
            id="citas-ips"
            label="IPS"
            value={filtros.ipsId ?? TODAS}
            onChange={(v) => cambiar({ ipsId: v === TODAS ? null : v })}
            opciones={[
              { value: TODAS, label: "Todas las IPS" },
              ...ipsList.map((c) => ({ value: c.id, label: c.nombre })),
            ]}
          />
          <FiltroSelect
            id="citas-solicitante"
            label="Solicitante"
            value={filtros.solicitanteId ?? TODAS}
            onChange={(v) => cambiar({ solicitanteId: v === TODAS ? null : v })}
            opciones={[
              { value: TODAS, label: "Todos los solicitantes" },
              ...solicitantes.map((c) => ({
                value: c.id,
                label: `${c.nombre} · ${ROL_LABEL[c.role]}`,
              })),
            ]}
          />
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="citas-desde" className="text-[13px] font-semibold">
                Desde
              </Label>
              <Input
                id="citas-desde"
                type="date"
                value={filtros.desde}
                onChange={(e) => cambiar({ desde: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="citas-hasta" className="text-[13px] font-semibold">
                Hasta
              </Label>
              <Input
                id="citas-hasta"
                type="date"
                value={filtros.hasta}
                onChange={(e) => cambiar({ hasta: e.target.value })}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0 md:p-0">
          {isLoading ? (
            <p className="py-10 text-center text-sm text-muted-foreground" role="status">
              Cargando citas…
            </p>
          ) : isError ? (
            <ErrorState title="No pudimos cargar las citas" onRetry={() => refetch()} />
          ) : citas.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title={hayFiltros ? "No hay citas con estos filtros" : "Aún no hay citas"}
              description={hayFiltros ? "Prueba con otros filtros o con otra búsqueda." : undefined}
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table aria-busy={isFetching}>
                  <TableHeader>
                    <TableRow className="bg-surface hover:bg-surface">
                      <TableHead className="pl-5">Fecha</TableHead>
                      <TableHead>Paciente</TableHead>
                      <TableHead>Solicitante</TableHead>
                      <TableHead>IPS</TableHead>
                      <TableHead>Examen</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="pr-5 text-right">
                        <span className="sr-only">Acciones</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {citas.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell className="whitespace-nowrap pl-5">
                          <div className="font-medium">{formatFechaCorta(a.fecha)}</div>
                          <div className="text-xs tabular-nums text-muted-foreground">
                            {formatHora(a.hora)}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{a.empleado_nombre}</div>
                          <div className="text-xs tabular-nums text-muted-foreground">
                            {a.empleado_cedula}
                          </div>
                        </TableCell>
                        <TableCell className="max-w-[14rem]">
                          <div className="truncate">{a.solicitante?.nombre ?? "—"}</div>
                          {a.solicitante && (
                            <div className="text-xs text-muted-foreground">
                              {ROL_LABEL[a.solicitante.role]}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="max-w-[14rem]">
                          <div className="truncate">{a.ips?.nombre ?? "—"}</div>
                          <div className="text-xs text-muted-foreground">{a.ciudad}</div>
                        </TableCell>
                        <TableCell className="max-w-[14rem]">
                          <div>{capitalizar(a.tipo_examen)}</div>
                          <div
                            className="truncate text-xs text-muted-foreground"
                            title={a.servicio}
                          >
                            {a.servicio}
                          </div>
                        </TableCell>
                        <TableCell className="max-w-[16rem]">
                          <AppointmentStatusBadge estado={a.estado} />
                          <MotivoCancelacion a={a} className="mt-1" />
                          {a.reprogramada_at && a.estado === "agendada" && (
                            <p className="mt-1 text-xs text-muted-foreground">Reprogramada</p>
                          )}
                        </TableCell>
                        <TableCell className="pr-5 text-right">
                          <AccionesCita
                            cita={a}
                            onCancelar={() => setCancelar(a)}
                            onReprogramar={() => setReprogramar(a)}
                            onEstado={(estado) => setCambio({ cita: a, estado })}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex flex-col items-center justify-between gap-3 border-t px-4 py-3 text-sm text-muted-foreground sm:flex-row md:px-5">
                <p aria-live="polite">
                  {total.toLocaleString("es-CO")} {total === 1 ? "cita" : "citas"} · página{" "}
                  {filtros.pagina} de {paginas}
                </p>
                <nav aria-label="Paginación" className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="icon-sm"
                    disabled={filtros.pagina <= 1}
                    onClick={() => setFiltros((f) => ({ ...f, pagina: f.pagina - 1 }))}
                    aria-label="Página anterior"
                  >
                    <ChevronLeft />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    disabled={filtros.pagina >= paginas}
                    onClick={() => setFiltros((f) => ({ ...f, pagina: f.pagina + 1 }))}
                    aria-label="Página siguiente"
                  >
                    <ChevronRight />
                  </Button>
                </nav>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <CancelAppointmentDialog
        appointment={cancelar}
        quien="admin"
        onOpenChange={(o) => !o && setCancelar(null)}
      />
      <ReprogramarDialog
        appointment={reprogramar}
        onOpenChange={(o) => !o && setReprogramar(null)}
      />
      <CambiarEstadoDialog cambio={cambio} onOpenChange={(o) => !o && setCambio(null)} />
    </div>
  );
}

function FiltroSelect({
  id,
  label,
  value,
  onChange,
  opciones,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  opciones: { value: string; label: string }[];
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-[13px] font-semibold">
        {label}
      </Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {opciones.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * Lo que el admin puede hacer con una cita. Las reservas por pagar o vencidas
 * dependen del pago y no se cambian a mano (validar_cambio_cita).
 */
function AccionesCita({
  cita: a,
  onCancelar,
  onReprogramar,
  onEstado,
}: {
  cita: CitaAdmin;
  onCancelar: () => void;
  onReprogramar: () => void;
  onEstado: (estado: Appointment["estado"]) => void;
}) {
  if (a.estado === "pendiente_pago" || a.estado === "expirada") return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={`Acciones de la cita de ${a.empleado_nombre}`}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {a.estado === "agendada" && (
          <>
            <DropdownMenuItem onSelect={onReprogramar}>
              <CalendarClock /> Reprogramar
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onEstado("atendida")}>
              <CheckCircle2 /> Marcar como atendida
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onEstado("no_asistio")}>
              <UserX /> Marcar como No asistió
            </DropdownMenuItem>
          </>
        )}
        {a.estado !== "agendada" && (
          <DropdownMenuItem onSelect={() => onEstado("agendada")}>
            <RotateCcw /> Volver a agendada
          </DropdownMenuItem>
        )}
        {a.estado !== "cancelada" && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onCancelar} className="text-danger-foreground">
              <XCircle /> Cancelar cita
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CambiarEstadoDialog({
  cambio,
  onOpenChange,
}: {
  cambio: CambioEstado | null;
  onOpenChange: (open: boolean) => void;
}) {
  const mutar = useCambiarEstadoCita();
  const a = cambio?.cita;
  const destino = cambio ? APPOINTMENT_STATUS[cambio.estado].label.toLowerCase() : "";
  return (
    <AlertDialog open={!!cambio} onOpenChange={(o) => !mutar.isPending && onOpenChange(o)}>
      <AlertDialogContent>
        {cambio && a && (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>¿Cambiar la cita a “{destino}”?</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-3">
                  <p>
                    Cita de {a.empleado_nombre} del {formatFecha(a.fecha)} a las{" "}
                    {formatHora(a.hora)} en {a.ips?.nombre ?? "la IPS"}.
                  </p>
                  {cambio.estado === "agendada" && a.estado === "cancelada" && (
                    <p>
                      El horario vuelve a quedar ocupado. Si otra persona ya lo tomó, no se podrá.
                    </p>
                  )}
                  {cambio.estado === "no_asistio" && (
                    <p>
                      La cita se cobra y se le paga a la IPS igual. El solicitante recibe un aviso.
                    </p>
                  )}
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={mutar.isPending}>Volver</AlertDialogCancel>
              <AlertDialogAction
                disabled={mutar.isPending}
                onClick={(e) => {
                  e.preventDefault();
                  mutar.mutate(
                    { id: a.id, estado: cambio.estado },
                    {
                      onSuccess: () => {
                        toast.success("Estado actualizado");
                        onOpenChange(false);
                      },
                      onError: (err) =>
                        toast.error("No se pudo cambiar el estado", {
                          description: mensajeErrorCita(err),
                        }),
                    },
                  );
                }}
              >
                {mutar.isPending && <Loader2 className="animate-spin" />} Cambiar estado
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
