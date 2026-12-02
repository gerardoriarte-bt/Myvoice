/**
 * MV2 · Aprobar por grupos (diseñado el 2026-11-17, construido el 2026-11-30 sin mirar el `.pen`): el copy de una sábana
 * grande se aprueba por grupo —una etapa y un formato—, leyendo una muestra, en vez de pieza por pieza.
 *
 * - **Nunca aprueba lo marcado.** Una pieza con cualquier marca (un chequeo sin IA, el ADN o el revisor) queda fuera
 *   del grupo y se revisa de a una. Los chequeos sin IA se recalculan aquí con los mismos validadores del motor y el
 *   largo del pedido; las marcas del revisor son las que se guardaron con el texto (`marcasDelRevisor`).
 * - **La muestra se ve distinta:** tres piezas elegidas para que se parezcan lo menos posible entre sí, no las primeras.
 * - **El servidor decide qué se aprueba:** el grupo se vuelve a calcular al aprobar, y la aprobación es la de siempre
 *   (`decidirAprobacion`): quien aprueba la campaña, y solo en una campaña que aprueba el equipo.
 *
 * My Voice no lee CDM: las líneas (formato, etapa, canal, textos pedidos) se las pasa la plataforma.
 */

import { prisma } from '../lib/prisma.js';
import { TenantContext } from '../lib/tenancy.js';
import { getChannelSpec, specParaGeneracion } from '../channels/registry.js';
import { ContextoDeValidacion, validateVariation } from '../channels/validators.js';
import { parametrosDeGeneracion } from '../services/parametrosDeGeneracion.js';
import type { CopyVariation, Platform } from '../types.js';

export interface LineaDelGrupo {
  id: string;
  canal: string | null;
  etapa: string;
  formato: string;
  medio: string;
  textos: { clave: string; maximo: number | null; repeticiones: number }[];
}

export interface TextoRevisado {
  id: string;
  slot: string | null;
  slotLabel: string | null;
  content: string;
  charCount: number;
  budget?: number;
  budgetOk?: boolean;
  prohibitionsHit?: string[];
  tuteoHits?: string[];
  oficioHits?: string[];
  adnHits?: string[];
  editorFlags: string[];
}

export interface PiezaDelGrupo {
  conjuntoId: string;
  lineaId: string;
  piezaIndex: number | null;
  textos: TextoRevisado[];
  marcada: boolean;
}

const tieneMarca = (t: TextoRevisado) =>
  t.budgetOk === false ||
  (t.prohibitionsHit?.length ?? 0) > 0 ||
  (t.tuteoHits?.length ?? 0) > 0 ||
  (t.oficioHits?.length ?? 0) > 0 ||
  (t.adnHits?.length ?? 0) > 0 ||
  t.editorFlags.length > 0;

/**
 * Las piezas por aprobar de las líneas de una campaña, cada texto con sus marcas. Solo el copy de la campaña, de la
 * marca y del workspace, sin aprobar y no metido ya en una revisión del cliente (eso lo filtra quien aprueba).
 */
export const piezasPorAprobar = async (
  tenant: TenantContext,
  campana: { id: string; clientId: string; dnaProfileId: string | null },
  lineas: LineaDelGrupo[]
): Promise<PiezaDelGrupo[]> => {
  if (!lineas.length) return [];
  const filas = await prisma.savedVariation.findMany({
    where: {
      projectId: campana.id,
      clientId: campana.clientId,
      client: { workspaceId: tenant.workspaceId },
      lineaDePlanningId: { in: lineas.map(l => l.id) },
      isApproved: false,
      conjuntoId: { not: null },
    },
    select: {
      id: true,
      platform: true,
      slot: true,
      slotLabel: true,
      content: true,
      charCount: true,
      conjuntoId: true,
      piezaIndex: true,
      variationIndex: true,
      lineaDePlanningId: true,
      marcasDelRevisor: true,
    },
    orderBy: [{ piezaIndex: 'asc' }, { savedAt: 'asc' }],
  });
  if (!filas.length) return [];

  // Las reglas de la marca, una vez por campaña: prohibiciones, tratamiento y lo que el ADN dice que no se toca.
  const brief = campana.dnaProfileId
    ? await prisma.contentDNAProfile.findUnique({ where: { id: campana.dnaProfileId }, include: { client: true } })
    : null;
  const p = brief ? (await parametrosDeGeneracion(brief, brief.client)).params : null;
  // Sin el concepto: no se guarda con el copy, y la regla que lo usa solo evita repetirlo en el titular.
  const ctx: ContextoDeValidacion = {
    marca: brief?.client.name,
    adn: { frases: p?.frasesIntocables ?? [], reglas: p?.reglasDeEstilo ?? {} },
  };

  const lineaDe = new Map(lineas.map(l => [l.id, l]));
  const porPieza = new Map<string, PiezaDelGrupo>();
  for (const f of filas) {
    const linea = lineaDe.get(f.lineaDePlanningId!)!;
    const base = getChannelSpec(f.platform);
    // El largo y la cantidad del pedido mandan sobre el spec, como al escribir.
    const spec = base
      ? specParaGeneracion(base, { textosDelPedido: linea.textos.map(t => ({ slot: t.clave, max: t.maximo, porPieza: t.repeticiones })) })
      : null;
    const v: CopyVariation = {
      id: f.id,
      platform: f.platform as Platform,
      type: '',
      slot: f.slot ?? undefined,
      content: f.content,
      charCount: f.charCount,
    };
    const revisado = spec ? validateVariation(v, spec, p?.prohibitions ?? '', p?.tratamiento ?? null, ctx) : v;
    const texto: TextoRevisado = {
      id: f.id,
      slot: f.slot,
      slotLabel: f.slotLabel,
      content: f.content,
      charCount: revisado.charCount,
      budget: revisado.budget,
      budgetOk: revisado.budgetOk,
      prohibitionsHit: revisado.prohibitionsHit,
      tuteoHits: revisado.tuteoHits,
      oficioHits: revisado.oficioHits,
      adnHits: revisado.adnHits,
      editorFlags: f.marcasDelRevisor,
    };
    const pieza = porPieza.get(f.conjuntoId!) ?? { conjuntoId: f.conjuntoId!, lineaId: linea.id, piezaIndex: f.piezaIndex, textos: [], marcada: false };
    pieza.textos.push(texto);
    pieza.marcada ||= tieneMarca(texto);
    porPieza.set(f.conjuntoId!, pieza);
  }
  return [...porPieza.values()];
};

/** Las palabras de una pieza, para comparar cuánto se parecen dos. */
const palabras = (p: PiezaDelGrupo) =>
  new Set(
    p.textos
      .map(t => t.content)
      .join(' ')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .split(/[^a-z0-9ñ]+/)
      .filter(w => w.length > 3)
  );
const parecido = (a: Set<string>, b: Set<string>) => {
  if (!a.size && !b.size) return 1;
  let comunes = 0;
  for (const w of a) if (b.has(w)) comunes++;
  return comunes / (a.size + b.size - comunes);
};

/**
 * La muestra: `n` piezas que se vean distintas. Empieza por la primera y va sumando la que menos se parece a las ya
 * elegidas (la más lejana de su vecina más cercana). Así el equipo lee la variedad del grupo, no tres casi iguales.
 */
export const muestraDistinta = (piezas: PiezaDelGrupo[], n = 3): PiezaDelGrupo[] => {
  if (piezas.length <= n) return piezas;
  const sets = piezas.map(palabras);
  const elegidas = [0];
  while (elegidas.length < n) {
    let mejor = -1;
    let distancia = -1;
    for (let i = 0; i < piezas.length; i++) {
      if (elegidas.includes(i)) continue;
      const cercana = Math.max(...elegidas.map(j => parecido(sets[i], sets[j])));
      if (1 - cercana > distancia) (distancia = 1 - cercana), (mejor = i);
    }
    elegidas.push(mejor);
  }
  return elegidas.map(i => piezas[i]);
};
