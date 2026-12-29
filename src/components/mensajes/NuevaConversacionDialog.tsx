import { useState } from "react";
import { Check, ChevronsUpDown, Loader2, SquarePen } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { EnlaceSelector, EnlaceTarjeta } from "./Enlaces";
import {
  TIPO_CUENTA,
  useCuentasParaChat,
  useIniciarConversacion,
  type CuentaChat,
  type Enlace,
  type LadoChat,
  type TipoCuenta,
} from "@/lib/hooks/useMensajes";
import { cn } from "@/lib/utils";

export const AVISO_DATOS =
  "No escribas diagnósticos ni datos clínicos: los mensajes no se pueden editar ni borrar.";

/** Documento con el que el admin reconoce la cuenta en el buscador. */
const documento = (c: CuentaChat) =>
  c.role === "particular" ? c.cedula : c.nit ? `NIT ${c.nit}` : null;

/** Botón y formulario para abrir un tema nuevo. El administrador elige la cuenta. */
export function NuevaConversacionDialog({
  lado,
  cuentaId: cuentaPropia,
  onCreada,
}: {
  lado: LadoChat;
  /** Para IPS, Empresa y Particular: su propio id (no eligen con quién hablar). */
  cuentaId?: string;
  onCreada: (conversacionId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [tipo, setTipo] = useState<TipoCuenta>("ips");
  const [cuentaElegida, setCuentaElegida] = useState<CuentaChat | null>(null);
  const [buscadorAbierto, setBuscadorAbierto] = useState(false);
  const [asunto, setAsunto] = useState("");
  const [cuerpo, setCuerpo] = useState("");
  const [enlace, setEnlace] = useState<Enlace | null>(null);
  const { data: cuentas = [], isLoading: cargandoCuentas } = useCuentasParaChat(
    open && lado === "admin" ? tipo : null,
  );
  const iniciar = useIniciarConversacion();

  const cuentaId = lado === "admin" ? cuentaElegida?.id : cuentaPropia;
  const listo = !!cuentaId && asunto.trim() !== "" && cuerpo.trim() !== "";

  const reiniciar = () => {
    setTipo("ips");
    setCuentaElegida(null);
    setAsunto("");
    setCuerpo("");
    setEnlace(null);
  };

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!listo) return;
    iniciar.mutate(
      { cuentaId: lado === "admin" ? cuentaId : undefined, asunto, cuerpo, enlace },
      {
        onSuccess: (id) => {
          setOpen(false);
          reiniciar();
          onCreada(id);
        },
        onError: (err) => toast.error(err.message),
      },
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reiniciar();
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <SquarePen /> Nueva conversación
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={enviar} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Nueva conversación</DialogTitle>
            <DialogDescription>
              {lado === "admin"
                ? "Escribe a una IPS, una empresa o un particular sobre un tema."
                : "Escribe al administrador de MedCitas sobre un tema."}
            </DialogDescription>
          </DialogHeader>

          {lado === "admin" && (
            <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
              <div className="space-y-1.5">
                <Label htmlFor="nueva-tipo">Tipo de cuenta</Label>
                <Select
                  value={tipo}
                  onValueChange={(v) => {
                    setTipo(v as TipoCuenta);
                    setCuentaElegida(null);
                    setEnlace(null);
                  }}
                >
                  <SelectTrigger id="nueva-tipo">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(TIPO_CUENTA) as TipoCuenta[]).map((t) => (
                      <SelectItem key={t} value={t}>
                        {TIPO_CUENTA[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="nueva-cuenta">{TIPO_CUENTA[tipo]}</Label>
                <Popover open={buscadorAbierto} onOpenChange={setBuscadorAbierto}>
                  <PopoverTrigger asChild>
                    <Button
                      id="nueva-cuenta"
                      type="button"
                      variant="outline"
                      role="combobox"
                      aria-expanded={buscadorAbierto}
                      className="w-full justify-between font-normal"
                    >
                      <span className={cn("truncate", !cuentaElegida && "text-muted-foreground")}>
                        {cuentaElegida?.nombre ?? "Busca por nombre o documento"}
                      </span>
                      <ChevronsUpDown className="opacity-50" aria-hidden />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-[min(24rem,calc(100vw-2rem))] p-0">
                    <Command>
                      <CommandInput placeholder="Nombre, NIT o cédula…" />
                      <CommandList className="max-h-64">
                        {cargandoCuentas ? (
                          <div className="p-4 text-center text-sm text-muted-foreground">
                            Cargando…
                          </div>
                        ) : (
                          <>
                            <CommandEmpty>No hay coincidencias.</CommandEmpty>
                            {cuentas.map((c) => (
                              <CommandItem
                                key={c.id}
                                value={`${c.nombre} ${c.nit ?? ""} ${c.cedula ?? ""} ${c.ciudad ?? ""} ${c.id}`}
                                onSelect={() => {
                                  setCuentaElegida(c);
                                  setEnlace(null);
                                  setBuscadorAbierto(false);
                                }}
                                className="gap-2"
                              >
                                <Check
                                  className={cn(
                                    "size-4 shrink-0",
                                    cuentaElegida?.id === c.id ? "opacity-100" : "opacity-0",
                                  )}
                                  aria-hidden
                                />
                                <span className="flex min-w-0 flex-col">
                                  <span className="truncate font-medium">{c.nombre}</span>
                                  {(documento(c) || c.ciudad) && (
                                    <span className="truncate text-xs text-muted-foreground">
                                      {[documento(c), c.ciudad].filter(Boolean).join(" · ")}
                                    </span>
                                  )}
                                </span>
                              </CommandItem>
                            ))}
                          </>
                        )}
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="nueva-asunto">Asunto</Label>
            <Input
              id="nueva-asunto"
              value={asunto}
              onChange={(e) => setAsunto(e.target.value)}
              maxLength={150}
              placeholder="Ej.: Reprogramar cita del 20 de noviembre"
              autoComplete="off"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="nueva-mensaje">Mensaje</Label>
            <Textarea
              id="nueva-mensaje"
              value={cuerpo}
              onChange={(e) => setCuerpo(e.target.value)}
              maxLength={4000}
              rows={5}
              aria-describedby="nueva-aviso"
            />
            <p id="nueva-aviso" className="text-xs text-muted-foreground">
              {AVISO_DATOS}
            </p>
          </div>

          <div className="space-y-2">
            {enlace ? (
              <EnlaceTarjeta
                cita={enlace.tipo === "cita" ? enlace.cita : null}
                resultado={enlace.tipo === "resultado" ? enlace.resultado : null}
                onQuitar={() => setEnlace(null)}
              />
            ) : (
              <EnlaceSelector cuentaId={cuentaId} onChange={setEnlace} />
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!listo || iniciar.isPending}>
              {iniciar.isPending && <Loader2 className="animate-spin" />} Enviar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
