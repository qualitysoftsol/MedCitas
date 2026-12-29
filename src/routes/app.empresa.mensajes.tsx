import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { PaginaMensajes } from "@/components/mensajes/Mensajes";

export const Route = createFileRoute("/app/empresa/mensajes")({
  validateSearch: (s: Record<string, unknown>) => ({
    c: typeof s.c === "string" ? s.c : undefined,
  }),
  component: EmpresaMensajes,
});

function EmpresaMensajes() {
  const { c } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <PaginaMensajes
      lado="empresa"
      conversacionId={c}
      onSeleccionar={(id) => navigate({ search: { c: id } })}
    />
  );
}
