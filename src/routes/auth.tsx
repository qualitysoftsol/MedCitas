import { createFileRoute, useNavigate, Navigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useAuth, DEPARTAMENTOS } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Stethoscope } from "lucide-react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/utils";
import { PASSWORD_RULES, PasswordChecklist, PasswordInput } from "@/components/app/FormField";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Ingreso — MedCitas" },
      { name: "description", content: "Inicia sesión o regístrate en MedCitas." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { login, register, profile, requestPasswordReset } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState("login");

  // login
  const [lEmail, setLEmail] = useState("");
  const [lPass, setLPass] = useState("");

  // recuperar contraseña
  const [forgotOpen, setForgotOpen] = useState(false);
  const [fEmail, setFEmail] = useState("");
  const [fSending, setFSending] = useState(false);

  // register
  const [role, setRole] = useState<"empresa" | "ips" | "particular">("empresa");
  const [rEmail, setREmail] = useState("");
  const [rPass, setRPass] = useState("");
  const [rPass2, setRPass2] = useState("");
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [nit, setNit] = useState("");
  const [reps, setReps] = useState("");
  const [aceptaPolitica, setAceptaPolitica] = useState(false);
  const [cedula, setCedula] = useState("");
  const [depto, setDepto] = useState("");
  const [ciudad, setCiudad] = useState("");

  if (profile) return <Navigate to="/" />;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await login(lEmail.trim(), lPass);
      navigate({ to: "/" });
    } catch (err) {
      toast.error(errorMessage(err) ?? "Credenciales inválidas");
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fEmail.trim()) return toast.error("Ingresa tu correo electrónico");
    setFSending(true);
    try {
      await requestPasswordReset(fEmail.trim());
      // Mismo mensaje exista o no la cuenta, para que el formulario no sirva para
      // averiguar qué correos están registrados.
      toast.success(
        "Si el correo está registrado, te enviamos un enlace para cambiar la contraseña.",
      );
      setForgotOpen(false);
      setFEmail("");
    } catch (err) {
      // El usuario final no gana nada con el detalle, pero sin esto un fallo de
      // despliegue o de red es indistinguible de un problema del servidor de correo.
      console.error("[reset-password] fallo al solicitar el enlace:", err);
      toast.error("No se pudo enviar el correo. Intenta de nuevo en unos minutos.");
    } finally {
      setFSending(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rEmail.trim() || !rPass || !nombre.trim())
      return toast.error("Completa los campos requeridos");
    if (role === "ips" && (!depto || !ciudad))
      return toast.error("La IPS debe seleccionar departamento y ciudad");
    if (role === "ips" && (!nit.trim() || !reps.trim()))
      return toast.error("La IPS debe ingresar su NIT y su código de habilitación REPS");
    if (!PASSWORD_RULES.every((r) => r.test(rPass)))
      return toast.error("La contraseña no cumple todos los requisitos");
    if (rPass !== rPass2) return toast.error("Las contraseñas no coinciden");
    if (!aceptaPolitica) return toast.error("Debes aceptar la política de tratamiento de datos");
    const ciudadObj = DEPARTAMENTOS.find((d) => d.nombre === depto)?.ciudades.find(
      (c) => c.nombre === ciudad,
    );
    try {
      await register({
        email: rEmail.trim(),
        password: rPass,
        role,
        nombre: nombre.trim(),
        telefono: telefono || undefined,
        ...(role === "empresa" || role === "ips" ? { nit: nit.trim() } : {}),
        ...(role === "ips" ? { codigo_reps: reps.trim() } : {}),
        ...(role === "particular" ? { cedula } : {}),
        ...(role === "ips"
          ? {
              departamento: depto,
              ciudad,
              lat: ciudadObj?.lat,
              lng: ciudadObj?.lng,
            }
          : {}),
        acepta_politica: true,
      });
      toast.success(
        role === "ips"
          ? "Cuenta creada. Revisa tu email para confirmar. Verificaremos tu NIT y tu código REPS antes de que aparezcas en la plataforma."
          : "Cuenta creada. Revisa tu email para confirmar.",
      );
    } catch (err) {
      toast.error(errorMessage(err) ?? "Error al registrar");
    }
  };

  const ciudades = DEPARTAMENTOS.find((d) => d.nombre === depto)?.ciudades ?? [];

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-8 bg-[color:var(--muted)]">
      <div className="flex items-center gap-2 mb-6">
        <div className="rounded-xl p-2" style={{ background: "var(--gradient-primary)" }}>
          <Stethoscope className="w-6 h-6 text-primary-foreground" />
        </div>
        <span className="text-2xl font-bold">MedCitas</span>
      </div>
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader>
          <CardTitle>Acceso a la plataforma</CardTitle>
          <CardDescription>
            Ingresa o crea una cuenta como IPS, Empresa o Particular.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="grid grid-cols-2 w-full">
              <TabsTrigger value="login">Iniciar sesión</TabsTrigger>
              <TabsTrigger value="register">Registrarme</TabsTrigger>
            </TabsList>
            <TabsContent value="login">
              <form onSubmit={handleLogin} className="space-y-3 mt-4">
                <div>
                  <Label htmlFor="login-email">Correo electrónico</Label>
                  <Input
                    id="login-email"
                    type="email"
                    name="email"
                    value={lEmail}
                    onChange={(e) => setLEmail(e.target.value)}
                    autoComplete="email"
                  />
                </div>
                <div>
                  <Label htmlFor="login-password">Contraseña</Label>
                  <PasswordInput
                    id="login-password"
                    name="password"
                    value={lPass}
                    onChange={(e) => setLPass(e.target.value)}
                    autoComplete="current-password"
                  />
                </div>
                <Button type="submit" className="w-full">
                  Entrar
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    setFEmail(lEmail.trim());
                    setForgotOpen(true);
                  }}
                  className="w-full text-sm text-muted-foreground hover:text-primary underline underline-offset-4"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </form>
            </TabsContent>
            <TabsContent value="register">
              <form onSubmit={handleRegister} className="space-y-3 mt-4" autoComplete="off">
                <div>
                  <Label htmlFor="registro-tipo">Tipo de cuenta</Label>
                  <Select value={role} onValueChange={(v) => setRole(v as typeof role)}>
                    <SelectTrigger id="registro-tipo">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="empresa">Empresa</SelectItem>
                      <SelectItem value="ips">IPS</SelectItem>
                      <SelectItem value="particular">Particular</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="registro-email">Correo electrónico</Label>
                  <Input
                    id="registro-email"
                    type="email"
                    name="registro-email"
                    value={rEmail}
                    onChange={(e) => setREmail(e.target.value)}
                    autoComplete="off"
                    data-1p-ignore
                    data-lpignore="true"
                  />
                </div>
                <div>
                  <Label htmlFor="registro-nombre">
                    {role === "ips"
                      ? "Nombre IPS"
                      : role === "particular"
                        ? "Nombre completo"
                        : "Razón social"}
                  </Label>
                  <Input
                    id="registro-nombre"
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    autoComplete="off"
                  />
                </div>
                <div>
                  <Label htmlFor="registro-password">Contraseña</Label>
                  <PasswordInput
                    id="registro-password"
                    name="registro-password"
                    value={rPass}
                    onChange={(e) => setRPass(e.target.value)}
                    autoComplete="new-password"
                    aria-describedby="registro-password-requisitos"
                    data-1p-ignore
                    data-lpignore="true"
                  />
                  <div className="mt-2">
                    <PasswordChecklist password={rPass} id="registro-password-requisitos" />
                  </div>
                </div>
                <div>
                  <Label htmlFor="registro-password2">Confirmar contraseña</Label>
                  <PasswordInput
                    id="registro-password2"
                    name="registro-password2"
                    value={rPass2}
                    onChange={(e) => setRPass2(e.target.value)}
                    autoComplete="new-password"
                    aria-invalid={rPass2 !== "" && rPass2 !== rPass ? true : undefined}
                    aria-describedby={
                      rPass2 !== "" && rPass2 !== rPass ? "registro-password2-error" : undefined
                    }
                    data-1p-ignore
                    data-lpignore="true"
                  />
                  {rPass2 !== "" && rPass2 !== rPass && (
                    <p id="registro-password2-error" className="mt-1 text-xs text-destructive">
                      Las contraseñas no coinciden.
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="registro-telefono">Teléfono</Label>
                    <Input
                      id="registro-telefono"
                      type="tel"
                      value={telefono}
                      onChange={(e) => setTelefono(e.target.value)}
                      autoComplete="off"
                    />
                  </div>
                  {(role === "empresa" || role === "ips") && (
                    <div>
                      <Label htmlFor="registro-nit">
                        NIT{role === "ips" && <span className="text-destructive"> *</span>}
                      </Label>
                      <Input
                        id="registro-nit"
                        value={nit}
                        onChange={(e) => setNit(e.target.value)}
                        autoComplete="off"
                      />
                    </div>
                  )}
                  {role === "particular" && (
                    <div>
                      <Label htmlFor="registro-cedula">Cédula</Label>
                      <Input
                        id="registro-cedula"
                        inputMode="numeric"
                        value={cedula}
                        onChange={(e) => setCedula(e.target.value)}
                        autoComplete="off"
                      />
                    </div>
                  )}
                </div>
                {role === "ips" && (
                  <>
                    <div>
                      <Label htmlFor="registro-reps">
                        Código de habilitación REPS <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        id="registro-reps"
                        value={reps}
                        onChange={(e) => setReps(e.target.value)}
                        autoComplete="off"
                        inputMode="numeric"
                        aria-describedby="registro-reps-ayuda"
                      />
                      <p id="registro-reps-ayuda" className="mt-1 text-xs text-muted-foreground">
                        Lo verificamos antes de que tu IPS aparezca en la plataforma.
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label htmlFor="registro-depto">Departamento</Label>
                        <Select
                          value={depto}
                          onValueChange={(v) => {
                            setDepto(v);
                            setCiudad("");
                          }}
                        >
                          <SelectTrigger id="registro-depto">
                            <SelectValue placeholder="Seleccione" />
                          </SelectTrigger>
                          <SelectContent>
                            {DEPARTAMENTOS.map((d) => (
                              <SelectItem key={d.nombre} value={d.nombre}>
                                {d.nombre}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label htmlFor="registro-ciudad">Ciudad</Label>
                        <Select value={ciudad} onValueChange={setCiudad} disabled={!depto}>
                          <SelectTrigger id="registro-ciudad">
                            <SelectValue placeholder="Seleccione" />
                          </SelectTrigger>
                          <SelectContent>
                            {ciudades.map((c) => (
                              <SelectItem key={c.nombre} value={c.nombre}>
                                {c.nombre}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </>
                )}
                <div className="flex items-start gap-2">
                  <Checkbox
                    id="registro-politica"
                    checked={aceptaPolitica}
                    onCheckedChange={(v) => setAceptaPolitica(v === true)}
                    className="mt-0.5"
                  />
                  <Label htmlFor="registro-politica" className="font-normal leading-snug">
                    <span>
                      Acepto la{" "}
                      <Link
                        to="/politica-datos"
                        target="_blank"
                        className="text-primary underline underline-offset-4"
                      >
                        política de tratamiento de datos personales
                      </Link>
                      .
                    </span>
                  </Label>
                </div>
                <Button type="submit" className="w-full">
                  Crear cuenta
                </Button>
              </form>
            </TabsContent>
          </Tabs>

          <Dialog open={forgotOpen} onOpenChange={setForgotOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Recuperar contraseña</DialogTitle>
                <DialogDescription>
                  Ingresa tu correo y te enviaremos un enlace para crear una contraseña nueva.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleForgot} className="space-y-3">
                <div>
                  <Label htmlFor="recuperar-email">Correo electrónico</Label>
                  <Input
                    id="recuperar-email"
                    type="email"
                    value={fEmail}
                    onChange={(e) => setFEmail(e.target.value)}
                    autoComplete="email"
                  />
                </div>
                <DialogFooter>
                  <Button type="submit" className="w-full" disabled={fSending}>
                    {fSending ? "Enviando…" : "Enviar enlace"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>
    </div>
  );
}
