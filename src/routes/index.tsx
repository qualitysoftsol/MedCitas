import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { useFilasMenu } from "@/lib/hooks/useMenus";
import { paginaInicial } from "@/lib/menus";

export const Route = createFileRoute("/")({
  component: Index,
});

/** Lleva a cada usuario a la primera opción visible de su menú. */
function Index() {
  const { profile, loading } = useAuth();
  const filas = useFilasMenu(profile?.role);
  if (loading) return null;
  if (!profile) return <Navigate to="/auth" />;
  if (profile.role === "admin") return <Navigate to="/app/admin" />;
  // Si la consulta falla, paginaInicial usa el menú por defecto.
  if (filas.isLoading) return null;
  return <Navigate to={paginaInicial(profile.role, filas.data)} />;
}
