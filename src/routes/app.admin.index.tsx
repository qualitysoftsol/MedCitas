import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  ClipboardList,
  FileCheck2,
  LayoutDashboard,
  Stethoscope,
  User,
} from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { StatCard } from "@/components/app/StatCard";
import { supabase } from "@/lib/supabase";
import { useCuentas } from "@/lib/hooks/useDirectorio";

export const Route = createFileRoute("/app/admin/")({
  component: AdminDashboard,
});

/** Citas confirmadas, próximas y canceladas (conteo_citas_admin, migración 032). */
function useConteoCitas() {
  return useQuery({
    queryKey: ["admin", "conteo", "citas"],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)("conteo_citas_admin");
      if (error) throw error;
      const fila = (data as { confirmadas: number; proximas: number; canceladas: number }[])[0];
      return {
        confirmadas: Number(fila?.confirmadas ?? 0),
        proximas: Number(fila?.proximas ?? 0),
        canceladas: Number(fila?.canceladas ?? 0),
      };
    },
  });
}

/** Número de filas de una tabla sin traerlas (HEAD + count). */
function useConteo(tabla: "resultados") {
  return useQuery({
    queryKey: ["admin", "conteo", tabla],
    queryFn: async () => {
      const { count, error } = await supabase
        .from(tabla)
        .select("id", { count: "exact", head: true });
      if (error) throw error;
      return count ?? 0;
    },
  });
}

/** Panel: solo indicadores. Las listas de cuentas están en Directorio. */
function AdminDashboard() {
  const { data: cuentas = [], isLoading } = useCuentas();
  const citas = useConteoCitas();
  const resultados = useConteo("resultados");

  const contar = (rol: string) => cuentas.filter((c) => c.role === rol).length;

  return (
    <div className="space-y-6">
      <PageHeader icon={LayoutDashboard} title="Panel" description="Resumen de la plataforma." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="IPS registradas"
          value={contar("ips")}
          icon={Stethoscope}
          loading={isLoading}
        />
        <StatCard
          label="Empresas registradas"
          value={contar("empresa")}
          icon={Building2}
          loading={isLoading}
        />
        <StatCard
          label="Particulares"
          value={contar("particular")}
          icon={User}
          loading={isLoading}
        />
        <StatCard
          label="Citas confirmadas"
          value={citas.data?.confirmadas ?? 0}
          icon={ClipboardList}
          tone="info"
          loading={citas.isLoading}
          hint={
            citas.data
              ? `${citas.data.proximas} próximas · ${citas.data.canceladas} canceladas`
              : undefined
          }
        />
        <StatCard
          label="Resultados cargados"
          value={resultados.data ?? 0}
          icon={FileCheck2}
          tone="success"
          loading={resultados.isLoading}
        />
      </div>
    </div>
  );
}
