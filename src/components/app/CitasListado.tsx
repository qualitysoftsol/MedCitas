import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import type { AppointmentWithNames } from "@/lib/hooks/useAppointments";
import type { Appointment } from "@/lib/database.types";
import { AppointmentStatusBadge, APPOINTMENT_STATUS } from "./StatusBadge";
import { MotivoCancelacion } from "./AppointmentDialogs";
import {
  capitalizar,
  formatFechaLarga,
  formatHora,
  formatTimestamp,
  formatValor,
} from "@/lib/format";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const CITAS_POR_PAGINA = 20;
const TODOS = "todos";
// Las reservas vencidas no llegan a estas páginas (useAppointments las excluye).
const ESTADOS: Appointment["estado"][] = [
  "agendada",
  "atendida",
  "no_asistio",
  "cancelada",
  "pendiente_pago",
];

/** Quita tildes y mayúsculas para que "jose" encuentre "José". */
const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * Búsqueda, filtro por estado y paginación en el navegador para "Mis citas".
 * `textoDe` da el texto en el que se busca cada cita (paciente, documento, IPS…).
 */
export function useListadoCitas(
  citas: AppointmentWithNames[],
  textoDe: (a: AppointmentWithNames) => string,
) {
  const [texto, setTexto] = useState("");
  const [estado, setEstado] = useState<string>(TODOS);
  const [pagina, setPagina] = useState(1);

  const filtradas = useMemo(() => {
    const q = normalizar(texto);
    return citas.filter(
      (a) =>
        (estado === TODOS || a.estado === estado) && (!q || normalizar(textoDe(a)).includes(q)),
    );
  }, [citas, texto, estado, textoDe]);

  const paginas = Math.max(1, Math.ceil(filtradas.length / CITAS_POR_PAGINA));
  // Si el filtro deja menos páginas, no quedarse en una vacía.
  useEffect(() => {
    if (pagina > paginas) setPagina(paginas);
  }, [pagina, paginas]);
  const actual = Math.min(pagina, paginas);

  return {
    texto,
    setTexto: (t: string) => {
      setTexto(t);
      setPagina(1);
    },
    estado,
    setEstado: (e: string) => {
      setEstado(e);
      setPagina(1);
    },
    filtrando: texto.trim() !== "" || estado !== TODOS,
    total: filtradas.length,
    pagina: actual,
    paginas,
    setPagina,
    visibles: filtradas.slice((actual - 1) * CITAS_POR_PAGINA, actual * CITAS_POR_PAGINA),
  };
}

type Listado = ReturnType<typeof useListadoCitas>;

export function FiltrosCitas({
  listado,
  idPrefijo,
  placeholder,
  children,
}: {
  listado: Listado;
  idPrefijo: string;
  placeholder: string;
  /** Filtros adicionales de la página (p. ej. solicitante en la IPS). */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
      <div className="space-y-1.5 sm:min-w-64 sm:flex-1">
        <Label htmlFor={`${idPrefijo}-buscar`} className="text-[13px] font-semibold">
          Buscar
        </Label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            id={`${idPrefijo}-buscar`}
            type="search"
            value={listado.texto}
            onChange={(e) => listado.setTexto(e.target.value)}
            placeholder={placeholder}
            className="pl-9"
          />
        </div>
      </div>
      <div className="space-y-1.5 sm:w-48">
        <Label htmlFor={`${idPrefijo}-estado`} className="text-[13px] font-semibold">
          Estado
        </Label>
        <Select value={listado.estado} onValueChange={listado.setEstado}>
          <SelectTrigger id={`${idPrefijo}-estado`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todos los estados</SelectItem>
            {ESTADOS.map((e) => (
              <SelectItem key={e} value={e}>
                {APPOINTMENT_STATUS[e].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {children}
    </div>
  );
}

export function PaginacionCitas({ listado }: { listado: Listado }) {
  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t px-4 py-3 text-sm text-muted-foreground sm:flex-row md:px-5">
      <p aria-live="polite">
        {listado.total.toLocaleString("es-CO")} {listado.total === 1 ? "cita" : "citas"}
        {listado.paginas > 1 && (
          <>
            {" "}
            · página {listado.pagina} de {listado.paginas}
          </>
        )}
      </p>
      {listado.paginas > 1 && (
        <nav aria-label="Paginación" className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            disabled={listado.pagina <= 1}
            onClick={() => listado.setPagina(listado.pagina - 1)}
            aria-label="Página anterior"
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            disabled={listado.pagina >= listado.paginas}
            onClick={() => listado.setPagina(listado.pagina + 1)}
            aria-label="Página siguiente"
          >
            <ChevronRight />
          </Button>
        </nav>
      )}
    </div>
  );
}

function Dato({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-3 py-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words font-medium">{children}</dd>
    </div>
  );
}

/** Todos los datos de una cita. `contraparte` es la IPS (empresa) o el solicitante (IPS). */
export function DetalleCitaDialog({
  cita,
  onOpenChange,
  contraparte,
  valor,
}: {
  cita: AppointmentWithNames | null;
  onOpenChange: (open: boolean) => void;
  contraparte: { label: string; valor: ReactNode } | null;
  valor: number | null | undefined;
}) {
  return (
    <Dialog open={!!cita} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {cita && (
          <>
            <DialogHeader>
              <DialogTitle>{cita.empleado_nombre}</DialogTitle>
              <DialogDescription>
                {capitalizar(formatFechaLarga(cita.fecha))} · {formatHora(cita.hora)}
              </DialogDescription>
            </DialogHeader>
            <dl className="divide-y text-sm">
              <Dato label="Estado">
                <AppointmentStatusBadge estado={cita.estado} />
                <MotivoCancelacion a={cita} className="mt-1" />
              </Dato>
              <Dato label="Documento">
                <span className="tabular-nums">{cita.empleado_cedula}</span>
              </Dato>
              {cita.cargo && <Dato label="Cargo">{cita.cargo}</Dato>}
              <Dato label="Examen">{capitalizar(cita.tipo_examen)}</Dato>
              <Dato label="Pruebas">{cita.servicio || "—"}</Dato>
              {cita.enfasis && cita.enfasis.length > 0 && (
                <Dato label="Énfasis">{cita.enfasis.join(", ")}</Dato>
              )}
              {contraparte && <Dato label={contraparte.label}>{contraparte.valor}</Dato>}
              <Dato label="Ciudad">{cita.ciudad}</Dato>
              {cita.ips?.direccion && <Dato label="Dirección">{cita.ips.direccion}</Dato>}
              <Dato label="Valor">
                <span className="tabular-nums">{formatValor(valor)}</span>
              </Dato>
              {cita.reprogramada_at && (
                <Dato label="Reprogramada">{formatTimestamp(cita.reprogramada_at)}</Dato>
              )}
              <Dato label="Solicitada">{formatTimestamp(cita.created_at)}</Dato>
            </dl>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
