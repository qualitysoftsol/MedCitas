import { useMutation } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/database.types";

export function useUpdateProfile() {
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Profile> }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.from("profiles") as any).update(patch).eq("id", id);
      if (error) throw error;
    },
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: async (newPassword: string) => {
      // También quita el aviso de contraseña temporal (cuentas que crea el admin).
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
        data: { debe_cambiar_password: false },
      });
      if (error) throw error;
    },
  });
}
