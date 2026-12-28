import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { CalendarRange, CheckCircle2, Clock, Eye, Wallet } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useAppointments } from "@/lib/hooks/useAppointments";
import { useValoresCitas } from "@/lib/hooks/usePrecios";
import { useLiquidacionItems, useMisLiquidaciones } from "@/lib/hooks/useFacturacion";
import type { LiquidacionIps } from "@/lib/database.types";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/app/PageHeader";
import { StatCard } from "@/components/app/StatCard";
import { EmptyState, ErrorState } from "@/components/app/EmptyState";
import { DetalleCitasDialog, EstadoCobroBadge } from "@/components/app/Facturacion";
import { formatFechaCorta, formatMes, formatPesos, hoyISO } from "@/lib/format";

export const Route = createFileRoute("/app/ips/pagos")({
  component: IpsPagos,
});

/** Estados que se pagan a la IPS (generar_liquidaciones_ips, migración 032). */
const SE_PAGAN = new Set(["agendada", "atendida", "no_asistio"]);

function IpsPagos() {
  const { profile } = useAuth();
  const { data: pagos = [], isLoading, isError, refetch } = useMisLiquidaciones(!!profile);
  const { data: citas = [], isLoading: citasLoading } = useAppointments(profile?.id, "ips");
  // Para la IPS es su precio base, sin la comisión de la plataforma.
  const { data: valores, isLoading: valoresLoading } = useValoresCitas(!!profile);
  const [detalle, setDetalle] = useState<LiquidacionIps | null>(null);
  const { data: items, isLoading: itemsLoading } = useLiquidacionItems(detalle?.id ?? null);

  const porCobrar = pagos.filter((p) => p.estado === "pendiente").reduce((s, p) => s + p.total, 0);
  const pagado = pagos.filter((p) => p.estado === "pagada").reduce((s, p) => s + p.total, 0);

  // Mes en curso: aún no tiene pago generado. Es un estimado con las citas del
  // mes que se pagan (las canceladas no).
  const mesActual = hoyISO().slice(0, 7);
  const delMes = useMemo(
    () => citas.filter((a) => a.fecha.startsWith(mesActual) && SE_PAGAN.has(a.estado)),
    [citas, mesActual],
  );
  const estimado = delMes.reduce((s, a) => s + (valores?.get(a.id) ?? 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Wallet}
        title="Pagos"
        description="Lo que la plataforma te paga cada mes por las citas atendidas. Los valores son tu precio, sin la comisión."
      />

      <section aria-label="Resumen" className="grid gap-3 sm:grid-cols-3 md:gap-4">
        <StatCard
          label="Mes en curso (estimado)"
          icon={CalendarRange}
          tone="info"
          loading={citasLoading || valoresLoading}
          value={formatPesos(estimado)}
          hint={`${delMes.length} ${delMes.length === 1 ? "cita" : "citas"} · se liquida al cierre del mes`}
        />
        <StatCard
          label="Por pagar"
          icon={Clock}
          tone={porCobrar > 0 ? "warning" : "neutral"}
          loading={isLoading}
          value={formatPesos(porCobrar)}
          hint="Meses liquidados, aún sin pagar"
        />
        <StatCard
          label="Pagado"
          icon={CheckCircle2}
          tone="success"
          loading={isLoading}
          value={formatPesos(pagado)}
        />
      </section>

      <Card>
        <CardContent className="p-0 md:p-0">
          {isLoading ? (
            <p className="py-8 text-center text-sm text-muted-foreground" role="status">
              Cargando pagos…
            </p>
          ) : isError ? (
            <ErrorState title="No pudimos cargar tus pagos" onRetry={() => refetch()} />
          ) : pagos.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="Aún no tienes pagos"
              description="Al cierre de cada mes el administrador liquida las citas del mes y aquí verás cuánto se te paga."
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-surface hover:bg-surface">
                    <TableHead className="pl-5">Mes</TableHead>
                    <TableHead className="text-right">Citas</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Pagado el</TableHead>
                    <TableHead className="pr-5 text-right">
                      <span className="sr-only">Acciones</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagos.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="pl-5 font-medium">{formatMes(p.periodo)}</TableCell>
                      <TableCell className="text-right tabular-nums">{p.num_citas}</TableCell>
                      <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums">
                        {formatPesos(p.total)}
                      </TableCell>
                      <TableCell>
                        <EstadoCobroBadge estado={p.estado} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {p.pagada_at ? formatFechaCorta(p.pagada_at.slice(0, 10)) : "—"}
                      </TableCell>
                      <TableCell className="pr-5 text-right">
                        <Button size="sm" variant="outline" onClick={() => setDetalle(p)}>
                          <Eye /> Ver citas
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Se pagan las citas atendidas y las marcadas como “No asistió”, porque el horario quedó
        reservado. Las canceladas no se pagan.
      </p>

      <DetalleCitasDialog
        open={!!detalle}
        onOpenChange={(o) => !o && setDetalle(null)}
        titulo={detalle ? `Pago de ${formatMes(detalle.periodo).toLowerCase()}` : ""}
        descripcion="Citas incluidas en este pago, con tu precio."
        items={items}
        loading={itemsLoading}
        columnaIps={false}
        columnaEstado
      />
    </div>
  );
}
