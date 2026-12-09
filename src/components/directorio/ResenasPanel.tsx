import { Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { StatusPill } from "@/components/app/StatusBadge";
import { Estrellas } from "@/components/resenas/Estrellas";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  fechaResena,
  formatPromedio,
  useModerarResena,
  useResenasAdmin,
} from "@/lib/hooks/useResenas";
import { cn } from "@/lib/utils";
import { ROL_LABEL } from "./estado";

/**
 * Reseñas de una IPS para el administrador: ve quién dejó cada una y puede
 * ocultarla (deja de mostrarse y de contar en el promedio) o volver a mostrarla.
 */
export function ResenasPanel({ ipsId }: { ipsId: string }) {
  const { data: resenas = [], isLoading, isError } = useResenasAdmin(ipsId);
  const moderar = useModerarResena();

  if (isLoading)
    return (
      <div className="space-y-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-20 w-full" />
        ))}
      </div>
    );
  if (isError)
    return (
      <p role="alert" className="text-sm text-danger-foreground">
        No se pudieron cargar las reseñas.
      </p>
    );
  if (resenas.length === 0)
    return <p className="py-6 text-sm text-muted-foreground">Esta IPS todavía no tiene reseñas.</p>;

  const visibles = resenas.filter((r) => !r.oculta);
  const promedio = visibles.reduce((s, r) => s + r.estrellas, 0) / (visibles.length || 1);

  const cambiar = (id: string, oculta: boolean) =>
    moderar.mutate(
      { id, oculta },
      {
        onSuccess: () => toast.success(oculta ? "Reseña oculta" : "La reseña se muestra de nuevo"),
        onError: () => toast.error("No se pudo cambiar la reseña"),
      },
    );

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {visibles.length > 0 ? (
          <>
            Promedio{" "}
            <strong className="text-foreground tabular-nums">{formatPromedio(promedio)}</strong> con{" "}
            {visibles.length} {visibles.length === 1 ? "reseña visible" : "reseñas visibles"}
          </>
        ) : (
          "Sin reseñas visibles"
        )}
        {resenas.length > visibles.length && ` · ${resenas.length - visibles.length} ocultas`}. Una
        reseña oculta no se muestra ni cuenta en el promedio.
      </p>

      <ul className="space-y-3">
        {resenas.map((r) => {
          const cambiando = moderar.isPending && moderar.variables?.id === r.id;
          return (
            <li key={r.id} className={cn("rounded-xl border p-4", r.oculta && "bg-muted/60")}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Estrellas valor={r.estrellas} />
                <span className="text-sm font-semibold">
                  {r.autor?.nombre ?? "Cuenta eliminada"}
                </span>
                <span className="text-xs text-muted-foreground">
                  {ROL_LABEL[r.autor_rol]} · {fechaResena(r.created_at)}
                </span>
                {r.oculta && (
                  <StatusPill def={{ label: "Oculta", tone: "neutral", icon: EyeOff }} />
                )}
              </div>
              <p
                className={cn(
                  "mt-2 whitespace-pre-line break-words text-sm leading-relaxed",
                  !r.comentario && "text-muted-foreground",
                )}
              >
                {r.comentario ?? "Sin comentario."}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                disabled={moderar.isPending}
                onClick={() => cambiar(r.id, !r.oculta)}
              >
                {cambiando ? <Loader2 className="animate-spin" /> : r.oculta ? <Eye /> : <EyeOff />}
                {r.oculta ? "Volver a mostrar" : "Ocultar"}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
