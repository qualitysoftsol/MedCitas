import { AlertTriangle, CheckCircle2, Hourglass, Lock, PauseCircle, Search } from "lucide-react";
import type { ReactNode } from "react";
import { StatusPill } from "@/components/app/StatusBadge";
import { Input } from "@/components/ui/input";
import type { UsuarioAuth } from "@/lib/hooks/useDirectorio";
import type { EstadoIps } from "./estado";

export function EstadoIpsPill({ estado }: { estado: EstadoIps }) {
  if (estado.tipo === "por_aprobar")
    return <StatusPill def={{ label: "Por aprobar", tone: "warning", icon: Hourglass }} />;
  if (estado.tipo === "inactiva")
    return <StatusPill def={{ label: "Inactiva", tone: "neutral", icon: PauseCircle }} />;
  if (estado.tipo === "incompleta")
    return (
      <StatusPill
        def={{
          label: `Incompleta · ${estado.faltas.join(", ")}`,
          tone: "warning",
          icon: AlertTriangle,
        }}
        className="whitespace-normal"
      />
    );
  return <StatusPill def={{ label: "Activa", tone: "success", icon: CheckCircle2 }} />;
}

/** Estado del acceso (login). Sin datos de la función, no muestra nada. */
export function AccesoPill({ usuario }: { usuario: UsuarioAuth | undefined }) {
  if (!usuario) return <span className="text-muted-foreground">—</span>;
  return usuario.bloqueado ? (
    <StatusPill def={{ label: "Bloqueado", tone: "danger", icon: Lock }} />
  ) : (
    <StatusPill def={{ label: "Con acceso", tone: "success", icon: CheckCircle2 }} />
  );
}

export function Buscador({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label: string;
}) {
  return (
    <div className="relative min-w-0 flex-1 sm:min-w-64">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-card pl-9"
      />
    </div>
  );
}

/** Fila "nada coincide con los filtros". */
export function SinResultados({ cols, children }: { cols: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={cols} className="px-5 py-10 text-center text-sm text-muted-foreground">
        {children}
      </td>
    </tr>
  );
}

/** Aviso cuando la función admin-usuarios no responde. */
export function AvisoAccesos({ mensaje }: { mensaje: string }) {
  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2.5 text-sm text-warning-foreground"
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        {mensaje}. Revisa que la función <code className="font-mono">admin-usuarios</code> esté
        desplegada en Supabase.
      </p>
    </div>
  );
}
