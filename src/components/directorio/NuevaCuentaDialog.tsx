import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AddressInput } from "@/components/AddressInput";
import { FormField } from "@/components/app/FormField";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DEPARTAMENTOS } from "@/lib/colombia";
import type { Servicio } from "@/lib/database.types";
import { useCrearCuenta, type NuevaCuenta } from "@/lib/hooks/useDirectorio";
import { EMAIL_RE, soloDigitos } from "./estado";

type Rol = NuevaCuenta["role"];

const TITULO: Record<Rol, string> = {
  ips: "Nueva IPS",
  empresa: "Nueva empresa",
  particular: "Nuevo particular",
};

const CREAR: Record<Rol, string> = {
  ips: "Crear IPS",
  empresa: "Crear empresa",
  particular: "Crear particular",
};

const CREADA: Record<Rol, string> = {
  ips: "IPS creada",
  empresa: "Empresa creada",
  particular: "Particular creado",
};

/** Crea una cuenta con la Edge Function create-user (reemplaza "Registrar IPS/Empresa"). */
export function NuevaCuentaDialog({
  rol,
  catalogo,
  onClose,
  onCreada,
}: {
  rol: Rol;
  catalogo: Servicio[];
  onClose: () => void;
  onCreada: (id: string) => void;
}) {
  const crear = useCrearCuenta();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [documento, setDocumento] = useState("");
  const [reps, setReps] = useState("");
  const [depto, setDepto] = useState("");
  const [ciudad, setCiudad] = useState("");
  const [direccion, setDireccion] = useState("");
  const [ubicacion, setUbicacion] = useState<{ lat: number; lng: number } | null>(null);
  const [servicios, setServicios] = useState<string[]>([]);
  const [enviado, setEnviado] = useState(false);

  const ciudades = DEPARTAMENTOS.find((d) => d.nombre === depto)?.ciudades ?? [];

  const errores = useMemo(() => {
    const e: Record<string, string> = {};
    if (!EMAIL_RE.test(email.trim())) e.email = "Escribe un correo válido.";
    if (password.length < 8) e.password = "Mínimo 8 caracteres.";
    if (!nombre.trim()) e.nombre = "Este campo es obligatorio.";
    const tel = soloDigitos(telefono);
    if (telefono.trim() && (tel.length < 7 || tel.length > 10))
      e.telefono = "Escribe un teléfono de 7 a 10 dígitos.";
    if (rol === "particular" && documento && !/^\d{5,12}$/.test(documento))
      e.documento = "Usa solo números, entre 5 y 12 dígitos.";
    if (rol === "ips" && !ciudad) e.ciudad = "Elige la ciudad.";
    return e;
  }, [email, password, nombre, telefono, documento, ciudad, rol]);
  const err = (k: string) => (enviado ? (errores[k] ?? null) : null);

  const enviar = (ev: React.FormEvent) => {
    ev.preventDefault();
    setEnviado(true);
    if (Object.keys(errores).length > 0) return;
    const c = ciudades.find((x) => x.nombre === ciudad);
    const cuenta: NuevaCuenta = {
      email: email.trim(),
      password,
      role: rol,
      nombre: nombre.trim(),
      telefono: telefono.trim() || undefined,
      ...(rol === "empresa" ? { nit: documento.trim() || undefined } : {}),
      ...(rol === "particular" ? { cedula: documento || undefined } : {}),
      ...(rol === "ips"
        ? {
            nit: documento.trim() || undefined,
            codigo_reps: reps.trim() || undefined,
            departamento: depto,
            ciudad,
            direccion: direccion.trim() || undefined,
            lat: ubicacion?.lat ?? c?.lat,
            lng: ubicacion?.lng ?? c?.lng,
            servicios,
          }
        : {}),
    };
    crear.mutate(cuenta, {
      onSuccess: (data) => {
        toast.success(`${CREADA[rol]}: ${cuenta.nombre}`);
        onCreada(data.user.id);
      },
      onError: (e) => toast.error(e.message),
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !crear.isPending && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{TITULO[rol]}</DialogTitle>
          <DialogDescription>
            Crea el usuario con su contraseña inicial. Compártela por un canal seguro; podrá
            cambiarla en Mi perfil.
          </DialogDescription>
        </DialogHeader>

        <form id="nueva-cuenta" onSubmit={enviar} noValidate className="grid gap-4 sm:grid-cols-2">
          <FormField id="nc-email" label="Correo de acceso" required error={err("email")}>
            <Input
              type="text"
              inputMode="email"
              autoComplete="off"
              data-1p-ignore
              data-lpignore="true"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </FormField>
          <FormField id="nc-password" label="Contraseña inicial" required error={err("password")}>
            <Input
              type="password"
              autoComplete="new-password"
              data-1p-ignore
              data-lpignore="true"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </FormField>
          <FormField
            id="nc-nombre"
            label={
              rol === "ips"
                ? "Nombre de la IPS"
                : rol === "empresa"
                  ? "Razón social"
                  : "Nombre completo"
            }
            required
            error={err("nombre")}
            className="sm:col-span-2"
          >
            <Input value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="off" />
          </FormField>
          <FormField id="nc-telefono" label="Teléfono" error={err("telefono")}>
            <Input
              type="tel"
              inputMode="tel"
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              autoComplete="off"
            />
          </FormField>
          <FormField
            id="nc-documento"
            label={rol === "particular" ? "Cédula" : "NIT"}
            error={err("documento")}
          >
            <Input
              inputMode={rol === "particular" ? "numeric" : undefined}
              value={documento}
              onChange={(e) =>
                setDocumento(rol === "particular" ? soloDigitos(e.target.value) : e.target.value)
              }
              autoComplete="off"
            />
          </FormField>

          {rol === "ips" && (
            <>
              <FormField id="nc-reps" label="Código de habilitación REPS" className="sm:col-span-2">
                <Input value={reps} onChange={(e) => setReps(e.target.value)} autoComplete="off" />
              </FormField>
              <FormField id="nc-depto" label="Departamento">
                <Select
                  value={depto}
                  onValueChange={(v) => {
                    setDepto(v);
                    setCiudad("");
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Elige" />
                  </SelectTrigger>
                  <SelectContent>
                    {DEPARTAMENTOS.map((d) => (
                      <SelectItem key={d.nombre} value={d.nombre}>
                        {d.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField id="nc-ciudad" label="Ciudad" required error={err("ciudad")}>
                <Select value={ciudad} onValueChange={setCiudad} disabled={!depto}>
                  <SelectTrigger>
                    <SelectValue placeholder="Elige" />
                  </SelectTrigger>
                  <SelectContent>
                    {ciudades.map((c) => (
                      <SelectItem key={c.nombre} value={c.nombre}>
                        {c.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField
                id="nc-direccion"
                label="Dirección"
                className="sm:col-span-2"
                hint={
                  ubicacion
                    ? "Ubicación encontrada en el mapa."
                    : "Elige una sugerencia para ubicarla en el mapa; si no, se usa el centro de la ciudad."
                }
              >
                <AddressInput
                  value={direccion}
                  city={ciudad || undefined}
                  onChange={(v) => {
                    setDireccion(v);
                    setUbicacion(null);
                  }}
                  onResolved={(loc, formatted) => {
                    setDireccion(formatted);
                    setUbicacion(loc);
                  }}
                  placeholder="Cra 49 #91-25, Barrios Unidos"
                />
              </FormField>
              <fieldset className="sm:col-span-2">
                <legend className="text-[13px] font-semibold text-foreground">Servicios</legend>
                <p className="text-xs text-muted-foreground">
                  Los precios se definen después, en Servicios y precios.
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {catalogo.map((s) => (
                    <label
                      key={s.id}
                      className="flex cursor-pointer select-none items-center gap-2 text-sm"
                    >
                      <Checkbox
                        checked={servicios.includes(s.nombre)}
                        onCheckedChange={() =>
                          setServicios((l) =>
                            l.includes(s.nombre)
                              ? l.filter((n) => n !== s.nombre)
                              : [...l, s.nombre],
                          )
                        }
                      />
                      {s.nombre}
                    </label>
                  ))}
                </div>
              </fieldset>
            </>
          )}
        </form>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={crear.isPending}>
            Cancelar
          </Button>
          <Button type="submit" form="nueva-cuenta" disabled={crear.isPending}>
            {crear.isPending && <Loader2 className="animate-spin" />}
            {CREAR[rol]}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
