import { useEffect, useSyncExternalStore } from "react";

// Pantallas que piden ocultar el botón flotante de WhatsApp mientras se
// muestran (p. ej. el paso "Confirmar y pagar"). Solo aplica si el admin
// activó "Ocultar el botón en los pasos de pago" en Configuración.

let pedidos = 0;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

/** Llamar con `true` mientras la pantalla esté en un paso de pago. */
export function useOcultarWhatsApp(ocultar: boolean) {
  useEffect(() => {
    if (!ocultar) return;
    pedidos++;
    avisar();
    return () => {
      pedidos--;
      avisar();
    };
  }, [ocultar]);
}

export function useWhatsAppOcultoPorPantalla(): boolean {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    () => pedidos > 0,
    () => false,
  );
}

/** Rutas que son pago de principio a fin. */
export const RUTAS_DE_PAGO = ["/app/particular/pago"];
