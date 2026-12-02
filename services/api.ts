import type {
  Bandeja,
  Pieza,
  PiezaDetalle as _PiezaDetalle,
  PiezaAConfirmar,
  PiezaDetalle,
  PasoDeProceso,
  MarcaDeControl,
  MedioDetalle,
  RevisionDeUbicacion,
  MedioResumen,
  PlanDeCarga,
  PlanningDetalle,
  PlanningResumen,
  EtapaDeFunnel,
  PlanillaDeMedio,
  CampanaEnProceso,
  UsuarioDeControl,
  WorkspaceDeControl,
  PropuestaDePiezas,
  PorAprobar,
  MiColaComun,
  AprobadoresDeCampana,
  CampanaConPedidos,
  GruposDeCopy,
  AnuncioParaMontar, AnuncioEnCola, ReporteImplementacion, EficienciaDeControl, UsoDeControl,
} from '../types';


const API_URL = import.meta.env.VITE_API_URL || '/api';

export const apiRequest = async (endpoint: string, options: RequestInit = {}) => {
  const token = localStorage.getItem('vt_token');
  
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    if (response.status === 401) {
      localStorage.removeItem('vt_token');
      localStorage.removeItem('vt_user');
      // Dispatch a custom event so App.tsx can handle logout without a hard reload loop
      window.dispatchEvent(new CustomEvent('vt:session-expired'));
      throw new Error('Sesión expirada');
    }
    throw new Error(error.error || 'Error en la petición');
  }

  // Algo cambió (aprobar, autorizar, montar…): el encabezado del proceso se relee para que «Ahora» no quede viejo.
  if (options.method && options.method !== 'GET') window.dispatchEvent(new CustomEvent('vt:cambio'));
  return response.json();
};

export const authApi = {
  login: (credentials: any) => apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify(credentials),
  }),
  googleLogin: (credential: string, inviteToken?: string) => apiRequest('/auth/google', {
    method: 'POST',
    body: JSON.stringify({ credential, inviteToken }),
  }),
  register: (data: any) => apiRequest('/auth/register', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  /** Refresca la sesión sin volver a loguearse (rol y workspaces al día). */
  me: () => apiRequest('/auth/me'),
  marcarNovedadVista: (id: string) =>
    apiRequest(`/auth/novedades/${encodeURIComponent(id)}/vista`, { method: 'POST' }) as Promise<{ novedadesVistas: string[] }>,
  switchWorkspace: (workspaceId: string) => apiRequest('/auth/switch-workspace', {
    method: 'POST',
    body: JSON.stringify({ workspaceId }),
  }),
  list: () => apiRequest('/users'),
};

/**
 * Un workspace = una empresa. Miembros e invitaciones siempre operan sobre el
 * workspace ACTIVO de la sesión; no hace falta pasar su id.
 */
export const workspaceApi = {
  list: () => apiRequest('/workspaces'),
  create: (name: string, plan?: string) => apiRequest('/workspaces', {
    method: 'POST',
    body: JSON.stringify({ name, plan }),
  }),
  members: () => apiRequest('/workspace/members'),
  updateMemberRole: (userId: string, role: string) => apiRequest(`/workspace/members/${userId}`, {
    method: 'PUT',
    body: JSON.stringify({ role }),
  }),
  removeMember: (userId: string) => apiRequest(`/workspace/members/${userId}`, { method: 'DELETE' }),
  invites: () => apiRequest('/workspace/invites'),
  invite: (email: string, role: string) => apiRequest('/workspace/invites', {
    method: 'POST',
    body: JSON.stringify({ email, role }),
  }),
  revokeInvite: (id: string) => apiRequest(`/workspace/invites/${id}`, { method: 'DELETE' }),
  /** Lista vacía = se puede invitar a cualquier dominio, que es el estado normal. */
  dominios: (): Promise<{ dominios: string[] }> => apiRequest('/workspace/dominios'),
  guardarDominios: (dominios: string[]): Promise<{ dominios: string[] }> =>
    apiRequest('/workspace/dominios', { method: 'PUT', body: JSON.stringify({ dominios }) }),
  getAIConfig: () => apiRequest('/workspace/ai-config'),
  updateAIConfig: (data: { aiProvider?: string; aiApiKey?: string; aiModel?: string }) =>
    apiRequest('/workspace/ai-config', { method: 'PUT', body: JSON.stringify(data) }),
};

/** Control, la pantalla del super admin (decisión 27). Todo responde 404 a quien no lo es. */
export const controlApi = {
  /** La eficiencia del flujo por campaña: tiempos por fase, ajustes del cliente y del equipo, y costo de IA. */
  eficiencia: (dias: number, workspaceId?: string): Promise<EficienciaDeControl> =>
    apiRequest(`/control/eficiencia?dias=${dias}${workspaceId ? `&workspaceId=${encodeURIComponent(workspaceId)}` : ''}`),
  /** La adopción: quién usa la herramienta, qué días y en qué áreas (2026-11-26). */
  uso: (dias: number, workspaceId?: string): Promise<UsoDeControl> =>
    apiRequest(`/control/uso?dias=${dias}${workspaceId ? `&workspaceId=${encodeURIComponent(workspaceId)}` : ''}`),
  /** El verificador: formatos de la biblioteca que no coinciden con su canal (pieza o solo texto). */
  formatos: (): Promise<{ revisados: number; problemas: { workspace: string; medio: string; formato: string; canal: string; tipoArchivo: string; problema: string }[] }> =>
    apiRequest('/control/formatos'),
  workspaces: (): Promise<{ periodo: string; workspaces: WorkspaceDeControl[] }> => apiRequest('/control/workspaces'),
  cambiarPlataforma: (workspaceId: string, encendida: boolean) =>
    apiRequest(`/control/workspaces/${workspaceId}/plataforma`, { method: 'PUT', body: JSON.stringify({ encendida }) }),
  /** Si el workspace entra en Eficiencia y Uso: se apaga en los de prueba y capacitación. */
  cambiarMetricas: (workspaceId: string, cuenta: boolean) =>
    apiRequest(`/control/workspaces/${workspaceId}/metricas`, { method: 'PUT', body: JSON.stringify({ cuenta }) }),
  usuarios: (): Promise<UsuarioDeControl[]> => apiRequest('/control/usuarios'),
  guardarMembresia: (userId: string, workspaceId: string, role: string) =>
    apiRequest('/control/membresias', { method: 'PUT', body: JSON.stringify({ userId, workspaceId, role }) }),
  quitarMembresia: (userId: string, workspaceId: string) =>
    apiRequest(`/control/membresias/${userId}/${workspaceId}`, { method: 'DELETE' }),
  marcas: (): Promise<MarcaDeControl[]> => apiRequest('/control/marcas'),
  cambiarModulo: (clientId: string, modulo: 'CDM' | 'IMPLEMENTACION', encendido: boolean) =>
    apiRequest(`/control/marcas/${clientId}/modulos`, { method: 'PUT', body: JSON.stringify({ modulo, encendido }) }),
};

/** CDM (F2b): la biblioteca de medios de la agencia. Leerla es de todos; editarla, de Planning. */
export const cdmApi = {
  /** F3: los plannings de una marca y el de una campaña. */
  plannings: (clientId: string): Promise<PlanningResumen[]> => apiRequest(`/cdm/plannings?clientId=${encodeURIComponent(clientId)}`),
  crearPlanning: (datos: { campanaId: string; desde: string | null; hasta: string | null; etapas: EtapaDeFunnel[] }): Promise<{ id: string }> =>
    apiRequest('/cdm/plannings', { method: 'POST', body: JSON.stringify(datos) }),
  planning: (id: string): Promise<PlanningDetalle> => apiRequest(`/cdm/plannings/${id}`),
  actualizarPlanning: (id: string, datos: { desde?: string | null; hasta?: string | null; etapas?: EtapaDeFunnel[] }): Promise<PlanningDetalle> =>
    apiRequest(`/cdm/plannings/${id}`, { method: 'PUT', body: JSON.stringify(datos) }),
  guardarLineas: (id: string, lineas: { formatoId: string; etapa: EtapaDeFunnel; piezas: number }[]): Promise<PlanningDetalle> =>
    apiRequest(`/cdm/plannings/${id}/lineas`, { method: 'PUT', body: JSON.stringify({ lineas }) }),
  elegirUbicaciones: (id: string, lineaId: string, ubicacionIds: string[]): Promise<PlanningDetalle> =>
    apiRequest(`/cdm/plannings/${id}/lineas/${lineaId}/ubicaciones`, { method: 'PUT', body: JSON.stringify({ ubicacionIds }) }),
  enviarPlanning: (id: string): Promise<PlanningDetalle> => apiRequest(`/cdm/plannings/${id}/enviar`, { method: 'POST' }),
  aprobarPlanning: (id: string, comentario?: string): Promise<PlanningDetalle> =>
    apiRequest(`/cdm/plannings/${id}/aprobar`, { method: 'POST', body: JSON.stringify({ comentario }) }),
  devolverPlanning: (id: string, comentario: string): Promise<PlanningDetalle> =>
    apiRequest(`/cdm/plannings/${id}/devolver`, { method: 'POST', body: JSON.stringify({ comentario }) }),
  /** F3b: el enlace para que el cliente apruebe la sábana. Si ya hay uno abierto, devuelve ese. */
  enlaceCliente: (id: string): Promise<{ url: string; venceEn: string }> => apiRequest(`/cdm/plannings/${id}/enlace`, { method: 'POST' }),
  /** P6 (F5): el destino y la UTM de una línea, sin versión nueva de la sábana. */
  destinoDeLinea: (id: string, lineaId: string, datos: { destino?: string; utm?: string; sinDestino?: boolean }): Promise<PlanningDetalle> =>
    apiRequest(`/cdm/plannings/${id}/lineas/${lineaId}/destino`, { method: 'PUT', body: JSON.stringify(datos) }),
  reabrirPlanning: (id: string): Promise<PlanningDetalle> => apiRequest(`/cdm/plannings/${id}/reabrir`, { method: 'POST' }),
  medios: (): Promise<MedioResumen[]> => apiRequest('/cdm/biblioteca'),
  medio: (id: string): Promise<MedioDetalle> => apiRequest(`/cdm/biblioteca/medios/${id}`),
  /** Sin `aplicar`, en seco: qué haría la carga. */
  cargar: (planilla: PlanillaDeMedio, aplicar: boolean): Promise<PlanDeCarga> =>
    apiRequest('/cdm/biblioteca/cargas', { method: 'POST', body: JSON.stringify({ planilla, aplicar }) }),
  cambiarClase: (id: string, clase: MedioResumen['clase']) =>
    apiRequest(`/cdm/biblioteca/medios/${id}/clase`, { method: 'PUT', body: JSON.stringify({ clase }) }),
  cambiarEstado: (id: string, estado: 'BORRADOR' | 'ACTIVO' | 'OCULTO') =>
    apiRequest(`/cdm/biblioteca/medios/${id}/estado`, { method: 'PUT', body: JSON.stringify({ estado }) }),
  /** Validar una ubicación en la herramienta; `null` la vuelve a sin revisar. */
  revisarUbicacion: (id: string, revision: RevisionDeUbicacion | null, nota?: string) =>
    apiRequest(`/cdm/biblioteca/ubicaciones/${id}/revision`, { method: 'PUT', body: JSON.stringify({ revision, nota }) }),
};

export const analyticsApi = {
  get: (clientId?: string) => apiRequest(`/analytics${clientId ? `?clientId=${encodeURIComponent(clientId)}` : ''}`),
  /** Consumo y costo de un workspace. Solo el super admin (decisión 27): al resto el backend le responde 404. */
  getUsage: (workspaceId: string, params?: { from?: string; to?: string; clientId?: string; groupBy?: 'day' | 'week' | 'month' }) => {
    const query = new URLSearchParams({ workspaceId });
    Object.entries(params ?? {}).forEach(([clave, valor]) => {
      if (valor) query.append(clave, valor);
    });
    const qs = query.toString();
    return apiRequest(`/control/gasto?${qs}`);
  },
};

export const generationApi = {
  generate: (dnaProfileId: string, params: any) => apiRequest('/generate', {
    method: 'POST',
    body: JSON.stringify({ dnaProfileId, params }),
  }),
  /** «Otra»: reescribe un texto de una pieza mirando los demás de esa pieza. */
  regenerarTexto: (body: {
    dnaProfileId: string;
    platform: string;
    existingSpine: any;
    params: any;
    pieza?: number;
    slot?: string;
    variationIndex?: number;
    conjuntoId?: string;
    textos: { slot?: string; slotLabel?: string; content: string; variationIndex?: number }[];
  }) => apiRequest('/generate/texto', { method: 'POST', body: JSON.stringify(body) }),
  /** `piezas`: las que fallaron; sin lista, todas las pedidas. */
  regenerateChannel: (dnaProfileId: string, platform: string, existingSpine: any, params: any, piezas?: number[]) =>
    apiRequest('/generate/channel', {
      method: 'POST',
      body: JSON.stringify({ dnaProfileId, platform, existingSpine, params, piezas }),
    }),
  history: (clientId?: string) => apiRequest(`/generate/history${clientId ? `?clientId=${encodeURIComponent(clientId)}` : ''}`),
  generateStream: async (
    dnaProfileId: string,
    params: any,
    onEvent: (event: { type: string; payload?: any }) => void
  ) => {
    const token = localStorage.getItem('vt_token');
    const response = await fetch(`${API_URL}/generate/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ dnaProfileId, params }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Error en la generación');
    }

    const reader = response.body?.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader!.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      let nlIdx;
      while ((nlIdx = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, nlIdx);
        buffer = buffer.slice(nlIdx + 1);
        if (!line.startsWith('data: ')) continue;
        const data = line.slice(6).trim();
        if (!data || data === '[DONE]') continue;
        try {
          const event = JSON.parse(data);
          onEvent(event);
        } catch {
          // ignore partial JSON
        }
      }
    }
  }
};

export const clientApi = {
  list: () => apiRequest('/clients'),
  create: (data: any) => apiRequest('/clients', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => apiRequest(`/clients/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => apiRequest(`/clients/${id}`, { method: 'DELETE' }),
  /** Une `id` con `destinoId`: todo pasa al destino y `id` se borra. No se deshace. */
  unir: (id: string, destinoId: string) =>
    apiRequest(`/clients/${id}/unir`, { method: 'POST', body: JSON.stringify({ destinoId }) }),
  /** La revisión del ADN antes de que lo hereden las submarcas (docs/plan-revision-adn.md). */
  revisionAdn: (id: string) => apiRequest(`/clients/${id}/adn/revision`),
  /** Sin `texto` es «Está bien»; con `texto`, «Corregir». */
  revisarSeccionAdn: (id: string, clave: string, texto?: string) =>
    apiRequest(`/clients/${id}/adn/revision/${clave}`, {
      method: 'POST',
      body: JSON.stringify(texto === undefined ? {} : { texto }),
    }),
  confirmarAdn: (id: string) => apiRequest(`/clients/${id}/adn/confirmar`, { method: 'POST' }),
  /** ADN 2.0 (docs/plan-adn-2.md): el ADN resuelto con su completitud y lo de cada sección. */
  adn: (id: string) => apiRequest(`/clients/${id}/adn`),
  /**
   * «Completar con IA» (2026-11-25): las preguntas de la entrevista para lo que falta del ADN y, desde el 2026-12-02, lo
   * de las otras tarjetas (manual leído, copy aprobado, sitio web).
   */
  asistenteAdn: (
    id: string
  ): Promise<{
    preguntas: { clave: string; seccion: string; pregunta: string; ayuda: string; opciones?: { valor: string; nombre: string }[] }[];
    pdf: { archivo: string | null; leidoEn: string } | null;
    copyAprobado: { textos: number; minimo: number };
    sitioWeb: string | null;
  }> => apiRequest(`/clients/${id}/adn/asistente`),
  /** «Completar con IA › Copy aprobado»: voz, reglas de estilo y tratamiento observados en lo aprobado. Gasta crédito. */
  copyAprobadoAdn: (id: string): Promise<{ secciones: string[]; audiencias: number }> =>
    apiRequest(`/clients/${id}/adn/asistente/copy-aprobado`, { method: 'POST' }),
  /** «Completar con IA › Sitio web»: el servidor lee la página y la IA propone lo que dice. Gasta crédito. */
  webAdn: (id: string, url: string): Promise<{ secciones: string[]; audiencias: number }> =>
    apiRequest(`/clients/${id}/adn/asistente/web`, { method: 'POST', body: JSON.stringify({ url }) }),
  /** «¿No suena a la marca?»: la IA propone la sección del ADN corregida desde un texto rechazado. Gasta crédito. */
  mejoraAdn: (
    id: string,
    datos: { seccion: string; texto: string; motivo: string }
  ): Promise<{ seccion: string; nombre: string; propuesta: string | null; porque: string | null }> =>
    apiRequest(`/clients/${id}/adn/mejora`, { method: 'POST', body: JSON.stringify(datos) }),
  /** Con las respuestas, la IA deja una propuesta por sección para aprobar. Gasta crédito. */
  entrevistaAdn: (id: string, respuestas: Record<string, string>): Promise<{ secciones: string[]; audiencias: number }> =>
    apiRequest(`/clients/${id}/adn/asistente`, { method: 'POST', body: JSON.stringify({ respuestas }) }),
  /** Las campañas de la marca con el paso en que va cada una (el selector del encabezado). */
  campanasEnProceso: (id: string): Promise<CampanaEnProceso[]> => apiRequest(`/clients/${id}/campanas/proceso`),
  /** El Panorama (decisión 24): las campañas en curso de todas las marcas. Solo OWNER/ADMIN. */
  panorama: (): Promise<CampanaEnProceso[]> => apiRequest('/panorama'),
  /** Cómo va una campaña en los pasos del encabezado (F0). Sin campaña, los pasos solo navegan. */
  proceso: (id: string, campanaId?: string | null): Promise<PasoDeProceso[]> =>
    apiRequest(`/clients/${id}/proceso${campanaId ? `?campana=${encodeURIComponent(campanaId)}` : ''}`),
  /** `contenido`, `modo` o los dos. */
  guardarSeccionAdn: (id: string, clave: string, cambios: { contenido?: unknown; modo?: string }) =>
    apiRequest(`/clients/${id}/adn/secciones/${clave}`, { method: 'PUT', body: JSON.stringify(cambios) }),
  seccionAdnRevisada: (id: string, clave: string) =>
    apiRequest(`/clients/${id}/adn/secciones/${clave}/revisada`, { method: 'POST' }),
  propuestaAdn: (id: string, clave: string, accion: 'confirmar' | 'descartar') =>
    apiRequest(`/clients/${id}/adn/secciones/${clave}/propuesta/${accion}`, { method: 'POST' }),
  audiencias: (id: string) => apiRequest(`/clients/${id}/audiencias`),
  crearAudiencia: (id: string, datos: { nombre: string; descriptores: unknown }) =>
    apiRequest(`/clients/${id}/audiencias`, { method: 'POST', body: JSON.stringify(datos) }),
  actualizarAudiencia: (id: string, audienciaId: string, datos: Record<string, unknown>) =>
    apiRequest(`/clients/${id}/audiencias/${audienciaId}`, { method: 'PUT', body: JSON.stringify(datos) }),
  saveDNA: (data: any) => apiRequest('/dna-profiles', { method: 'POST', body: JSON.stringify(data) }),
  duplicateDNA: (id: string) => apiRequest(`/dna-profiles/${id}/duplicate`, { method: 'POST' }),
  updateDNA: (id: string, data: any) => apiRequest(`/dna-profiles/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteDNA: (id: string) => apiRequest(`/dna-profiles/${id}`, { method: 'DELETE' }),
  getDNAInsights: (dnaProfileId: string) => apiRequest(`/dna-profiles/${dnaProfileId}/insights`),
  computeFingerprint: (id: string) =>
    apiRequest(`/clients/${id}/fingerprint`, { method: 'POST' }),
  uploadBrandGuideline: async (id: string, file: File) => {
    const token = localStorage.getItem('vt_token');
    const formData = new FormData();
    formData.append('pdf', file);
    const response = await fetch(`${API_URL}/clients/${id}/brand-guideline`, {
      method: 'POST',
      headers: token ? { 'Authorization': `Bearer ${token}` } : {},
      body: formData,
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || 'Error subiendo el PDF');
    }
    return response.json();
  },

  /**
   * Borrar el manual es su propio endpoint, no un PUT con los campos en null:
   * el servidor tiene que borrar además el archivo del bucket, y
   * `brandGuidelinePdfUrl` no puede estar en la allow-list de actualización.
   */
  deleteBrandGuideline: (id: string) =>
    apiRequest(`/clients/${id}/brand-guideline`, { method: 'DELETE' }),
};

export const negativeFeedbackApi = {
  save: (data: { clientId: string; platform: string; content: string; reason: string }) =>
    apiRequest('/feedback/negative', { method: 'POST', body: JSON.stringify(data) }),
};

export const libraryApi = {
  listSaved: () => apiRequest('/saved'),
  saveVariation: (data: any) => apiRequest('/saved', { method: 'POST', body: JSON.stringify(data) }),
  updateVariation: (id: string, data: any) => apiRequest(`/saved/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteVariation: (id: string) => apiRequest(`/saved/${id}`, { method: 'DELETE' }),
  bulkDelete: (ids: string[]) => apiRequest('/saved/bulk-delete', { method: 'POST', body: JSON.stringify({ ids }) }),
  /** Aprueba o desaprueba. Solo decide el responsable de la campaña de cada copy. */
  /** El copy aprobado de antes de las piezas, de un canal sin arte, en un anuncio: desde ahí pasa a Implementación. */
  juntar: (ids: string[]): Promise<{ conjuntoId: string; textos: number }> =>
    apiRequest('/saved/juntar', { method: 'POST', body: JSON.stringify({ ids }) }),
  decidirAprobacion: (ids: string[], aprobar: boolean): Promise<{ aplicados: string[]; rechazados: { id: string; motivo: string }[] }> =>
    apiRequest('/saved/aprobacion', { method: 'POST', body: JSON.stringify({ ids, aprobar }) }),
  listProjects: (clientId?: string) =>
    apiRequest(clientId ? `/projects?clientId=${encodeURIComponent(clientId)}` : '/projects'),
  /** La campaña de un brief; el servidor la crea la primera vez. */
  campanaDeBrief: (dnaProfileId: string) => apiRequest(`/projects/de-brief/${dnaProfileId}`),
  updateProject: (id: string, data: { modoAprobacion?: string; responsableId?: string | null }) =>
    apiRequest(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  createProject: (data: any) => apiRequest('/projects', { method: 'POST', body: JSON.stringify(data) }),
  deleteProject: (id: string) => apiRequest(`/projects/${id}`, { method: 'DELETE' }),
};

export const presetApi = {
  list: () => apiRequest('/presets'),
  create: (data: { name: string; clientId?: string; parameters: any }) =>
    apiRequest('/presets', { method: 'POST', body: JSON.stringify(data) }),
  delete: (id: string) => apiRequest(`/presets/${id}`, { method: 'DELETE' }),
};

export const refineApi = {
  refine: (data: { variations: any[], instruction: string, clientId: string, dnaProfileId?: string }) =>
    apiRequest('/copy/refine', { method: 'POST', body: JSON.stringify(data) }),
};

export const reviewApi = {
  list: () => apiRequest('/review-sessions'),
  getDetail: (id: string) => apiRequest(`/review-sessions/${id}`),
  /** `incluirAprobadoPorEquipo`: lo que el equipo ya aprobó también va, y queda pendiente hasta que el cliente responda. */
  create: (data: { title: string; variationIds: string[]; expiresInDays?: number; incluirAprobadoPorEquipo?: boolean }) =>
    apiRequest('/review-sessions', { method: 'POST', body: JSON.stringify(data) }),
  /** La ronda 2 (H2.E): el cliente aprueba la pieza terminada, no el texto. */
  crearDePiezas: (data: { title: string; piezaIds: string[]; expiresInDays?: number }) =>
    apiRequest('/review-sessions', { method: 'POST', body: JSON.stringify(data) }),
  delete: (id: string) => apiRequest(`/review-sessions/${id}`, { method: 'DELETE' }),
  // Rutas públicas: fetch directo sin Bearer token
  getByToken: (token: string) =>
    fetch(`${API_URL}/review/public/${token}`).then(r => r.json()),
  /**
   * Las dos rondas entregan por acá. El feedback es de una variación o de una
   * pieza según la ronda de la sesión, y el servidor decide cuál mirar por la
   * `ronda` que tiene guardada — no por lo que diga este body.
   */
  submit: (
    token: string,
    data: {
      reviewerName?: string;
      feedbacks: Array<
        | { savedVariationId: string; decision: string; comment?: string }
        | { piezaId: string; decision: string; feedbackCopy?: string; feedbackDiseno?: string }
        | { planningId: string; decision: string; feedbackCopy?: string }
        | { anuncioId: string; decision: string; feedbackCopy?: string }
      >;
    }
  ) =>
    fetch(`${API_URL}/review/public/${token}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(r => r.json()),
};

/**
 * Tablero de producción (H2 fase 2).
 *
 * Es el único cliente tipado del archivo: `apiRequest` devuelve `any`, así que
 * cada método declara qué trae. Las transiciones son acciones con nombre y no
 * un PUT de `estado` — la máquina de estados vive en el servidor, y varias
 * acciones exigen un motivo escrito.
 */
export const funcionesApi = {
  /** `clientId` null = todas las marcas del workspace. */
  asignar: (userId: string, funcion: string, clientId?: string | null) =>
    apiRequest(`/workspace/members/${userId}/funciones`, {
      method: 'POST',
      body: JSON.stringify({ funcion, clientId: clientId ?? null }),
    }),
  quitar: (userId: string, funcionId: string) =>
    apiRequest(`/workspace/members/${userId}/funciones/${funcionId}`, { method: 'DELETE' }),
};

export const notificacionesApi = {
  /** Siempre la propia: no hay parámetro para pedir la de otro. */
  listar: (): Promise<Bandeja> => apiRequest('/notificaciones'),
  leida: (id: string): Promise<Bandeja> => apiRequest(`/notificaciones/${id}/leida`, { method: 'POST' }),
  todasLeidas: (): Promise<Bandeja> => apiRequest('/notificaciones/leidas', { method: 'POST' }),
};

export const piezasApi = {
  /** El tablero, por marca. */
  listar: (clientId: string): Promise<Pieza[]> =>
    apiRequest(`/piezas?clientId=${encodeURIComponent(clientId)}`),
  /** Mis piezas: cruza las marcas del workspace. */
  mias: (): Promise<Pieza[]> => apiRequest('/piezas/mias'),
  detalle: (id: string): Promise<PiezaDetalle> => apiRequest(`/piezas/${id}`),
  /** Sale del tablero y queda en el historial; su copy vuelve a estar disponible. Solo quien administra. */
  cancelar: (id: string, motivo?: string): Promise<{ id: string; cancelada: true }> =>
    apiRequest(`/piezas/${id}/cancelar`, { method: 'POST', body: JSON.stringify({ motivo }) }),
  /** Solo lectura: se puede pedir cada vez que cambia la selección. */
  proponer: (savedVariationIds: string[]): Promise<PropuestaDePiezas> =>
    apiRequest('/piezas/propuesta', {
      method: 'POST',
      body: JSON.stringify({ savedVariationIds }),
    }),
  crear: (piezas: PiezaAConfirmar[]): Promise<Pieza[]> =>
    apiRequest('/piezas', { method: 'POST', body: JSON.stringify({ piezas }) }),
  renombrar: (id: string, titulo: string): Promise<Pieza> =>
    apiRequest(`/piezas/${id}`, { method: 'PATCH', body: JSON.stringify({ titulo }) }),
  asignar: (id: string, asignadaAId: string): Promise<Pieza> =>
    accion(id, 'asignar', { asignadaAId }),
  reasignar: (id: string, asignadaAId: string): Promise<Pieza> =>
    accion(id, 'reasignar', { asignadaAId }),
  entregar: (id: string, enlace: string): Promise<Pieza> => accion(id, 'entregar', { enlace }),
  aceptar: (id: string, nota?: string): Promise<Pieza> => accion(id, 'aceptar', { nota }),
  /**
   * El motivo va desglosado (H2.E · D7): lo de copy y lo de diseño tienen
   * destinatarios distintos. Al menos uno de los dos, y el servidor lo exige.
   */
  devolver: (id: string, motivos: { notaCopy?: string; notaDiseno?: string }): Promise<Pieza> =>
    accion(id, 'devolver', motivos),
  reabrir: (id: string, motivos: { notaCopy?: string; notaDiseno?: string }): Promise<Pieza> =>
    accion(id, 'reabrir', motivos),
  actualizarCopy: (id: string): Promise<Pieza> => accion(id, 'actualizar-copy', {}),
  /** El responsable corrige el copy dentro de la pieza: la pieza y Copy quedan iguales. */
  corregirCopy: (id: string, correcciones: { slot: string; texto: string }[]): Promise<Pieza> =>
    apiRequest(`/piezas/${id}/corregir-copy`, { method: 'POST', body: JSON.stringify({ correcciones }) }),
  /** Un comentario no mueve la pieza: queda en su historial. */
  comentar: (id: string, nota: string): Promise<Pieza> => accion(id, 'comentar', { nota }),
  /**
   * La entrega de un canal gráfico: el archivo, no un enlace. Va por fetch
   * directo y no por `apiRequest` porque este manda `Content-Type: json`, y un
   * multipart necesita que el navegador arme el boundary.
   */
  subirArchivo: async (id: string, archivo: File): Promise<Pieza> => {
    const cuerpo = new FormData();
    cuerpo.append('archivo', archivo);
    const token = localStorage.getItem('vt_token');
    const respuesta = await fetch(`${API_URL}/piezas/${id}/archivo`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: cuerpo,
    });
    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) throw new Error(datos.error || 'No se pudo subir la pieza');
    return datos;
  },
  /** NO_DISPONIBLE es una caída del proveedor, no un veredicto. */
  reauditar: (id: string): Promise<Pieza> => apiRequest(`/piezas/${id}/reauditar`, { method: 'POST' }),
  decidirHallazgo: (hallazgoId: string, decision: 'ACEPTADO' | 'CORREGIDO', nota?: string): Promise<Pieza> =>
    apiRequest(`/piezas/hallazgos/${hallazgoId}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision, nota }),
    }),
};

const accion = (id: string, nombre: string, datos: Record<string, unknown>): Promise<Pieza> =>
  apiRequest(`/piezas/${id}/${nombre}`, { method: 'POST', body: JSON.stringify(datos) });

/** Decisión 30: quién aprueba cada campaña (se define en Equipo) y lo que espera tu aprobación. */
export const aprobacionesApi = {
  porAprobar: (): Promise<PorAprobar> => apiRequest('/por-aprobar'),
  /** Mi cola común: lo que te toca en los cinco pasos, de todas las marcas, por fecha de salida. */
  miCola: (): Promise<MiColaComun> => apiRequest('/mi-cola'),
  aprobadores: (projectId: string): Promise<AprobadoresDeCampana> => apiRequest(`/projects/${projectId}/aprobadores`),
};

/** F4: los pedidos de copy que llegan de CDM, por campaña. */
export const copywritingApi = {
  pedidos: (clientId: string): Promise<CampanaConPedidos[]> => apiRequest(`/copywriting/pedidos?clientId=${encodeURIComponent(clientId)}`),
  /** MV2: el copy por aprobar de la sábana, por etapa y formato. */
  grupos: (campanaId: string): Promise<GruposDeCopy> => apiRequest(`/campanas/${campanaId}/grupos-de-copy`),
  /** Aprueba las piezas sin marcas del grupo; el servidor decide cuáles. */
  aprobarGrupo: (campanaId: string, grupo: string): Promise<{ piezas: number; textos: number; rechazados: { id: string; motivo: string }[]; quedanMarcadas: number }> =>
    apiRequest(`/campanas/${campanaId}/grupos-de-copy/aprobar`, { method: 'POST', body: JSON.stringify({ grupo }) }),
};

/** F5 · Implementación: los anuncios por montar de una marca y lo que se hace con cada uno. */
export const implementacionApi = {
  /** T5: lo planeado contra lo montado y el historial de aprobaciones de una campaña. */
  reporte: (campanaId: string): Promise<ReporteImplementacion> => apiRequest(`/campanas/${campanaId}/reporte-implementacion`),
  /** «Mi cola»: lo que te toca en todas las marcas con Implementación, por fecha de salida. */
  miCola: (): Promise<AnuncioEnCola[]> => apiRequest('/implementacion/mi-cola'),
  anuncios: (clientId: string): Promise<AnuncioParaMontar[]> => apiRequest(`/implementacion/anuncios?clientId=${encodeURIComponent(clientId)}`),
  montar: (piezaId: string, datos: { plataforma: string; idEnPlataforma: string; montadoEn?: string }): Promise<AnuncioParaMontar> =>
    apiRequest(`/implementacion/anuncios/${piezaId}/montar`, { method: 'POST', body: JSON.stringify(datos) }),
  devolver: (piezaId: string, datos: { motivo: string; texto: string }): Promise<AnuncioParaMontar> =>
    apiRequest(`/implementacion/anuncios/${piezaId}/devolver`, { method: 'POST', body: JSON.stringify(datos) }),
  reabrir: (piezaId: string): Promise<AnuncioParaMontar> => apiRequest(`/implementacion/anuncios/${piezaId}/reabrir`, { method: 'POST' }),
  /** La aprobación final en una campaña interna: un aprobador autoriza lo listo. */
  autorizar: (ids: string[]): Promise<{ autorizados: number }> => apiRequest('/implementacion/autorizar', { method: 'POST', body: JSON.stringify({ ids }) }),
  /** La aprobación final en una campaña con cliente: el enlace con todo lo listo. Si hay uno abierto, devuelve ese. */
  enlace: (campanaId: string): Promise<{ url: string; venceEn: string; cuantos: number }> =>
    apiRequest('/implementacion/enlace', { method: 'POST', body: JSON.stringify({ campanaId }) }),
  destino: (piezaId: string, datos: { destino?: string; utm?: string; sinDestino?: boolean }): Promise<AnuncioParaMontar> =>
    apiRequest(`/implementacion/anuncios/${piezaId}/destino`, { method: 'PUT', body: JSON.stringify(datos) }),
};
