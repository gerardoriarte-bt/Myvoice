/**
 * MV2 · Aprobar por grupos (Copywriting, 2026-11-30): el copy de una sábana grande, agrupado por etapa y formato, con
 * una muestra para leer y «Aprobar el grupo». Junta CDM (las líneas de la sábana aprobada) con My Voice (el copy y
 * sus marcas), por eso vive en la plataforma. La regla de qué se aprueba es de My Voice (`myvoice/aprobarPorGrupos.ts`).
 */

import { Response } from 'express';
import { AuthRequest, handleTenantError } from '../middleware/auth.js';
import { assertProjectInWorkspace, TenantContext, TenantError } from '../lib/tenancy.js';
import { pedidosDeCopy } from '../cdm/planning/planningService.js';
import { avanceDeLineas } from '../myvoice/pedidosDeCopy.js';
import { muestraDistinta, piezasPorAprobar, type LineaDelGrupo, type PiezaDelGrupo } from '../myvoice/aprobarPorGrupos.js';
import { decidirAprobacion } from '../services/aprobacion.js';
import { apruebaLaCampana, quienesAprueban, SELECT_APROBADORES } from '../comun/aprobadores.js';
import { prisma } from '../lib/prisma.js';

const ETAPAS = ['RECONOCIMIENTO', 'CONSIDERACION', 'CONVERSION', 'RETENCION'];

const armarGrupos = async (tenant: TenantContext, campanaId: string) => {
  await assertProjectInWorkspace(tenant, campanaId);
  const campana = await prisma.project.findUniqueOrThrow({
    where: { id: campanaId },
    select: { id: true, name: true, dnaProfileId: true, modoAprobacion: true, ...SELECT_APROBADORES },
  });
  if (!campana.clientId) throw new TenantError('La campaña no tiene marca', 409);
  const sabana = (await pedidosDeCopy(tenant, campana.clientId)).find(c => c.campana.id === campana.id);
  const lineas: (LineaDelGrupo & { piezas: number })[] = (sabana?.lineas ?? []).map(l => ({
    id: l.id,
    canal: l.canal,
    etapa: l.etapa,
    formato: l.formato,
    medio: l.medio,
    piezas: l.piezas,
    textos: l.textos,
  }));
  const [piezas, avance] = await Promise.all([
    piezasPorAprobar(tenant, { id: campana.id, clientId: campana.clientId, dnaProfileId: campana.dnaProfileId }, lineas),
    avanceDeLineas(tenant, lineas.map(l => l.id)),
  ]);
  const lineaDe = new Map(lineas.map(l => [l.id, l]));

  // Un grupo es una etapa y un formato (de un medio): puede juntar más de una línea. Se arma desde las líneas, no
  // desde lo pendiente, para que un grupo ya aprobado siga en la pantalla (bloque «Aprobados»).
  const grupos = new Map<
    string,
    { clave: string; etapa: string; medio: string; formato: string; lineas: number; pedidas: number; aprobadas: number; piezas: PiezaDelGrupo[] }
  >();
  const claveDe = (l: { etapa: string; medio: string; formato: string }) => `${l.etapa}|${l.medio}|${l.formato}`;
  for (const l of lineas) {
    const clave = claveDe(l);
    const g = grupos.get(clave) ?? { clave, etapa: l.etapa, medio: l.medio, formato: l.formato, lineas: 0, pedidas: 0, aprobadas: 0, piezas: [] };
    g.lineas++;
    g.pedidas += l.piezas;
    g.aprobadas += Math.min(avance.get(l.id)?.aprobadas ?? 0, l.piezas);
    grupos.set(clave, g);
  }
  for (const p of piezas) grupos.get(claveDe(lineaDe.get(p.lineaId)!))!.piezas.push(p);

  return {
    campana: {
      id: campana.id,
      nombre: campana.name,
      modoAprobacion: campana.modoAprobacion,
      aprueban: quienesAprueban(campana).map(a => ({ id: a.id, nombre: a.name })),
      // Aprobar por grupos es la aprobación interna de siempre: en una campaña del cliente la decide él, por enlace.
      puedoAprobar: campana.modoAprobacion === 'INTERNA' && apruebaLaCampana(tenant.userId, campana),
    },
    // El avance por etapa, en piezas: pedidas, escritas y aprobadas.
    etapas: ETAPAS.map(etapa => {
      const suyas = lineas.filter(l => l.etapa === etapa);
      const a = suyas.map(l => avance.get(l.id) ?? { escritas: 0, aprobadas: 0 });
      return {
        etapa,
        pedidas: suyas.reduce((s, l) => s + l.piezas, 0),
        escritas: a.reduce((s, x) => s + x.escritas, 0),
        aprobadas: a.reduce((s, x) => s + x.aprobadas, 0),
      };
    }).filter(e => e.pedidas > 0),
    grupos: [...grupos.values()]
      .filter(g => g.piezas.length > 0 || g.aprobadas > 0)
      .map(g => {
        const limpias = g.piezas.filter(p => !p.marcada);
        return {
          clave: g.clave,
          etapa: g.etapa,
          medio: g.medio,
          formato: g.formato,
          lineas: g.lineas,
          pedidas: g.pedidas,
          aprobadas: g.aprobadas,
          porAprobar: g.piezas.length,
          // Todas las limpias van completas: «Ver todos» las abre antes de aprobar.
          limpias,
          muestra: muestraDistinta(limpias),
          // Lo marcado se revisa de a uno: va completo.
          marcadas: g.piezas.filter(p => p.marcada),
          // Todos los textos sin marcas del grupo, no solo los de la muestra: es lo que aprueba «Aprobar el grupo».
          idsLimpios: limpias.flatMap(p => p.textos.map(t => t.id)),
        };
      })
      .sort((a, b) => ETAPAS.indexOf(a.etapa) - ETAPAS.indexOf(b.etapa)),
  };
};

export const gruposDeCopy = async (req: AuthRequest, res: Response) => {
  try {
    const r = await armarGrupos(req.tenant!, req.params.id);
    // Los ids son del servidor: la pantalla manda la clave del grupo y el servidor decide qué aprueba.
    res.json({ ...r, grupos: r.grupos.map(({ idsLimpios: _ids, ...g }) => g) });
  } catch (error) {
    handleTenantError(error, res, 'Error al agrupar el copy');
  }
};

/**
 * «Aprobar el grupo»: el servidor vuelve a calcular el grupo y aprueba solo las piezas sin marcas. Lo que se marcó
 * desde que se abrió la pantalla tampoco entra. La aprobación es `decidirAprobacion`, con sus permisos.
 */
export const aprobarGrupo = async (req: AuthRequest, res: Response) => {
  try {
    const clave = typeof req.body?.grupo === 'string' ? req.body.grupo : '';
    if (!clave) throw new TenantError('Falta el grupo', 400);
    const { grupos, campana } = await armarGrupos(req.tenant!, req.params.id);
    if (!campana.puedoAprobar)
      throw new TenantError(
        campana.modoAprobacion === 'CLIENTE' ? 'Esta campaña la aprueba el cliente: mándale el enlace' : 'Lo aprueba quien aprueba la campaña',
        403
      );
    const grupo = grupos.find(g => g.clave === clave);
    if (!grupo || !grupo.porAprobar) throw new TenantError('Ese grupo ya no tiene nada por aprobar', 404);
    if (!grupo.limpias.length) throw new TenantError('Todo lo de este grupo tiene algo que mirar: revísalo de a uno', 409);
    const r = await decidirAprobacion(req.tenant!, grupo.idsLimpios, true);
    res.json({ piezas: grupo.limpias.length, textos: r.aplicados.length, rechazados: r.rechazados, quedanMarcadas: grupo.marcadas.length });
  } catch (error) {
    handleTenantError(error, res, 'Error al aprobar el grupo');
  }
};
