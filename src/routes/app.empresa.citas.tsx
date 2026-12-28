import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { CalendarClock, XCircle } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useAppointments, type AppointmentWithNames } from "@/lib/hooks/useAppointments";
import { useValoresCitas } from "@/lib/hooks/usePrecios";
import {
  CancelAppointmentDialog,
  MotivoCancelacion,
  ReprogramarDialog,
  horasHasta,
  puedeCancelar,
} from "@/components/app/AppointmentDialogs";
import { AppointmentStatusBadge } from "@/components/app/StatusBadge";
import { capitalizar, formatFechaCorta, formatHora, formatValor } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const Route = createFileRoute("/app/empresa/citas")({
  component: EmpresaCitas,
});

function EmpresaCitas() {
  const { profile } = useAuth();
  const { data: mine = [] } = useAppointments(profile?.id, profile?.role);
  const { data: valores } = useValoresCitas(!!profile);
  const [cancelar, setCancelar] = useState<AppointmentWithNames | null>(null);
  const [reprogramar, setReprogramar] = useState<AppointmentWithNames | null>(null);

  const stats = {
    total: mine.length,
    agendadas: mine.filter((a) => a.estado === "agendada").length,
    atendidas: mine.filter((a) => a.estado === "atendida").length,
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "Total", value: stats.total },
          { label: "Agendadas", value: stats.agendadas },
          { label: "Atendidas", value: stats.atendidas },
        ].map((s) => (
          <Card key={s.label}>
            <CardContent className="pt-6">
              <div className="text-3xl font-bold text-primary">{s.value}</div>
              <div className="text-sm text-muted-foreground">{s.label}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Citas de mis empleados</CardTitle>
        </CardHeader>
        <CardContent>
          {mine.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aún no has solicitado citas.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Hora</TableHead>
                    <TableHead>Empleado</TableHead>
                    <TableHead>Examen</TableHead>
                    <TableHead>IPS</TableHead>
                    <TableHead>Ciudad</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {mine.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="whitespace-nowrap">
                        {formatFechaCorta(a.fecha)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {formatHora(a.hora)}
                      </TableCell>
                      <TableCell>{a.empleado_nombre}</TableCell>
                      <TableCell>{capitalizar(a.tipo_examen)}</TableCell>
                      <TableCell>{a.ips?.nombre ?? "—"}</TableCell>
                      <TableCell>{a.ciudad}</TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">
                        {formatValor(valores?.get(a.id))}
                      </TableCell>
                      <TableCell className="max-w-[16rem]">
                        <AppointmentStatusBadge estado={a.estado} />
                        <MotivoCancelacion a={a} className="mt-1" />
                      </TableCell>
                      <TableCell className="text-right">
                        {puedeCancelar(a) ? (
                          <div className="flex justify-end gap-2">
                            <Button size="sm" variant="outline" onClick={() => setReprogramar(a)}>
                              <CalendarClock /> Reprogramar
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive-outline"
                              onClick={() => setCancelar(a)}
                            >
                              <XCircle /> Cancelar
                            </Button>
                          </div>
                        ) : (
                          a.estado === "agendada" &&
                          horasHasta(a) > 0 && (
                            <span className="text-xs text-muted-foreground">
                              Faltan menos de {a.horas_cancelacion ?? 12} h: ya no se puede cancelar
                              ni reprogramar
                            </span>
                          )
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <CancelAppointmentDialog
        appointment={cancelar}
        quien="empresa"
        onOpenChange={(o) => !o && setCancelar(null)}
      />
      <ReprogramarDialog
        appointment={reprogramar}
        onOpenChange={(o) => !o && setReprogramar(null)}
      />
    </div>
  );
}
