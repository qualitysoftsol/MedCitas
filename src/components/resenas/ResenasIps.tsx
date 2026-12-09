import { MessageSquareText } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { ResenaPublica } from "@/lib/database.types";
import {
  fechaResena,
  formatPromedio,
  useCalificaciones,
  useResenasIps,
} from "@/lib/hooks/useResenas";
import { Estrellas } from "./Estrellas";

const AUTOR: Record<ResenaPublica["autor_rol"], string> = {
  particular: "Particular",
  empresa: "Empresa",
};

/** Reseñas públicas: estrellas, quién (particular o empresa, sin nombre), fecha y comentario. */
export function ResenasLista({ resenas }: { resenas: ResenaPublica[] }) {
  return (
    <ul className="divide-y">
      {resenas.map((r) => (
        <li key={r.id} className="py-3 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Estrellas valor={r.estrellas} size="size-3.5" />
            <span className="text-xs text-muted-foreground">
              {AUTOR[r.autor_rol]} · {fechaResena(r.created_at)}
            </span>
          </div>
          {r.comentario && (
            <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed">
              {r.comentario}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Promedio grande con estrellas y número de reseñas. */
function Resumen({ promedio, total }: { promedio: number; total: number }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-3xl font-bold tabular-nums">{formatPromedio(promedio)}</span>
      <div>
        <Estrellas valor={promedio} />
        <p className="text-xs text-muted-foreground">
          {total} {total === 1 ? "reseña" : "reseñas"}
        </p>
      </div>
    </div>
  );
}

/**
 * Opiniones de una IPS: promedio y sus reseñas más recientes. Con `vacio` se
 * muestra ese texto cuando no tiene reseñas; sin él, no se muestra nada.
 */
export function OpinionesIps({
  ipsId,
  limite = 5,
  vacio,
}: {
  ipsId: string | undefined;
  limite?: number;
  vacio?: string;
}) {
  const { data: calificaciones, isLoading: cargandoResumen } = useCalificaciones();
  const { data: resenas = [], isLoading } = useResenasIps(ipsId, limite);
  const calificacion = ipsId ? calificaciones?.get(ipsId) : undefined;

  if (isLoading || cargandoResumen) return <Skeleton className="h-20 w-full" />;
  if (!calificacion || resenas.length === 0)
    return vacio ? <p className="text-sm text-muted-foreground">{vacio}</p> : null;

  return (
    <div className="space-y-3">
      <Resumen promedio={calificacion.promedio} total={calificacion.total} />
      <ResenasLista resenas={resenas} />
      {calificacion.total > resenas.length && (
        <p className="text-xs text-muted-foreground">
          Se muestran las {resenas.length} más recientes.
        </p>
      )}
    </div>
  );
}

/** Tarjeta del Inicio de la IPS: su calificación y lo último que le escribieron. */
export function ResenasIpsCard({ ipsId }: { ipsId: string | undefined }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <MessageSquareText className="size-5 text-accent-foreground" aria-hidden /> Tu
          calificación
        </CardTitle>
      </CardHeader>
      <CardContent>
        <OpinionesIps
          ipsId={ipsId}
          limite={3}
          vacio="Aún no tienes reseñas. Aparecerán aquí cuando un particular o una empresa califique una cita que atendiste."
        />
      </CardContent>
    </Card>
  );
}
