import { Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { formatFecha } from "@/lib/format";

/**
 * Declaración de la Empresa: cuenta con la autorización de sus empleados para
 * que MedCitas y la IPS traten sus datos (migración 031). Se hace una vez y
 * queda la fecha en el perfil.
 */
export function useAutorizacionEmpleados() {
  const { profile, refreshProfile } = useAuth();
  const registrar = useMutation({
    mutationFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.rpc as any)("registrar_autorizacion_empleados");
      if (error) throw error;
    },
    onSuccess: () => refreshProfile(),
  });
  return {
    declarada: !!profile?.autorizacion_empleados_at,
    fecha: profile?.autorizacion_empleados_at ?? null,
    /** Registra la declaración si falta. Lanza si no se pudo. */
    asegurar: async () => {
      if (!profile?.autorizacion_empleados_at) await registrar.mutateAsync();
    },
    pendiente: registrar.isPending,
  };
}

/** Casilla de la declaración, o la fecha en que ya se hizo. */
export function DeclaracionEmpleados({
  fecha,
  marcada,
  onMarcar,
}: {
  fecha: string | null;
  marcada: boolean;
  onMarcar: (v: boolean) => void;
}) {
  if (fecha)
    return (
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="mt-px size-4 shrink-0" aria-hidden />
        Declaraste el {formatFecha(fecha.slice(0, 10))} que cuentas con la autorización de tus
        empleados para el tratamiento de sus datos.
      </p>
    );
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm">
      <Checkbox
        checked={marcada}
        onCheckedChange={(c) => onMarcar(c === true)}
        className="mt-0.5"
      />
      <span>
        Declaro que cuento con la autorización de mis empleados para que MedCitas y la IPS traten
        sus datos personales y de salud con el fin de agendar y realizar sus evaluaciones, según la{" "}
        <Link
          to="/politica-datos"
          target="_blank"
          className="text-primary underline underline-offset-4"
        >
          política de tratamiento de datos
        </Link>
        .
      </span>
    </label>
  );
}
