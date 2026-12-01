import { useMemo } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import type { Comision, Servicio } from "@/lib/database.types";
import { formatMiles, formatPesos } from "@/lib/format";
import { cn } from "@/lib/utils";
import { comisionAplicable, conComision, soloDigitos } from "./estado";

interface Props {
  ipsId: string;
  catalogo: Servicio[];
  comisiones: Comision[];
  /** Nombres de los servicios que ofrece (profiles.servicios). */
  seleccion: string[];
  onSeleccion: (v: string[]) => void;
  /** Precio por id de servicio, solo dígitos ("" = sin precio). */
  precios: Record<string, string>;
  onPrecios: (v: Record<string, string>) => void;
}

/**
 * Servicios que ofrece la IPS y su precio, agrupados por línea. Muestra el
 * total que verían una empresa y un particular con la comisión vigente; la
 * comisión se cambia en "Comisiones".
 */
export function ServiciosPrecios({
  ipsId,
  catalogo,
  comisiones,
  seleccion,
  onSeleccion,
  precios,
  onPrecios,
}: Props) {
  // Un servicio puede estar en varias líneas: se agrupa por la primera para no repetirlo.
  const grupos = useMemo(() => {
    const map = new Map<string, Servicio[]>();
    for (const s of catalogo) {
      const linea =
        [...s.lineas].sort((a, b) => a.nombre.localeCompare(b.nombre))[0]?.nombre ?? "Sin línea";
      if (!map.has(linea)) map.set(linea, []);
      map.get(linea)!.push(s);
    }
    return [...map.entries()].sort(([a], [b]) =>
      a === "Sin línea" ? 1 : b === "Sin línea" ? -1 : a.localeCompare(b),
    );
  }, [catalogo]);

  const general = comisiones.find((c) => !c.ips_id && !c.servicio_id && !c.rol);

  const toggle = (nombre: string) =>
    onSeleccion(
      seleccion.includes(nombre) ? seleccion.filter((n) => n !== nombre) : [...seleccion, nombre],
    );

  return (
    <div className="space-y-3">
      <p className="text-[13px] text-muted-foreground">
        El total al cliente suma la comisión vigente
        {general ? ` (general ${Number(general.porcentaje)} %)` : ""}, que se define en Comisiones.
        Un servicio sin precio no puede tener horarios.
      </p>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-surface text-left text-xs font-semibold text-muted-foreground">
            <tr>
              <th className="w-14 px-3 py-2.5">Ofrece</th>
              <th className="px-3 py-2.5">Servicio</th>
              <th className="w-36 px-3 py-2.5">Precio IPS</th>
              <th className="w-28 px-3 py-2.5 text-right">Empresa</th>
              <th className="w-28 px-3 py-2.5 text-right">Particular</th>
            </tr>
          </thead>
          {grupos.map(([linea, servicios]) => (
            <tbody key={linea} className="divide-y border-t">
              <tr>
                <th
                  colSpan={5}
                  scope="colgroup"
                  className="bg-card px-3 pb-1 pt-3 text-left text-xs font-semibold uppercase tracking-wide text-accent-foreground"
                >
                  {linea}
                </th>
              </tr>
              {servicios.map((s) => {
                const ofrece = seleccion.includes(s.nombre);
                const precio = precios[s.id] ? Number(precios[s.id]) : null;
                const falta = ofrece && !precio;
                const total = (rol: "empresa" | "particular") =>
                  precio
                    ? formatPesos(
                        conComision(precio, comisionAplicable(comisiones, ipsId, s.id, rol)),
                      )
                    : "—";
                return (
                  <tr key={s.id} className={cn(falta && "bg-warning-soft/60")}>
                    <td className="px-3 py-2">
                      <Checkbox
                        checked={ofrece}
                        onCheckedChange={() => toggle(s.nombre)}
                        aria-label={`Ofrece ${s.nombre}`}
                      />
                    </td>
                    <td
                      className={cn("px-3 py-2", ofrece ? "font-medium" : "text-muted-foreground")}
                    >
                      {s.nombre}
                      {falta && (
                        <span className="block text-xs font-normal text-warning-foreground">
                          Falta precio: no tendrá horarios
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {ofrece ? (
                        <div className="relative">
                          <span
                            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                            aria-hidden
                          >
                            $
                          </span>
                          <Input
                            aria-label={`Precio de ${s.nombre} en pesos`}
                            inputMode="numeric"
                            autoComplete="off"
                            placeholder="Precio"
                            value={precio ? formatMiles(precio) : ""}
                            onChange={(e) =>
                              onPrecios({
                                ...precios,
                                [s.id]: soloDigitos(e.target.value).replace(/^0+/, "").slice(0, 9),
                              })
                            }
                            aria-invalid={falta || undefined}
                            className={cn(
                              "h-9 bg-card pl-6 text-right tabular-nums",
                              falta && "border-warning",
                            )}
                          />
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {ofrece ? total("empresa") : "—"}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {ofrece ? total("particular") : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}
