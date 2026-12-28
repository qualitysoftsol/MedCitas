import { useState } from "react";
import { KeyRound, Loader2, LogOut, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { mensajeErrorMfa, useFactores, useVerificarCodigo } from "@/lib/hooks/useMfa";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Logo } from "./Logo";
import { FormField, PASSWORD_RULES, PasswordChecklist, PasswordInput } from "./FormField";

// Pantallas que se muestran antes del panel: el código del segundo factor y el
// cambio obligatorio de una contraseña temporal.

function Marco({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-muted px-4 py-8">
      <div className="mb-6">
        <Logo />
      </div>
      <Card className="w-full max-w-md shadow-lg">{children}</Card>
    </div>
  );
}

function SalirButton() {
  const { logout } = useAuth();
  return (
    <Button type="button" variant="ghost" className="w-full" onClick={() => void logout()}>
      <LogOut /> Cerrar sesión
    </Button>
  );
}

/** La cuenta tiene segundo factor y esta sesión aún no dio el código. */
export function CodigoSegundoFactor({ onListo }: { onListo: () => void }) {
  const { profile } = useAuth();
  const { data: factores, isLoading } = useFactores(profile?.id);
  const verificar = useVerificarCodigo();
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const factor = factores?.[0];

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!factor) return;
    if (!/^\d{6}$/.test(codigo.replace(/\s/g, ""))) return setError("Escribe los 6 dígitos.");
    verificar.mutate(
      { factorId: factor.id, codigo },
      {
        onSuccess: onListo,
        onError: (err) => {
          setCodigo("");
          setError(mensajeErrorMfa(err));
        },
      },
    );
  };

  return (
    <Marco>
      <CardHeader>
        <div className="mb-2 flex size-11 items-center justify-center rounded-xl bg-primary-soft text-accent-foreground">
          <ShieldCheck className="size-5" aria-hidden />
        </div>
        <CardTitle>Verificación en dos pasos</CardTitle>
        <CardDescription>
          Abre tu app de autenticación y escribe el código de 6 dígitos de MedCitas.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={enviar} className="space-y-4" noValidate>
          <FormField id="mfa-codigo" label="Código" error={error ?? undefined}>
            <Input
              value={codigo}
              onChange={(e) => {
                setCodigo(e.target.value);
                setError(null);
              }}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              autoFocus
              className="text-center text-lg tracking-[0.3em] tabular-nums"
            />
          </FormField>
          <Button
            type="submit"
            className="w-full"
            disabled={isLoading || !factor || verificar.isPending}
          >
            {verificar.isPending && <Loader2 className="animate-spin" />} Continuar
          </Button>
          <SalirButton />
        </form>
      </CardContent>
    </Marco>
  );
}

/** Cuenta creada por el admin: la contraseña temporal se cambia antes de seguir. */
export function CambioPasswordObligatorio() {
  const { updatePassword } = useAuth();
  const [nueva, setNueva] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const cumple = PASSWORD_RULES.every((r) => r.test(nueva));
  const distintas = confirmar.length > 0 && nueva !== confirmar;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!cumple) return setError("La contraseña no cumple todos los requisitos.");
    if (nueva !== confirmar) return setError("Las contraseñas no coinciden.");
    setGuardando(true);
    try {
      await updatePassword(nueva);
      toast.success("Contraseña actualizada");
    } catch (err) {
      const msg = (err as { message?: string } | null)?.message?.toLowerCase() ?? "";
      setError(
        msg.includes("different")
          ? "La nueva contraseña debe ser distinta de la temporal."
          : "No pudimos actualizar la contraseña. Inténtalo de nuevo.",
      );
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Marco>
      <CardHeader>
        <div className="mb-2 flex size-11 items-center justify-center rounded-xl bg-primary-soft text-accent-foreground">
          <KeyRound className="size-5" aria-hidden />
        </div>
        <CardTitle>Crea tu contraseña</CardTitle>
        <CardDescription>
          Tu cuenta se creó con una contraseña temporal. Antes de continuar, elige una que solo tú
          conozcas.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={enviar} className="space-y-4" noValidate>
          <FormField id="temporal-nueva" label="Nueva contraseña" required>
            <PasswordInput
              autoComplete="new-password"
              value={nueva}
              onChange={(e) => setNueva(e.target.value)}
            />
          </FormField>
          <PasswordChecklist password={nueva} id="temporal-requisitos" />
          <FormField
            id="temporal-confirmar"
            label="Confirmar contraseña"
            required
            error={distintas ? "Las contraseñas no coinciden." : undefined}
          >
            <PasswordInput
              autoComplete="new-password"
              value={confirmar}
              onChange={(e) => setConfirmar(e.target.value)}
            />
          </FormField>
          {error && (
            <p
              role="alert"
              className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger-foreground"
            >
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={guardando || !nueva || !confirmar}>
            {guardando && <Loader2 className="animate-spin" />} Guardar y continuar
          </Button>
          <SalirButton />
        </form>
      </CardContent>
    </Marco>
  );
}
