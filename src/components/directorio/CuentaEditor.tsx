import { useEffect, useMemo, useState } from "react";
import { FileText, Loader2, PauseCircle, PlayCircle, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { AddressInput } from "@/components/AddressInput";
import { IpsFotosSection } from "@/components/IpsFotosSection";
import { FormField } from "@/components/app/FormField";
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
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { DEPARTAMENTOS } from "@/lib/colombia";
import type { Comision, Profile, Servicio } from "@/lib/database.types";
import { useCitasConteo, useGuardarCuenta } from "@/lib/hooks/useDirectorio";
import { useGuardarPrecios, useMisPrecios } from "@/lib/hooks/usePrecios";
import { supabase } from "@/lib/supabase";
import { useQueryClient } from "@tanstack/react-query";
import { AccesoPanel } from "./Acceso";
import { EMAIL_RE, ROL_LABEL, haceTiempo, soloDigitos } from "./estado";
import { ResenasPanel } from "./ResenasPanel";
import { ServiciosPrecios } from "./ServiciosPrecios";

// ─── Datos editables ──────────────────────────────────────────────────────────

interface Datos {
  nombre: string;
  nit: string;
  reps: string;
  cedula: string;
  telefono: string;
  departamento: string;
  ciudad: string;
  direccion: string;
  descripcion: string;
  rrhhTelefono: string;
  rrhhEmail: string;
  contTelefono: string;
  contEmail: string;
  diasCredito: string;
}

const datosDe = (c: Profile): Datos => ({
  nombre: c.nombre ?? "",
  nit: c.nit ?? "",
  reps: c.codigo_reps ?? "",
  cedula: c.cedula ?? "",
  telefono: c.telefono ?? "",
  departamento: c.departamento ?? "",
  ciudad: c.ciudad ?? "",
  direccion: c.direccion ?? "",
  descripcion: c.descripcion ?? "",
  rrhhTelefono: c.contacto_rrhh_telefono ?? "",
  rrhhEmail: c.contacto_rrhh_email ?? "",
  contTelefono: c.contacto_contabilidad_telefono ?? "",
  contEmail: c.contacto_contabilidad_email ?? "",
  diasCredito: String(c.dias_credito ?? 30),
});

function validar(d: Datos, rol: Profile["role"]): Record<string, string> {
  const e: Record<string, string> = {};
  if (!d.nombre.trim()) e.nombre = "Este campo es obligatorio.";
  const tel = soloDigitos(d.telefono);
  if (d.telefono.trim() && (tel.length < 7 || tel.length > 10))
    e.telefono = "Escribe un teléfono de 7 a 10 dígitos.";
  if (rol === "particular" && d.cedula.trim() && !/^\d{5,12}$/.test(d.cedula.trim()))
    e.cedula = "Usa solo números, entre 5 y 12 dígitos.";
  if (rol === "ips" && !d.ciudad) e.ciudad = "Elige la ciudad.";
  if (rol === "empresa") {
    if (d.rrhhEmail.trim() && !EMAIL_RE.test(d.rrhhEmail.trim())) e.rrhhEmail = "Correo inválido.";
    if (d.contEmail.trim() && !EMAIL_RE.test(d.contEmail.trim())) e.contEmail = "Correo inválido.";
    const dias = Number(d.diasCredito);
    if (!/^\d{1,3}$/.test(d.diasCredito) || dias > 365)
      e.diasCredito = "Escribe un número de 0 a 365.";
  }
  return e;
}

const vacioANull = (v: string) => v.trim() || null;

// ─── Editor ───────────────────────────────────────────────────────────────────

interface Props {
  cuenta: Profile;
  catalogo: Servicio[];
  comisiones: Comision[];
  nombrePorId: (id: string) => string | undefined;
  onClose: () => void;
}

/**
 * Panel lateral para editar una cuenta del Directorio. Datos y Servicios y
 * precios se guardan juntos con "Guardar cambios"; Fotos, Reseñas y Acceso
 * actúan al momento.
 */
export function CuentaEditor({ cuenta, catalogo, comisiones, nombrePorId, onClose }: Props) {
  const rol = cuenta.role;
  const esIps = rol === "ips";
  // IPS que se registró sola y aún no aprueba el admin (migración 031).
  const porAprobar = esIps && !cuenta.activa && !cuenta.aprobada_at;
  const qc = useQueryClient();
  const guardarCuenta = useGuardarCuenta();
  const guardarPrecios = useGuardarPrecios();
  const { data: citas } = useCitasConteo();

  const [tab, setTab] = useState("datos");
  const [base, setBase] = useState(() => datosDe(cuenta));
  const [datos, setDatos] = useState(base);
  const [ubicacion, setUbicacion] = useState<{ lat: number; lng: number } | null>(null);
  const [enviado, setEnviado] = useState(false);

  const [seleccionBase, setSeleccionBase] = useState<string[]>(() => cuenta.servicios ?? []);
  const [seleccion, setSeleccion] = useState(seleccionBase);
  const { data: misPrecios } = useMisPrecios(esIps ? cuenta.id : undefined);
  const [preciosBase, setPreciosBase] = useState<Record<string, string> | null>(null);
  const [precios, setPrecios] = useState<Record<string, string>>({});

  const [confirmarCierre, setConfirmarCierre] = useState(false);
  const [confirmarEstado, setConfirmarEstado] = useState(false);

  // Los precios llegan después de abrir: se toman como punto de partida una sola vez.
  useEffect(() => {
    if (misPrecios && preciosBase === null) {
      const inicial = Object.fromEntries([...misPrecios].map(([id, p]) => [id, String(p)]));
      setPreciosBase(inicial);
      setPrecios(inicial);
    }
  }, [misPrecios, preciosBase]);

  const errores = useMemo(() => validar(datos, rol), [datos, rol]);
  const err = (k: string) => (enviado ? (errores[k] ?? null) : null);
  const set = (k: keyof Datos) => (v: string) => setDatos((d) => ({ ...d, [k]: v }));

  const idsSeleccion = catalogo.filter((s) => seleccion.includes(s.nombre)).map((s) => s.id);
  const cambiosDatos = JSON.stringify(datos) !== JSON.stringify(base) || ubicacion !== null;
  const cambiosServicios =
    esIps &&
    ([...seleccion].sort().join("|") !== [...seleccionBase].sort().join("|") ||
      idsSeleccion.some((id) => (precios[id] ?? "") !== (preciosBase?.[id] ?? "")));
  const hayCambios = cambiosDatos || cambiosServicios;
  const guardando = guardarCuenta.isPending || guardarPrecios.isPending;

  const descartar = () => {
    setDatos(base);
    setUbicacion(null);
    setSeleccion(seleccionBase);
    if (preciosBase) setPrecios(preciosBase);
    setEnviado(false);
  };

  const pedirCierre = () => (hayCambios ? setConfirmarCierre(true) : onClose());

  const guardar = async () => {
    setEnviado(true);
    if (Object.keys(errores).length > 0) {
      setTab("datos");
      toast.error("Revisa los campos marcados en Datos");
      return;
    }
    const patch: Partial<Profile> = {
      nombre: datos.nombre.trim(),
      telefono: vacioANull(datos.telefono),
      direccion: vacioANull(datos.direccion),
    };
    if (rol !== "particular") {
      patch.nit = vacioANull(datos.nit);
      patch.descripcion = vacioANull(datos.descripcion);
    }
    if (rol === "particular") patch.cedula = vacioANull(datos.cedula);
    if (rol === "empresa") {
      patch.contacto_rrhh_telefono = vacioANull(datos.rrhhTelefono);
      patch.contacto_rrhh_email = vacioANull(datos.rrhhEmail);
      patch.contacto_contabilidad_telefono = vacioANull(datos.contTelefono);
      patch.contacto_contabilidad_email = vacioANull(datos.contEmail);
      patch.dias_credito = Number(datos.diasCredito);
    }
    if (esIps) {
      patch.codigo_reps = vacioANull(datos.reps);
      patch.departamento = datos.departamento || null;
      patch.ciudad = datos.ciudad || null;
      patch.servicios = seleccion;
      if (ubicacion) {
        patch.lat = ubicacion.lat;
        patch.lng = ubicacion.lng;
      } else if (datos.ciudad !== base.ciudad) {
        // Sin dirección ubicada en el mapa, se usa el centro de la ciudad.
        const c = DEPARTAMENTOS.find((d) => d.nombre === datos.departamento)?.ciudades.find(
          (x) => x.nombre === datos.ciudad,
        );
        if (c) {
          patch.lat = c.lat;
          patch.lng = c.lng;
        }
      }
    }
    try {
      await guardarCuenta.mutateAsync({ id: cuenta.id, patch });
      if (esIps && cambiosServicios) {
        // Igual que en Mi perfil: solo se tocan los precios de los servicios marcados.
        await guardarPrecios.mutateAsync({
          ipsId: cuenta.id,
          precios: idsSeleccion.map((id) => ({
            servicio_id: id,
            precio: precios[id] ? Number(precios[id]) : null,
          })),
        });
        qc.invalidateQueries({ queryKey: ["admin", "precios"] });
        setSeleccionBase(seleccion);
        setPreciosBase(precios);
      }
      setBase(datos);
      setUbicacion(null);
      setEnviado(false);
      toast.success("Cambios guardados");
    } catch (e) {
      const msg = (e as Error)?.message ?? "";
      toast.error(
        /Failed to fetch/i.test(msg)
          ? "Sin conexión. Revisa tu internet e inténtalo de nuevo."
          : "No se pudieron guardar los cambios.",
      );
    }
  };

  const cambiarEstado = () => {
    const activa = !cuenta.activa;
    guardarCuenta.mutate(
      { id: cuenta.id, patch: { activa } },
      {
        onSuccess: () =>
          toast.success(
            porAprobar
              ? `${cuenta.nombre} quedó aprobada`
              : activa
                ? `${cuenta.nombre} está activa de nuevo`
                : `${cuenta.nombre} quedó inactiva`,
          ),
        onError: () => toast.error("No se pudo cambiar el estado de la IPS"),
      },
    );
    setConfirmarEstado(false);
  };

  const editor = cuenta.editado_por ? nombrePorId(cuenta.editado_por) : undefined;
  const ciudades = DEPARTAMENTOS.find((d) => d.nombre === datos.departamento)?.ciudades ?? [];
  const proximas = citas?.get(cuenta.id)?.proximas ?? 0;

  return (
    <Sheet open onOpenChange={(o) => !o && pedirCierre()}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl"
        onInteractOutside={(e) => {
          if (hayCambios) {
            e.preventDefault();
            setConfirmarCierre(true);
          }
        }}
      >
        <SheetHeader className="space-y-0.5 border-b px-6 py-5 pr-12 text-left">
          <p className="text-xs font-medium text-muted-foreground">Editar {ROL_LABEL[rol]}</p>
          <SheetTitle className="text-xl">{cuenta.nombre}</SheetTitle>
          <SheetDescription>
            {cuenta.editado_at
              ? `Última edición: ${haceTiempo(cuenta.editado_at)}${editor ? ` por ${editor}` : ""}`
              : "Sin ediciones registradas"}
            {porAprobar
              ? " · Por aprobar: verifica su NIT y su código REPS"
              : esIps && !cuenta.activa && " · Inactiva: no aparece en Solicitar cita"}
          </SheetDescription>
        </SheetHeader>

        <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
          <TabsList className="mx-6 mt-4 w-fit flex-wrap">
            <TabsTrigger value="datos">Datos</TabsTrigger>
            {esIps && <TabsTrigger value="servicios">Servicios y precios</TabsTrigger>}
            {esIps && <TabsTrigger value="fotos">Fotos</TabsTrigger>}
            {esIps && <TabsTrigger value="resenas">Reseñas</TabsTrigger>}
            <TabsTrigger value="acceso">Acceso</TabsTrigger>
          </TabsList>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            <TabsContent value="datos" className="mt-0">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  id="ed-nombre"
                  label={
                    rol === "empresa"
                      ? "Razón social"
                      : rol === "ips"
                        ? "Nombre de la IPS"
                        : "Nombre completo"
                  }
                  required
                  error={err("nombre")}
                  className="sm:col-span-2"
                >
                  <Input
                    value={datos.nombre}
                    onChange={(e) => set("nombre")(e.target.value)}
                    autoComplete="off"
                  />
                </FormField>

                {rol === "particular" ? (
                  <FormField id="ed-cedula" label="Cédula" error={err("cedula")}>
                    <Input
                      inputMode="numeric"
                      value={datos.cedula}
                      onChange={(e) => set("cedula")(soloDigitos(e.target.value))}
                      autoComplete="off"
                    />
                  </FormField>
                ) : (
                  <FormField id="ed-nit" label="NIT">
                    <Input
                      value={datos.nit}
                      onChange={(e) => set("nit")(e.target.value)}
                      autoComplete="off"
                    />
                  </FormField>
                )}
                {esIps && (
                  <FormField id="ed-reps" label="Código de habilitación REPS">
                    <Input
                      value={datos.reps}
                      onChange={(e) => set("reps")(e.target.value)}
                      autoComplete="off"
                    />
                  </FormField>
                )}

                <FormField id="ed-telefono" label="Teléfono" error={err("telefono")}>
                  <Input
                    type="tel"
                    inputMode="tel"
                    value={datos.telefono}
                    onChange={(e) => set("telefono")(e.target.value)}
                    autoComplete="off"
                  />
                </FormField>

                {esIps && (
                  <>
                    <FormField id="ed-depto" label="Departamento">
                      <Select
                        value={datos.departamento}
                        onValueChange={(v) =>
                          setDatos((d) => ({ ...d, departamento: v, ciudad: "" }))
                        }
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
                    <FormField id="ed-ciudad" label="Ciudad" required error={err("ciudad")}>
                      <Select
                        value={datos.ciudad}
                        onValueChange={set("ciudad")}
                        disabled={!datos.departamento}
                      >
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
                  </>
                )}

                <FormField
                  id="ed-direccion"
                  label="Dirección"
                  className="sm:col-span-2"
                  hint={
                    esIps
                      ? ubicacion
                        ? "Ubicación actualizada en el mapa."
                        : "Elige una sugerencia para actualizar la ubicación en el mapa."
                      : undefined
                  }
                >
                  {esIps ? (
                    <AddressInput
                      value={datos.direccion}
                      city={datos.ciudad || undefined}
                      onChange={(v) => {
                        set("direccion")(v);
                        setUbicacion(null);
                      }}
                      onResolved={(loc, formatted) => {
                        set("direccion")(formatted);
                        setUbicacion(loc);
                      }}
                      placeholder="Cra 49 #91-25, Barrios Unidos"
                    />
                  ) : (
                    <Input
                      value={datos.direccion}
                      onChange={(e) => set("direccion")(e.target.value)}
                      autoComplete="off"
                    />
                  )}
                </FormField>

                {rol !== "particular" && (
                  <FormField
                    id="ed-descripcion"
                    label="Descripción"
                    className="sm:col-span-2"
                    hint={`${datos.descripcion.length}/300 caracteres`}
                  >
                    <Textarea
                      value={datos.descripcion}
                      maxLength={300}
                      onChange={(e) => set("descripcion")(e.target.value)}
                    />
                  </FormField>
                )}

                {rol === "empresa" && (
                  <>
                    <FormField id="ed-rrhh-tel" label="Teléfono de RR. HH.">
                      <Input
                        value={datos.rrhhTelefono}
                        onChange={(e) => set("rrhhTelefono")(e.target.value)}
                      />
                    </FormField>
                    <FormField
                      id="ed-rrhh-email"
                      label="Correo de RR. HH."
                      error={err("rrhhEmail")}
                    >
                      <Input
                        value={datos.rrhhEmail}
                        onChange={(e) => set("rrhhEmail")(e.target.value)}
                      />
                    </FormField>
                    <FormField id="ed-cont-tel" label="Teléfono de contabilidad">
                      <Input
                        value={datos.contTelefono}
                        onChange={(e) => set("contTelefono")(e.target.value)}
                      />
                    </FormField>
                    <FormField
                      id="ed-cont-email"
                      label="Correo de contabilidad"
                      error={err("contEmail")}
                    >
                      <Input
                        value={datos.contEmail}
                        onChange={(e) => set("contEmail")(e.target.value)}
                      />
                    </FormField>
                    <FormField
                      id="ed-credito"
                      label="Días de crédito"
                      error={err("diasCredito")}
                      hint="Días que tiene para pagar cada factura."
                    >
                      <Input
                        inputMode="numeric"
                        value={datos.diasCredito}
                        onChange={(e) =>
                          set("diasCredito")(soloDigitos(e.target.value).slice(0, 3))
                        }
                        className="w-28 text-right tabular-nums"
                      />
                    </FormField>
                    <DocumentosEmpresa cuenta={cuenta} />
                  </>
                )}
              </div>
            </TabsContent>

            {esIps && (
              <TabsContent value="servicios" className="mt-0">
                {preciosBase === null ? (
                  <p className="py-6 text-sm text-muted-foreground">Cargando precios…</p>
                ) : (
                  <ServiciosPrecios
                    ipsId={cuenta.id}
                    catalogo={catalogo}
                    comisiones={comisiones}
                    seleccion={seleccion}
                    onSeleccion={setSeleccion}
                    precios={precios}
                    onPrecios={setPrecios}
                  />
                )}
              </TabsContent>
            )}

            {esIps && (
              <TabsContent value="fotos" className="mt-0">
                <IpsFotosSection ipsId={cuenta.id} />
              </TabsContent>
            )}

            {esIps && (
              <TabsContent value="resenas" className="mt-0">
                <ResenasPanel ipsId={cuenta.id} />
              </TabsContent>
            )}

            <TabsContent value="acceso" className="mt-0">
              <AccesoPanel cuenta={cuenta} />
            </TabsContent>
          </div>
        </Tabs>

        <footer className="flex flex-wrap items-center gap-3 border-t bg-surface px-6 py-4">
          {esIps && (
            <Button
              variant="ghost"
              className={
                cuenta.activa ? "text-danger-foreground hover:text-danger-foreground" : undefined
              }
              onClick={() => setConfirmarEstado(true)}
              disabled={guardando}
            >
              {cuenta.activa ? <PauseCircle /> : porAprobar ? <ShieldCheck /> : <PlayCircle />}
              {cuenta.activa ? "Desactivar IPS" : porAprobar ? "Aprobar IPS" : "Activar IPS"}
            </Button>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-3">
            {hayCambios && (
              <span role="status" className="text-sm font-medium text-warning-foreground">
                Cambios sin guardar
              </span>
            )}
            <Button variant="outline" onClick={descartar} disabled={!hayCambios || guardando}>
              Descartar
            </Button>
            <Button onClick={guardar} disabled={!hayCambios || guardando}>
              {guardando && <Loader2 className="animate-spin" />}
              Guardar cambios
            </Button>
          </div>
        </footer>
      </SheetContent>

      <AlertDialog open={confirmarCierre} onOpenChange={setConfirmarCierre}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cerrar sin guardar?</AlertDialogTitle>
            <AlertDialogDescription>
              Tienes cambios sin guardar en {cuenta.nombre}. Si cierras, se pierden.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Seguir editando</AlertDialogCancel>
            <AlertDialogAction onClick={onClose}>Cerrar sin guardar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmarEstado} onOpenChange={setConfirmarEstado}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {cuenta.activa
                ? `¿Desactivar ${cuenta.nombre}?`
                : porAprobar
                  ? `¿Aprobar ${cuenta.nombre}?`
                  : `¿Activar ${cuenta.nombre}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {cuenta.activa
                ? `Dejará de aparecer en Solicitar cita y no recibirá citas nuevas. ${
                    proximas > 0
                      ? `Sus ${proximas} citas próximas se mantienen.`
                      : "No tiene citas próximas."
                  } La IPS puede seguir ingresando para atender sus citas.`
                : porAprobar
                  ? `Antes de aprobarla, verifica en el REPS del Ministerio de Salud su NIT (${
                      cuenta.nit || "sin NIT"
                    }) y su código de habilitación (${
                      cuenta.codigo_reps || "sin código"
                    }). Al aprobarla aparecerá en Solicitar cita y la IPS recibirá un aviso.`
                  : "Volverá a aparecer en Solicitar cita y podrá recibir citas nuevas."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={cambiarEstado}>
              {cuenta.activa ? "Desactivar" : porAprobar ? "Aprobar" : "Activar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  );
}

/** RUT y Cámara de Comercio que subió la empresa (solo lectura). */
function DocumentosEmpresa({ cuenta }: { cuenta: Profile }) {
  const docs = [
    { label: "RUT", path: cuenta.rut_url },
    { label: "Cámara de Comercio", path: cuenta.camara_comercio_url },
  ];
  const abrir = async (path: string) => {
    const { data, error } = await supabase.storage.from("empresa-docs").createSignedUrl(path, 300);
    if (error || !data) return toast.error("No se pudo abrir el documento");
    window.open(data.signedUrl, "_blank", "noopener");
  };
  return (
    <div className="sm:col-span-2">
      <p className="text-[13px] font-semibold text-foreground">Documentos</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {docs.map((d) =>
          d.path ? (
            <Button key={d.label} variant="outline" size="sm" onClick={() => abrir(d.path!)}>
              <FileText /> Ver {d.label}
            </Button>
          ) : (
            <span
              key={d.label}
              className="rounded-md border border-dashed px-3 py-1.5 text-xs text-muted-foreground"
            >
              Sin {d.label}
            </span>
          ),
        )}
      </div>
    </div>
  );
}
