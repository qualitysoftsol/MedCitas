import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
  useRouterState,
} from "@tanstack/react-router";
import { type ReactNode } from "react";
import WhatsAppButton from "../components/WhatsAppButton";
import appCss from "../styles.css?url";
import { StoreProvider } from "@/lib/store";
import { AuthProvider } from "@/lib/auth-context";
import { Toaster } from "@/components/ui/sonner";
import { errorMessage } from "@/lib/utils";
import { useConfiguracion } from "@/lib/hooks/useConfiguracion";
import { RUTAS_DE_PAGO, useWhatsAppOcultoPorPantalla } from "@/lib/whatsapp";

/** Botón "Escríbenos": número, mensaje y si se oculta al pagar vienen de Configuración. */
function WhatsAppFlotante() {
  const { config } = useConfiguracion();
  const ruta = useRouterState({ select: (r) => r.location.pathname });
  const pedidoPorPantalla = useWhatsAppOcultoPorPantalla();
  const enPago = pedidoPorPantalla || RUTAS_DE_PAGO.some((r) => ruta.startsWith(r));
  if (config.whatsapp_ocultar_pago && enPago) return null;
  return <WhatsAppButton phoneNumber={config.whatsapp_numero} message={config.whatsapp_mensaje} />;
}

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <p className="mt-2 text-sm text-muted-foreground">Página no encontrada.</p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            Ir al inicio
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error }: ErrorComponentProps) {
  console.error(error);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">Ocurrió un error</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {errorMessage(error) ?? "Inténtalo de nuevo en unos minutos."}
        </p>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "theme-color", content: "#0f7a74" },
      { title: "MedCitas — Gestión de exámenes médicos ocupacionales" },
      {
        name: "description",
        content:
          "Plataforma móvil para gestionar citas de exámenes médicos ocupacionales entre IPS y empresas en Colombia.",
      },
      { property: "og:title", content: "MedCitas — Gestión de exámenes médicos" },
      {
        property: "og:description",
        content: "Agenda, gestiona y consulta resultados de exámenes médicos ocupacionales.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap",
      },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <StoreProvider>
          <Outlet />
          <Toaster richColors position="top-center" />
          <WhatsAppFlotante />
        </StoreProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
