import { getChannelSpec, zonaDe } from '../channels/registry.js';
import { Request, Response } from 'express';
import { AuthRequest, handleTenantError } from '../middleware/auth.js';
import { filterVariationsInWorkspace, TenantError } from '../lib/tenancy.js';
import { prisma } from '../lib/prisma.js';
import { notifyReviewCompleted } from '../services/notificationService.js';
import * as piezasRevision from '../services/revisionDePiezas.js';
import * as planningCdm from '../cdm/planning/planningService.js';
import * as anunciosImpl from '../implementacion/anuncios.js';
import { prepararAviso } from '../services/piezaService.js';
import { AvisoEscrito, enviarEnSegundoPlano, notificar } from '../services/notificacionService.js';
import { WorkspaceRole } from '@prisma/client';
import { aprobadoPorCliente, eventosDeCopy, motivosParaNoRevisar, SIN_APROBACION } from '../services/aprobacion.js';

export const createReviewSession = async (req: AuthRequest, res: Response) => {
  const tenant = req.tenant!;
  const { title, variationIds, piezaIds, expiresInDays, incluirAprobadoPorEquipo } = req.body;

  if (!title) return res.status(400).json({ error: 'title es obligatorio' });

  /**
   * Una sesión es homogénea: o lleva copy o lleva piezas. Mezclarlas obligaría
   * al portal a dibujar dos pantallas distintas en la misma lista, y al cliente
   * a entender que está decidiendo dos cosas que ocurren en momentos diferentes
   * del proceso.
   */
  const conPiezas = Array.isArray(piezaIds) && piezaIds.length > 0;
  const conCopy = Array.isArray(variationIds) && variationIds.length > 0;
  if (conPiezas && conCopy)
    return res.status(400).json({ error: 'Una revisión lleva copys o piezas, no las dos cosas' });
  if (conPiezas) {
    // La ronda de piezas se retiró el 2026-11-24: el cliente aprueba el arte con su copy en Implementación. El portal
    // sigue mostrando las sesiones de piezas que ya existían.
    return res.status(410).json({ error: 'La aprobación del cliente de las piezas ahora es en Implementación, con el copy y el destino' });
  }
  if (!conCopy) {
    return res.status(400).json({ error: 'Hace falta al menos una variación o una pieza' });
  }

  const days = typeof expiresInDays === 'number' && expiresInDays > 0 ? expiresInDays : 7;
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

  try {
    // Una sesión de revisión se publica detrás de un token público: si acá se
    // colaran ids de otro workspace, su copy quedaría expuesto en un enlace sin
    // autenticación. Se filtra contra el workspace y se preserva el orden pedido.
    const owned = new Set(await filterVariationsInWorkspace(tenant, variationIds));
    const items = variationIds.filter((id: string) => owned.has(id));
    if (items.length === 0) {
      throw new TenantError('Ninguna de las variaciones pertenece a este workspace', 404);
    }

    /**
     * Una sesión es de UNA marca.
     *
     * El aislamiento entre empresas ya estaba cubierto, pero esto es otra cosa:
     * dentro de un mismo workspace, una agencia tiene varios clientes. Un
     * enlace con copy de dos marcas le muestra a un cliente el contenido del
     * otro — y el enlace no pide cuenta ni contraseña, así que no hay una
     * segunda barrera que lo atrape.
     */
    const marcas = await prisma.savedVariation.findMany({
      where: { id: { in: items } },
      select: { clientId: true, client: { select: { name: true } } },
      distinct: ['clientId'],
    });
    if (marcas.length > 1) {
      throw new TenantError(
        `Una revisión es de una sola marca, y esta mezcla ${marcas.length}: ${marcas.map(m => m.client.name).join(', ')}. El enlace no pide cuenta, así que cada cliente vería el copy del otro.`,
        400
      );
    }

    // Solo va al cliente el copy de campañas que el cliente aprueba, y que no
    // esté ya aprobado ni en otra revisión abierta (services/aprobacion.ts).
    const conAprobado = incluirAprobadoPorEquipo === true;
    const motivos = await motivosParaNoRevisar(items, conAprobado);
    if (motivos.length) throw new TenantError(`No se puede mandar al cliente: ${motivos.join(' ')}`, 400);

    // Lo que el equipo había aprobado vuelve a quedar pendiente: ahora decide el cliente. Junto con la sesión,
    // para que no quede copy desaprobado sin enlace ni un enlace con copy que figura aprobado.
    const devueltos = conAprobado
      ? (await prisma.savedVariation.findMany({ where: { id: { in: items }, isApproved: true, aprobadoVia: 'INTERNA' }, select: { id: true } })).map(v => v.id)
      : [];
    const yo = await prisma.user.findUnique({ where: { id: tenant.userId }, select: { name: true } });
    const [, , session] = await prisma.$transaction([
      prisma.savedVariation.updateMany({
        where: { id: { in: devueltos } },
        data: SIN_APROBACION,
      }),
      eventosDeCopy(devueltos, 'VUELTO_A_PENDIENTE', { id: tenant.userId, nombre: yo?.name ?? null }, 'Mandado al cliente'),
      prisma.reviewSession.create({
      data: {
        title,
        expiresAt,
        workspaceId: tenant.workspaceId,
        createdById: tenant.userId,
        items: {
          createMany: {
            data: items.map((id: string, index: number) => ({
              savedVariationId: id,
              sortOrder: index,
            })),
          },
        },
      },
      include: {
        items: { include: { savedVariation: { select: { id: true, platform: true, type: true, content: true, charCount: true } } } },
      },
      }),
    ]);

    res.status(201).json(session);
  } catch (error) {
    handleTenantError(error, res, 'Error al crear la sesión de revisión');
  }
};

export const listReviewSessions = async (req: AuthRequest, res: Response) => {
  try {
    const sessions = await prisma.reviewSession.findMany({
      where: { workspaceId: req.tenant!.workspaceId },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { items: true } },
        submission: { select: { submittedAt: true, reviewerName: true } },
        // Un item alcanza: una sesión es de una sola marca, y la lista sin
        // marca obliga a abrir cada sesión para saber de quién es.
        items: {
          take: 1,
          select: {
            savedVariation: { select: { client: { select: { id: true, name: true } } } },
            pieza: { select: { client: { select: { id: true, name: true } } } },
          },
        },
      },
    });
    // La marca sube al nivel de la sesión y el item auxiliar se descarta: la
    // pantalla no tiene por qué saber que vino de ahí.
    res.json(
      sessions.map(({ items, ...s }) => {
        const marca = items[0]?.savedVariation?.client ?? items[0]?.pieza?.client ?? null;
        // El id además del nombre: la pantalla filtra por la marca activa, y dos
        // marcas pueden llamarse igual (producción tuvo dos «Terpel»).
        return { ...s, marca: marca?.name ?? null, clientId: marca?.id ?? null };
      })
    );
  } catch (error) {
    console.error('listReviewSessions error:', error);
    res.status(500).json({ error: 'Error al listar sesiones de revisión' });
  }
};

export const getReviewSessionDetail = async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  try {
    const session = await prisma.reviewSession.findUnique({
      where: { id },
      include: {
        items: {
          orderBy: { sortOrder: 'asc' },
          include: {
            savedVariation: { select: { id: true, platform: true, type: true, content: true, charCount: true } },
            // La ronda de piezas (H2.E) no tiene savedVariation: sin esto el
            // detalle de una revisión de piezas respondida rompía Revisiones.
            pieza: { select: { id: true, platform: true, formato: true, titulo: true } },
          },
        },
        submission: {
          include: {
            feedbacks: { select: { savedVariationId: true, piezaId: true, decision: true, feedbackCopy: true, feedbackDiseno: true } },
          },
        },
      },
    });
    if (!session || session.workspaceId !== req.tenant!.workspaceId) {
      return res.status(404).json({ error: 'Sesión no encontrada' });
    }
    res.json(session);
  } catch (error) {
    console.error('getReviewSessionDetail error:', error);
    res.status(500).json({ error: 'Error al cargar detalle' });
  }
};

export const deleteReviewSession = async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  try {
    const session = await prisma.reviewSession.findUnique({ where: { id } });
    if (!session || session.workspaceId !== req.tenant!.workspaceId) {
      return res.status(404).json({ error: 'Sesión no encontrada' });
    }
    await prisma.reviewSession.delete({ where: { id } });
    res.json({ success: true });
  } catch (error) {
    console.error('deleteReviewSession error:', error);
    res.status(500).json({ error: 'Error al eliminar la sesión' });
  }
};

/**
 * Quién firma el portal (D1-A, «manda la marca»; docs/plan-a2-whitelabel.md, 2026-12-02): el logo de la marca de
 * la sesión y el nombre del workspace que la envía. Es lo único que se agrega a esta respuesta sin autenticación:
 * nada más de la marca ni del workspace. La marca se busca dentro del workspace de la sesión.
 */
const identidadDelPortal = async (s: {
  workspaceId: string;
  items: { savedVariation?: { clientId: string } | null; piezaId: string | null; planningId: string | null; anuncioId: string | null }[];
}) => {
  const i = s.items[0];
  const clientId =
    i?.savedVariation?.clientId ??
    (i?.anuncioId
      ? (await prisma.anuncio.findUnique({ where: { id: i.anuncioId }, select: { clientId: true } }))?.clientId
      : i?.planningId
        ? (await prisma.planning.findUnique({ where: { id: i.planningId }, select: { clientId: true } }))?.clientId
        : i?.piezaId
          ? (await prisma.pieza.findUnique({ where: { id: i.piezaId }, select: { clientId: true } }))?.clientId
          : null);
  const [marca, workspace] = await Promise.all([
    clientId ? prisma.client.findFirst({ where: { id: clientId, workspaceId: s.workspaceId }, select: { logoUrl: true } }) : null,
    prisma.workspace.findUnique({ where: { id: s.workspaceId }, select: { name: true } }),
  ]);
  return { marcaLogo: marca?.logoUrl ?? null, enviadoPor: workspace?.name ?? null };
};

export const getReviewByToken = async (req: Request, res: Response) => {
  const { token } = req.params;
  try {
    const session = await prisma.reviewSession.findUnique({
      where: { token },
      include: {
        items: {
          orderBy: { sortOrder: 'asc' },
          include: {
            savedVariation: {
              select: {
                id: true,
                platform: true,
                type: true,
                content: true,
                charCount: true,
                clientId: true,
                client: { select: { name: true } },
                // Para que el cliente vea piezas y no textos sueltos (2026-11-23): un anuncio de Google Ads es uno,
                // con sus 18 textos, no 18 anuncios.
                slot: true,
                slotLabel: true,
                conjuntoId: true,
                piezaIndex: true,
                variationIndex: true,
                project: { select: { name: true, dnaProfile: { select: { goal: true } } } },
              },
            },
          },
        },
        submission: { select: { submittedAt: true, reviewerName: true } },
      },
    });

    if (!session) return res.status(404).json({ error: 'Sesión de revisión no encontrada' });

    if (new Date() > session.expiresAt) {
      return res.status(410).json({ error: 'Esta sesión de revisión ha expirado' });
    }

    if (session.status === 'PENDING') {
      await prisma.reviewSession.update({ where: { id: session.id }, data: { status: 'IN_REVIEW' } });
      session.status = 'IN_REVIEW';
    }
    const identidad = await identidadDelPortal(session);

    // La ronda 2 devuelve la pieza con su previa firmada y el copy que el
    // cliente ya aprobó. Nada más: ni el enlace de entrega, ni los hallazgos,
    // ni quién la diseñó — todo esto vive detrás de un token sin autenticación.
    if (session.ronda === 'PIEZA') {
      const ids = session.items.map(i => i.piezaId).filter((id): id is string => !!id);
      const { items: _descartados, ...cabecera } = session;
      const piezas = await piezasRevision.presentarPiezas(ids);
      return res.json({ ...cabecera, ...identidad, marca: piezas[0]?.marca ?? null, piezas });
    }

    // La aprobación final antes de implementar (F5, 2026-11-24): arte, copy, caption, destino y fechas por anuncio.
    if (session.ronda === 'IMPLEMENTACION') {
      const ids = session.items.map(i => i.anuncioId).filter((id): id is string => !!id);
      const { items: _descartados, ...cabecera } = session;
      const implementacion = await anunciosImpl.presentarParaElCliente(session, ids);
      return res.json({ ...cabecera, ...identidad, marca: implementacion.marca, implementacion });
    }

    // La ronda de la sábana (F3b): la campaña, la marca, las fechas y las líneas. Nada interno.
    if (session.ronda === 'SABANA') {
      const planningId = session.items[0]?.planningId;
      if (!planningId) return res.status(404).json({ error: 'Sesión de revisión no encontrada' });
      const { items: _descartados, ...cabecera } = session;
      const sabana = await planningCdm.presentarParaElCliente(planningId);
      return res.json({ ...cabecera, ...identidad, marca: sabana.marca, sabana });
    }

    /**
     * La marca, al nivel de la sesión. Desde que una revisión es de una sola
     * marca se puede afirmar sin recorrer los items — y el cliente necesita
     * reconocer de entrada que lo que está mirando es lo suyo.
     */
    // Cada texto con su zona (en la pieza, acompaña la publicación o indicación interna) y su orden en la pieza,
    // según el spec del canal. Las campañas, con su objetivo, para que el cliente sepa qué está aprobando.
    const items = session.items.map(i => {
      const v = i.savedVariation;
      if (!v) return i;
      const slots = getChannelSpec(v.platform)?.slots ?? [];
      const base = v.slot?.replace(/\d+$/, '') ?? null;
      const orden = slots.findIndex(s => s.id === v.slot || s.id === base);
      const { project, ...resto } = v;
      return { ...i, savedVariation: { ...resto, zona: zonaDe(v.platform, v.slot), ordenSlot: orden < 0 ? 99 : orden, campana: project?.name ?? null } };
    });
    const campanas = new Map<string, string | null>();
    for (const i of session.items) if (i.savedVariation?.project) campanas.set(i.savedVariation.project.name, i.savedVariation.project.dnaProfile?.goal ?? null);
    res.json({
      ...session,
      ...identidad,
      items,
      marca: session.items[0]?.savedVariation?.client?.name ?? null,
      campanas: [...campanas.entries()].map(([nombre, objetivo]) => ({ nombre, objetivo })),
    });
  } catch (error) {
    console.error('getReviewByToken error:', error);
    res.status(500).json({ error: 'Error al cargar la sesión de revisión' });
  }
};

export const submitReview = async (req: Request, res: Response) => {
  const { token } = req.params;
  const { reviewerName, feedbacks } = req.body;

  if (!Array.isArray(feedbacks) || feedbacks.length === 0) {
    return res.status(400).json({ error: 'feedbacks es obligatorio y debe ser un array' });
  }

  try {
    const session = await prisma.reviewSession.findUnique({
      where: { token },
      // Quien creó la sesión es quien tiene que enterarse de que el cliente
      // respondió. Hasta H3.D esto iba a una casilla fija del entorno.
      include: {
        createdBy: { select: { email: true } },
        items: { select: { piezaId: true, savedVariationId: true, planningId: true, anuncioId: true } },
      },
    });

    if (!session) return res.status(404).json({ error: 'Sesión de revisión no encontrada' });
    if (new Date() > session.expiresAt) return res.status(410).json({ error: 'Esta sesión de revisión ha expirado' });
    if (session.status === 'COMPLETED') return res.status(409).json({ error: 'Esta sesión ya fue enviada' });

    // La aprobación final (F5): una decisión por anuncio; pedir cambios exige decir cuáles.
    if (session.ronda === 'IMPLEMENTACION') {
      const deLaSesion = new Set(session.items.map(i => i.anuncioId).filter((id): id is string => !!id));
      const decisiones = feedbacks
        .filter((f: any) => typeof f?.anuncioId === 'string' && deLaSesion.has(f.anuncioId) && ['APPROVED', 'REJECTED'].includes(f.decision))
        .map((f: any) => ({ anuncioId: f.anuncioId, decision: f.decision, comentario: typeof f.feedbackCopy === 'string' ? f.feedbackCopy.trim().slice(0, 1000) : '' }));
      if (decisiones.length < deLaSesion.size) return res.status(400).json({ error: 'Falta decidir algún anuncio' });
      if (decisiones.some((d: any) => d.decision === 'REJECTED' && !d.comentario)) return res.status(400).json({ error: 'Para pedir cambios, escribe cuáles.' });
      const cliente = typeof reviewerName === 'string' && reviewerName.trim() ? reviewerName.trim() : 'El cliente';
      await prisma.$transaction(async tx => {
        const entrega = await tx.reviewSubmission.create({ data: { reviewSessionId: session.id, reviewerName: reviewerName || null }, select: { id: true } });
        await tx.reviewItemFeedback.createMany({
          data: decisiones.map((d: any) => ({ reviewSubmissionId: entrega.id, anuncioId: d.anuncioId, decision: d.decision, feedbackCopy: d.comentario || null })),
        });
        await anunciosImpl.aplicarRespuestaDelCliente(tx, session, deLaSesion, decisiones, cliente);
        await tx.reviewSession.update({ where: { id: session.id }, data: { status: 'COMPLETED' } });
      });
      return res.json({ ok: true });
    }

    // La sábana (F3b): una sola decisión sobre el planning de la sesión; devolverla pide comentario.
    if (session.ronda === 'SABANA') {
      const planningId = session.items[0]?.planningId;
      const f = feedbacks.find((x: any) => x?.planningId === planningId);
      if (!planningId || !f || !['APPROVED', 'REJECTED'].includes(f.decision)) {
        return res.status(400).json({ error: 'Falta la decisión sobre la sábana' });
      }
      const comentario = typeof f.feedbackCopy === 'string' ? f.feedbackCopy.trim().slice(0, 1000) : '';
      if (f.decision === 'REJECTED' && !comentario) return res.status(400).json({ error: 'Para devolverla, escribe qué hay que cambiar.' });
      const cliente = typeof reviewerName === 'string' && reviewerName.trim() ? reviewerName.trim() : 'El cliente';
      // Los correos salen después de la transacción; se guardan acá para no mandarlos si algo falla.
      const despues: { correos?: () => void } = {};
      try {
        await prisma.$transaction(async tx => {
          const entrega = await tx.reviewSubmission.create({
            data: { reviewSessionId: session.id, reviewerName: reviewerName || null },
            select: { id: true },
          });
          await tx.reviewItemFeedback.create({
            data: { reviewSubmissionId: entrega.id, planningId, decision: f.decision, feedbackCopy: comentario || null },
          });
          despues.correos = await planningCdm.aplicarRespuestaDelCliente(tx, session, planningId, f.decision === 'APPROVED', comentario, cliente);
          await tx.reviewSession.update({ where: { id: session.id }, data: { status: 'COMPLETED' } });
        });
      } catch (error: any) {
        if (error?.statusCode === 409) return res.status(409).json({ error: error.message });
        throw error;
      }
      despues.correos?.();
      return res.json({ ok: true });
    }

    if (session.ronda === 'PIEZA') {
      const deLaSesion = new Set(session.items.map(i => i.piezaId).filter((id): id is string => !!id));
      const decisiones = feedbacks.filter((f: any) => typeof f?.piezaId === 'string');

      // Pedir cambios sin decir cuáles no se puede: no le dice a nadie qué
      // arreglar, y antes ni siquiera dejaba rastro en el historial.
      const mudo = decisiones.find(
        (f: any) =>
          f.decision === 'REJECTED' &&
          !(typeof f.feedbackCopy === 'string' && f.feedbackCopy.trim()) &&
          !(typeof f.feedbackDiseno === 'string' && f.feedbackDiseno.trim())
      );
      if (mudo) return res.status(400).json({ error: 'Para pedir cambios, escribe qué cambiar: del mensaje, del arte o de los dos.' });

      let movidas: { piezaId: string; rechazada: boolean }[] = [];
      await prisma.$transaction(async tx => {
        const entrega = await tx.reviewSubmission.create({
          data: { reviewSessionId: session.id, reviewerName: reviewerName || null },
          select: { id: true },
        });
        // Todo junto o nada: una entrega a medias dejaría piezas movidas sin el
        // motivo que las movió.
        movidas = await piezasRevision.aplicarDecisiones(
          tx,
          entrega.id,
          typeof reviewerName === 'string' && reviewerName.trim() ? reviewerName.trim() : 'El cliente',
          deLaSesion,
          decisiones
        );
        await tx.reviewSession.update({ where: { id: session.id }, data: { status: 'COMPLETED' } });
      });

      notifyReviewCompleted({
        sessionTitle: session.title,
        reviewerName,
        approvedCount: decisiones.filter((f: any) => f.decision === 'APPROVED').length,
        rejectedCount: decisiones.filter((f: any) => f.decision === 'REJECTED').length,
        para: [session.createdBy.email],
      }).catch(() => {});

      // En la bandeja: al responsable, que el cliente respondió; a la
      // diseñadora, lo que vuelve a sus manos. Nunca tumba la respuesta.
      avisarRespuestaDelCliente(session.workspaceId, movidas).catch(e =>
        console.error('[revision] avisos de la respuesta del cliente:', e)
      );

      return res.status(201).json({ message: 'Revisión enviada con éxito' });
    }

    /*
     * Solo cuentan las decisiones sobre los items de ESTA sesión. Antes el
     * endpoint —público, sin cuenta— aprobaba cualquier id que viniera en el
     * body, de esta marca, de otra o de otro workspace.
     */
    const deLaSesion = new Set(session.items.map(i => i.savedVariationId).filter((id): id is string => !!id));
    const validos = feedbacks.filter(
      (f: any) => typeof f?.savedVariationId === 'string' && deLaSesion.has(f.savedVariationId)
    );
    if (validos.length === 0) return res.status(400).json({ error: 'Ninguna decisión corresponde a esta revisión' });

    // Pre-fetch all variations to avoid queries inside the transaction
    const variationIds: string[] = validos.map((f: any) => f.savedVariationId);
    const variations = await prisma.savedVariation.findMany({
      where: { id: { in: variationIds } },
      select: { id: true, clientId: true, platform: true, content: true },
    });
    const varMap = new Map(variations.map(v => [v.id, v]));

    const approvedIds = validos
      .filter((f: any) => f.decision === 'APPROVED')
      .map((f: any) => f.savedVariationId);

    const rejectedIds: string[] = validos
      .filter((f: any) => f.decision === 'REJECTED')
      .map((f: any) => f.savedVariationId);

    const rejectedFeedbacks = validos
      .filter((f: any) => f.decision === 'REJECTED')
      .map((f: any) => {
        const v = varMap.get(f.savedVariationId);
        return v ? { clientId: v.clientId, platform: v.platform, content: v.content, reason: f.feedbackCopy || 'Rechazado por el cliente' } : null;
      })
      .filter(Boolean) as { clientId: string; platform: string; content: string; reason: string }[];

    await prisma.$transaction([
      prisma.reviewSubmission.create({
        data: {
          reviewSessionId: session.id,
          reviewerName: reviewerName || null,
          feedbacks: {
            createMany: {
              data: validos.map((f: any) => ({
                savedVariationId: f.savedVariationId,
                decision: f.decision,
                // La ronda de copy solo puede producir feedback de copy: no hay
                // arte que comentar todavía. `feedbackDiseno` queda NULL hasta
                // la ronda 2 (H2.E).
                feedbackCopy: f.comment || null,
              })),
            },
          },
        },
      }),
      ...(approvedIds.length > 0 ? [
        prisma.savedVariation.updateMany({
          where: { id: { in: approvedIds } },
          data: aprobadoPorCliente(reviewerName),
        }),
      ] : []),
      // Un rechazo del cliente DESAPRUEBA. Antes no tocaba nada, y un copy
      // aprobado antes de mandarlo seguía «aprobado» después de que el cliente
      // lo rechazara — y podía ir a producción.
      ...(rejectedIds.length > 0 ? [
        prisma.savedVariation.updateMany({
          where: { id: { in: rejectedIds } },
          data: SIN_APROBACION,
        }),
      ] : []),
      ...(rejectedFeedbacks.length > 0 ? [
        prisma.negativeFeedback.createMany({ data: rejectedFeedbacks }),
      ] : []),
      prisma.reviewSession.update({
        where: { id: session.id },
        data: { status: 'COMPLETED' },
      }),
    ]);

    // Fire-and-forget — no bloquea la respuesta al cliente
    notifyReviewCompleted({
      sessionTitle: session.title,
      reviewerName,
      approvedCount: approvedIds.length,
      rejectedCount: rejectedFeedbacks.length,
      para: [session.createdBy.email],
    }).catch(() => {});

    res.status(201).json({ message: 'Revisión enviada con éxito' });
  } catch (error) {
    console.error('submitReview error:', error);
    res.status(500).json({ error: 'Error al procesar la revisión' });
  }
};

/**
 * Los avisos de una respuesta del cliente en la ronda de piezas. Va afuera de
 * la transacción del portal: si un aviso falla, la respuesta del cliente ya
 * quedó guardada, que es lo que no se puede perder.
 */
const avisarRespuestaDelCliente = async (workspaceId: string, movidas: { piezaId: string; rechazada: boolean }[]) => {
  // El cliente no tiene cuenta: el aviso sale sin autor, y nadie queda excluido.
  const tenant = { workspaceId, userId: '', role: WorkspaceRole.MEMBER };
  for (const m of movidas) {
    const pieza = await prisma.pieza.findUnique({ where: { id: m.piezaId } });
    if (!pieza) continue;
    const avisos = [await prepararAviso(tenant, pieza, 'RESPUESTA_CLIENTE')];
    if (m.rechazada && pieza.asignadaAId) avisos.push(await prepararAviso(tenant, pieza, 'DEVOLUCION', pieza.asignadaAId));
    let escritos: AvisoEscrito[] = [];
    await prisma.$transaction(async tx => {
      for (const a of avisos) escritos = escritos.concat(await notificar(tx, tenant, a.evento, a.destinatarios));
    });
    enviarEnSegundoPlano(tenant, escritos);
  }
};
