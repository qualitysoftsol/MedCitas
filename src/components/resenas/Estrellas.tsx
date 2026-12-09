import { useState } from "react";
import { Star } from "lucide-react";
import { formatPromedio, type Calificaciones } from "@/lib/hooks/useResenas";
import { cn } from "@/lib/utils";

const CINCO = [1, 2, 3, 4, 5];
const NOMBRE = ["", "Muy mala", "Mala", "Regular", "Buena", "Excelente"];

/** Estrellas de solo lectura; `valor` se redondea a la estrella más cercana. */
export function Estrellas({
  valor,
  className,
  size = "size-4",
}: {
  valor: number;
  className?: string;
  size?: string;
}) {
  const llenas = Math.round(valor);
  return (
    <span
      role="img"
      aria-label={`${llenas} de 5 estrellas`}
      className={cn("inline-flex shrink-0 gap-0.5", className)}
    >
      {CINCO.map((n) => (
        <Star
          key={n}
          aria-hidden
          className={cn(
            size,
            n <= llenas ? "fill-warning text-warning" : "text-muted-foreground/40",
          )}
        />
      ))}
    </span>
  );
}

/** Promedio compacto de una IPS: "★ 4,6 (12 reseñas)" o "Sin reseñas todavía". */
export function CalificacionResumen({
  calificacion,
  className,
}: {
  calificacion: ReturnType<Calificaciones["get"]>;
  className?: string;
}) {
  if (!calificacion)
    return (
      <span className={cn("text-[13px] text-muted-foreground", className)}>
        Sin reseñas todavía
      </span>
    );
  const { promedio, total } = calificacion;
  return (
    <span className={cn("inline-flex items-center gap-1 text-[13px]", className)}>
      <Star className="size-3.5 fill-warning text-warning" aria-hidden />
      <strong className="tabular-nums">{formatPromedio(promedio)}</strong>
      <span className="sr-only">de 5 estrellas,</span>
      <span className="text-muted-foreground">
        ({total} {total === 1 ? "reseña" : "reseñas"})
      </span>
    </span>
  );
}

/** Selector de 1 a 5 estrellas (grupo de opciones; funciona con teclado). */
export function EstrellasInput({
  valor,
  onChange,
  disabled,
}: {
  valor: number;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  const [sobre, setSobre] = useState(0);
  const marcadas = sobre || valor;
  return (
    <fieldset disabled={disabled}>
      <legend className="text-sm font-semibold">
        ¿Cómo fue la atención? <span className="text-danger-foreground">*</span>
      </legend>
      <div className="mt-2 flex items-center gap-1" onMouseLeave={() => setSobre(0)}>
        {CINCO.map((n) => (
          <label key={n} className="cursor-pointer" onMouseEnter={() => setSobre(n)}>
            <input
              type="radio"
              name="estrellas"
              value={n}
              checked={valor === n}
              onChange={() => onChange(n)}
              className="peer sr-only"
            />
            <Star
              aria-hidden
              className={cn(
                "size-9 rounded-md transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring",
                n <= marcadas ? "fill-warning text-warning" : "text-muted-foreground/40",
              )}
            />
            <span className="sr-only">
              {n} {n === 1 ? "estrella" : "estrellas"}: {NOMBRE[n]}
            </span>
          </label>
        ))}
        <span className="ml-2 text-sm text-muted-foreground" aria-hidden>
          {NOMBRE[marcadas]}
        </span>
      </div>
    </fieldset>
  );
}
