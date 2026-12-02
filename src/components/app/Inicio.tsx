import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BellRing,
  CalendarCheck,
  FileCheck2,
  FileX2,
  Info,
  UserRound,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useNotifications } from "@/lib/hooks/useNotifications";
import { useMenu } from "@/lib/hooks/useMenus";
import type { RolConfigurable } from "@/lib/menus";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toneClasses, type Tone } from "@/components/app/StatCard";
import { formatTimestamp, primerNombre } from "@/lib/format";
import { cn } from "@/lib/utils";

// Piezas comunes de la página "Inicio" de particular, empresa e IPS.

/** Saludo con el primer nombre, una frase y la acción principal del rol. */
export function InicioEncabezado({
  descripcion,
  accion,
}: {
  descripcion: string;
  accion?: ReactNode;
}) {
  const { profile } = useAuth();
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">
          Hola, {primerNombre(profile?.nombre)} <span aria-hidden>👋</span>
        </h1>
        <p className="mt-1 text-muted-foreground md:text-[15px]">{descripcion}</p>
      </div>
      {accion}
    </div>
  );
}

const TONOS = ["primary", "success", "info"] as const;
const ACCESO_PERFIL = {
  to: "/app/perfil",
  title: "Mi perfil",
  descripcion: "Actualiza los datos de tu cuenta",
  icon: UserRound,
  tone: "neutral" as const,
};

/**
 * Accesos rápidos: siguen el menú del rol (nombre, descripción, orden y
 * visibilidad de "Menús por rol"), sin la propia página de Inicio, y terminan
 * en Mi perfil.
 */
export function AccesosRapidos({ rol, inicio }: { rol: RolConfigurable; inicio: string }) {
  const { opciones } = useMenu(rol);
  const accesos = [
    ...opciones
      .filter((o) => o.visible && o.to !== inicio)
      .map((o, i) => ({ ...o, tone: TONOS[i % TONOS.length] as Tone })),
    ACCESO_PERFIL,
  ];

  return (
    <section aria-labelledby="accesos-rapidos">
      <h2 id="accesos-rapidos" className="mb-3 text-lg font-semibold">
        Accesos rápidos
      </h2>
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        {accesos.map((a) => (
          <Link
            key={a.to}
            to={a.to}
            className="group flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:p-5"
          >
            <span
              className={cn(
                "flex size-11 items-center justify-center rounded-xl",
                toneClasses[a.tone],
              )}
            >
              <a.icon className="size-5" aria-hidden />
            </span>
            <span>
              <span className="flex items-center justify-between gap-1 font-semibold">
                {a.title}
                <ArrowRight
                  className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-accent-foreground"
                  aria-hidden
                />
              </span>
              <span className="mt-0.5 hidden text-sm text-muted-foreground sm:block">
                {a.descripcion}
              </span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export interface Aviso {
  icon: React.ComponentType<{ className?: string }>;
  tone: Tone;
  title: string;
  text: string;
}

/** Tarjeta "Información importante"; no se muestra si no hay avisos. */
export function Avisos({ avisos }: { avisos: Aviso[] }) {
  if (avisos.length === 0) return null;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Info className="size-5 text-accent-foreground" aria-hidden /> Información importante
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {avisos.map((a) => (
          <div key={a.title} className={cn("flex gap-3 rounded-lg p-3", toneClasses[a.tone])}>
            <a.icon className="mt-0.5 size-5 shrink-0" aria-hidden />
            <div>
              <p className="text-sm font-semibold">{a.title}</p>
              <p className="mt-0.5 text-[13px] text-foreground/80">{a.text}</p>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

/** Las 4 notificaciones más recientes del usuario. */
export function NotificacionesRecientes() {
  const { profile } = useAuth();
  const { data: notificaciones = [], isLoading } = useNotifications(profile?.id);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <BellRing className="size-5 text-accent-foreground" aria-hidden /> Notificaciones
          recientes
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : notificaciones.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No tienes notificaciones por ahora.
          </p>
        ) : (
          <ul className="space-y-1">
            {notificaciones.slice(0, 4).map((n) => {
              const Icon =
                n.tipo === "resultado_cargado"
                  ? FileCheck2
                  : n.tipo === "cita_cancelada"
                    ? FileX2
                    : CalendarCheck;
              return (
                <li
                  key={n.id}
                  className={cn("flex gap-3 rounded-lg p-2.5", !n.read && "bg-primary-soft/60")}
                >
                  <Icon
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      n.read ? "text-muted-foreground" : "text-accent-foreground",
                    )}
                    aria-hidden
                  />
                  <div className="min-w-0">
                    <p className={cn("text-sm", n.read ? "font-medium" : "font-semibold")}>
                      {n.titulo}
                      {!n.read && <span className="sr-only"> (sin leer)</span>}
                    </p>
                    <p className="truncate text-[13px] text-muted-foreground">{n.mensaje}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatTimestamp(n.created_at)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
