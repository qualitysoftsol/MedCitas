import { useState } from "react";
import { KeyRound, Loader2, Lock, LockOpen } from "lucide-react";
import { toast } from "sonner";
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
import type { Profile } from "@/lib/database.types";
import { formatTimestamp } from "@/lib/format";
import {
  useBloquearUsuario,
  useEnviarRestablecer,
  useUsuariosAuth,
  type UsuarioAuth,
} from "@/lib/hooks/useDirectorio";
import { AccesoPill, AvisoAccesos } from "./piezas";

/** Pestaña "Acceso" del editor: correo, último ingreso y acciones. */
export function AccesoPanel({ cuenta }: { cuenta: Profile }) {
  const { data: usuarios, isLoading, error } = useUsuariosAuth();
  const usuario = usuarios?.get(cuenta.id);

  if (isLoading) return <p className="py-6 text-sm text-muted-foreground">Cargando acceso…</p>;
  if (error) return <AvisoAccesos mensaje={(error as Error).message} />;
  if (!usuario)
    return <p className="py-6 text-sm text-muted-foreground">Esta cuenta no tiene usuario.</p>;

  return (
    <div className="space-y-5">
      <dl className="grid gap-4 sm:grid-cols-2">
        <Dato label="Correo de acceso">{usuario.email ?? "—"}</Dato>
        <Dato label="Estado">
          <AccesoPill usuario={usuario} />
        </Dato>
        <Dato label="Último ingreso">
          {usuario.ultimo_ingreso ? formatTimestamp(usuario.ultimo_ingreso) : "Nunca ha ingresado"}
        </Dato>
        <Dato label="Cuenta creada">{formatTimestamp(usuario.creado)}</Dato>
      </dl>
      <AccionesAcceso cuenta={cuenta} usuario={usuario} />
      <p className="text-xs text-muted-foreground">
        Bloquear impide iniciar sesión (una sesión ya abierta deja de funcionar en máximo 1 hora).
        No borra datos ni cancela citas.
      </p>
    </div>
  );
}

function Dato({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm text-foreground">{children}</dd>
    </div>
  );
}

/** Restablecer contraseña y bloquear/desbloquear, con confirmación. */
export function AccionesAcceso({
  cuenta,
  usuario,
  compacto,
}: {
  cuenta: Pick<Profile, "id" | "nombre" | "role">;
  usuario: UsuarioAuth;
  compacto?: boolean;
}) {
  const restablecer = useEnviarRestablecer();
  const bloquear = useBloquearUsuario();
  const [confirmar, setConfirmar] = useState<"restablecer" | "bloqueo" | null>(null);
  const esAdmin = cuenta.role === "admin";

  const ejecutar = () => {
    if (confirmar === "restablecer" && usuario.email) {
      restablecer.mutate(usuario.email, {
        onSuccess: () => toast.success(`Enviamos el enlace a ${usuario.email}`),
        onError: (e) => toast.error(e.message),
      });
    }
    if (confirmar === "bloqueo") {
      const bloquearlo = !usuario.bloqueado;
      bloquear.mutate(
        { userId: cuenta.id, bloquear: bloquearlo },
        {
          onSuccess: () =>
            toast.success(
              bloquearlo
                ? `${cuenta.nombre} ya no puede ingresar`
                : `${cuenta.nombre} puede ingresar de nuevo`,
            ),
          onError: (e) => toast.error(e.message),
        },
      );
    }
    setConfirmar(null);
  };

  const size = compacto ? "sm" : "default";

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        size={size}
        disabled={!usuario.email || restablecer.isPending}
        onClick={() => setConfirmar("restablecer")}
      >
        {restablecer.isPending ? <Loader2 className="animate-spin" /> : <KeyRound />}
        {compacto ? "Contraseña" : "Enviar enlace para cambiar contraseña"}
      </Button>
      {!esAdmin && (
        <Button
          variant="outline"
          size={size}
          disabled={bloquear.isPending}
          onClick={() => setConfirmar("bloqueo")}
          className={usuario.bloqueado ? undefined : "text-danger-foreground"}
        >
          {bloquear.isPending ? (
            <Loader2 className="animate-spin" />
          ) : usuario.bloqueado ? (
            <LockOpen />
          ) : (
            <Lock />
          )}
          {usuario.bloqueado ? "Desbloquear" : "Bloquear"}
        </Button>
      )}

      <AlertDialog open={confirmar !== null} onOpenChange={(o) => !o && setConfirmar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmar === "restablecer"
                ? "¿Enviar enlace para cambiar la contraseña?"
                : usuario.bloqueado
                  ? `¿Desbloquear a ${cuenta.nombre}?`
                  : `¿Bloquear a ${cuenta.nombre}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmar === "restablecer"
                ? `Le llegará a ${usuario.email} un correo con un enlace que vence en 1 hora. Su contraseña actual sigue funcionando hasta que la cambie.`
                : usuario.bloqueado
                  ? "Podrá volver a iniciar sesión con su contraseña actual."
                  : "No podrá iniciar sesión. Sus datos y citas se mantienen y puedes desbloquearlo cuando quieras."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={ejecutar}>
              {confirmar === "restablecer"
                ? "Enviar enlace"
                : usuario.bloqueado
                  ? "Desbloquear"
                  : "Bloquear"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
