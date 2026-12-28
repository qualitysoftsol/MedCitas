import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useMemo, useState } from "react";
import { ClipboardList, Eye, UserX, XCircle } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import {
  useAppointments,
  useSolicitantes,
  type AppointmentWithNames,
} from "@/lib/hooks/useAppointments";
import {
  CancelAppointmentDialog,
  MotivoCancelacion,
  NoAsistioDialog,
  puedeMarcarNoAsistio,
} from "@/components/app/AppointmentDialogs";
import { useValoresCitas } from "@/lib/hooks/usePrecios";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { AppointmentStatusBadge } from "@/components/app/StatusBadge";
import { SolicitanteTag } from "@/components/app/SolicitanteTag";
import {
  DetalleCitaDialog,
  FiltrosCitas,
  PaginacionCitas,
  useListadoCitas,
} from "@/components/app/CitasListado";
import { Label } from "@/components/ui/label";
import { capitalizar, formatFechaCorta, formatHora, formatValor } from "@/lib/format";

export const Route = createFileRoute("/app/ips/citas")({
  component: IpsCitas,
});

const TODOS = "__todos__";
const PARTICULARES = "__particulares__";

function IpsCitas() {
  const { profile } = useAuth();
  const { data: mine = [] } = useAppointments(profile?.id, profile?.role);
  const { data: solicitantes, isLoading: solLoading } = useSolicitantes(!!profile);
  // Para la IPS es su precio base (sin la comisión de la plataforma).
  const { data: valores } = useValoresCitas(!!profile);
  const [filtro, setFiltro] = useState(TODOS);
  const [cancelar, setCancelar] = useState<AppointmentWithNames | null>(null);
  const [noAsistio, setNoAsistio] = useState<AppointmentWithNames | null>(null);
  const [detalle, setDetalle] = useState<AppointmentWithNames | null>(null);

  // Empresas con citas en esta IPS, para el filtro.
  const empresas = useMemo(
    () =>
      [...(solicitantes?.values() ?? [])]
        .filter((s) => s.role === "empresa")
        .sort((a, b) => a.nombre.localeCompare(b.nombre)),
    [solicitantes],
  );

  const porSolicitante = useMemo(
    () =>
      mine
        .filter((a) => {
          if (filtro === TODOS) return true;
          const s = solicitantes?.get(a.solicitante_id);
          return filtro === PARTICULARES ? s?.role === "particular" : a.solicitante_id === filtro;
        })
        .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora)),
    [mine, filtro, solicitantes],
  );
  const listado = useListadoCitas(
    porSolicitante,
    useCallback(
      (a: AppointmentWithNames) =>
        `${a.empleado_nombre} ${a.empleado_cedula} ${solicitantes?.get(a.solicitante_id)?.nombre ?? ""} ${a.tipo_examen} ${a.servicio}`,
      [solicitantes],
    ),
  );
  const cambiarSolicitante = (v: string) => {
    setFiltro(v);
    listado.setPagina(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ClipboardList}
        title="Citas agendadas"
        description="Pacientes agendados en tu IPS y la empresa que solicitó cada cita."
      />
      <Card>
        <CardContent className="p-4 md:p-5">
          <FiltrosCitas
            listado={listado}
            idPrefijo="ips-citas"
            placeholder="Paciente, documento o solicitante"
          >
            <div className="space-y-1.5 sm:w-64">
              <Label htmlFor="filtro-solicitante" className="text-[13px] font-semibold">
                Solicitante
              </Label>
              <Select value={filtro} onValueChange={cambiarSolicitante}>
                <SelectTrigger id="filtro-solicitante">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODOS}>Todos los solicitantes</SelectItem>
                  <SelectItem value={PARTICULARES}>Solo particulares</SelectItem>
                  {empresas.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </FiltrosCitas>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-0 md:p-0">
          {listado.total === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title={
                mine.length === 0
                  ? "Aún no hay citas agendadas"
                  : "Ninguna cita coincide con los filtros"
              }
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-surface hover:bg-surface">
                      <TableHead className="pl-5">Fecha</TableHead>
                      <TableHead>Hora</TableHead>
                      <TableHead>Solicitante</TableHead>
                      <TableHead>Empleado / paciente</TableHead>
                      <TableHead>Cédula</TableHead>
                      <TableHead>Examen</TableHead>
                      <TableHead>Pruebas</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="pr-5 text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {listado.visibles.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell className="whitespace-nowrap pl-5">
                          {formatFechaCorta(a.fecha)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap tabular-nums">
                          {formatHora(a.hora)}
                        </TableCell>
                        <TableCell className="max-w-[14rem]">
                          <SolicitanteTag
                            solicitante={solicitantes?.get(a.solicitante_id)}
                            loading={solLoading}
                          />
                        </TableCell>
                        <TableCell className="font-medium">{a.empleado_nombre}</TableCell>
                        <TableCell className="tabular-nums">{a.empleado_cedula}</TableCell>
                        <TableCell>{capitalizar(a.tipo_examen)}</TableCell>
                        <TableCell>{a.servicio}</TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">
                          {formatValor(valores?.get(a.id))}
                        </TableCell>
                        <TableCell className="max-w-[16rem]">
                          <AppointmentStatusBadge estado={a.estado} />
                          <MotivoCancelacion a={a} className="mt-1" />
                        </TableCell>
                        <TableCell className="pr-5 text-right">
                          <div className="flex justify-end gap-2">
                            <Button size="sm" variant="ghost" onClick={() => setDetalle(a)}>
                              <Eye /> Detalle
                            </Button>
                            {a.estado === "agendada" && (
                              <>
                                {puedeMarcarNoAsistio(a) && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setNoAsistio(a)}
                                  >
                                    <UserX /> No asistió
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  variant="destructive-outline"
                                  onClick={() => setCancelar(a)}
                                >
                                  <XCircle /> Cancelar
                                </Button>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <PaginacionCitas listado={listado} />
            </>
          )}
        </CardContent>
      </Card>

      <CancelAppointmentDialog
        appointment={cancelar}
        quien="ips"
        onOpenChange={(o) => !o && setCancelar(null)}
      />
      <DetalleCitaDialog
        cita={detalle}
        onOpenChange={(o) => !o && setDetalle(null)}
        contraparte={
          detalle
            ? {
                label: "Solicitante",
                valor: (
                  <SolicitanteTag
                    solicitante={solicitantes?.get(detalle.solicitante_id)}
                    loading={solLoading}
                  />
                ),
              }
            : null
        }
        valor={detalle ? valores?.get(detalle.id) : null}
      />
      <NoAsistioDialog appointment={noAsistio} onOpenChange={(o) => !o && setNoAsistio(null)} />
    </div>
  );
}
