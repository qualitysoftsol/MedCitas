import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { PaginaMensajes } from "@/components/mensajes/Mensajes";

export const Route = createFileRoute("/app/particular/mensajes")({
  validateSearch: (s: Record<string, unknown>) => ({
    c: typeof s.c === "string" ? s.c : undefined,
  }),
  component: ParticularMensajes,
});

function ParticularMensajes() {
  const { c } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <PaginaMensajes
      lado="particular"
      conversacionId={c}
      onSeleccionar={(id) => navigate({ search: { c: id } })}
    />
  );
}
