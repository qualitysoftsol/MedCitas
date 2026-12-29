import {
  Briefcase,
  BookOpen,
  BookUser,
  CalendarDays,
  CalendarPlus,
  ClipboardList,
  FileText,
  FileUp,
  House,
  LayoutDashboard,
  MessagesSquare,
  Percent,
  Receipt,
  Settings2,
  ShieldCheck,
  UserRound,
  Users,
  Wallet,
} from "lucide-react";
import type { Profile } from "@/lib/database.types";

// Opciones del menú lateral de cada rol. Esta lista define qué opciones
// existen y su valor por defecto; el admin cambia nombre, descripción, orden
// y visibilidad desde "Menús por rol" (tabla menus_rol, migración 027).
// Una opción nueva que se agregue aquí aparece al final y visible.

export type Rol = Profile["role"];
export type RolConfigurable = Exclude<Rol, "admin">;

export const ROLES_CONFIGURABLES: RolConfigurable[] = ["ips", "empresa", "particular"];

export interface NavItem {
  /** Ruta; también es la clave en menus_rol. */
  to: string;
  title: string;
  descripcion: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Muestra el número de mensajes sin leer. */
  mensajes?: boolean;
  /** Página de Inicio del rol: si el admin no la ha ordenado, va de primera. */
  inicio?: boolean;
}

export const MENU_POR_DEFECTO: Record<Rol, NavItem[]> = {
  ips: [
    {
      to: "/app/ips",
      title: "Inicio",
      descripcion: "Agenda del día y pendientes",
      icon: House,
      inicio: true,
    },
    {
      to: "/app/ips/calendario",
      title: "Calendario",
      descripcion: "Horarios disponibles por servicio",
      icon: CalendarDays,
    },
    {
      to: "/app/ips/citas",
      title: "Citas agendadas",
      descripcion: "Citas solicitadas por empresas y particulares",
      icon: ClipboardList,
    },
    {
      to: "/app/ips/resultados",
      title: "Cargar resultados",
      descripcion: "Resultado del examen de cada persona atendida",
      icon: FileUp,
    },
    {
      to: "/app/ips/pagos",
      title: "Pagos",
      descripcion: "Lo que la plataforma te paga cada mes",
      icon: Wallet,
    },
    {
      to: "/app/ips/mensajes",
      title: "Mensajes",
      descripcion: "Conversaciones por tema con el administrador",
      icon: MessagesSquare,
      mensajes: true,
    },
  ],
  empresa: [
    {
      to: "/app/empresa",
      title: "Inicio",
      descripcion: "Resumen de citas, resultados y facturas",
      icon: House,
      inicio: true,
    },
    {
      to: "/app/empresa/solicitar",
      title: "Solicitar cita",
      descripcion: "Agendar evaluaciones a uno o varios empleados",
      icon: CalendarPlus,
    },
    {
      to: "/app/empresa/citas",
      title: "Mis citas",
      descripcion: "Citas de empleados y próximas visitas",
      icon: CalendarDays,
    },
    {
      to: "/app/empresa/resultados",
      title: "Resultados",
      descripcion: "Certificados de aptitud",
      icon: FileText,
    },
    {
      to: "/app/empresa/empleados",
      title: "Mis empleados",
      descripcion: "Directorio de empleados a agendar",
      icon: Users,
    },
    {
      to: "/app/empresa/cargos",
      title: "Cargos",
      descripcion: "Cargos y énfasis que definen las pruebas",
      icon: Briefcase,
    },
    {
      to: "/app/empresa/facturas",
      title: "Facturas",
      descripcion: "Facturas mensuales y pagos",
      icon: Receipt,
    },
    {
      to: "/app/empresa/mensajes",
      title: "Mensajes",
      descripcion: "Datos de citas y resultados con el administrador",
      icon: MessagesSquare,
      mensajes: true,
    },
  ],
  particular: [
    {
      to: "/app/particular",
      title: "Inicio",
      descripcion: "Resumen de tus citas y resultados",
      icon: House,
      inicio: true,
    },
    {
      to: "/app/particular/solicitar",
      title: "Solicitar cita",
      descripcion: "Agenda un examen en pocos pasos",
      icon: CalendarPlus,
    },
    {
      to: "/app/particular/citas",
      title: "Mis citas",
      descripcion: "Consulta y gestiona tus citas",
      icon: CalendarDays,
    },
    {
      to: "/app/particular/resultados",
      title: "Mis resultados",
      descripcion: "Revisa y descarga tus exámenes",
      icon: FileText,
    },
    {
      to: "/app/particular/mensajes",
      title: "Mensajes",
      descripcion: "Datos de tus citas y resultados con el administrador",
      icon: MessagesSquare,
      mensajes: true,
    },
  ],
  // El menú del admin no se configura.
  admin: [
    { to: "/app/admin", title: "Panel", descripcion: "", icon: LayoutDashboard },
    { to: "/app/admin/directorio", title: "Directorio", descripcion: "", icon: BookUser },
    { to: "/app/admin/citas", title: "Citas", descripcion: "", icon: ClipboardList },
    { to: "/app/admin/catalogos", title: "Catálogos", descripcion: "", icon: BookOpen },
    { to: "/app/admin/comisiones", title: "Comisiones", descripcion: "", icon: Percent },
    { to: "/app/admin/facturacion", title: "Facturación", descripcion: "", icon: Receipt },
    {
      to: "/app/admin/mensajes",
      title: "Mensajes",
      descripcion: "",
      icon: MessagesSquare,
      mensajes: true,
    },
    { to: "/app/admin/menus", title: "Menús por rol", descripcion: "", icon: ShieldCheck },
    { to: "/app/admin/configuracion", title: "Configuración", descripcion: "", icon: Settings2 },
  ],
};

/** "Mi perfil": fijo, siempre visible y al final, en el grupo "Cuenta". */
export const MENU_CUENTA: NavItem[] = [
  {
    to: "/app/perfil",
    title: "Mi perfil",
    descripcion: "Datos de la cuenta y contraseña",
    icon: UserRound,
  },
];

/** Fila de menus_rol. */
export interface FilaMenu {
  rol: RolConfigurable;
  clave: string;
  titulo: string;
  descripcion: string | null;
  orden: number;
  visible: boolean;
}

export interface OpcionMenu extends NavItem {
  visible: boolean;
}

/**
 * Aplica lo guardado por el admin al menú por defecto. Las filas de opciones
 * que ya no existen se ignoran; las opciones sin fila van al final, visibles,
 * salvo la de Inicio, que va de primera.
 */
export function aplicarMenu(rol: Rol, filas: FilaMenu[] | undefined): OpcionMenu[] {
  const porClave = new Map((filas ?? []).map((f) => [f.clave, f]));
  return MENU_POR_DEFECTO[rol]
    .map((d, i) => {
      const f = porClave.get(d.to);
      return {
        opcion: {
          ...d,
          title: f?.titulo ?? d.title,
          descripcion: f ? (f.descripcion ?? "") : d.descripcion,
          visible: f?.visible ?? true,
        },
        orden: f ? f.orden : d.inicio ? -1 : 10_000 + i,
      };
    })
    .sort((a, b) => a.orden - b.orden)
    .map((x) => x.opcion);
}

/**
 * ¿Se puede abrir esta ruta? Una opción oculta en "Menús por rol" queda
 * bloqueada; las páginas que no son opción del menú (p. ej. el pago) siempre
 * se pueden abrir. Acepta rutas con parámetros: "/app/ips/mensajes?c=…".
 */
export function rutaVisible(opciones: OpcionMenu[], to: string): boolean {
  const ruta = to.split(/[?#]/)[0].replace(/(.)\/+$/, "$1");
  const opcion = opciones.find((o) => o.to === ruta);
  return !opcion || opcion.visible;
}

/**
 * Primera página visible del rol: a dónde llega al iniciar sesión. Sin
 * opciones visibles va a Mi perfil (una oculta está bloqueada y haría un ciclo
 * de redirecciones).
 */
export function paginaInicial(rol: Rol, filas: FilaMenu[] | undefined): string {
  return aplicarMenu(rol, filas).find((o) => o.visible)?.to ?? "/app/perfil";
}
