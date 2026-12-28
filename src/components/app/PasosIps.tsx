import { Link } from "@tanstack/react-router";
import { CheckCircle2, ChevronRight, Circle, Rocket } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { Profile, Slot } from "@/lib/database.types";
import { useMisPrecios } from "@/lib/hooks/usePrecios";
import { useServicios } from "@/lib/hooks/useCatalogos";
import { useIpsFotos } from "@/lib/hooks/useIpsFotos";
import { useRutaVisible } from "@/lib/hooks/useMenus";
import { diasHasta } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Paso {
  titulo: string;
  texto: string;
  hecho: boolean;
  to?: "/app/perfil" | "/app/ips/calendario";
  opcional?: boolean;
}

/**
 * Lo que le falta a la IPS para recibir citas (punto 16 de la revisión). Sin
 * servicios con precio y sin horarios no aparece en Solicitar cita. Se oculta
 * cuando todo está listo.
 */
export function PasosIps({ profile, slots }: { profile: Profile; slots: Slot[] | undefined }) {
  const puedeVer = useRutaVisible();
  const { data: precios, isLoading: preciosLoading } = useMisPrecios(profile.id);
  const { data: catalogo = [], isLoading: catalogoLoading } = useServicios();
  const { data: fotos, isLoading: fotosLoading } = useIpsFotos(profile.id);
  if (preciosLoading || catalogoLoading || fotosLoading || !slots) return null;

  const ofrecidos = profile.servicios ?? [];
  const sinPrecio = ofrecidos.filter((nombre) => {
    const s = catalogo.find((c) => c.nombre === nombre);
    return s != null && !precios?.get(s.id);
  });
  const horariosFuturos = slots.some((s) => !s.taken && diasHasta(s.fecha) >= 0);

  const pasos: Paso[] = [
    {
      titulo: "Aprobación de la cuenta",
      texto: profile.activa
        ? "El administrador verificó tu NIT y tu código REPS."
        : profile.aprobada_at
          ? "Tu cuenta está inactiva. Escríbele al administrador."
          : "El administrador está verificando tu NIT y tu código REPS.",
      hecho: !!profile.activa,
    },
    {
      titulo: "Dirección y ubicación",
      texto: "Para que los pacientes te encuentren en el mapa.",
      hecho: !!profile.direccion?.trim() && profile.lat != null && profile.lng != null,
      to: "/app/perfil",
    },
    {
      titulo: "Servicios que ofreces",
      texto: "Las pruebas que hace tu IPS.",
      hecho: ofrecidos.length > 0,
      to: "/app/perfil",
    },
    {
      titulo: "Precio de cada servicio",
      texto:
        sinPrecio.length > 0
          ? `Faltan: ${sinPrecio.join(", ")}.`
          : "Sin precio, un servicio no se puede agendar.",
      hecho: ofrecidos.length > 0 && sinPrecio.length === 0,
      to: "/app/perfil",
    },
    {
      titulo: "Horarios disponibles",
      texto: "Publica horarios en el calendario para recibir citas.",
      hecho: horariosFuturos,
      to: "/app/ips/calendario",
    },
    {
      titulo: "Fotos de tu IPS",
      texto: "Recomendado: ayudan a que te elijan.",
      hecho: (fotos?.length ?? 0) > 0,
      to: "/app/perfil",
      opcional: true,
    },
  ];

  const listos = pasos.filter((p) => p.hecho).length;
  if (listos === pasos.length) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Rocket className="size-5 text-accent-foreground" aria-hidden /> Para empezar a recibir
          citas
        </CardTitle>
        <CardDescription>
          {listos} de {pasos.length} pasos listos
        </CardDescription>
        <Progress
          value={(listos / pasos.length) * 100}
          className="mt-2 h-2"
          aria-label={`${listos} de ${pasos.length} pasos listos`}
        />
      </CardHeader>
      <CardContent>
        <ol className="space-y-1">
          {pasos.map((p) => {
            const Icono = p.hecho ? CheckCircle2 : Circle;
            const contenido = (
              <>
                <Icono
                  className={cn(
                    "mt-0.5 size-5 shrink-0",
                    p.hecho ? "text-success-foreground" : "text-muted-foreground",
                  )}
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block text-sm font-semibold",
                      p.hecho && "text-muted-foreground",
                    )}
                  >
                    {p.titulo}
                    {p.opcional && <span className="font-normal"> (opcional)</span>}
                    <span className="sr-only">{p.hecho ? ": listo" : ": pendiente"}</span>
                  </span>
                  {!p.hecho && (
                    <span className="block text-[13px] text-muted-foreground">{p.texto}</span>
                  )}
                </span>
              </>
            );
            const destino = !p.hecho && p.to && puedeVer(p.to) ? p.to : null;
            return (
              <li key={p.titulo}>
                {destino ? (
                  <Link
                    to={destino}
                    className="flex items-start gap-3 rounded-lg p-2 hover:bg-muted focus-visible:bg-muted"
                  >
                    {contenido}
                    <ChevronRight
                      className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                  </Link>
                ) : (
                  <div className="flex items-start gap-3 p-2">{contenido}</div>
                )}
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
