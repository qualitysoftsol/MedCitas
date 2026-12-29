export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          role: "admin" | "ips" | "empresa" | "particular";
          nombre: string;
          telefono: string | null;
          direccion: string | null;
          descripcion: string | null;
          nit: string | null;
          cedula: string | null;
          departamento: string | null;
          ciudad: string | null;
          lat: number | null;
          lng: number | null;
          rut_url: string | null;
          camara_comercio_url: string | null;
          contacto_rrhh_telefono: string | null;
          contacto_rrhh_email: string | null;
          contacto_contabilidad_telefono: string | null;
          contacto_contabilidad_email: string | null;
          servicios: string[] | null;
          /** Empresas: días para pagar cada factura (migración 022). Solo el admin lo cambia. */
          dias_credito: number;
          /** IPS: false = no aparece en Solicitar cita ni recibe citas nuevas (migración 026). Solo el admin lo cambia. */
          activa: boolean;
          /** IPS: código de habilitación del REPS (migración 031). Solo el admin lo cambia. */
          codigo_reps: string | null;
          /** IPS: cuándo la aprobó el admin; null = por aprobar (migración 031). */
          aprobada_at: string | null;
          /** Cuándo aceptó la política de datos al registrarse (migración 031). */
          politica_aceptada_at: string | null;
          /** Empresa: cuándo declaró tener la autorización de sus empleados (migración 031). */
          autorizacion_empleados_at: string | null;
          /** Última edición del perfil y quién la hizo (migración 026). */
          editado_at: string | null;
          editado_por: string | null;
          created_at: string;
        };
        Insert: Omit<
          Database["public"]["Tables"]["profiles"]["Row"],
          | "created_at"
          | "dias_credito"
          | "activa"
          | "editado_at"
          | "editado_por"
          | "codigo_reps"
          | "aprobada_at"
          | "politica_aceptada_at"
          | "autorizacion_empleados_at"
        > & { codigo_reps?: string | null };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Insert"]>;
      };
      ips_fotos: {
        Row: {
          id: string;
          ips_id: string;
          url: string;
          orden: number;
          created_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["ips_fotos"]["Row"], "id" | "created_at">;
        Update: Partial<Database["public"]["Tables"]["ips_fotos"]["Insert"]>;
      };
      slots: {
        Row: {
          id: string;
          ips_id: string;
          fecha: string;
          hora: string;
          /** null = cupo para cualquier evaluación (migración 020). Los horarios antiguos conservan su servicio. */
          servicio: string | null;
          ciudad: string;
          taken: boolean;
          created_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["slots"]["Row"], "id" | "created_at" | "taken">;
        Update: Partial<Database["public"]["Tables"]["slots"]["Row"]>;
      };
      appointments: {
        Row: {
          id: string;
          slot_id: string;
          ips_id: string;
          solicitante_id: string;
          empleado_nombre: string;
          empleado_cedula: string;
          tipo_examen: string;
          /** Código del tipo de evaluación (migración 019). Si no se envía, lo completa un trigger desde tipo_examen. */
          tipo_evaluacion: string | null;
          fecha: string;
          hora: string;
          ciudad: string;
          /** Resumen de las pruebas de la cita ("Evaluación médica ocupacional, Audiometría"). */
          servicio: string;
          /** "no_asistio": la IPS registró que el paciente no fue (migración 032). Se cobra y se paga igual. */
          estado:
            "pendiente_pago" | "agendada" | "atendida" | "cancelada" | "expirada" | "no_asistio";
          /** Datos que pide el tipo de evaluación (migración 020). */
          datos_evaluacion: Record<string, unknown>;
          /** Nombres de los énfasis al momento de agendar. */
          enfasis: string[] | null;
          cargo: string | null;
          /** Particulares: cuándo aceptó la política de datos (migración 021). */
          politica_aceptada_at: string | null;
          /** Empresas: empleado del directorio y si se le avisa por correo (migración 022). */
          empleado_id: string | null;
          avisar_empleado: boolean;
          /** Horas antes de la cita hasta las que el particular puede cancelar, vigentes al crearla (migración 028). null = 12. */
          horas_cancelacion: number | null;
          /** Cuándo se envió el recordatorio de 24 h (migración 028). */
          recordatorio_enviado_at: string | null;
          /** Cancelación (cancelar_cita, migración 032): motivo, quién y cuándo. */
          motivo_cancelacion: string | null;
          cancelada_por: string | null;
          cancelada_at: string | null;
          /** Última vez que se reprogramó (reprogramar_cita, migración 032). */
          reprogramada_at: string | null;
          created_at: string;
        };
        // Se crean con las funciones agendar_cita_empresa, agendar_lote_empresa y crear_cita_interna.
        Insert: never;
        Update: Partial<Database["public"]["Tables"]["appointments"]["Row"]>;
      };
      resultados: {
        Row: {
          id: string;
          appointment_id: string;
          solicitante_id: string;
          ips_id: string;
          empleado_nombre: string;
          empleado_cedula: string;
          fecha: string;
          /** Vacío desde la migración 031: el diagnóstico está en resultados_diagnostico. */
          diagnostico: string;
          apto: "apto" | "apto_restricciones" | "no_apto";
          observaciones: string;
          pdf_url: string;
          /** Corrección (corregir_resultado, migración 032): versión actual, cuándo y por qué. */
          version: number;
          corregido_at: string | null;
          motivo_correccion: string | null;
          created_at: string;
        };
        Insert: Omit<
          Database["public"]["Tables"]["resultados"]["Row"],
          "id" | "created_at" | "pdf_url" | "version" | "corregido_at" | "motivo_correccion"
        > & { pdf_url?: string };
        Update: Partial<Database["public"]["Tables"]["resultados"]["Row"]>;
      };
      /** Diagnóstico privado: lo leen la IPS, el admin y el paciente Particular (migración 031). */
      /** Versiones anteriores de un resultado: solo la IPS y el admin (migración 032). */
      resultados_versiones: {
        Row: {
          id: string;
          resultado_id: string;
          version: number;
          apto: "apto" | "apto_restricciones" | "no_apto";
          observaciones: string;
          diagnostico: string;
          pdf_url: string | null;
          fecha: string | null;
          motivo: string;
          corregido_por: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
      };
      resultados_diagnostico: {
        Row: {
          resultado_id: string;
          diagnostico: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          tipo:
            | "cita_agendada"
            | "cita_cancelada"
            | "resultado_cargado"
            | "mensaje_nuevo"
            | "ips_por_aprobar"
            | "ips_aprobada"
            | "cita_reprogramada"
            | "cita_no_asistio"
            | "resultado_corregido";
          titulo: string;
          mensaje: string;
          read: boolean;
          /** Ruta a la que lleva el aviso, p. ej. '/app/ips/mensajes?c=…' (migración 024). */
          enlace: string | null;
          created_at: string;
        };
        Insert: Omit<
          Database["public"]["Tables"]["notifications"]["Row"],
          "id" | "created_at" | "read" | "enlace"
        > & { enlace?: string | null };
        Update: Partial<Database["public"]["Tables"]["notifications"]["Row"]>;
      };
      // Catálogos de evaluación (migración 019).
      lineas_servicio: {
        Row: {
          id: string;
          nombre: string;
          descripcion: string | null;
          activo: boolean;
          created_at: string;
        };
        Insert: { nombre: string; descripcion?: string | null; activo?: boolean };
        Update: Partial<{ nombre: string; descripcion: string | null; activo: boolean }>;
      };
      servicios: {
        Row: {
          id: string;
          nombre: string;
          tipo: TipoServicio | null;
          preparacion: string | null;
          indicaciones: string | null;
          duracion_min: number | null;
          created_at: string;
        };
        // Se escriben con la función guardar_servicio, que también guarda las líneas.
        Insert: never;
        Update: never;
      };
      servicio_lineas: {
        Row: { servicio_id: string; linea_id: string };
        Insert: { servicio_id: string; linea_id: string };
        Update: never;
      };
      tipos_evaluacion: {
        Row: {
          id: string;
          codigo: string;
          nombre: string;
          descripcion: string | null;
          regla: string | null;
          indicaciones: string | null;
          roles_permitidos: string[];
          orden: number | null;
          created_at: string;
        };
        // Fijos: solo se actualizan.
        Insert: never;
        Update: Partial<{
          nombre: string;
          descripcion: string | null;
          regla: string | null;
          indicaciones: string | null;
          roles_permitidos: string[];
        }>;
      };
      enfasis: {
        Row: {
          id: string;
          nombre: string;
          exclusivo: boolean;
          orden: number | null;
          created_at: string;
        };
        Insert: { nombre: string; exclusivo?: boolean; orden?: number | null };
        Update: Partial<{ nombre: string; exclusivo: boolean; orden: number | null }>;
      };
      enfasis_servicios: {
        Row: { enfasis_id: string; servicio_id: string };
        Insert: { enfasis_id: string; servicio_id: string };
        Update: never;
      };
      precios_ips: {
        Row: { ips_id: string; servicio_id: string; precio: number; updated_at: string };
        Insert: { ips_id: string; servicio_id: string; precio: number; updated_at?: string };
        Update: Partial<{ precio: number; updated_at: string }>;
      };
      configuracion: {
        // Migración 028: una sola fila (id = true) con reglas y textos editables.
        Row: {
          id: boolean;
          minutos_reserva: number;
          horas_cancelacion: number;
          max_filas_archivo: number;
          empleados_por_dia: number;
          whatsapp_numero: string;
          whatsapp_mensaje: string;
          whatsapp_ocultar_pago: boolean;
          texto_privacidad: string;
          subtitulo_solicitar: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: never;
        Update: Partial<
          Omit<
            Database["public"]["Tables"]["configuracion"]["Row"],
            "id" | "updated_at" | "updated_by"
          >
        >;
      };
      plantillas_mensaje: {
        // Migración 028: texto y canales de los mensajes a pacientes y empresas.
        Row: {
          clave: ClavePlantilla;
          texto: string;
          canales: CanalMensaje[];
          updated_at: string;
          updated_by: string | null;
        };
        Insert: never;
        Update: { texto?: string; canales?: CanalMensaje[] };
      };
      menus_rol: {
        // Migración 027: cambios del admin al menú lateral de cada rol.
        Row: {
          rol: "ips" | "empresa" | "particular";
          clave: string;
          titulo: string;
          descripcion: string | null;
          orden: number;
          visible: boolean;
          updated_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["menus_rol"]["Row"], "updated_at"> & {
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["menus_rol"]["Insert"]>;
      };
      comisiones: {
        Row: {
          id: string;
          ips_id: string | null;
          servicio_id: string | null;
          rol: "empresa" | "particular" | null;
          porcentaje: number;
          created_at: string;
        };
        Insert: {
          ips_id?: string | null;
          servicio_id?: string | null;
          rol?: "empresa" | "particular" | null;
          porcentaje: number;
        };
        Update: Partial<{ porcentaje: number }>;
      };
      // Pagos, reembolsos, facturas y liquidaciones (migración 018): el navegador
      // solo los lee; los escriben las Edge Functions y las funciones SQL.
      pagos: {
        Row: {
          id: string;
          appointment_id: string;
          solicitante_id: string;
          monto: number;
          moneda: string;
          estado: "pendiente" | "aprobado" | "rechazado" | "expirado";
          expira_at: string;
          rapyd_checkout_id: string | null;
          rapyd_payment_id: string | null;
          metodo: string | null;
          detalle: string | null;
          aprobado_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
      };
      reembolsos: {
        Row: {
          id: string;
          pago_id: string;
          monto: number;
          motivo: string;
          estado: "solicitado" | "en_proceso" | "completado" | "fallido" | "denegado";
          rapyd_refund_id: string | null;
          detalle: string | null;
          resuelto_por: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
      };
      facturas_empresa: {
        Row: {
          id: string;
          empresa_id: string;
          periodo: string;
          num_citas: number;
          total: number;
          estado: "pendiente" | "pagada";
          numero: string | null;
          pdf_path: string | null;
          pagada_at: string | null;
          /** Emisión + días de crédito de la empresa (migración 022). */
          vence_el: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: Partial<{
          estado: "pendiente" | "pagada";
          numero: string | null;
          pdf_path: string | null;
          pagada_at: string | null;
          updated_at: string;
        }>;
      };
      // Directorio de cada empresa (migración 022).
      cargos: {
        Row: { id: string; empresa_id: string; nombre: string; created_at: string };
        // Se escriben con la función guardar_cargo, que también guarda los énfasis.
        Insert: never;
        Update: never;
      };
      empleados: {
        Row: {
          id: string;
          empresa_id: string;
          tipo_doc: TipoDoc;
          numero: string;
          nombres: string;
          apellidos: string;
          cargo_id: string | null;
          celular: string | null;
          correo: string | null;
          created_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["empleados"]["Row"], "id" | "created_at">;
        Update: Partial<
          Omit<Database["public"]["Tables"]["empleados"]["Row"], "id" | "created_at" | "empresa_id">
        >;
      };
      facturas_empresa_items: {
        Row: { appointment_id: string; factura_id: string; valor: number };
        Insert: never;
        Update: never;
      };
      liquidaciones_ips: {
        Row: {
          id: string;
          ips_id: string;
          periodo: string;
          num_citas: number;
          total: number;
          estado: "pendiente" | "pagada";
          pagada_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: Partial<{
          estado: "pendiente" | "pagada";
          pagada_at: string | null;
          updated_at: string;
        }>;
      };
      liquidaciones_ips_items: {
        Row: { appointment_id: string; liquidacion_id: string; valor: number };
        Insert: never;
        Update: never;
      };
      // Mensajes del administrador con IPS, empresas y particulares (migraciones
      // 024 y 034): el navegador solo los lee; se escriben con
      // iniciar_conversacion, enviar_mensaje, marcar_conversacion_leida y
      // cambiar_estado_conversacion.
      conversaciones: {
        Row: {
          id: string;
          /** IPS, Empresa o Particular con quien conversa el admin (antes ips_id, migración 034). */
          cuenta_id: string;
          asunto: string;
          estado: "abierta" | "cerrada";
          creada_por: string;
          cerrada_por: string | null;
          cerrada_at: string | null;
          ultimo_mensaje_at: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
      };
      mensajes: {
        Row: {
          id: string;
          conversacion_id: string;
          autor_id: string;
          /** Lado que escribió: true = administrador, false = la cuenta de la conversación. */
          de_admin: boolean;
          cuerpo: string;
          appointment_id: string | null;
          resultado_id: string | null;
          /** Cuándo lo leyó el otro lado. */
          leido_at: string | null;
          correo_enviado_at: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
      };
      // Reseñas de las IPS (migración 029): una por cita atendida. La tabla solo
      // la leen el autor y el admin; se escribe con calificar_cita y moderar_resena.
      resenas: {
        Row: {
          id: string;
          appointment_id: string;
          ips_id: string;
          autor_id: string;
          autor_rol: "empresa" | "particular";
          estrellas: number;
          comentario: string | null;
          /** Oculta por el admin: no se muestra ni cuenta en el promedio. */
          oculta: boolean;
          oculta_por: string | null;
          oculta_at: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
      };
      /** Vista pública: reseñas visibles, sin el autor. */
      resenas_publicas: {
        Row: Pick<
          Database["public"]["Tables"]["resenas"]["Row"],
          "id" | "ips_id" | "autor_rol" | "estrellas" | "comentario" | "created_at"
        >;
        Insert: never;
        Update: never;
      };
      /** Vista pública: promedio (un decimal) y número de reseñas visibles de cada IPS. */
      ips_calificaciones: {
        Row: { ips_id: string; promedio: number; total: number };
        Insert: never;
        Update: never;
      };
    };
  };
};

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type IpsFoto = Database["public"]["Tables"]["ips_fotos"]["Row"];
export type Slot = Database["public"]["Tables"]["slots"]["Row"];
export type Appointment = Database["public"]["Tables"]["appointments"]["Row"];
export type Resultado = Database["public"]["Tables"]["resultados"]["Row"];
export type Notification = Database["public"]["Tables"]["notifications"]["Row"];
export type PrecioIps = Database["public"]["Tables"]["precios_ips"]["Row"];
export type Comision = Database["public"]["Tables"]["comisiones"]["Row"];
export type Pago = Database["public"]["Tables"]["pagos"]["Row"];
export type Reembolso = Database["public"]["Tables"]["reembolsos"]["Row"];
export type FacturaEmpresa = Database["public"]["Tables"]["facturas_empresa"]["Row"];
export type LiquidacionIps = Database["public"]["Tables"]["liquidaciones_ips"]["Row"];
export type Conversacion = Database["public"]["Tables"]["conversaciones"]["Row"];
export type Mensaje = Database["public"]["Tables"]["mensajes"]["Row"];
export type Resena = Database["public"]["Tables"]["resenas"]["Row"];
export type ResenaPublica = Database["public"]["Tables"]["resenas_publicas"]["Row"];
export type CalificacionIps = Database["public"]["Tables"]["ips_calificaciones"]["Row"];
export type LineaServicio = Database["public"]["Tables"]["lineas_servicio"]["Row"];
export type TipoEvaluacion = Database["public"]["Tables"]["tipos_evaluacion"]["Row"];

export type TipoServicio = "evaluacion_medica" | "prueba_complementaria" | "imagen" | "terapia";

export type ClavePlantilla =
  "cita_confirmada" | "recordatorio_24h" | "resultado_disponible" | "factura_emitida";
export type CanalMensaje = "whatsapp" | "sms" | "correo";
export type Configuracion = Database["public"]["Tables"]["configuracion"]["Row"];
export type PlantillaMensaje = Database["public"]["Tables"]["plantillas_mensaje"]["Row"];

/** Servicio con sus líneas (useServicios). */
export type Servicio = Database["public"]["Tables"]["servicios"]["Row"] & {
  lineas: Pick<LineaServicio, "id" | "nombre" | "activo">[];
};

export type TipoDoc = "CC" | "CE" | "TI" | "PA" | "PPT";
export type Empleado = Database["public"]["Tables"]["empleados"]["Row"];

/** Cargo de una empresa con sus énfasis (useCargos). */
export type Cargo = Database["public"]["Tables"]["cargos"]["Row"] & { enfasis_ids: string[] };

/** Énfasis con los servicios (pruebas) que suma (useEnfasis). */
export type Enfasis = Database["public"]["Tables"]["enfasis"]["Row"] & {
  servicio_ids: string[];
};
