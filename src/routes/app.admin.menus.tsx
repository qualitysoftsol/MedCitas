import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  GripVertical,
  Loader2,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useGuardarMenu, useMenu, useRestaurarMenu } from "@/lib/hooks/useMenus";
import {
  MENU_CUENTA,
  ROLES_CONFIGURABLES,
  type OpcionMenu,
  type RolConfigurable,
} from "@/lib/menus";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/admin/menus")({
  component: AdminMenus,
});

const ROL: Record<RolConfigurable, { label: string; quien: string }> = {
  ips: { label: "IPS", quien: "una IPS" },
  empresa: { label: "Empresa", quien: "una empresa" },
  particular: { label: "Particular", quien: "un particular" },
};

const MAX_TITULO = 40;
const MAX_DESCRIPCION = 120;

function AdminMenus() {
  const [rol, setRol] = useState<RolConfigurable>("empresa");
  const [pendiente, setPendiente] = useState(false);
  const [cambiarA, setCambiarA] = useState<RolConfigurable | null>(null);

  const elegirRol = (r: RolConfigurable) => {
    if (r === rol) return;
    if (pendiente) setCambiarA(r);
    else setRol(r);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ShieldCheck}
        title="Menús por rol"
        description="Ordena, renombra y oculta las opciones del menú lateral de cada tipo de cuenta."
        actions={
          <Tabs value={rol} onValueChange={(v) => elegirRol(v as RolConfigurable)}>
            <TabsList aria-label="Tipo de cuenta">
              {ROLES_CONFIGURABLES.map((r) => (
                <TabsTrigger key={r} value={r}>
                  {ROL[r].label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        }
      />

      <MenuDeRol key={rol} rol={rol} onPendiente={setPendiente} />

      <AlertDialog open={cambiarA !== null} onOpenChange={(o) => !o && setCambiarA(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cambiar de menú sin guardar?</AlertDialogTitle>
            <AlertDialogDescription>
              Tienes cambios sin guardar en el menú de {ROL[rol].label}. Si cambias, se pierden.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Seguir editando</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (cambiarA) setRol(cambiarA);
                setPendiente(false);
                setCambiarA(null);
              }}
            >
              Cambiar sin guardar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Espera a que cargue lo guardado y monta el editor con eso como punto de partida. */
function MenuDeRol({
  rol,
  onPendiente,
}: {
  rol: RolConfigurable;
  onPendiente: (v: boolean) => void;
}) {
  const { opciones, cargando } = useMenu(rol);
  if (cargando)
    return (
      <div className="grid gap-6 lg:grid-cols-12">
        <Skeleton className="h-96 lg:col-span-8" />
        <Skeleton className="h-72 lg:col-span-4" />
      </div>
    );
  // Al guardar o restaurar cambia lo guardado y el editor arranca de nuevo con eso.
  const version = JSON.stringify(opciones.map((o) => [o.to, o.title, o.descripcion, o.visible]));
  return <EditorMenu key={version} rol={rol} inicial={opciones} onPendiente={onPendiente} />;
}

function EditorMenu({
  rol,
  inicial,
  onPendiente,
}: {
  rol: RolConfigurable;
  inicial: OpcionMenu[];
  onPendiente: (v: boolean) => void;
}) {
  const guardar = useGuardarMenu();
  const restaurar = useRestaurarMenu();
  const [base, setBase] = useState(inicial);
  const [opciones, setOpciones] = useState(inicial);
  const [arrastrando, setArrastrando] = useState<number | null>(null);
  const [sobre, setSobre] = useState<number | null>(null);
  const [confirmarRestaurar, setConfirmarRestaurar] = useState(false);
  const [enviado, setEnviado] = useState(false);

  const firma = (l: OpcionMenu[]) =>
    JSON.stringify(l.map((o) => [o.to, o.title, o.descripcion, o.visible]));
  const hayCambios = firma(opciones) !== firma(base);

  const actualizar = (next: OpcionMenu[]) => {
    setOpciones(next);
    onPendiente(firma(next) !== firma(base));
  };
  const cambiar = (i: number, patch: Partial<OpcionMenu>) =>
    actualizar(opciones.map((o, j) => (j === i ? { ...o, ...patch } : o)));
  const mover = (de: number, a: number) => {
    if (a < 0 || a >= opciones.length || de === a) return;
    const next = [...opciones];
    const [o] = next.splice(de, 1);
    next.splice(a, 0, o);
    actualizar(next);
  };

  const errorTitulo = (o: OpcionMenu) =>
    !o.title.trim()
      ? "Escribe un nombre."
      : o.title.trim().length > MAX_TITULO
        ? `Máximo ${MAX_TITULO} caracteres.`
        : null;
  const sinVisibles = !opciones.some((o) => o.visible);
  const invalido = opciones.some((o) => errorTitulo(o)) || sinVisibles;

  const onGuardar = () => {
    setEnviado(true);
    if (invalido) {
      toast.error(sinVisibles ? "Deja al menos una opción visible" : "Revisa los nombres marcados");
      return;
    }
    guardar.mutate(
      { rol, opciones },
      {
        onSuccess: () => {
          setBase(opciones);
          onPendiente(false);
          setEnviado(false);
          toast.success(`Menú de ${ROL[rol].label} guardado`, {
            description: "Los usuarios lo verán la próxima vez que abran o recarguen la app.",
          });
        },
        onError: () => toast.error("No se pudo guardar el menú"),
      },
    );
  };

  const onRestaurar = () => {
    setConfirmarRestaurar(false);
    restaurar.mutate(rol, {
      onSuccess: () => {
        // MenuDeRol vuelve a montar el editor con el menú por defecto.
        onPendiente(false);
        toast.success(`Menú de ${ROL[rol].label} restaurado`);
      },
      onError: () => toast.error("No se pudo restaurar el menú"),
    });
  };

  const visibles = opciones.filter((o) => o.visible);
  const ocupado = guardar.isPending || restaurar.isPending;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="lg:col-span-8">
        <CardContent className="space-y-3 p-4 md:p-6">
          <div className="hidden grid-cols-[4.5rem_minmax(0,2fr)_minmax(0,3fr)_4rem] gap-3 px-3 text-xs font-semibold text-muted-foreground md:grid">
            <span />
            <span>Nombre en el menú</span>
            <span>Descripción</span>
            <span className="text-center">Visible</span>
          </div>

          <ol className="space-y-2">
            {opciones.map((o, i) => {
              const error = enviado ? errorTitulo(o) : null;
              return (
                <li
                  key={o.to}
                  onDragOver={(e) => {
                    if (arrastrando === null) return;
                    e.preventDefault();
                    setSobre(i);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (arrastrando !== null) mover(arrastrando, i);
                    setArrastrando(null);
                    setSobre(null);
                  }}
                  className={cn(
                    "grid grid-cols-[4.5rem_minmax(0,1fr)_3.5rem] items-start gap-3 rounded-xl border bg-card p-3 transition-colors md:grid-cols-[4.5rem_minmax(0,2fr)_minmax(0,3fr)_4rem] md:items-center",
                    !o.visible && "bg-muted/50",
                    arrastrando === i && "opacity-50",
                    sobre === i && arrastrando !== i && "border-primary ring-1 ring-primary",
                  )}
                >
                  <div className="flex items-center gap-0.5">
                    <span
                      draggable
                      onDragStart={(e) => {
                        setArrastrando(i);
                        e.dataTransfer.effectAllowed = "move";
                        const fila = e.currentTarget.closest("li");
                        if (fila) e.dataTransfer.setDragImage(fila, 16, 16);
                      }}
                      onDragEnd={() => {
                        setArrastrando(null);
                        setSobre(null);
                      }}
                      className="flex h-9 cursor-grab items-center text-muted-foreground active:cursor-grabbing"
                      title="Arrastra para ordenar"
                      aria-hidden
                    >
                      <GripVertical className="size-4" />
                    </span>
                    <div className="flex flex-col">
                      <button
                        type="button"
                        onClick={() => mover(i, i - 1)}
                        disabled={i === 0}
                        aria-label={`Subir ${o.title}`}
                        className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <ChevronUp className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => mover(i, i + 1)}
                        disabled={i === opciones.length - 1}
                        aria-label={`Bajar ${o.title}`}
                        className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <ChevronDown className="size-4" />
                      </button>
                    </div>
                  </div>

                  <div className="min-w-0 space-y-1">
                    <Input
                      aria-label={`Nombre en el menú (${o.to})`}
                      value={o.title}
                      maxLength={MAX_TITULO}
                      onChange={(e) => cambiar(i, { title: e.target.value })}
                      aria-invalid={error ? true : undefined}
                    />
                    {error && <p className="text-xs text-danger-foreground">{error}</p>}
                  </div>

                  <div className="col-span-3 col-start-2 row-start-2 min-w-0 md:col-span-1 md:col-start-auto md:row-start-auto">
                    <Input
                      aria-label={`Descripción de ${o.title || o.to}`}
                      value={o.descripcion}
                      maxLength={MAX_DESCRIPCION}
                      placeholder="Descripción (opcional)"
                      onChange={(e) => cambiar(i, { descripcion: e.target.value })}
                    />
                  </div>

                  <div className="flex h-9 items-center justify-center md:col-start-4 md:row-start-1">
                    <Switch
                      checked={o.visible}
                      onCheckedChange={(v) => cambiar(i, { visible: v })}
                      aria-label={`Mostrar ${o.title || o.to} en el menú`}
                    />
                  </div>
                </li>
              );
            })}

            {MENU_CUENTA.map((o) => (
              <li
                key={o.to}
                className="grid grid-cols-[4.5rem_minmax(0,1fr)_3.5rem] items-center gap-3 rounded-xl border border-dashed p-3 text-sm md:grid-cols-[4.5rem_minmax(0,2fr)_minmax(0,3fr)_4rem]"
              >
                <span className="pl-1 text-muted-foreground" aria-hidden>
                  —
                </span>
                <span className="px-3 font-medium">{o.title}</span>
                <span className="hidden px-3 text-muted-foreground md:block">
                  Siempre visible y al final
                </span>
                <span className="text-center text-xs text-muted-foreground">Fijo</span>
              </li>
            ))}
          </ol>

          {enviado && sinVisibles && (
            <p className="text-sm text-danger-foreground">Deja al menos una opción visible.</p>
          )}

          <div className="flex flex-wrap items-center gap-3 border-t pt-4">
            <Button variant="ghost" onClick={() => setConfirmarRestaurar(true)} disabled={ocupado}>
              <RotateCcw /> Restaurar menú por defecto
            </Button>
            <div className="ml-auto flex flex-wrap items-center gap-3">
              {hayCambios && (
                <span role="status" className="text-sm font-medium text-warning-foreground">
                  Cambios sin guardar
                </span>
              )}
              {hayCambios && (
                <Button
                  variant="outline"
                  onClick={() => {
                    actualizar(base);
                    setEnviado(false);
                  }}
                  disabled={ocupado}
                >
                  Descartar
                </Button>
              )}
              <Button onClick={onGuardar} disabled={!hayCambios || ocupado}>
                {guardar.isPending && <Loader2 className="animate-spin" />}
                Guardar menú de {ROL[rol].label}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <aside className="space-y-3 lg:col-span-4" aria-label="Vista previa del menú">
        <p className="text-sm font-semibold text-muted-foreground">
          Vista previa · así lo ve {ROL[rol].quien}
        </p>
        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Principal
          </p>
          <ul className="mt-2 space-y-1">
            {visibles.length === 0 ? (
              <li className="px-3 py-2 text-sm text-muted-foreground">Sin opciones visibles</li>
            ) : (
              visibles.map((o, i) => (
                <li
                  key={o.to}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm",
                    i === 0
                      ? "bg-primary-soft font-semibold text-accent-foreground"
                      : "text-foreground/85",
                  )}
                >
                  <o.icon className="size-4 shrink-0" aria-hidden />
                  <span className="truncate">{o.title.trim() || "(sin nombre)"}</span>
                </li>
              ))
            )}
          </ul>
          <p className="mt-4 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Cuenta
          </p>
          <ul className="mt-2">
            {MENU_CUENTA.map((o) => (
              <li
                key={o.to}
                className="flex items-center gap-2.5 px-3 py-2 text-sm text-foreground/85"
              >
                <o.icon className="size-4 shrink-0" aria-hidden />
                {o.title}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-muted-foreground">
          La primera opción visible es la página a la que llega al iniciar sesión. Ocultar una
          opción no quita el permiso: la página sigue protegida por rol en el servidor.
          {rol === "particular" &&
            " Los accesos rápidos de Inicio usan los mismos nombres, descripciones y orden."}
        </p>
      </aside>

      <AlertDialog open={confirmarRestaurar} onOpenChange={setConfirmarRestaurar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Restaurar el menú de {ROL[rol].label}?</AlertDialogTitle>
            <AlertDialogDescription>
              Vuelven los nombres, descripciones y orden originales, y todas las opciones quedan
              visibles. Se aplica de inmediato.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={onRestaurar}>Restaurar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
