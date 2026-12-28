import { useState } from "react";
import { Loader2, ShieldCheck, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import {
  mensajeErrorMfa,
  useFactores,
  useInscribirFactor,
  useQuitarFactor,
  useVerificarCodigo,
} from "@/lib/hooks/useMfa";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { FormField } from "./FormField";

type Inscripcion = { factorId: string; qr: string; secreto: string };

/**
 * Verificación en dos pasos (opcional) en Mi perfil del admin. Al activarla, el
 * ingreso pide el código de la app de autenticación y la base de datos solo
 * reconoce como admin a una sesión que lo dio (migración 033).
 */
export function SegundoFactorCard() {
  const { profile } = useAuth();
  const { data: factores, isLoading } = useFactores(profile?.id);
  const inscribir = useInscribirFactor();
  const verificar = useVerificarCodigo();
  const quitar = useQuitarFactor();
  const [inscripcion, setInscripcion] = useState<Inscripcion | null>(null);
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmarQuitar, setConfirmarQuitar] = useState(false);
  const activo = factores?.[0];

  const empezar = () =>
    inscribir.mutate(undefined, {
      onSuccess: (d) => {
        setInscripcion(d);
        setCodigo("");
        setError(null);
      },
      onError: () => toast.error("No pudimos empezar la activación. Inténtalo de nuevo."),
    });

  const terminar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inscripcion) return;
    if (!/^\d{6}$/.test(codigo.replace(/\s/g, ""))) return setError("Escribe los 6 dígitos.");
    verificar.mutate(
      { factorId: inscripcion.factorId, codigo },
      {
        onSuccess: () => {
          setInscripcion(null);
          toast.success("Verificación en dos pasos activada", {
            description: "Desde ahora, al entrar te pediremos el código de tu app.",
          });
        },
        onError: (err) => setError(mensajeErrorMfa(err)),
      },
    );
  };

  return (
    <Card>
      <CardHeader className="space-y-0">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary-soft text-accent-foreground">
            <ShieldCheck className="size-5" aria-hidden />
          </div>
          <div>
            <CardTitle className="text-lg">Verificación en dos pasos</CardTitle>
            <CardDescription>
              Además de la contraseña, pide un código de una app como Google Authenticator.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <p className="text-sm text-muted-foreground" role="status">
            Cargando…
          </p>
        ) : activo ? (
          <>
            <p className="rounded-lg bg-success-soft px-3 py-2 text-sm text-success-foreground">
              Activada desde el{" "}
              {new Date(activo.created_at).toLocaleDateString("es-CO", { dateStyle: "long" })}. Al
              entrar te pedimos el código.
            </p>
            <Button variant="destructive-outline" onClick={() => setConfirmarQuitar(true)}>
              <ShieldOff /> Desactivar
            </Button>
          </>
        ) : inscripcion ? (
          <form onSubmit={terminar} className="space-y-4" noValidate>
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              <li>Abre tu app de autenticación y agrega una cuenta nueva.</li>
              <li>Escanea este código QR, o escribe la clave a mano.</li>
              <li>Escribe el código de 6 dígitos que te muestra la app.</li>
            </ol>
            <img
              src={inscripcion.qr}
              alt="Código QR para agregar MedCitas a tu app de autenticación"
              className="mx-auto size-44 rounded-lg border bg-white p-2"
            />
            <p className="break-all rounded-lg bg-muted px-3 py-2 text-center font-mono text-sm">
              {inscripcion.secreto}
            </p>
            <FormField id="mfa-activar-codigo" label="Código de la app" error={error ?? undefined}>
              <Input
                value={codigo}
                onChange={(e) => {
                  setCodigo(e.target.value);
                  setError(null);
                }}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={7}
                className="tabular-nums"
              />
            </FormField>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={verificar.isPending}>
                {verificar.isPending && <Loader2 className="animate-spin" />} Activar
              </Button>
              <Button type="button" variant="ghost" onClick={() => setInscripcion(null)}>
                Cancelar
              </Button>
            </div>
          </form>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Recomendado para el administrador: si alguien obtiene tu contraseña, no podrá entrar
              sin tu teléfono.
            </p>
            <Button onClick={empezar} disabled={inscribir.isPending}>
              {inscribir.isPending ? <Loader2 className="animate-spin" /> : <ShieldCheck />} Activar
            </Button>
          </>
        )}
      </CardContent>

      <AlertDialog
        open={confirmarQuitar}
        onOpenChange={(o) => !quitar.isPending && setConfirmarQuitar(o)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Desactivar la verificación en dos pasos?</AlertDialogTitle>
            <AlertDialogDescription>
              Al entrar solo te pediremos la contraseña. Puedes volver a activarla cuando quieras.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={quitar.isPending}>Volver</AlertDialogCancel>
            <AlertDialogAction
              disabled={quitar.isPending || !activo}
              onClick={(e) => {
                e.preventDefault();
                if (!activo) return;
                quitar.mutate(activo.id, {
                  onSuccess: () => {
                    setConfirmarQuitar(false);
                    toast.success("Verificación en dos pasos desactivada");
                  },
                  onError: () => toast.error("No pudimos desactivarla. Inténtalo de nuevo."),
                });
              }}
            >
              {quitar.isPending && <Loader2 className="animate-spin" />} Desactivar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
