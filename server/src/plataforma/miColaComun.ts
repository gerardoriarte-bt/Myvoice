/**
 * «Mi cola» común (2026-12-02, frame awc66 del .pen): todo lo que le toca a quien mira en los cinco pasos, en todas
 * sus marcas y campañas, por fecha de salida. Una sola lista en lugar de una por paso: quien tiene Copy y Aprobación
 * no tiene que recorrer cinco pantallas para saber qué hacer hoy.
 *
 * No guarda nada: se calcula al leer, pidiéndole a cada módulo lo suyo (como `porAprobar.ts`, `proceso.ts` y
 * `reporteImplementacion.ts`). La regla de quién hace cada cosa es la de cada módulo; donde el trabajo es de una
 * función (Estrategia, Planning, Copy), le toca a quien la tiene para esa marca o para todas y, si nadie la tiene,
 * a quien administra —como la barra «Ahora» y la Mi cola de Implementación—. Aprobar sigue siendo de quien aprueba
 * la campaña (decisión 30), sin ese respaldo.
 *
 * Lo repetido se agrupa: tres piezas de una campaña son una fila. Ningún costo de IA (decisión 27).
 */

import { Response } from 'express';
import { FuncionEquipo, ModuloPlataforma } from '@prisma/client';
import { AuthRequest, handleTenantError } from '../middleware/auth.js';
import { prisma } from '../lib/prisma.js';
import { canManage, TenantContext } from '../lib/tenancy.js';
import { completitudAdn } from '../comun/adn/completitudAdn.js';
import { resolverAdn } from '../comun/adn/resolverAdn.js';
import { pedidosDeCopy, sabanasParaMiCola, sabanasPorAprobarDe, salidaDeCampanas } from '../cdm/planning/planningService.js';
import { avanceDeLineas } from '../myvoice/pedidosDeCopy.js';
import { copyPorAprobarDe } from '../services/aprobacion.js';
import { piezasPorDecidirDe, piezasPorHacerDe } from '../services/piezaService.js';
import { miCola as colaDeImplementacion } from '../implementacion/anuncios.js';

export type PasoDeCola = 1 | 2 | 3 | 4 | 5;

/** Las pantallas a las que lleva un botón (los `ScreenId` del front que hacen falta aquí). */
export type PantallaDeCola = 'adn' | 'plannings' | 'pedidos' | 'saved' | 'produccion' | 'loMio' | 'implementacion';

export interface ItemDeCola {
  paso: PasoDeCola;
  /** Estable entre lecturas: identifica la fila en el front. */
  clave: string;
  /** Qué hacer: «Escribir 3 pedidos de copy». */
  que: string;
  /** «Campaña · Marca · detalle». La fecha la pone el front. */
  contexto: string;
  campana: string | null;
  marca: string;
  /** La fecha de salida (ISO) que ordena la cola; null = sin fecha. */
  fecha: string | null;
  accion: {
    texto: string;
    pantalla: PantallaDeCola;
    clientId: string;
    campanaId?: string | null;
    /** Lo que la pantalla necesita además: la pieza que abrir, la sección del ADN. */
    extra?: { piezaId?: string; clave?: string };
  };
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const unir = (...partes: (string | null | undefined | false)[]) => partes.filter(Boolean).join(' · ');
const primera = (fechas: (string | null | undefined)[]) => fechas.filter((f): f is string => !!f).sort()[0] ?? null;

/** Agrupa por una clave, conservando el orden de llegada. */
const agrupar = <T>(lista: T[], clave: (x: T) => string) => {
  const grupos = new Map<string, T[]>();
  for (const x of lista) grupos.set(clave(x), [...(grupos.get(clave(x)) ?? []), x]);
  return [...grupos.values()];
};

type Funcion = { userId: string; funcion: FuncionEquipo; clientId: string | null };

/**
 * Si el trabajo de una función en una marca le toca a quien mira: la tiene (en la marca o en todas) o, si nadie la
 * tiene, administra.
 */
const leToca = (tenant: TenantContext, funciones: Funcion[]) => (funcion: FuncionEquipo, clientId: string) => {
  const de = funciones.filter(f => f.funcion === funcion && (!f.clientId || f.clientId === clientId));
  return de.some(f => f.userId === tenant.userId) || (de.length === 0 && canManage(tenant.role));
};

type Marca = { id: string; name: string; modulos: ModuloPlataforma[]; campanas: number };

// ---------------------------------------------------------------------------------------------- ① Marca · ADN

const pasoMarca = async (marcas: Marca[], toca: ReturnType<typeof leToca>, salidaDeMarca: (clientId: string) => string | null) => {
  // Solo las marcas con campañas: el ADN incompleto de una marca sin trabajo no bloquea nada hoy.
  const mias = marcas.filter(m => m.campanas > 0 && toca('ESTRATEGIA', m.id));
  if (!mias.length) return [];
  const ids = mias.map(m => m.id);
  const [secciones, audiencias] = await Promise.all([
    prisma.seccionAdn.findMany({ where: { clientId: { in: ids } }, select: { clientId: true, propuesta: true } }),
    prisma.audienciaDeMarca.findMany({ where: { clientId: { in: ids }, origen: 'IA_PROPUESTA', archivada: false }, select: { clientId: true } }),
  ]);
  const items: ItemDeCola[] = [];
  for (const m of mias) {
    const esenciales = completitudAdn(await resolverAdn(m.id)).secciones.filter(s => s.critica && s.estado !== 'COMPLETA');
    const propuestas = secciones.filter(s => s.clientId === m.id && s.propuesta != null).length + audiencias.filter(a => a.clientId === m.id).length;
    if (esenciales.length) {
      items.push({
        paso: 1,
        clave: `adn:${m.id}`,
        que: `Completar el ADN de ${m.name}`,
        contexto: unir(m.name, `falta ${esenciales.map(s => s.nombre).join(', ')}`),
        campana: null,
        marca: m.name,
        fecha: salidaDeMarca(m.id),
        accion: { texto: 'Completar', pantalla: 'adn', clientId: m.id, extra: { clave: esenciales[0].clave } },
      });
    } else if (propuestas) {
      items.push({
        paso: 1,
        clave: `adn-propuestas:${m.id}`,
        que: `Revisar ${plural(propuestas, 'propuesta', 'propuestas')} de la IA en el ADN de ${m.name}`,
        contexto: unir(m.name, 'solo cuentan cuando alguien las aprueba'),
        campana: null,
        marca: m.name,
        fecha: salidaDeMarca(m.id),
        accion: { texto: 'Revisar', pantalla: 'adn', clientId: m.id },
      });
    }
  }
  return items;
};

// ---------------------------------------------------------------------------------------------- ② CDM

const pasoCdm = async (tenant: TenantContext, marcas: Marca[], toca: ReturnType<typeof leToca>) => {
  const conCdm = marcas.filter(m => m.modulos.includes('CDM'));
  if (!conCdm.length) return [];
  const nombre = new Map(conCdm.map(m => [m.id, m.name]));
  const conImplementacion = new Set(conCdm.filter(m => m.modulos.includes('IMPLEMENTACION')).map(m => m.id));
  const [sabanas, porAprobar] = await Promise.all([sabanasParaMiCola(tenant, [...nombre.keys()]), sabanasPorAprobarDe(tenant)]);
  const apruebo = new Set(porAprobar.map(s => s.planningId));
  const items: ItemDeCola[] = [];
  for (const s of sabanas) {
    const marca = nombre.get(s.clientId)!;
    const base = { paso: 2 as const, campana: s.campana, marca };
    const ir = (texto: string) => ({ texto, pantalla: 'plannings' as const, clientId: s.clientId, campanaId: s.campanaId });
    const planning = s.creadoPorId === tenant.userId || toca('PLANNING', s.clientId);
    if (s.estado === 'POR_APROBAR' && apruebo.has(s.planningId)) {
      items.push({
        ...base,
        clave: `sabana-aprobar:${s.planningId}`,
        que: `Aprobar la sábana · versión ${s.version}`,
        contexto: unir(s.campana, marca, plural(s.lineas, 'línea', 'líneas')),
        fecha: s.salida,
        accion: ir('Revisar'),
      });
    } else if ((s.estado === 'EN_ARMADO' || s.estado === 'DEVUELTO') && planning) {
      const devuelta = s.estado === 'DEVUELTO';
      items.push({
        ...base,
        clave: `sabana-armar:${s.planningId}`,
        que: devuelta ? `Corregir la sábana devuelta · versión ${s.version}` : 'Armar la sábana y enviarla a aprobar',
        contexto: unir(s.campana, marca, s.lineas ? plural(s.lineas, 'línea', 'líneas') : 'sin líneas todavía'),
        fecha: s.salida,
        accion: ir(devuelta ? 'Corregir' : 'Enviar'),
      });
    } else if (s.estado === 'APROBADO' && s.lineasSinDestino > 0 && conImplementacion.has(s.clientId) && toca('PLANNING', s.clientId)) {
      // Lo que Implementación pide para montar: sin destino ni «No lleva destino», el anuncio no se puede aprobar.
      items.push({
        ...base,
        clave: `sabana-destino:${s.planningId}`,
        que: `Pegar el destino de ${plural(s.lineasSinDestino, 'línea', 'líneas')}`,
        contexto: unir(s.campana, marca, 'o marcar que no lleva'),
        fecha: s.salidaSinDestino,
        accion: ir('Completar'),
      });
    }
  }
  return items;
};

// ---------------------------------------------------------------------------------------------- ③ Copywriting

const pasoCopy = async (
  tenant: TenantContext,
  marcas: Marca[],
  toca: ReturnType<typeof leToca>,
  salida: Map<string, string | null>
) => {
  const nombre = new Map(marcas.map(m => [m.id, m.name]));
  // Escribir: los pedidos de las sábanas aprobadas, en las marcas con CDM donde la persona escribe.
  const escribe = marcas.filter(m => m.modulos.includes('CDM') && toca('COPY', m.id));
  const porMarca = await Promise.all(escribe.map(async m => ({ m, campanas: await pedidosDeCopy(tenant, m.id) })));
  const avance = await avanceDeLineas(tenant, porMarca.flatMap(x => x.campanas.flatMap(c => c.lineas.map(l => l.id))));
  const items: ItemDeCola[] = [];
  for (const { m, campanas } of porMarca) {
    for (const c of campanas) {
      const porEscribir = c.lineas.filter(l => (avance.get(l.id)?.escritas ?? 0) < l.piezas);
      if (!porEscribir.length) continue;
      const piezas = porEscribir.reduce((t, l) => t + l.piezas - (avance.get(l.id)?.escritas ?? 0), 0);
      items.push({
        paso: 3,
        clave: `pedidos:${c.campana.id}`,
        que: `Escribir ${plural(porEscribir.length, 'pedido de copy', 'pedidos de copy')}`,
        contexto: unir(c.campana.nombre, m.name, plural(piezas, 'pieza', 'piezas')),
        campana: c.campana.nombre,
        marca: m.name,
        fecha: primera(porEscribir.map(l => l.desde)),
        accion: { texto: 'Escribir', pantalla: 'pedidos', clientId: m.id, campanaId: c.campana.id },
      });
    }
  }
  // Aprobar: el copy pendiente de las campañas internas que aprueba (la misma regla que «Por aprobar»).
  for (const c of await copyPorAprobarDe(tenant)) {
    if (!c.clientId || !nombre.has(c.clientId)) continue;
    const marca = nombre.get(c.clientId)!;
    items.push({
      paso: 3,
      clave: `copy-aprobar:${c.campanaId}`,
      que: `Aprobar ${plural(c.cantidad, 'texto de copy', 'textos de copy')}`,
      contexto: unir(c.campana, marca),
      campana: c.campana,
      marca,
      fecha: salida.get(c.campanaId) ?? null,
      accion: { texto: 'Revisar', pantalla: 'saved', clientId: c.clientId, campanaId: c.campanaId },
    });
  }
  return items;
};

// ---------------------------------------------------------------------------------------------- ④ Producción

const pasoProduccion = async (tenant: TenantContext, marcas: Marca[], salida: Map<string, string | null>) => {
  const nombre = new Map(marcas.map(m => [m.id, m.name]));
  const [decidir, hacer] = await Promise.all([piezasPorDecidirDe(tenant), piezasPorHacerDe(tenant)]);
  const items: ItemDeCola[] = [];
  const fila = (
    grupo: { piezaId: string; clientId: string; campanaId: string | null; campana: string | null }[],
    tipo: string,
    que: (n: number) => string,
    texto: string
  ) => {
    const p = grupo[0];
    const marca = nombre.get(p.clientId);
    if (!marca) return;
    items.push({
      paso: 4,
      clave: `${tipo}:${p.campanaId ?? p.piezaId}`,
      que: que(grupo.length),
      contexto: unir(p.campana ?? 'Sin campaña', marca),
      campana: p.campana,
      marca,
      fecha: p.campanaId ? salida.get(p.campanaId) ?? null : null,
      // Una sola pieza se abre en su tarjeta; varias, en el tablero de la campaña.
      accion: {
        texto,
        pantalla: 'produccion',
        clientId: p.clientId,
        campanaId: p.campanaId,
        ...(grupo.length === 1 && { extra: { piezaId: p.piezaId } }),
      },
    });
  };
  const porCampana = <T extends { campanaId: string | null; piezaId: string }>(l: T[]) => agrupar(l, p => p.campanaId ?? p.piezaId);
  for (const g of porCampana(decidir)) fila(g, 'piezas-decidir', n => `Aceptar o devolver ${plural(n, 'pieza', 'piezas')}`, 'Revisar');
  for (const g of porCampana(hacer.filter(p => p.tarea === 'disenar'))) fila(g, 'piezas-disenar', n => `Diseñar ${plural(n, 'pieza', 'piezas')}`, 'Diseñar');
  for (const g of porCampana(hacer.filter(p => p.tarea === 'asignar'))) fila(g, 'piezas-asignar', n => `Asignar ${plural(n, 'pieza', 'piezas')} a diseño`, 'Asignar');
  return items;
};

// ---------------------------------------------------------------------------------------------- ⑤ Implementación

const QUE_IMPLEMENTAR: Record<string, { que: (n: number) => string; texto: string }> = {
  montar: { que: n => `Montar ${plural(n, 'anuncio', 'anuncios')}`, texto: 'Montar' },
  publicar: { que: n => `Publicar ${plural(n, 'anuncio', 'anuncios')}`, texto: 'Publicar' },
  autorizar: { que: n => `Autorizar ${plural(n, 'anuncio', 'anuncios')}`, texto: 'Revisar' },
  corregir: { que: n => `Corregir ${plural(n, 'anuncio devuelto', 'anuncios devueltos')}`, texto: 'Corregir' },
  enviar: { que: n => `Enviar ${plural(n, 'anuncio', 'anuncios')} al cliente`, texto: 'Enviar' },
  destino: { que: n => `Pegar el destino de ${plural(n, 'anuncio', 'anuncios')}`, texto: 'Completar' },
};

const pasoImplementacion = async (tenant: TenantContext, marcas: Marca[]) => {
  if (!marcas.some(m => m.modulos.includes('IMPLEMENTACION'))) return [];
  const yo = tenant.userId;
  // Lo tuyo, no lo que espera a otros: el siguiente paso es de quien mira por nombre (con su función, como aprobador
  // o, si nadie tiene la función, como quien administra). Lo que falta en la sábana ya sale en ② para Planning.
  const cola = (await colaDeImplementacion(tenant)).filter(a => a.depende.quienes.some(p => p.id === yo) && a.depende.rol !== 'Planning');
  const tareaDe = (a: (typeof cola)[number]) =>
    a.tarea ?? (a.depende.texto === 'Por mandar al cliente' ? 'enviar' : a.depende.texto.startsWith('Falta') ? 'destino' : null);
  const conTarea = cola.map(a => ({ a, tarea: tareaDe(a) })).filter((x): x is { a: (typeof cola)[number]; tarea: string } => !!x.tarea);
  return agrupar(conTarea, x => `${x.tarea}:${x.a.clientId}:${x.a.campana?.id ?? '-'}`).map((g): ItemDeCola => {
    const { a, tarea } = g[0];
    const def = QUE_IMPLEMENTAR[tarea];
    return {
      paso: 5,
      clave: `anuncios-${tarea}:${a.clientId}:${a.campana?.id ?? '-'}`,
      que: def.que(g.length),
      contexto: unir(a.campana?.nombre ?? 'Sin campaña', a.marca, g.length === 1 && a.titulo),
      campana: a.campana?.nombre ?? null,
      marca: a.marca,
      fecha: primera(g.map(x => x.a.linea?.desde)),
      accion: { texto: def.texto, pantalla: 'implementacion', clientId: a.clientId, campanaId: a.campana?.id ?? null },
    };
  });
};

// ---------------------------------------------------------------------------------------------- la cola

const NOMBRE_FUNCION: Record<FuncionEquipo, string> = {
  COPY: 'Copy',
  DISENO: 'Diseño',
  APROBACION: 'Aprobación',
  ESTRATEGIA: 'Estrategia',
  PLANNING: 'Planning',
  TRAFFICKER: 'Trafficker',
  COMMUNITY: 'Community',
};

/** «responsable en 2 campañas · Copy en 1 marca · Planning en todas»: lo que la persona hace, para el subtítulo. */
const queHace = async (tenant: TenantContext, funciones: Funcion[]) => {
  const responsable = await prisma.project.count({ where: { workspaceId: tenant.workspaceId, responsableId: tenant.userId } });
  const mias = funciones.filter(f => f.userId === tenant.userId);
  const porFuncion = agrupar(mias, f => f.funcion).map(fs => {
    const marcas = new Set(fs.map(f => f.clientId));
    return `${NOMBRE_FUNCION[fs[0].funcion]} en ${marcas.has(null) ? 'todas' : plural(marcas.size, 'marca', 'marcas')}`;
  });
  return [...(responsable ? [`responsable en ${plural(responsable, 'campaña', 'campañas')}`] : []), ...porFuncion];
};

export const miColaComunDe = async (tenant: TenantContext) => {
  const [workspace, usuario, clientes, funciones] = await Promise.all([
    prisma.workspace.findUnique({ where: { id: tenant.workspaceId }, select: { plataformaPorProcesos: true } }),
    prisma.user.findUnique({ where: { id: tenant.userId }, select: { name: true } }),
    prisma.client.findMany({
      where: { workspaceId: tenant.workspaceId },
      select: { id: true, name: true, modulos: { select: { modulo: true } }, _count: { select: { campanas: true } } },
    }),
    prisma.miembroFuncion.findMany({ where: { workspaceId: tenant.workspaceId }, select: { userId: true, funcion: true, clientId: true } }),
  ]);
  const quien = { nombre: usuario?.name ?? '', hace: await queHace(tenant, funciones) };
  // Es la cola del marco por procesos: apagado, no hay pasos que juntar.
  if (!workspace?.plataformaPorProcesos) return { quien, items: [] as ItemDeCola[], porPaso: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, total: 0 };

  const marcas: Marca[] = clientes.map(c => ({ id: c.id, name: c.name, modulos: c.modulos.map(m => m.modulo), campanas: c._count.campanas }));
  const toca = leToca(tenant, funciones);
  // La fecha de salida de cada campaña sale de su sábana; la de una marca, de su campaña más próxima.
  const campanas = await prisma.project.findMany({ where: { workspaceId: tenant.workspaceId }, select: { id: true, clientId: true } });
  const salida = await salidaDeCampanas(tenant, campanas.map(c => c.id));
  const salidaDeMarca = (clientId: string) => primera(campanas.filter(c => c.clientId === clientId).map(c => salida.get(c.id)));

  const items = (
    await Promise.all([
      pasoMarca(marcas, toca, salidaDeMarca),
      pasoCdm(tenant, marcas, toca),
      pasoCopy(tenant, marcas, toca, salida),
      pasoProduccion(tenant, marcas, salida),
      pasoImplementacion(tenant, marcas),
    ])
  )
    .flat()
    // Por fecha de salida; sin fecha, al final. Empate: el orden del proceso.
    .sort((x, y) => (x.fecha ?? '9999').localeCompare(y.fecha ?? '9999') || x.paso - y.paso || x.marca.localeCompare(y.marca));

  const porPaso = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as Record<PasoDeCola, number>;
  for (const i of items) porPaso[i.paso]++;
  return { quien, items, porPaso, total: items.length };
};

export const miColaComun = async (req: AuthRequest, res: Response) => {
  try {
    res.json(await miColaComunDe(req.tenant!));
  } catch (error) {
    handleTenantError(error, res, 'Error al leer tu cola');
  }
};
