import { FunnelStage, Platform } from './server/src/contrato/generacion';
import type { CopyParameters, CopyVariation, FeedbackExample } from './server/src/contrato/generacion';
// Contrato de la generación: una sola definición, compartida con el servidor
// (server/src/contrato/generacion.ts, sin imports). Ver spec-plataforma § 2.2.
export { FunnelStage, Platform } from './server/src/contrato/generacion';
export type {
  FeedbackExample,
  CopyParameters,
  CopyVariation,
  CampaignSpine,
  CoherenceReport,
  UsageReport,
  GenerationResponse,
} from './server/src/contrato/generacion';


export const FUNNEL_STAGE_DESCRIPTIONS: Record<FunnelStage, string> = {
  [FunnelStage.AWARENESS]: 'Dar a conocer la marca / problema',
  [FunnelStage.CONSIDERATION]: 'Educar, comparar, posicionar',
  [FunnelStage.CONVERSION]: 'Cerrar la compra / acción',
  [FunnelStage.RETENTION]: 'Reforzar valor post-compra'
};

export const PLATFORM_GROUPS: Record<string, Platform[]> = {
  Social: [
    Platform.INSTAGRAM_POST,
    Platform.INSTAGRAM_HISTORIA,
    Platform.INSTAGRAM_CARRUSEL,
    Platform.INSTAGRAM_REEL,
    Platform.TIKTOK,
    Platform.YOUTUBE
  ],
  Performance: [
    Platform.META_ADS,
    Platform.GOOGLE_ADS,
    Platform.GOOGLE_DISPLAY,
    Platform.RICH_MEDIA
  ],
  CRM: [
    Platform.EMAIL,
    Platform.WHATSAPP
  ],
  Engagement: [
    Platform.POP_UP,
    Platform.PUSH
  ],
  Audio: [
    Platform.CUNA_RADIO
  ]
};

/**
 * Rol DENTRO de un workspace. Un mismo usuario puede ser ADMIN en el workspace
 * de su empresa y MEMBER en el de un cliente: el rol viaja con la membresía,
 * no con el usuario.
 */
export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER';

export const canManageWorkspace = (role?: WorkspaceRole | null) =>
  role === 'OWNER' || role === 'ADMIN';

export const WORKSPACE_ROLE_LABELS: Record<WorkspaceRole, string> = {
  OWNER: 'Propietario',
  ADMIN: 'Administrador',
  MEMBER: 'Miembro'
};

/** Un workspace al que el usuario tiene acceso, con su rol en él. */
export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  plan?: string;
  role: WorkspaceRole;
  clientCount?: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  /** Rol en el workspace ACTIVO. Cambia al cambiar de workspace. */
  role: WorkspaceRole;
  workspaceId?: string | null;
  workspaceName?: string | null;
  /** Todos los workspaces donde tiene membresía. Alimenta el selector. */
  workspaces?: WorkspaceSummary[];
  /** ISO. Decide si una novedad le corresponde: a quien llega después, no. */
  createdAt?: string;
  /** Ids de `novedades.ts` que ya vio. Vive en el servidor, no en el navegador. */
  novedadesVistas?: string[];
  /** El workspace activo usa el marco de la plataforma por procesos (F0). Apagado, la app de siempre. */
  plataformaPorProcesos?: boolean;
  /** Por encima de los workspaces (decisión 27): ve Control y los costos. El servidor lo verifica en cada ruta. */
  superAdmin?: boolean;
  /** Sus funciones en el workspace activo (F1). `clientId` null = todas las marcas. */
  funciones?: { funcion: FuncionEquipo; clientId: string | null }[];
  /** El paso donde entra con la plataforma por procesos; null = el marco decide. */
  entorno?: 'ADN' | 'CDM' | 'COPY' | 'PRODUCCION' | 'IMPLEMENTACION' | null;
}

/** Una campaña con su proceso (`server/src/comun/proceso.ts`): el selector del encabezado y el Panorama. */
export interface CampanaEnProceso {
  id: string;
  nombre: string;
  marca: { id: string; nombre: string };
  pasos: PasoDeProceso[];
  enCurso: PasoDeProceso | null;
}

/** Un workspace visto desde Control: su interruptor, su gente y su gasto de IA del mes contra el plan. */
export interface WorkspaceDeControl {
  id: string;
  name: string;
  slug: string;
  plan: string;
  plataformaPorProcesos: boolean;
  /** Si su trabajo entra en Eficiencia y Uso (2026-11-26); apagado en prueba y capacitación. */
  cuentaEnMetricas: boolean;
  personas: number;
  marcas: number;
  gastoUsd: number;
  cuotaUsd: number;
}

export interface UsuarioDeControl {
  id: string;
  name: string;
  email: string;
  superAdmin: boolean;
  createdAt: string;
  membresias: { workspaceId: string; workspaceName: string; role: WorkspaceRole }[];
}

/**
 * Un paso del encabezado y cómo va en la campaña elegida, calculado por el servidor
 * (`server/src/comun/proceso.ts`). `neutro` = sin campaña: el paso solo navega.
 */
export interface PasoDeProceso {
  paso: 'marca' | 'cdm' | 'myvoice' | 'produccion' | 'implementacion';
  estado: 'hecho' | 'activo' | 'pendiente' | 'bloqueado' | 'neutro';
  texto?: string;
  falta?: string;
  quien?: { id: string; nombre: string };
  /** Todos los que pueden destrabarlo: los aprobadores de la campaña, o quienes montan. */
  quienes?: { id: string; nombre: string }[];
  avance?: { hechas: number; total: number };
}

/** Miembro de un workspace, tal como lo devuelve GET /workspace/members. */
/**
 * Qué hace una persona, que es un eje distinto de cuánto administra
 * (`WorkspaceRole`). Desde F1 (decisión 22) decide en qué pasos ACTÚA —ver,
 * ve todos— además de a quién se le avisa y quién aparece primero al asignar.
 */
export type FuncionEquipo = 'ESTRATEGIA' | 'PLANNING' | 'COPY' | 'DISENO' | 'TRAFFICKER' | 'COMMUNITY' | 'APROBACION';

export interface FuncionAsignada {
  id: string;
  funcion: FuncionEquipo;
  /** null = todas las marcas del workspace, que es el caso normal. */
  clientId: string | null;
  marca: string | null;
}

export const FUNCION_LABELS: Record<FuncionEquipo, string> = {
  ESTRATEGIA: 'Estrategia',
  PLANNING: 'Planning',
  TRAFFICKER: 'Trafficker',
  COMMUNITY: 'Community manager',
  COPY: 'Copy',
  DISENO: 'Diseño',
  APROBACION: 'Aprobación',
};

export const FUNCION_HINTS: Record<FuncionEquipo, string> = {
  ESTRATEGIA: 'Escribe y confirma el ADN de la marca',
  PLANNING: 'Arma el planning y la biblioteca de medios',
  TRAFFICKER: 'Monta los anuncios pagos',
  COMMUNITY: 'Publica lo orgánico en las redes de la marca',
  COPY: 'Escribe y manda a producción',
  DISENO: 'Recibe piezas asignadas',
  APROBACION: 'Aprueba la sábana, el copy y las piezas de sus marcas; puede ser responsable de campaña',
};

export interface WorkspaceMember {
  id: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  createdAt?: string;
  membershipId?: string;
  funciones?: FuncionAsignada[];
}

/**
 * Un aviso de la bandeja. `cantidad > 1` es un lote —varias piezas repartidas
 * de una sentada— y entonces `piezaId` viene en null: el destino es el tablero
 * de esa marca, no una tarjeta.
 */
export interface Notificacion {
  id: string;
  tipo: 'ASIGNACION' | 'ENTREGA' | string;
  titulo: string;
  detalle: string | null;
  cantidad: number;
  piezaId: string | null;
  clientId: string | null;
  marca: string | null;
  leida: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Bandeja {
  notificaciones: Notificacion[];
  sinLeer: number;
}

/** Invitación pendiente a un workspace. */
export interface WorkspaceInvite {
  id: string;
  email: string;
  role: WorkspaceRole;
  token: string;
  expiresAt: string;
  createdAt: string;
}

export interface Client {
  id: string;
  name: string;
  /** Los módulos prendidos para la marca (F2b): CDM agrega el paso ② al encabezado. */
  modulos?: ('CDM' | 'IMPLEMENTACION')[];
  industry: string;
  logo: string; // Base64
  voice?: string;
  brandVoiceGuidelines?: string;
  valueProposition?: string;
  brandKeywords?: string;
  brandProhibitions?: string;
  brandGuidelinePdfUrl?: string;
  brandGuidelineFileName?: string;
  brandGuidelineExtractedAt?: string | number | null;
  /** La URL que leyó «Completar con IA › Sitio web» (2026-12-02). */
  sitioWeb?: string | null;
  brandFingerprint?: any;
  brandFingerprintAt?: string | number | null;
  createdAt: number;
  /** La API los devuelve anidados en el cliente; el estado vivo de la app es
   *  el de `dnaProfiles`, esta copia solo alimenta la carga inicial. */
  dnaProfiles?: ContentDNAProfile[];
  /** La marca de la que es complementaria (docs/plan-marcas-relacionadas.md). Un solo nivel. */
  marcaMadreId?: string | null;
  /** Calculado por GET /clients: las marcas del workspace que se llaman igual. */
  nombreRepetidoCon?: string[];
  /** Calculado por GET /clients: lo que distingue a una marca de otra con el mismo nombre. */
  conteos?: { campanas: number; complementarias: number };
  /**
   * Calculado por GET /clients: una madre con submarcas y el ADN sin confirmar pide revisión antes de
   * que lo hereden (docs/plan-revision-adn.md). NULL si no pide.
   */
  adnPorRevisar?: { revisadas: number; total: number } | null;
  adnConfirmadoEn?: string | null;
  /** Tú, vos o usted. NULL = no lo eligió: rige el default del país (en Colombia, usted). */
  tratamiento?: 'TU' | 'VOS' | 'USTED' | null;
  /** Calculado por GET /clients: la completitud del ADN resuelto (docs/plan-adn-2.md, ADN-5). */
  adn?: {
    porcentaje: number;
    minimo: number;
    apta: boolean;
    faltan: { clave: ClaveAdn; nombre: string }[];
    /** Las ★ que no están completas: bloquean generar (2026-11-25). */
    esenciales?: { clave: ClaveAdn; nombre: string }[];
  };
}

// ------------------------------------------------------------ ADN 2.0 (docs/plan-adn-2.md)
// Copia de lo que define server/src/comun/adn/: el front no puede importar del server.

export type ClaveAdn =
  | 'propuestaDeValor'
  | 'productos'
  | 'audiencias'
  | 'voz'
  | 'tratamiento'
  | 'arquetipos'
  | 'asiSuena'
  | 'prohibiciones'
  | 'frasesIntocables'
  | 'reglasDeEstilo'
  | 'keywords';

export type ModoSeccionAdn = 'HEREDA' | 'PROPIA' | 'SUMA';
export type OrigenSeccion = 'PERSONA' | 'IA_PROPUESTA' | 'IA_CONFIRMADA';
export type EstadoSeccionAdn = 'VACIA' | 'DEBIL' | 'COMPLETA';

export interface DescriptoresAudiencia {
  quienEs: string;
  queLeImporta: string;
  queLaFrena: string;
  comoHabla: string;
}

export interface Audiencia {
  id: string;
  nombre: string;
  descriptores: DescriptoresAudiencia;
  origen: OrigenSeccion;
  fuente: string | null;
  orden: number;
  archivada: boolean;
}

export interface ReglasMedibles {
  emojis?: 'no' | 'pocos' | 'libre';
  signosDeApertura?: boolean;
  formatoDePrecio?: string;
  sinMayusculasSostenidas?: boolean;
}

export interface ContenidoSeccionAdn {
  texto: string;
  ejemplos?: { texto: string; platform?: string; savedVariationId?: string }[];
  reglas?: ReglasMedibles;
  audiencias?: { id: string; nombre: string; descriptores: DescriptoresAudiencia }[];
  /** De arquetipos: hasta 3, de mayor a menor peso, que suman 100 (server/src/contrato/arquetipos.ts). */
  arquetipos?: { clave: string; peso: number }[];
  reparto?: 'orden' | 'porcentaje';
}

/** GET /clients/:id/adn. */
export interface AdnDeMarca {
  clientId: string;
  /** La madre de la que hereda: NULL si no tiene, o si su ADN no está confirmado. */
  marcaMadre: { id: string; name: string } | null;
  version: number | null;
  secciones: Record<
    ClaveAdn,
    { texto: string; contenido: ContenidoSeccionAdn; origen: 'PROPIA' | 'MADRE' | 'SUMA' | 'VACIA'; modo: ModoSeccionAdn; propio: string; deMadre: string }
  >;
  completitud: {
    porcentaje: number;
    minimo: number;
    apta: boolean;
    secciones: { clave: ClaveAdn; nombre: string; critica: boolean; estado: EstadoSeccionAdn; motivo: string | null; propuestaPendiente: boolean; aviso?: string | null }[];
    faltan: ClaveAdn[];
  };
  filas: Partial<
    Record<
      ClaveAdn,
      {
        contenido: ContenidoSeccionAdn;
        modo: ModoSeccionAdn;
        origen: OrigenSeccion;
        propuesta: ContenidoSeccionAdn | null;
        propuestaFuente: string | null;
        propuestaEn: string | null;
        autor: string | null;
        actualizadaEn: string;
        revisadaEn: string | null;
        revisadaPor: string | null;
      }
    >
  >;
}

/** GET /clients/:id/adn/revision. */
export interface RevisionDeAdn {
  clientId: string;
  marca: string;
  requiere: boolean;
  confirmadoEn: string | null;
  submarcas: { id: string; name: string }[];
  secciones: { clave: string; nombre: string; texto: string; comoHereda: string; revisada: boolean }[];
  revisadas: number;
  total: number;
}

export interface ContentDNAProfile {
  id: string;
  clientId: string;
  name: string;
  campaignConcept?: string;
  voice: string;
  goal: string;
  product: string;
  targetAudience: string;
  theme: string;
  keywords: string;
  prohibitions?: string;
  brandVoiceGuidelines: string;
  valueProposition: string;
  primaryCTA: string;
  feedbackExamples: FeedbackExample[]; // Nuevo campo de aprendizaje
  createdAt: number;
}

/** Cómo se aprueba el copy de una campaña antes de producir. */
export type ModoAprobacion = 'INTERNA' | 'CLIENTE';

export const MODO_APROBACION_LABELS: Record<ModoAprobacion, string> = {
  INTERNA: 'Interna',
  CLIENTE: 'Del cliente',
};

/**
 * Una campaña. La que se elige en Generar (el brief) y la que recibe el copy
 * son la misma: `dnaProfileId` las une.
 */
export interface Project {
  /** Quienes aprueban: el responsable y quienes tienen Aprobación para la marca en Equipo (decisión 30). */
  aprueban?: PersonaQueAprueba[];
  id: string;
  name: string;
  createdAt: number;
  clientId?: string | null;
  dnaProfileId?: string | null;
  modoAprobacion?: ModoAprobacion;
  responsableId?: string | null;
  responsable?: { id: string; name: string; email?: string | null } | null;
}

/**
 * El paso del recorrido de un copy. Lo calcula el servidor al leer
 * (server/src/services/aprobacion.ts) y el orden de acá es el del proceso.
 */
export type EtapaCopy = 'SIN_CAMPANA' | 'POR_APROBAR' | 'DEVUELTO' | 'CON_EL_CLIENTE' | 'APROBADO' | 'EN_PRODUCCION' | 'EN_IMPLEMENTACION';

export const ETAPAS_COPY: { id: EtapaCopy; label: string; que: string }[] = [
  { id: 'SIN_CAMPANA', label: 'Sin campaña', que: 'Guardado antes de que el copy perteneciera a una campaña. Asígnale una para que pueda avanzar.' },
  { id: 'POR_APROBAR', label: 'Por aprobar', que: 'Espera la aprobación del responsable o el envío al cliente.' },
  { id: 'DEVUELTO', label: 'Devuelto', que: 'El cliente lo rechazó. Edítalo y vuelve a mandarlo.' },
  { id: 'CON_EL_CLIENTE', label: 'Con el cliente', que: 'En una revisión abierta, esperando respuesta.' },
  { id: 'APROBADO', label: 'Aprobado', que: 'Lleva arte: selecciónalo y mándalo a producción.' },
  { id: 'EN_PRODUCCION', label: 'En producción', que: 'Ya forma parte de una pieza.' },
  // Un desvío, no un paso más (2026-11-24): lo que no lleva arte (búsqueda de Google Ads, WhatsApp, push) salta Producción.
  {
    id: 'EN_IMPLEMENTACION',
    label: 'Directo a Implementación',
    que: 'No lleva arte: pasó solo a Implementación, donde espera la aprobación final y se monta.',
  },
];

export interface SavedVariation extends CopyVariation {
  /** Si su canal produce pieza de diseño (lo calcula el servidor al leer). */
  llevaArte?: boolean;
  projectId?: string | null;
  project?: Project | null;
  clientId?: string;
  tags: string[];
  savedAt: number;
  isApproved?: boolean;
  etapa?: EtapaCopy;
  aprobadoPorNombre?: string | null;
  aprobadoEn?: string | null;
  aprobadoVia?: ModoAprobacion | null;
  previousVersions?: Array<{ content: string; charCount: number; editedAt: string }>;
  /** True cuando el slot lo dedujo el backfill heurístico y no el writer. */
  slotInferred?: boolean;
}

export interface BrandConfig {
  id: string;
  name: string;
}

export type ReviewDecision = 'APPROVED' | 'REJECTED';
export type ReviewSessionStatus = 'PENDING' | 'IN_REVIEW' | 'COMPLETED';

export interface ReviewFeedback {
  savedVariationId: string;
  decision: ReviewDecision;
  comment?: string;
}

/** Un item de una revisión: copy en la ronda COPY, pieza en la ronda PIEZA. */
export interface ReviewSessionItem {
  id: string;
  sortOrder: number;
  savedVariation: {
    id: string;
    platform: string;
    type: string;
    content: string;
    charCount: number;
    clientId: string;
    /** En el portal (2026-11-23): para mostrar piezas y no textos sueltos. */
    slot?: string | null;
    slotLabel?: string | null;
    conjuntoId?: string | null;
    piezaIndex?: number | null;
    variationIndex?: number | null;
    zona?: 'pieza' | 'copyOut' | 'indicacion';
    ordenSlot?: number;
    campana?: string | null;
  } | null;
  pieza?: { id: string; platform: string; formato: string; titulo: string } | null;
}

export interface ReviewItemFeedbackDetail {
  /** Uno de los dos, según la ronda. */
  savedVariationId: string | null;
  piezaId?: string | null;
  decision: ReviewDecision;
  /** Era `comment`. En la ronda de copy todo comentario es sobre copy. */
  feedbackCopy?: string | null;
  /** Solo en la ronda de piezas (H2.E). */
  feedbackDiseno?: string | null;
}

/** Qué se revisa. Una sesión es homogénea: o copy o piezas, nunca las dos. */
export type RondaRevision = 'COPY' | 'PIEZA' | 'SABANA' | 'IMPLEMENTACION';

/** Lo que el cliente ve de una pieza en la ronda 2. */
export interface PiezaEnRevision {
  id: string;
  platform: string;
  formato: string;
  titulo: string;
  tipo: PiezaTipo;
  marca: string;
  /** Firmada y con vencimiento. null en video y audio: no hay imagen. */
  previaUrl: string | null;
  slots: { slot: string; slotLabel: string; textoCongelado: string }[];
}

/** El desglose de D4: los dos campos opcionales, y con uno alcanza. */
export interface ReviewPiezaFeedback {
  piezaId: string;
  decision: ReviewDecision;
  feedbackCopy?: string;
  feedbackDiseno?: string;
}

export interface ReviewSession {
  id: string;
  token: string;
  title: string;
  status: ReviewSessionStatus;
  expiresAt: string;
  createdAt: string;
  ronda?: RondaRevision;
  /** La marca de la sesión. Una sesión es de una sola, así que se afirma. */
  marca?: string | null;
  clientId?: string | null;
  /** Portal (D1-A, «manda la marca»): el logo de la marca, si tiene, y el workspace que envía la revisión. */
  marcaLogo?: string | null;
  enviadoPor?: string | null;
  _count?: { items: number };
  items?: ReviewSessionItem[];
  /** Solo en la ronda 2: el portal recibe piezas en vez de items. */
  piezas?: PiezaEnRevision[];
  /** Ronda de copy: las campañas que lleva, con su objetivo, para darle contexto al cliente. */
  campanas?: { nombre: string; objetivo: string | null }[];
  /** Solo en la ronda IMPLEMENTACION (F5): lo que se va a montar, por anuncio. */
  implementacion?: ImplementacionEnRevision;
  /** Solo en la ronda SABANA (F3b): la sábana del planning, sin nada interno. */
  sabana?: SabanaEnRevision;
  submission?: {
    submittedAt: string;
    reviewerName?: string | null;
    feedbacks?: ReviewItemFeedbackDetail[];
  };
}

export interface GenerationPreset {
  id: string;
  name: string;
  workspaceId?: string;
  clientId?: string;
  parameters: Partial<CopyParameters>;
  createdAt?: number;
  updatedAt?: number;
}

// ------------------------------------------------------------------ piezas

/**
 * El tablero de producción (H2 fase 2). Los tipos son explícitos y no `any`
 * porque `apiRequest` devuelve `any` (E2, punto 4): si la pantalla nueva
 * heredara eso, el tablero entero quedaría fuera de la gate de tipos.
 */
export type PiezaEstado = 'POR_ASIGNAR' | 'EN_DISENO' | 'POR_REVISAR' | 'CON_EL_CLIENTE' | 'LISTA';
export type PiezaTipo = 'GRAFICA' | 'VIDEO' | 'AUDIO';

export interface PiezaSlot {
  id: string;
  slot: string;
  slotLabel: string;
  textoCongelado: string;
  esInstruccion: boolean;
  orden: number;
  savedVariationId: string | null;
  /** Dónde va: en la pieza, como copy out (acompaña la publicación) o como indicación. Lo calcula el servidor. */
  zona?: 'pieza' | 'copyOut' | 'indicacion';
}

/** Por qué el copy de la pieza ya no coincide con el de la Biblioteca. */
export interface SlotDesfasado {
  slot: string;
  slotLabel: string;
  motivo: 'editado' | 'desaprobado' | 'borrado';
  textoCongelado: string;
  textoActual: string | null;
}

export type AuditoriaEstado = 'PENDIENTE' | 'COMPLETA' | 'NO_DISPONIBLE';
export type HallazgoTipo = 'HECHO' | 'JUICIO' | 'MEDIDAS' | 'ILEGIBLE';
export type HallazgoDecision = 'PENDIENTE' | 'ACEPTADO' | 'CORREGIDO';

/**
 * El semáforo de D3: tres estados, y ninguno rojo — el rojo prometería un
 * bloqueo que D2 dice que no existe.
 */
export type Semaforo = 'verificada' | 'hallazgos' | 'revisar-a-ojo' | 'sin-auditoria' | 'auditando' | null;

export interface Hallazgo {
  id: string;
  tipo: HallazgoTipo;
  slot: string | null;
  slotLabel: string | null;
  /** Solo en HECHO: los dos lados de la comparación. */
  esperado: string | null;
  encontrado: string | null;
  detalle: string;
  decision: HallazgoDecision;
  notaDecision: string | null;
  decididoPor?: { name: string } | null;
  decididoAt: string | null;
}

export interface PiezaVersionResumen {
  id: string;
  numero: number;
  anchoPx: number | null;
  altoPx: number | null;
  pesoBytes: number | null;
  estadoAuditoria: AuditoriaEstado;
  hallazgos: number;
  /** Hallazgos sin decidir, sin contar los ilegibles. */
  pendientes: number;
}

export interface InformeAuditoria extends PiezaVersionResumen {
  motivoNoDisponible: string | null;
  auditadaAt: string | null;
  modelo: string | null;
  createdAt: string;
  subidaPor?: { name: string } | null;
  hallazgos: never;
}

export interface Pieza {
  id: string;
  clientId: string;
  projectId: string | null;
  platform: string;
  tipo: PiezaTipo;
  formato: string;
  titulo: string;
  estado: PiezaEstado;
  asignadaAId: string | null;
  grupoId: string | null;
  enlace: string | null;
  estadoDesde: string;
  createdAt: string;
  slots: PiezaSlot[];
  desfases: SlotDesfasado[];
  asignadaA?: { id: string; name: string; email: string } | null;
  /** Cuántos comentarios tiene la pieza, y el último, para la tarjeta. */
  comentarios: number;
  ultimoComentario: { nota: string | null; autor: string | null; createdAt: string } | null;
  /** La última entrega con archivo, si la hay. */
  version: PiezaVersionResumen | null;
  semaforo: Semaforo;
  /** URL firmada del snapshot: nuestra, no depende de permisos ajenos. */
  previaUrl: string | null;
  client?: { id: string; name: string };
  project?: {
    id: string;
    name: string;
    modoAprobacion?: ModoAprobacion;
    responsableId?: string | null;
    responsable?: { id: string; name: string } | null;
  } | null;
  /**
   * Qué puede hacer con esta pieza quien la mira. Lo calcula el servidor
   * (permisosPieza.ts), que es el mismo que después lo hace cumplir.
   */
  puedo: Record<AccionPermitida, boolean>;
  /** Si no puede decidir: quién lo hace, en una línea. */
  quienDecide: string | null;
  /** Quién aprueba, con nombre y correo (permisosPieza.ts): se muestra siempre, para escribirle. */
  aprobador?: {
    rol: 'responsable' | 'administra' | 'nadie';
    personas: { id: string; name: string; email?: string | null }[];
    detalle: string;
    soyYo: boolean;
  };
  /** Solo en diseño: la devolución vigente y sus motivos. */
  devolucion: {
    por: string;
    createdAt: string;
    motivos: { categoria: 'COPY' | 'DISENO' | null; nota: string | null }[];
    /** Hubo motivo de copy y el responsable todavía no lo corrigió. */
    esperaCopy: boolean;
  } | null;
  /** Solo en Lista: quién la cerró. */
  cierre: { via: 'CLIENTE' | 'INTERNA'; por: string; createdAt: string } | null;
  /** Solo con el cliente: cuándo se le mandó, si ya se le mandó. */
  enviadaAlCliente: { createdAt: string } | null;
}

export type AccionPermitida =
  | 'asignar'
  | 'entregar'
  | 'aceptar'
  | 'devolver'
  | 'reabrir'
  | 'decidirHallazgos'
  | 'corregirCopy'
  | 'actualizarCopy'
  | 'renombrar'
  | 'mandarAlCliente'
  | 'cancelar';

export interface PiezaEvento {
  id: string;
  tipo: string;
  deEstado: PiezaEstado | null;
  aEstado: PiezaEstado | null;
  nota: string | null;
  /** COPY · DISENO. null = nadie lo clasificó, y es un valor válido. */
  categoria?: string | null;
  createdAt: string;
  autor?: { id: string; name: string } | null;
  /** Quien no tiene cuenta: el cliente desde el portal. */
  autorExterno?: string | null;
}

export interface PiezaDetalle extends Pieza {
  eventos: PiezaEvento[];
  hermanas: { id: string; platform: string; formato: string; estado: PiezaEstado; titulo: string }[];
  /** El informe completo de la última versión: lo ve el diseñador y quien aprueba (D3). */
  informe:
    | (Omit<InformeAuditoria, 'hallazgos' | 'pendientes'> & { hallazgos: Hallazgo[] })
    | null;
}

export interface SlotPropuesto {
  savedVariationId: string;
  slot: string;
  slotLabel: string;
  contenido: string;
  esInstruccion: boolean;
  /** Copy out: acompaña la publicación, no va en el arte. */
  zona?: 'pieza' | 'copyOut' | 'indicacion';
  /** Otros aprobados del mismo slot: la pregunta «¿una pieza o dos?» de D7. */
  alternativas: { savedVariationId: string; contenido: string }[];
}

export interface PiezaPropuesta {
  platform: string;
  tipo: PiezaTipo;
  formato: string;
  formatosDisponibles: string[];
  titulo: string;
  clientId: string;
  projectId: string | null;
  proyectoNombre: string | null;
  slots: SlotPropuesto[];
}

export interface PropuestaDePiezas {
  piezas: PiezaPropuesta[];
  excluidos: {
    savedVariationId: string;
    platform: string;
    motivo: 'sin-pieza' | 'no-aprobado' | 'ya-en-pieza' | 'sin-campana' | 'sin-responsable';
    detalle: string;
  }[];
}

export interface PiezaAConfirmar {
  platform: string;
  formato: string;
  titulo: string;
  savedVariationIds: string[];
  hermanaDe?: number;
}

/** B1: un medio de la biblioteca de CDM, como lo dice su tarjeta. */
export interface MedioResumen {
  id: string;
  nombre: string;
  /** Decisión 29: Pagos, Redes sociales, Propios o Tradicional. */
  clase: 'PAGOS' | 'REDES_SOCIALES' | 'PROPIOS' | 'TRADICIONAL';
  estado: 'BORRADOR' | 'ACTIVO' | 'OCULTO';
  formatos: number;
  ubicaciones: number;
  plataformas: string[];
  proporciones: string[];
  porConfirmar: number;
  /** Las ubicaciones que el equipo todavía no revisó, y las que marcó con algo mal (2026-11-25). */
  sinValidar: number;
  conObservacion: number;
  sinCampos: boolean;
  actualizado: { fuente: string | null; fecha: string } | null;
}

export type RevisionDeUbicacion = 'VALIDADA' | 'CON_OBSERVACION';

/** B2: un medio con cada pieza maestra en su última versión. */
export interface MedioDetalle {
  id: string;
  nombre: string;
  clase: MedioResumen['clase'];
  estado: MedioResumen['estado'];
  formatos: {
    id: string;
    nombre: string;
    tipoArchivo: string;
    proporcion: string | null;
    version: number;
    anchoPx: number | null;
    altoPx: number | null;
    archivos: string | null;
    pesoMaximo: string | null;
    guia: { zonaSegura?: { superior: number | null; inferior: number | null; lados: number | null } | null; medidas?: string[] } | null;
    fuente: string | null;
    fuenteFecha: string | null;
    ubicaciones: {
      id: string;
      plataforma: string;
      nombre: string;
      proporcion: string;
      porConfirmar: boolean;
      alertaTexto: string | null;
      resolucion: string | null;
      detalles: Record<string, string> | null;
      zonaSegura: { superior: number | null; inferior: number | null; lados: number | null; restriccion?: string | null } | null;
      urlFuente: string | null;
      /** Los textos de plataforma de esta ubicación, con su largo y cuántos. */
      campos: { clave: string; nombre: string; maximo: number | null; repeticiones: number }[];
      /** La revisión del equipo en la herramienta; null = sin revisar. */
      revision: { estado: RevisionDeUbicacion; nota: string | null; por: string | null; en: string | null } | null;
    }[];
    campos: {
      clave: string;
      nombre: string;
      /** Dentro del arte (`PIEZA`) o en la plataforma; cuántos lleva la pieza. */
      zona: 'PIEZA' | 'PLATAFORMA' | 'INDICACION';
      repeticiones: number;
      desde: number | null;
      hasta: number | null;
      masCortoEn: string | null;
      enUbicaciones: number;
    }[];
    /** Los campos que no dependen de una ubicación: los de los canales de My Voice (F2c). */
    camposDelFormato: {
      clave: string;
      nombre: string;
      zona: 'PIEZA' | 'PLATAFORMA' | 'INDICACION';
      unidad: string;
      minimo: number | null;
      maximo: number | null;
      repeticiones: number;
    }[];
    /** El canal de My Voice que escribe este formato (`Platform`), cuando viene de ahí. */
    canal: string | null;
  }[];
}

/** Una marca vista desde Control, con sus módulos. */
export interface MarcaDeControl {
  id: string;
  name: string;
  submarca: boolean;
  workspaceId: string;
  workspaceName: string;
  modulos: ('CDM' | 'IMPLEMENTACION')[];
}

/** Una planilla de un medio ya leída: las filas como vienen de cada hoja (server/src/cdm/biblioteca). */
export interface PlanillaDeMedio {
  medio: string;
  clase?: MedioResumen['clase'];
  fuente: string;
  fecha: string;
  especificaciones: Record<string, unknown>[];
  zonasSeguras?: Record<string, unknown>[];
  alertas?: { numero: number; formato: string; ubicacion: string; inconsistencia: string; accion: string }[];
}

/** B5: lo que haría (o hizo) cargar una planilla. */
export interface PlanDeCarga {
  medio: { nombre: string; nuevo: boolean; clase: MedioResumen['clase'] };
  formatos: {
    nombre: string;
    ubicaciones: number;
    accion: 'nuevo' | 'version' | 'igual';
    version: number;
    porConfirmar: number;
    textoPrincipal: { desde: number; hasta: number } | null;
  }[];
  leidas: { imagen: number; video: number };
  alertas: { numero: number; ubicacion: string; inconsistencia: string; accion: string }[];
  errores: string[];
  /** Textos que no se cargaron (un «Caption» sin texto único en su canal, un nombre desconocido); la fila sí. */
  avisos?: string[];
}

/** F3 · Las etapas del funnel de un planning (decisión 19). */
export type EtapaDeFunnel = 'RECONOCIMIENTO' | 'CONSIDERACION' | 'CONVERSION' | 'RETENCION';
export type EstadoPlanning = 'EN_ARMADO' | 'POR_APROBAR' | 'DEVUELTO' | 'APROBADO' | 'CON_EL_CLIENTE';

/** P1: un planning en la lista de la marca. */
export interface PlanningResumen {
  id: string;
  campana: { id: string; nombre: string };
  estado: EstadoPlanning;
  version: number;
  desde: string | null;
  hasta: string | null;
  aprueba: { id: string; name: string } | null;
  aprueban: PersonaQueAprueba[];
  ultimo: { tipo: string; fecha: string; comentario: string | null } | null;
  medios: number;
  formatos: number;
  lineas: number;
  piezas: number;
}

/** P3 a P5: el planning con su sábana. */
export interface PlanningDetalle {
  id: string;
  clientId: string;
  campana: { id: string; nombre: string; modoAprobacion: 'INTERNA' | 'CLIENTE' };
  aprueba: { id: string; name: string } | null;
  estado: EstadoPlanning;
  version: number;
  desde: string | null;
  hasta: string | null;
  etapas: EtapaDeFunnel[];
  lineas: {
    id: string;
    formato: { id: string; nombre: string; canal: string | null; tipoArchivo: string };
    medio: { id: string; nombre: string; clase: MedioResumen['clase'] };
    medidas: string | null;
    etapa: EtapaDeFunnel;
    piezas: number;
    desde: string | null;
    hasta: string | null;
    /** `fijaElLargo`: la ubicación elegida cuyo máximo manda, cuando las elegidas piden largos distintos. */
    textos: { clave: string; nombre: string; maximo: number | null; repeticiones: number; fijaElLargo?: string | null; zona?: 'pieza' | 'copyOut' }[];
    /** P4b: las ubicaciones de la pieza, con su largo por texto, y las que eligió la línea. */
    ubicaciones: {
      id: string;
      plataforma: string;
      nombre: string;
      porConfirmar: boolean;
      alertaTexto: string | null;
      largos?: { clave: string; nombre: string; maximo: number | null }[];
    }[];
    ubicacionIds: string[];
    /** Selección explícita: la pieza tiene varias ubicaciones y la línea no eligió ninguna (no se puede enviar). */
    faltanUbicaciones?: boolean;
    porConfirmar: boolean;
    /** F5 (P6): adónde lleva el anuncio y su UTM; los pega Planning. */
    destino: string | null;
    utm: string | null;
    /** Marcado a propósito: no lleva URL (2026-11-24). */
    sinDestino: boolean;
  }[];
  resumen: { medios: number; formatos: number; lineas: number; piezas: number };
  eventos: { tipo: string; version: number; autor: string | null; comentario: string | null; fecha: string }[];
  puedo: { editar: boolean; enviar: boolean; decidir: boolean; reabrir: boolean; enviarAlCliente: boolean; destino: boolean };
  /** El responsable y los aprobadores sumados (decisión 30): cualquiera decide. */
  aprueban: PersonaQueAprueba[];
  /** El enlace abierto para el cliente (F3b), si ya se creó. */
  enlace: { url: string; venceEn: string } | null;
}

/** Lo que el cliente ve de una sábana en el portal (F3b): campaña, fechas y líneas, nada interno. */
export interface SabanaEnRevision {
  id: string;
  campana: string;
  marca: string | null;
  estado: EstadoPlanning;
  desde: string | null;
  hasta: string | null;
  etapas: EtapaDeFunnel[];
  lineas: { id: string; medio: string; formato: string; medidas: string | null; etapa: EtapaDeFunnel; piezas: number; desde: string | null; hasta: string | null }[];
}

/** Quien aprueba una campaña: el responsable o un aprobador sumado (decisión 30). */
export interface PersonaQueAprueba {
  id: string;
  name: string;
  email?: string | null;
}

export interface AprobadoresDeCampana {
  responsable: PersonaQueAprueba | null;
  sumados: PersonaQueAprueba[];
  puedoCambiar: boolean;
  /** Quienes tienen la función Aprobación (o todo el workspace, si nadie la tiene todavía). */
  elegibles: PersonaQueAprueba[];
}

/** «Por aprobar» (decisión 30): lo que espera la decisión de quien mira, en los tres pasos. */
export interface PorAprobar {
  sabanas: { planningId: string; campanaId: string; campana: string; clientId: string; marca: string | null; desde: string }[];
  copy: { campanaId: string; campana: string; clientId: string | null; marca: string | null; cantidad: number }[];
  piezas: { piezaId: string; pieza: string; campanaId: string | null; campana: string | null; clientId: string; marca: string | null }[];
  /** Lo listo para autorizar la implementación (campañas internas). */
  implementacion?: { id: string; titulo: string; clientId: string; campana: string | null }[];
  total: number;
}

/** Mi cola común (2026-12-02): lo que te toca en los cinco pasos, de todas las marcas. Ver server/src/plataforma/miColaComun.ts. */
export type PasoDeCola = 1 | 2 | 3 | 4 | 5;
export interface ItemDeCola {
  paso: PasoDeCola;
  clave: string;
  que: string;
  /** «Campaña · Marca · detalle»; la fecha la pone la pantalla. */
  contexto: string;
  campana: string | null;
  marca: string;
  /** La fecha de salida (ISO); null = sin fecha. */
  fecha: string | null;
  accion: {
    texto: string;
    pantalla: 'adn' | 'plannings' | 'pedidos' | 'saved' | 'produccion' | 'loMio' | 'implementacion';
    clientId: string;
    campanaId?: string | null;
    extra?: { piezaId?: string; clave?: string };
  };
}
export interface MiColaComun {
  quien: { nombre: string; hace: string[] };
  items: ItemDeCola[];
  porPaso: Record<PasoDeCola, number>;
  total: number;
}

/** F4: un pedido de copy, es decir, una línea de una sábana aprobada de CDM. El estado se calcula al leer. */
export type EstadoPedido = 'POR_ESCRIBIR' | 'EN_APROBACION' | 'LISTO';

export interface PedidoDeCopy {
  id: string;
  medio: string;
  formato: string;
  /** El canal de Generar que lo escribe; null si Generar todavía no sabe escribir ese formato. */
  canal: string | null;
  etapa: EtapaDeFunnel;
  piezas: number;
  desde: string | null;
  /** Hasta cuándo sale la línea (o la sábana). Puede faltar en una respuesta vieja. */
  hasta?: string | null;
  /** Las ubicaciones que eligió la línea; con todas, las del formato. */
  ubicaciones?: string[];
  /** `fijaElLargo`: la ubicación cuyo máximo manda, cuando las elegidas piden largos distintos. */
  textos: {
    clave: string;
    nombre: string;
    maximo: number | null;
    repeticiones: number;
    fijaElLargo?: string | null;
    /** Dónde va, según el canal (2026-12-02): `copyOut` es el caption, que va en la plataforma y no en el arte. */
    zona?: 'pieza' | 'copyOut' | 'indicacion' | null;
  }[];
  escritas: number;
  aprobadas: number;
  estado: EstadoPedido;
}

/** MV2 · Aprobar por grupos (2026-11-30): una pieza por aprobar con sus textos y sus marcas. */
export interface PiezaDelGrupo {
  conjuntoId: string;
  lineaId: string;
  piezaIndex: number | null;
  marcada: boolean;
  textos: (Pick<CopyVariation, 'budget' | 'budgetOk' | 'prohibitionsHit' | 'tuteoHits' | 'oficioHits' | 'adnHits'> & {
    id: string;
    slot: string | null;
    slotLabel: string | null;
    content: string;
    charCount: number;
    editorFlags: string[];
  })[];
}

export interface GruposDeCopy {
  campana: {
    id: string;
    nombre: string;
    modoAprobacion: 'INTERNA' | 'CLIENTE';
    aprueban: { id: string; nombre: string }[];
    puedoAprobar: boolean;
  };
  etapas: { etapa: EtapaDeFunnel; pedidas: number; escritas: number; aprobadas: number }[];
  grupos: {
    clave: string;
    etapa: EtapaDeFunnel;
    medio: string;
    formato: string;
    lineas: number;
    /** En piezas, como la sábana: lo que pidió, lo aprobado y lo que espera aprobación. */
    pedidas: number;
    aprobadas: number;
    porAprobar: number;
    limpias: PiezaDelGrupo[];
    muestra: PiezaDelGrupo[];
    marcadas: PiezaDelGrupo[];
  }[];
}

export interface CampanaConPedidos {
  planningId: string;
  version: number;
  campana: { id: string; nombre: string; dnaProfileId: string | null };
  aprueban: PersonaQueAprueba[];
  desde: string | null;
  hasta: string | null;
  lineas: PedidoDeCopy[];
}


/** F5 · Implementación: un anuncio (una pieza lista) con lo que le falta para montarse. */
/** POR_APROBAR → (CON_EL_CLIENTE) → POR_MONTAR → MONTADO; CON_NOVEDAD si el trafficker lo devuelve (2026-11-24). */
export type EstadoAnuncio = 'POR_APROBAR' | 'CON_EL_CLIENTE' | 'POR_MONTAR' | 'MONTADO' | 'CON_NOVEDAD';

export interface AnuncioParaMontar {
  /** `pieza:<id>` o, en los canales sin pieza de diseño (búsqueda de Google Ads, WhatsApp, push), `copy:<conjunto>`. */
  id: string;
  piezaId: string | null;
  conjuntoId: string | null;
  clientId: string;
  titulo: string;
  platform: string;
  formato: string;
  /** La aprobación final: por enlace del cliente (CLIENTE) o autorizada por un aprobador (INTERNA). */
  campana: {
    id: string;
    nombre: string;
    modoAprobacion: 'INTERNA' | 'CLIENTE';
    puedoAutorizar: boolean;
    puedoEnlace: boolean;
    /** Quiénes deciden la aprobación final, con nombre (2026-11-24). */
    aprueban: { id: string; nombre: string }[];
  } | null;
  linea: { id: string; planningId: string; medio: string; formato: string; etapa: EtapaDeFunnel; desde: string | null; hasta: string | null } | null;
  textos: { slot: string; nombre: string; texto: string }[];
  previaUrl: string | null;
  enlace: string | null;
  destino: string | null;
  utm: string | null;
  url: string | null;
  faltas: { que: 'destino' | 'fecha' | 'utm'; texto: string; bloquea: boolean; quien: string }[];
  listo: boolean;
  estado: EstadoAnuncio;
  montado: { plataforma: string | null; idEnPlataforma: string | null; en: string } | null;
  novedad: string | null;
  /** Volvió a «por aprobar» porque el texto, la pieza, el destino o las fechas cambiaron después de aprobado (2026-11-30). */
  cambio: boolean;
  aprobaciones: { copy: { por: string; en: string | null; via: string | null }[]; pieza: { por: string; en: string; via: string } | null };
  destinoEnLaLinea: boolean;
  /** Marcado a propósito: no lleva URL (2026-11-24). Sin destino ni esta marca, no se puede aprobar. */
  sinDestino: boolean;
  /** La clase del medio (decisión 29): redes sociales las publica el community; lo demás lo monta el trafficker. */
  clase: 'PAGOS' | 'REDES_SOCIALES' | 'PROPIOS' | 'TRADICIONAL' | null;
  accion: 'publicar' | 'montar';
  /** Quiénes lo montan o publican; vacío = nadie tiene la función: lo hace quien administra. */
  montan: { id: string; nombre: string }[];
  /** Quien mira puede marcarlo o devolverlo. */
  puedo: boolean;
}

/** Lo que el cliente aprueba antes de implementar (F5, 2026-11-24): por anuncio, arte, textos, destino y fechas. */
export interface ImplementacionEnRevision {
  marca: string | null;
  campana: string | null;
  anuncios: {
    id: string;
    medio: string;
    formato: string;
    platform: string;
    etapa: EtapaDeFunnel | null;
    desde: string | null;
    hasta: string | null;
    previaUrl: string | null;
    enlace: string | null;
    soloTexto: boolean;
    textos: { nombre: string; texto: string; zona: string }[];
    url: string | null;
  }[];
}

/** T5 · El reporte de implementación de una campaña (2026-11-24): lo planeado contra lo montado y el historial. */
export interface ReporteImplementacion {
  campana: { id: string; nombre: string; marca: string | null; modoAprobacion: 'INTERNA' | 'CLIENTE'; responsable: string | null };
  generadoEn: string;
  sabana: { version: number; estado: string } | null;
  resumen: { planeadas: number | null; anuncios: number; porAprobar: number; porMontar: number; montados: number; conNovedad: number; desviaciones: number };
  lineas: {
    id: string;
    medio: string;
    formato: string;
    etapa: EtapaDeFunnel | null;
    /** `null` = sin sábana: no hay plan contra qué comparar. */
    planeadas: number | null;
    desde: string | null;
    hasta: string | null;
    destino: string | null;
    sinDestino: boolean;
    utm: string | null;
    montados: number;
    anuncios: {
      titulo: string;
      platform: string;
      estado: EstadoAnuncio;
      accion: 'publicar' | 'montar';
      plataforma: string | null;
      idEnPlataforma: string | null;
      montadoEn: string | null;
      url: string | null;
      sinDestino: boolean;
      utm: string | null;
      novedad: string | null;
    }[];
    desviaciones: string[];
  }[];
  historial: {
    en: string;
    paso: 'Sábana' | 'Copy' | 'Pieza' | 'Implementación';
    que: string;
    /** Cuando la fila junta varias decisiones iguales: cuáles. */
    cuales: string[];
    accion: string;
    quien: string;
    externo: boolean;
    comentario: string | null;
    tono: 'aprueba' | 'devuelve' | 'info';
  }[];
}

/** Control › Eficiencia (super admin, 2026-11-24; medición corregida el 2026-11-26): el tiempo de cada fase, los ajustes y el costo, por campaña. */
export type FaseDeEficiencia = 'planeacion' | 'copy' | 'produccion' | 'aprobacionFinal' | 'montaje';
export interface MedidaDeEficiencia {
  horas: number | null;
  horasHabiles: number | null;
  enCurso: boolean;
  /** Cuánto de lo esperado está hecho (copy aprobado, piezas listas, anuncios aprobados o montados). */
  avance: { listas: number; esperadas: number } | null;
}
export interface ResumenDeFase {
  terminadas: number;
  abiertas: number;
  mediana: number | null;
  p75: number | null;
  medianaHabiles: number | null;
  p75Habiles: number | null;
  edadAbiertasHabiles: number | null;
}
export interface EficienciaDeControl {
  dias: number;
  desde: string;
  resumen: {
    campanas: number;
    sinActividad: number;
    terminadas: number;
    total: ResumenDeFase;
    porFase: Record<FaseDeEficiencia, ResumenDeFase>;
    cambiosDelCliente: number;
    campanasConCambiosDelCliente: number;
    ajustesInternos: number;
    piezasDeCopy: number;
    piezas: number;
    montados: number;
    generaciones: number;
    generacionesFallidas: number;
    costoUsd: number;
    costoPorMontadoUsd: number | null;
  };
  campanas: {
    id: string;
    campana: string;
    marca: string | null;
    workspace: string;
    modoAprobacion: 'INTERNA' | 'CLIENTE';
    creada: string;
    conSabana: boolean;
    conImplementacion: boolean;
    terminaEn: 'montaje' | 'produccion' | 'copy';
    ultimaActividad: string | null;
    total: MedidaDeEficiencia;
    fases: Record<FaseDeEficiencia, MedidaDeEficiencia | null>;
    revisiones: Record<
      | 'sabanaDevueltaPorEquipo'
      | 'sabanaDevueltaPorCliente'
      | 'sabanaVersiones'
      | 'copyCambiosDelCliente'
      | 'copyRevocado'
      | 'copyReeditado'
      | 'copyRondasConCliente'
      | 'piezasDevueltasPorEquipo'
      | 'piezasDevueltasPorCliente'
      | 'versionesDeArte'
      | 'implementacionCambiosDelCliente'
      | 'novedadesAlMontar',
      number
    >;
    volumen: {
      lineasDeSabana: number;
      piezasPlaneadas: number;
      piezasDeCopy: number;
      piezas: number;
      anuncios: number;
      montados: number;
      generaciones: number;
      generacionesFallidas: number;
    };
    costoUsd: { copy: number; auditoria: number; refinar: number; fallidas: number; total: number };
    cambiosDelCliente: number;
    ajustesInternos: number;
  }[];
}

/** Control › Uso (super admin, 2026-11-26): la adopción de la herramienta, de `UsoDiario`. */
export type AreaDeUso = 'marca' | 'cdm' | 'copy' | 'aprobacion' | 'produccion' | 'implementacion' | 'reporte' | 'general';
export interface UsoDeControl {
  dias: number;
  desde: string;
  primerDato: string | null;
  resumen: {
    conAcceso: number;
    activosPeriodo: number;
    adopcion: number | null;
    activos7: number;
    activos30: number;
    promedioDiarioHabil: number | null;
    acciones: number;
  };
  porDia: { dia: string; habil: boolean; personas: number; acciones: number }[];
  porArea: { area: AreaDeUso; personas: number; acciones: number; lecturas: number }[];
  porPersona: {
    id: string;
    nombre: string;
    email: string;
    workspaces: string[];
    diasActivos: number;
    acciones: number;
    lecturas: number;
    ultimoDia: string | null;
    porArea: Record<AreaDeUso, number>;
  }[];
  porWorkspace: { id: string; nombre: string; conAcceso: number; activos: number; acciones: number }[];
}

/**
 * «Mi cola» (F5, 2026-11-25): un anuncio que le toca a quien mira, con su marca y qué hay que hacer. Desde el
 * 2026-12-02 también lo que espera a otro (`tarea` nula), y siempre de quién depende el siguiente paso.
 */
export interface AnuncioEnCola extends AnuncioParaMontar {
  marca: string;
  tarea: 'montar' | 'publicar' | 'autorizar' | 'corregir' | null;
  depende: {
    texto: string;
    /** Planning, Aprobación, Trafficker, Community, Responsable, Administración o Cliente. */
    rol: string;
    quienes: { id: string; nombre: string }[];
    tuyo: boolean;
  };
}
