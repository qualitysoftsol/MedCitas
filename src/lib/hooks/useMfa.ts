import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

// Verificación en dos pasos con una app de autenticación (TOTP de Supabase).
// Es opcional; quien la activa debe dar el código al entrar, y la base de
// datos solo reconoce como admin a una sesión que lo dio (migración 033).

const CLAVE = ["mfa"] as const;

/** ¿La sesión ya dio el código, o le falta? (aal1 → aal2). */
export function useNivelMfa(userId: string | undefined) {
  return useQuery({
    // Por usuario: otra sesión en el mismo navegador no hereda el resultado.
    queryKey: [...CLAVE, "nivel", userId],
    queryFn: async () => {
      const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (error) throw error;
      return {
        /** Tiene segundo factor activo y esta sesión aún no dio el código. */
        faltaCodigo: data.currentLevel === "aal1" && data.nextLevel === "aal2",
      };
    },
    enabled: !!userId,
    staleTime: 60_000,
  });
}

/** Factores TOTP verificados del usuario. */
export function useFactores(userId: string | undefined) {
  return useQuery({
    queryKey: [...CLAVE, "factores", userId],
    queryFn: async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      return data.totp.filter((f) => f.status === "verified");
    },
    enabled: !!userId,
  });
}

/**
 * Empieza la activación: crea un factor nuevo y devuelve el código QR y la
 * clave para escribirla a mano. Antes borra los intentos que no se terminaron.
 */
export function useInscribirFactor() {
  return useMutation({
    mutationFn: async () => {
      const { data: lista } = await supabase.auth.mfa.listFactors();
      for (const f of lista?.all ?? []) {
        if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `MedCitas ${new Date().toISOString().slice(0, 10)}`,
      });
      if (error) throw error;
      return { factorId: data.id, qr: data.totp.qr_code, secreto: data.totp.secret };
    },
  });
}

/** Comprueba un código de 6 dígitos: termina la activación o completa el ingreso. */
export function useVerificarCodigo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ factorId, codigo }: { factorId: string; codigo: string }) => {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code: codigo.replace(/\s/g, ""),
      });
      if (error) throw error;
    },
    // La sesión cambió de nivel: todo lo que dependía de ser admin se vuelve a pedir.
    onSuccess: () => qc.invalidateQueries(),
  });
}

/** Desactiva el segundo factor (requiere una sesión que ya dio el código). */
export function useQuitarFactor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (factorId: string) => {
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) throw error;
      // Renueva el token para que deje de decir aal2 con un factor que ya no existe.
      await supabase.auth.refreshSession();
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: CLAVE }),
  });
}

/** Mensaje para un código incorrecto o vencido. */
export function mensajeErrorMfa(err: unknown): string {
  const msg = (err as { message?: string } | null)?.message?.toLowerCase() ?? "";
  if (msg.includes("invalid") || msg.includes("expired"))
    return "El código no es válido o ya venció. Escribe el que muestra ahora tu app.";
  return "No pudimos comprobar el código. Inténtalo de nuevo.";
}
