import { useMemo, useState } from "react";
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
import type { Profile, Servicio } from "@/lib/database.types";
import { formatTimestamp } from "@/lib/format";
import { derivarLineas } from "@/lib/hooks/useCatalogos";
import type { ConteoCitas, UsuarioAuth } from "@/lib/hooks/useDirectorio";
import { cn } from "@/lib/utils";
import { AccionesAcceso } from "./Acceso";
import { ESTADO_FILTRO, ROL_LABEL, estadoIps, normalizar } from "./estado";
import { AccesoPill, AvisoAccesos, Buscador, EstadoIpsPill, SinResultados } from "./piezas";

const MAX_FOTOS = 5;

interface Comun {
  seleccionada: string | null;
  onAbrir: (id: string) => void;
}

/** Fila que se abre con clic o con Enter/Espacio sobre el nombre. */
function FilaCuenta({
  activa,
  onAbrir,
  children,
}: {
  activa: boolean;
  onAbrir: () => void;
  children: React.ReactNode;
}) {
  return (
    <TableRow
      onClick={onAbrir}
      data-state={activa ? "selected" : undefined}
      className={cn("cursor-pointer", activa && "bg-primary-soft/60 hover:bg-primary-soft/60")}
    >
      {children}
    </TableRow>
  );
}

function NombreCelda({
  nombre,
  sub,
  onAbrir,
}: {
  nombre: string;
  sub?: string;
  onAbrir: () => void;
}) {
  return (
    <TableCell className="pl-5">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onAbrir();
        }}
        className="text-left font-semibold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
      >
        {nombre}
      </button>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </TableCell>
  );
}

function Filtro({
  value,
  onChange,
  opciones,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  opciones: { value: string; label: string }[];
  label: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="w-full bg-card sm:w-48">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {opciones.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// ─── IPS ──────────────────────────────────────────────────────────────────────

export function IpsLista({
  ips,
  catalogo,
  precios,
  fotos,
  seleccionada,
  onAbrir,
}: Comun & {
  ips: Profile[];
  catalogo: Servicio[];
  precios: Map<string, Map<string, number>>;
  fotos: Map<string, number>;
}) {
  const [q, setQ] = useState("");
  const [ciudad, setCiudad] = useState("todas");
  const [linea, setLinea] = useState("todas");
  const [estado, setEstado] = useState("todos");

  const filas = useMemo(
    () =>
      ips.map((p) => ({
        p,
        lineas: derivarLineas(p.servicios ?? [], catalogo),
        fotos: fotos.get(p.id) ?? 0,
        estado: estadoIps(p, precios.get(p.id), fotos.get(p.id) ?? 0, catalogo),
      })),
    [ips, catalogo, precios, fotos],
  );

  const ciudades = [...new Set(ips.map((p) => p.ciudad).filter(Boolean) as string[])].sort();
  const lineas = [...new Set(filas.flatMap((f) => f.lineas))].sort();

  // Las IPS por aprobar van primero: son las que esperan al admin.
  const visibles = filas
    .filter(
      (f) =>
        (!q ||
          normalizar(f.p.nombre).includes(normalizar(q)) ||
          normalizar(f.p.nit).includes(normalizar(q)) ||
          normalizar(f.p.codigo_reps).includes(normalizar(q))) &&
        (ciudad === "todas" || f.p.ciudad === ciudad) &&
        (linea === "todas" || f.lineas.includes(linea)) &&
        (estado === "todos" || f.estado.tipo === estado),
    )
    .sort(
      (a, b) => Number(b.estado.tipo === "por_aprobar") - Number(a.estado.tipo === "por_aprobar"),
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Buscador
          value={q}
          onChange={setQ}
          placeholder="Buscar por nombre, NIT o REPS"
          label="Buscar IPS"
        />
        <Filtro
          label="Ciudad"
          value={ciudad}
          onChange={setCiudad}
          opciones={[
            { value: "todas", label: "Todas las ciudades" },
            ...ciudades.map((c) => ({ value: c, label: c })),
          ]}
        />
        <Filtro
          label="Línea"
          value={linea}
          onChange={setLinea}
          opciones={[
            { value: "todas", label: "Todas las líneas" },
            ...lineas.map((l) => ({ value: l, label: l })),
          ]}
        />
        <Filtro label="Estado" value={estado} onChange={setEstado} opciones={[...ESTADO_FILTRO]} />
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="bg-surface hover:bg-surface">
              <TableHead className="pl-5">IPS</TableHead>
              <TableHead className="w-24 text-right">Servicios</TableHead>
              <TableHead className="w-20 text-right">Fotos</TableHead>
              <TableHead className="pr-5">Estado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibles.length === 0 ? (
              <SinResultados cols={4}>
                {ips.length === 0 ? "Aún no hay IPS." : "Ninguna IPS coincide con los filtros."}
              </SinResultados>
            ) : (
              visibles.map((f) => (
                <FilaCuenta
                  key={f.p.id}
                  activa={seleccionada === f.p.id}
                  onAbrir={() => onAbrir(f.p.id)}
                >
                  <NombreCelda
                    nombre={f.p.nombre}
                    sub={`${f.p.nit ? `NIT ${f.p.nit}` : "Sin NIT"} · ${f.p.ciudad ?? "Sin ciudad"} · ${f.lineas.join(", ") || "—"}`}
                    onAbrir={() => onAbrir(f.p.id)}
                  />
                  <TableCell className="text-right tabular-nums">
                    {f.p.servicios?.length ?? 0}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {f.fotos}/{MAX_FOTOS}
                  </TableCell>
                  <TableCell className="pr-5">
                    <EstadoIpsPill estado={f.estado} />
                  </TableCell>
                </FilaCuenta>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">
        "Por aprobar" es una IPS que se registró sola: ábrela, verifica su NIT y su código REPS, y
        apruébala. "Incompleta" es un aviso para el administrador. Una IPS sin servicios con precio
        no puede crear horarios; una IPS sin fotos sigue apareciendo en Solicitar cita. Una IPS
        inactiva no aparece ni recibe citas nuevas.
      </p>
    </div>
  );
}

// ─── Empresas ─────────────────────────────────────────────────────────────────

export function EmpresasLista({
  empresas,
  citas,
  usuarios,
  seleccionada,
  onAbrir,
}: Comun & {
  empresas: Profile[];
  citas: Map<string, ConteoCitas>;
  usuarios: Map<string, UsuarioAuth> | undefined;
}) {
  const [q, setQ] = useState("");
  const visibles = empresas.filter(
    (e) =>
      !q ||
      normalizar(e.nombre).includes(normalizar(q)) ||
      normalizar(e.nit).includes(normalizar(q)),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Buscador
          value={q}
          onChange={setQ}
          placeholder="Buscar por razón social o NIT"
          label="Buscar empresa"
        />
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="bg-surface hover:bg-surface">
              <TableHead className="pl-5">Empresa</TableHead>
              <TableHead className="w-24 text-right">Citas</TableHead>
              <TableHead className="w-28 text-right">Próximas</TableHead>
              <TableHead className="w-32 text-right">Días de crédito</TableHead>
              <TableHead className="pr-5">Acceso</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibles.length === 0 ? (
              <SinResultados cols={5}>
                {empresas.length === 0
                  ? "Aún no hay empresas."
                  : "Ninguna empresa coincide con la búsqueda."}
              </SinResultados>
            ) : (
              visibles.map((e) => (
                <FilaCuenta key={e.id} activa={seleccionada === e.id} onAbrir={() => onAbrir(e.id)}>
                  <NombreCelda
                    nombre={e.nombre}
                    sub={e.nit ? `NIT ${e.nit}` : "Sin NIT"}
                    onAbrir={() => onAbrir(e.id)}
                  />
                  <TableCell className="text-right tabular-nums">
                    {citas.get(e.id)?.total ?? 0}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {citas.get(e.id)?.proximas ?? 0}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{e.dias_credito}</TableCell>
                  <TableCell className="pr-5">
                    <AccesoPill usuario={usuarios?.get(e.id)} />
                  </TableCell>
                </FilaCuenta>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

// ─── Particulares ─────────────────────────────────────────────────────────────

export function ParticularesLista({
  particulares,
  citas,
  usuarios,
  seleccionada,
  onAbrir,
}: Comun & {
  particulares: Profile[];
  citas: Map<string, ConteoCitas>;
  usuarios: Map<string, UsuarioAuth> | undefined;
}) {
  const [q, setQ] = useState("");
  const visibles = particulares.filter(
    (p) =>
      !q || normalizar(p.nombre).includes(normalizar(q)) || (p.cedula ?? "").includes(q.trim()),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Buscador
          value={q}
          onChange={setQ}
          placeholder="Buscar por nombre o cédula"
          label="Buscar particular"
        />
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="bg-surface hover:bg-surface">
              <TableHead className="pl-5">Particular</TableHead>
              <TableHead>Teléfono</TableHead>
              <TableHead className="w-24 text-right">Citas</TableHead>
              <TableHead className="w-28 text-right">Próximas</TableHead>
              <TableHead className="pr-5">Acceso</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibles.length === 0 ? (
              <SinResultados cols={5}>
                {particulares.length === 0
                  ? "Aún no hay particulares."
                  : "Ningún particular coincide con la búsqueda."}
              </SinResultados>
            ) : (
              visibles.map((p) => (
                <FilaCuenta key={p.id} activa={seleccionada === p.id} onAbrir={() => onAbrir(p.id)}>
                  <NombreCelda
                    nombre={p.nombre}
                    sub={p.cedula ? `CC ${p.cedula}` : "Sin cédula"}
                    onAbrir={() => onAbrir(p.id)}
                  />
                  <TableCell>{p.telefono || "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {citas.get(p.id)?.total ?? 0}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {citas.get(p.id)?.proximas ?? 0}
                  </TableCell>
                  <TableCell className="pr-5">
                    <AccesoPill usuario={usuarios?.get(p.id)} />
                  </TableCell>
                </FilaCuenta>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

// ─── Usuarios (todos los accesos) ─────────────────────────────────────────────

export function UsuariosLista({
  cuentas,
  usuarios,
  cargando,
  error,
  seleccionada,
  onAbrir,
}: Comun & {
  cuentas: Profile[];
  usuarios: Map<string, UsuarioAuth> | undefined;
  cargando: boolean;
  error: Error | null;
}) {
  const [q, setQ] = useState("");
  const [rol, setRol] = useState("todos");

  const visibles = cuentas.filter((c) => {
    const u = usuarios?.get(c.id);
    return (
      (rol === "todos" || c.role === rol) &&
      (!q ||
        normalizar(c.nombre).includes(normalizar(q)) ||
        normalizar(u?.email).includes(normalizar(q)))
    );
  });

  return (
    <div className="space-y-4">
      {error && <AvisoAccesos mensaje={error.message} />}
      <div className="flex flex-wrap gap-3">
        <Buscador
          value={q}
          onChange={setQ}
          placeholder="Buscar por nombre o correo"
          label="Buscar usuario"
        />
        <Filtro
          label="Tipo de cuenta"
          value={rol}
          onChange={setRol}
          opciones={[
            { value: "todos", label: "Todos los tipos" },
            ...(["ips", "empresa", "particular", "admin"] as const).map((r) => ({
              value: r,
              label: ROL_LABEL[r],
            })),
          ]}
        />
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="bg-surface hover:bg-surface">
              <TableHead className="pl-5">Usuario</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Último ingreso</TableHead>
              <TableHead>Acceso</TableHead>
              <TableHead className="pr-5 text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibles.length === 0 ? (
              <SinResultados cols={5}>Ningún usuario coincide con los filtros.</SinResultados>
            ) : (
              visibles.map((c) => {
                const u = usuarios?.get(c.id);
                const abrir = c.role === "admin" ? undefined : () => onAbrir(c.id);
                return (
                  <TableRow key={c.id} data-state={seleccionada === c.id ? "selected" : undefined}>
                    <TableCell className="pl-5">
                      {abrir ? (
                        <button
                          type="button"
                          onClick={abrir}
                          className="rounded-sm text-left font-semibold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {c.nombre}
                        </button>
                      ) : (
                        <span className="font-semibold text-foreground">{c.nombre}</span>
                      )}
                      <div className="text-xs text-muted-foreground">
                        {cargando ? "Cargando correo…" : (u?.email ?? "—")}
                      </div>
                    </TableCell>
                    <TableCell>{ROL_LABEL[c.role]}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm">
                      {u ? (u.ultimo_ingreso ? formatTimestamp(u.ultimo_ingreso) : "Nunca") : "—"}
                    </TableCell>
                    <TableCell>
                      <AccesoPill usuario={u} />
                    </TableCell>
                    <TableCell className="pr-5">
                      <div className="flex justify-end">
                        {u && <AccionesAcceso cuenta={c} usuario={u} compacto />}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
