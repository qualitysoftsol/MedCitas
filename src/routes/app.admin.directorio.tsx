import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { BookUser, Plus } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { CuentaEditor } from "@/components/directorio/CuentaEditor";
import {
  EmpresasLista,
  IpsLista,
  ParticularesLista,
  UsuariosLista,
} from "@/components/directorio/Listas";
import { NuevaCuentaDialog } from "@/components/directorio/NuevaCuentaDialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useServicios } from "@/lib/hooks/useCatalogos";
import {
  useCitasConteo,
  useCuentas,
  useFotosConteo,
  usePreciosTodos,
  useUsuariosAuth,
} from "@/lib/hooks/useDirectorio";
import { useComisiones } from "@/lib/hooks/usePrecios";

export const Route = createFileRoute("/app/admin/directorio")({
  component: AdminDirectorio,
});

type Pestana = "ips" | "empresa" | "particular" | "usuarios";

const NUEVA: Record<Exclude<Pestana, "usuarios">, string> = {
  ips: "Nueva IPS",
  empresa: "Nueva empresa",
  particular: "Nuevo particular",
};

function AdminDirectorio() {
  const { data: cuentas = [], isLoading } = useCuentas();
  const { data: catalogo = [] } = useServicios();
  const { data: comisiones = [] } = useComisiones();
  const { data: precios = new Map() } = usePreciosTodos();
  const { data: fotos = new Map() } = useFotosConteo();
  const { data: citas = new Map() } = useCitasConteo();
  const usuariosQ = useUsuariosAuth();

  const [pestana, setPestana] = useState<Pestana>("ips");
  const [abierta, setAbierta] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);

  const ips = cuentas.filter((c) => c.role === "ips");
  const empresas = cuentas.filter((c) => c.role === "empresa");
  const particulares = cuentas.filter((c) => c.role === "particular");
  const cuentaAbierta = cuentas.find((c) => c.id === abierta) ?? null;
  const nombrePorId = (id: string) => cuentas.find((c) => c.id === id)?.nombre;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={BookUser}
        title="Directorio"
        description="IPS, empresas, particulares y sus accesos: aquí se crean, editan y desactivan."
        actions={
          pestana !== "usuarios" && (
            <Button onClick={() => setCreando(true)}>
              <Plus /> {NUEVA[pestana]}
            </Button>
          )
        }
      />

      <Tabs value={pestana} onValueChange={(v) => setPestana(v as Pestana)}>
        <TabsList className="mb-4 flex-wrap">
          <TabsTrigger value="ips">IPS · {ips.length}</TabsTrigger>
          <TabsTrigger value="empresa">Empresas · {empresas.length}</TabsTrigger>
          <TabsTrigger value="particular">Particulares · {particulares.length}</TabsTrigger>
          <TabsTrigger value="usuarios">Usuarios</TabsTrigger>
        </TabsList>

        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : (
          <>
            <TabsContent value="ips">
              <IpsLista
                ips={ips}
                catalogo={catalogo}
                precios={precios}
                fotos={fotos}
                seleccionada={abierta}
                onAbrir={setAbierta}
              />
            </TabsContent>
            <TabsContent value="empresa">
              <EmpresasLista
                empresas={empresas}
                citas={citas}
                usuarios={usuariosQ.data}
                seleccionada={abierta}
                onAbrir={setAbierta}
              />
            </TabsContent>
            <TabsContent value="particular">
              <ParticularesLista
                particulares={particulares}
                citas={citas}
                usuarios={usuariosQ.data}
                seleccionada={abierta}
                onAbrir={setAbierta}
              />
            </TabsContent>
            <TabsContent value="usuarios">
              <UsuariosLista
                cuentas={cuentas}
                usuarios={usuariosQ.data}
                cargando={usuariosQ.isLoading}
                error={usuariosQ.error}
                seleccionada={abierta}
                onAbrir={setAbierta}
              />
            </TabsContent>
          </>
        )}
      </Tabs>

      {cuentaAbierta && (
        <CuentaEditor
          key={cuentaAbierta.id}
          cuenta={cuentaAbierta}
          catalogo={catalogo}
          comisiones={comisiones}
          nombrePorId={nombrePorId}
          onClose={() => setAbierta(null)}
        />
      )}

      {creando && pestana !== "usuarios" && (
        <NuevaCuentaDialog
          rol={pestana}
          catalogo={catalogo}
          onClose={() => setCreando(false)}
          onCreada={(id) => {
            setCreando(false);
            setAbierta(id);
          }}
        />
      )}
    </div>
  );
}
