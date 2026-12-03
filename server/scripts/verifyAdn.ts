/**
 * El ADN por capas, de punta a punta, contra una base de prueba (decisión 16, spec-plataforma § 5b).
 *
 *   DATABASE_URL=<base desechable> npm run verify:adn
 *
 * Crea su propio workspace con una madre y una submarca, recorre el ciclo y lo borra al final:
 * no hereda ni antes del backfill ni antes de confirmar el ADN de la madre (docs/plan-revision-adn.md);
 * confirmar exige revisar las cinco secciones; después suma prohibiciones y keywords y hereda lo vacío;
 * un cambio en la madre le crea una versión nueva; una versión fijada resuelve la foto vieja; borrar
 * la madre la deja suelta. Del ADN 2.0 (docs/plan-adn-2.md): las frases suman, las audiencias se heredan
 * o son propias, lo propuesto por la IA no llega hasta confirmarlo, la completitud exige las
 * imprescindibles y una versión de antes lee `guias` como reglas de estilo. No gasta crédito de IA.
 * Corre en CI junto a verify:isolation.
 */

import { PrismaClient } from '@prisma/client';
import { confirmarPropuesta, guardarAdnDesdeColumnas, guardarSeccion, marcarRevisada } from '../src/comun/adn/guardarAdn.js';
import { actualizarAudiencia, crearAudiencia } from '../src/comun/adn/audiencias.js';
import { completitudAdn } from '../src/comun/adn/completitudAdn.js';
import { faltasDeAdn } from '../src/comun/adn/estilo.js';
import { parametrosDeGeneracion } from '../src/services/parametrosDeGeneracion.js';
import { resolverAdn } from '../src/comun/adn/resolverAdn.js';
import { confirmarAdn, estadoDeRevision, revisarSeccion } from '../src/comun/adn/revisionAdn.js';
import { TenantContext, TenantError } from '../src/lib/tenancy.js';

const prisma = new PrismaClient();
let fallas = 0;
const comprobar = (nombre: string, ok: boolean, detalle = '') => {
  console.log(`${ok ? '✓' : '✗'} ${nombre}${ok || !detalle ? '' : ` — ${detalle}`}`);
  if (!ok) fallas++;
};

async function main() {
  const sello = Date.now();
  const workspace = await prisma.workspace.create({ data: { name: `verify-adn ${sello}`, slug: `verify-adn-${sello}` } });
  try {
    const madre = await prisma.client.create({
      data: {
        workspaceId: workspace.id,
        name: 'Madre',
        industry: 'Energía',
        voice: 'Cercana',
        valueProposition: 'La energía que mueve al país',
        brandProhibitions: 'gratis',
        brandKeywords: 'energía',
      },
    });
    const sub = await prisma.client.create({
      data: {
        workspaceId: workspace.id,
        name: 'Submarca',
        industry: 'Energía',
        marcaMadreId: madre.id,
        valueProposition: 'Puntos en cada tanqueo',
        brandProhibitions: 'regalo',
      },
    });

    // 1. Sin secciones: se lee el ADN de hoy, sin herencia.
    let adn = await resolverAdn(sub.id);
    comprobar('sin backfill se leen las columnas', adn.fuente === 'columnas' && adn.version === null);
    comprobar('sin backfill la submarca no hereda', adn.secciones.prohibiciones.texto === 'regalo' && adn.secciones.voz.texto === '');

    // 2. El backfill: madre primero, después la submarca. Sin confirmar la madre, no hay herencia.
    await guardarAdnDesdeColumnas(madre.id, { motivo: 'inicial' });
    await guardarAdnDesdeColumnas(sub.id, { motivo: 'inicial' });
    adn = await resolverAdn(sub.id);
    comprobar('con secciones pero sin confirmar la madre, no hereda', adn.fuente === 'secciones' && adn.marcaMadre === null && adn.secciones.prohibiciones.texto === 'regalo');

    // 3. La revisión: confirmar exige las cinco; corregir escribe la columna y deja la sección revisada.
    const tenant = { userId: 'verify-adn', workspaceId: workspace.id } as unknown as TenantContext;
    const sinRevisar = await confirmarAdn(tenant, madre.id).then(() => 'confirmó', (e: TenantError) => e.statusCode);
    comprobar('confirmar sin revisar responde 409', sinRevisar === 409, String(sinRevisar));
    for (const clave of ['voz', 'propuestaDeValor', 'reglasDeEstilo', 'prohibiciones']) await revisarSeccion(tenant, madre.id, clave);
    let estado = await revisarSeccion(tenant, madre.id, 'keywords', 'energía, movilidad');
    const columna = (await prisma.client.findUnique({ where: { id: madre.id }, select: { brandKeywords: true } }))?.brandKeywords;
    comprobar('corregir escribe la columna', columna === 'energía, movilidad', String(columna));
    comprobar('las cinco quedan revisadas', estado.revisadas === 5 && estado.requiere, `${estado.revisadas}`);
    const confirmado = await confirmarAdn(tenant, madre.id);
    comprobar('confirmar enciende la herencia de 1 submarca', confirmado.submarcasAfectadas === 1 && !confirmado.estado.requiere);

    adn = await resolverAdn(sub.id);
    comprobar('las prohibiciones suman las de la madre', adn.secciones.prohibiciones.texto === 'gratis, regalo', adn.secciones.prohibiciones.texto);
    comprobar('las keywords de la madre llegan', adn.secciones.keywords.texto === 'energía, movilidad' && adn.secciones.keywords.origen === 'MADRE');
    comprobar('la voz vacía hereda la de la madre', adn.secciones.voz.texto === 'Cercana' && adn.secciones.voz.modo === 'HEREDA');
    comprobar('la propuesta propia manda', adn.secciones.propuestaDeValor.texto === 'Puntos en cada tanqueo' && adn.secciones.propuestaDeValor.origen === 'PROPIA');
    comprobar('versión 2 con la versión 2 de la madre', adn.version === 2 && adn.versionMadre === 2, `${adn.version}/${adn.versionMadre}`);

    // 4. Guardar sin cambios no crea versión.
    const igual = await guardarAdnDesdeColumnas(sub.id);
    comprobar('guardar sin cambios no crea versión', igual.version === null);

    // 5. Un cambio en la madre llega a la submarca, con una versión nueva, y deja la sección sin revisar.
    await prisma.client.update({ where: { id: madre.id }, data: { brandProhibitions: 'gratis, sorteo' } });
    const cambio = await guardarAdnDesdeColumnas(madre.id);
    comprobar('el cambio en la madre afecta a 1 submarca', cambio.submarcasAfectadas === 1, String(cambio.submarcasAfectadas));
    estado = await estadoDeRevision(madre.id);
    comprobar('la sección cambiada queda sin revisar', estado.secciones.find(x => x.clave === 'prohibiciones')?.revisada === false);
    adn = await resolverAdn(sub.id);
    comprobar('la submarca resuelve en vivo con lo nuevo de la madre', adn.secciones.prohibiciones.texto === 'gratis, sorteo, regalo', adn.secciones.prohibiciones.texto);
    comprobar('la submarca está en la versión 3 (madre 3)', adn.version === 3 && adn.versionMadre === 3, `${adn.version}/${adn.versionMadre}`);

    // 6. Una campaña fijada en una versión sigue con la foto de entonces.
    const fijada = await resolverAdn(sub.id, { version: 2 });
    comprobar('la versión 2 resuelve con la madre de entonces', fijada.secciones.prohibiciones.texto === 'gratis, regalo', fijada.secciones.prohibiciones.texto);
    const antesDeConfirmar = await resolverAdn(sub.id, { version: 1 });
    comprobar('la versión 1, de antes de confirmar, no hereda', antesDeConfirmar.marcaMadre === null && antesDeConfirmar.secciones.prohibiciones.texto === 'regalo');
    const inexistente = await resolverAdn(sub.id, { version: 99 });
    comprobar('una versión que no existe resuelve la vigente', inexistente.version === 3);

    // 7. Con texto propio la sección pasa a propia.
    await prisma.client.update({ where: { id: sub.id }, data: { voice: 'Juguetona' } });
    await guardarAdnDesdeColumnas(sub.id);
    adn = await resolverAdn(sub.id);
    comprobar('con voz propia deja de heredar', adn.secciones.voz.texto === 'Juguetona' && adn.secciones.voz.modo === 'PROPIA');

    // 8. ADN 2.0: frases que suman, audiencias heredadas o propias, propuestas de la IA.
    const yo = { autorId: 'verify-adn' };
    const fr = await guardarSeccion(madre.id, 'frasesIntocables', { contenido: { texto: 'ViveTerpel\nPuntos ViveTerpel' } }, yo);
    comprobar('una sección nueva de la madre llega a 1 submarca', fr.submarcasAfectadas === 1, String(fr.submarcasAfectadas));
    await guardarSeccion(sub.id, 'frasesIntocables', { contenido: { texto: 'Tienda Altoque' } }, yo);
    adn = await resolverAdn(sub.id);
    comprobar('las frases que no se cambian suman las de la madre', adn.secciones.frasesIntocables.texto === 'ViveTerpel\nPuntos ViveTerpel\nTienda Altoque', JSON.stringify(adn.secciones.frasesIntocables.texto));
    const modoMalo = await guardarSeccion(sub.id, 'prohibiciones', { modo: 'PROPIA' }, yo).then(() => 'guardó', (e: TenantError) => e.statusCode);
    comprobar('una sección que suma no acepta otro modo', modoMalo === 400, String(modoMalo));
    const tratamientoMalo = await guardarSeccion(sub.id, 'tratamiento', { contenido: { texto: 'ELLOS' } }, yo).then(() => 'guardó', (e: TenantError) => e.statusCode);
    comprobar('un tratamiento que no existe es 400', tratamientoMalo === 400, String(tratamientoMalo));

    const versionSinAudiencias = (await resolverAdn(sub.id)).version!;
    const desc = { quienEs: 'Padres de 30 a 50', queLeImporta: 'Llegar sin contratiempos', queLaFrena: 'Estaciones que no conoce', comoHabla: 'Práctico' };
    await crearAudiencia(madre.id, { nombre: 'Familias en carretera', descriptores: desc }, yo);
    adn = await resolverAdn(sub.id);
    comprobar('sin audiencias propias, la submarca hereda las de la madre', adn.secciones.audiencias.origen === 'MADRE' && adn.secciones.audiencias.contenido.audiencias?.length === 1);
    const propuesta = await crearAudiencia(madre.id, { nombre: 'Transportadores', descriptores: desc }, { ...yo, origen: 'IA_PROPUESTA', fuente: 'pdf' });
    adn = await resolverAdn(madre.id);
    comprobar('una audiencia propuesta por la IA no llega al motor', adn.secciones.audiencias.contenido.audiencias?.length === 1);
    await actualizarAudiencia(madre.id, propuesta.audiencia.id, { confirmar: true }, yo);
    adn = await resolverAdn(madre.id);
    comprobar('confirmada, entra a la lista', adn.secciones.audiencias.contenido.audiencias?.length === 2);
    const ajena = await actualizarAudiencia(sub.id, propuesta.audiencia.id, { nombre: 'x' }, yo).then(() => 'guardó', (e: TenantError) => e.statusCode);
    comprobar('la audiencia de otra marca responde 404', ajena === 404, String(ajena));
    await crearAudiencia(sub.id, { nombre: 'Socios ViveTerpel', descriptores: desc }, yo);
    adn = await resolverAdn(sub.id);
    comprobar('con una propia, la submarca usa solo las suyas', adn.secciones.audiencias.origen === 'PROPIA' && adn.secciones.audiencias.texto === 'Socios ViveTerpel', adn.secciones.audiencias.texto);
    await guardarSeccion(sub.id, 'audiencias', { modo: 'HEREDA' }, yo);
    adn = await resolverAdn(sub.id);
    comprobar('en «igual», vuelve a la lista de la madre', adn.secciones.audiencias.texto === 'Familias en carretera · Transportadores', adn.secciones.audiencias.texto);
    const vieja = await resolverAdn(sub.id, { version: versionSinAudiencias });
    comprobar('una versión anterior no ve las audiencias nuevas', !vieja.secciones.audiencias.contenido.audiencias?.length);
    await actualizarAudiencia(madre.id, propuesta.audiencia.id, { archivada: true }, yo);
    adn = await resolverAdn(sub.id);
    comprobar('una audiencia archivada sale de la lista', adn.secciones.audiencias.texto === 'Familias en carretera', adn.secciones.audiencias.texto);

    await guardarSeccion(madre.id, 'productos', { contenido: { texto: '' } }, yo);
    await prisma.seccionAdn.update({
      where: { clientId_clave: { clientId: madre.id, clave: 'productos' } },
      data: { propuesta: { texto: 'Combustibles, lubricantes, tiendas' }, propuestaFuente: 'url', propuestaEn: new Date() },
    });
    adn = await resolverAdn(madre.id);
    comprobar('lo propuesto por la IA no llega antes de confirmarlo', adn.secciones.productos.texto === '');
    await confirmarPropuesta(madre.id, 'productos', 'verify-adn');
    adn = await resolverAdn(madre.id);
    const filaProductos = await prisma.seccionAdn.findUnique({ where: { clientId_clave: { clientId: madre.id, clave: 'productos' } } });
    comprobar('confirmada, llega al motor como IA_CONFIRMADA', adn.secciones.productos.texto === 'Combustibles, lubricantes, tiendas' && filaProductos?.origen === 'IA_CONFIRMADA' && filaProductos.propuesta === null);

    // 9. Sin madre, la submarca queda suelta y no hereda nada.
    await prisma.$transaction(async tx => {
      await tx.client.update({ where: { id: sub.id }, data: { marcaMadreId: null } });
      await guardarAdnDesdeColumnas(sub.id, { motivo: 'familia', tx });
    });
    adn = await resolverAdn(sub.id);
    comprobar('suelta, solo lo propio', adn.marcaMadre === null && adn.secciones.prohibiciones.texto === 'regalo' && adn.secciones.keywords.texto === '');
    const ultima = await prisma.adnVersion.findFirst({ where: { clientId: sub.id }, orderBy: { version: 'desc' } });
    comprobar('salir de la familia es una versión', ultima?.motivo === 'familia' && ultima.madreId === null);

    // 10. Completitud: 75 % y las imprescindibles. Una marca suelta, desde cero.
    const sola = await prisma.client.create({ data: { workspaceId: workspace.id, name: 'Sola', industry: 'Energía' } });
    const largo = 'Una frase con lo que la hace distinta y para quién, más larga que el mínimo de sesenta.';
    let c = completitudAdn(await resolverAdn(sola.id));
    comprobar('una marca vacía está en 0 % y no es apta', c.porcentaje === 0 && !c.apta && c.faltan.length >= 5, `${c.porcentaje} ${c.faltan}`);
    await guardarSeccion(sola.id, 'propuestaDeValor', { contenido: { texto: largo } }, yo);
    await guardarSeccion(sola.id, 'voz', { contenido: { texto: largo } }, yo);
    await guardarSeccion(sola.id, 'prohibiciones', { contenido: { texto: 'gratis, regalo' } }, yo);
    await guardarSeccion(sola.id, 'tratamiento', { contenido: { texto: 'TU' } }, yo);
    await crearAudiencia(sola.id, { nombre: 'Conductores', descriptores: desc }, yo);
    const columnaTratamiento = (await prisma.client.findUnique({ where: { id: sola.id }, select: { tratamiento: true } }))?.tratamiento;
    comprobar('el tratamiento se escribe en su columna', columnaTratamiento === 'TU', String(columnaTratamiento));
    c = completitudAdn(await resolverAdn(sola.id));
    comprobar('con solo las imprescindibles no alcanza el 75 %', c.porcentaje === 67 && !c.apta && c.faltan.length === 2, `${c.porcentaje} ${c.faltan}`);
    await guardarSeccion(sola.id, 'productos', { contenido: { texto: 'Combustible' } }, yo);
    await guardarSeccion(sola.id, 'keywords', { contenido: { texto: 'energía' } }, yo);
    c = completitudAdn(await resolverAdn(sola.id));
    comprobar('con dos más llega al 80 % y es apta', c.porcentaje === 80 && c.apta && c.faltan.length === 0, `${c.porcentaje} ${c.faltan}`);
    await guardarSeccion(sola.id, 'asiSuena', { contenido: { ejemplos: [{ texto: 'a' }, { texto: 'b' }, { texto: 'c' }] } }, yo);
    await guardarSeccion(sola.id, 'frasesIntocables', { contenido: { texto: 'Sola' } }, yo);
    await guardarSeccion(sola.id, 'tratamiento', { contenido: { texto: '' } }, yo);
    c = completitudAdn(await resolverAdn(sola.id));
    comprobar('sin una imprescindible no es apta aunque pase el 75 %', c.porcentaje === 80 && !c.apta && c.faltan.join() === 'tratamiento', `${c.porcentaje} ${c.faltan}`);

    // 11. Reglas de estilo: la pantalla de v1 escribe las notas sin borrar las reglas medibles.
    await guardarSeccion(sola.id, 'reglasDeEstilo', { contenido: { texto: 'Notas', reglas: { emojis: 'no' } } }, yo);
    await prisma.client.update({ where: { id: sola.id }, data: { brandVoiceGuidelines: 'Notas nuevas' } });
    await guardarAdnDesdeColumnas(sola.id);
    adn = await resolverAdn(sola.id);
    comprobar('las notas cambian y las reglas medibles quedan', adn.secciones.reglasDeEstilo.texto === 'Notas nuevas' && adn.secciones.reglasDeEstilo.contenido.reglas?.emojis === 'no');
    await prisma.adnVersion.create({
      data: { clientId: sola.id, version: 999, secciones: { guias: { modo: 'PROPIA', contenido: { texto: 'Guías viejas' } } }, motivo: 'adn' },
    });
    const conGuias = await resolverAdn(sola.id, { version: 999 });
    comprobar('una versión de antes lee las guías como reglas de estilo', conGuias.secciones.reglasDeEstilo.texto === 'Guías viejas', conGuias.secciones.reglasDeEstilo.texto);

    // 12. «Está bien» en cualquier sección (F2): no cambia el ADN, y editarla después la deja sin revisar.
    const versiones = await prisma.adnVersion.count({ where: { clientId: sola.id } });
    await marcarRevisada(sola.id, 'productos', 'verify-adn');
    await marcarRevisada(sola.id, 'audiencias', 'verify-adn');
    const revisadas = await prisma.seccionAdn.findMany({ where: { clientId: sola.id, clave: { in: ['productos', 'audiencias'] } } });
    comprobar(
      '«Está bien» marca la sección sin guardar versión',
      revisadas.length === 2 && revisadas.every(f => f.revisadaEn) && (await prisma.adnVersion.count({ where: { clientId: sola.id } })) === versiones
    );
    await guardarSeccion(sola.id, 'productos', { contenido: { texto: 'Combustible y tienda' } }, yo);
    const editada = await prisma.seccionAdn.findUnique({ where: { clientId_clave: { clientId: sola.id, clave: 'productos' } } });
    comprobar('editarla la deja sin revisar', editada?.revisadaEn === null);
    const malaClave = await marcarRevisada(sola.id, 'guias', 'verify-adn').then(() => 'guardó', (e: TenantError) => e.statusCode);
    comprobar('una clave que no existe es 400', malaClave === 400, String(malaClave));

    // 13. F4: lo que no se toca, sin IA, y las secciones nuevas en lo que recibe el motor.
    const frases = { frases: ['ViveTerpel', 'Puntos ViveTerpel'] };
    comprobar('una frase mal escrita es falta', faltasDeAdn('Acumulá con Vive terpel hoy', frases).length === 1);
    comprobar('escrita igual, o dentro de otra palabra, no', faltasDeAdn('Puntos ViveTerpel y ViveTerpelito', frases).length === 0);
    comprobar('en un hashtag o una mención va sin espacios', faltasDeAdn('#PuntosViveTerpel @viveterpel', frases).length === 0);
    const estilo = { reglas: { emojis: 'no' as const, signosDeApertura: true, sinMayusculasSostenidas: true, formatoDePrecio: '$12.900' } };
    comprobar('sin emojis, signos de apertura y sin gritos', faltasDeAdn('Llegó GRATIS 🎉 Qué esperas?', estilo).length === 3, faltasDeAdn('Llegó GRATIS 🎉 Qué esperas?', estilo).join(' | '));
    comprobar('una sigla corta no es un grito', faltasDeAdn('Tu CRM, ¿listo?', estilo).length === 0);
    const precios = faltasDeAdn('Desde $12900 o $ 8,500 y $45.000', estilo);
    comprobar('los precios siguen el formato de la marca', precios.length === 2 && precios[0].includes('$12.900') && precios[1].includes('$8.500'), precios.join(' | '));
    const perfil = await prisma.contentDNAProfile.create({ data: {
        clientId: sola.id, name: 'Brief', voice: '', goal: 'Venta', product: '', targetAudience: '', theme: '', keywords: '',
        brandVoiceGuidelines: '', valueProposition: '', primaryCTA: '',
      } });
    const { params } = await parametrosDeGeneracion(perfil, await prisma.client.findUniqueOrThrow({ where: { id: sola.id } }));
    comprobar(
      'el motor recibe productos, frases, reglas y los ejemplos de así suena',
      params.productos === 'Combustible y tienda' &&
        params.frasesIntocables.join() === 'Sola' &&
        params.reglasDeEstilo.emojis === 'no' &&
        params.feedbackExamples[0]?.content === 'a',
      JSON.stringify({ p: params.productos, f: params.frasesIntocables, r: params.reglasDeEstilo, e: params.feedbackExamples[0] })
    );

    // 14. Arquetipos (2026-12-03): hasta 3 con su peso, opcionales y sin mover el porcentaje.
    comprobar('sin arquetipos, el motor no recibe ninguno', params.arquetipos.length === 0);
    const antes = completitudAdn(await resolverAdn(sola.id)).porcentaje;
    await guardarSeccion(
      sola.id,
      'arquetipos',
      { contenido: { texto: '', reparto: 'porcentaje', arquetipos: [{ clave: 'bufon', peso: 15 }, { clave: 'cuidador', peso: 60 }, { clave: 'hombreComun', peso: 25 }] } as never },
      yo
    );
    const conArq = completitudAdn(await resolverAdn(sola.id));
    comprobar(
      'elegirlos completa la sección sin cambiar el porcentaje',
      conArq.secciones.find(s => s.clave === 'arquetipos')?.estado === 'COMPLETA' && conArq.porcentaje === antes,
      `${antes} → ${conArq.porcentaje}`
    );
    const { params: conPeso } = await parametrosDeGeneracion(perfil, await prisma.client.findUniqueOrThrow({ where: { id: sola.id } }));
    comprobar(
      'el motor los recibe de mayor a menor peso',
      conPeso.arquetipos.map((a: { nombre: string; peso: number }) => `${a.nombre} ${a.peso}`).join(', ') === 'Cuidador 60, Hombre común 25, Bufón 15',
      JSON.stringify(conPeso.arquetipos)
    );
    const noSuma = await guardarSeccion(
      sola.id,
      'arquetipos',
      { contenido: { texto: '', reparto: 'porcentaje', arquetipos: [{ clave: 'bufon', peso: 50 }, { clave: 'mago', peso: 30 }] } as never },
      yo
    ).then(() => 'guardó', (e: TenantError) => e.statusCode);
    comprobar('si no suman 100 es 400', noSuma === 400, String(noSuma));

    // La voz escrita que tira contra los arquetipos se avisa en las dos tarjetas, sin bajar el porcentaje.
    await guardarSeccion(sola.id, 'voz', { contenido: { texto: 'Sobria y demostrativa: una cifra en cada afirmación, nada de adornos.' } }, yo);
    await guardarSeccion(
      sola.id,
      'arquetipos',
      { contenido: { texto: '', reparto: 'orden', arquetipos: [{ clave: 'bufon', peso: 0 }, { clave: 'cuidador', peso: 0 }] } as never },
      yo
    );
    const chocan = completitudAdn(await resolverAdn(sola.id));
    const aviso = chocan.secciones.find(s => s.clave === 'arquetipos')?.aviso ?? '';
    comprobar(
      'la voz que tira contra el principal se avisa en Voz y en Arquetipos',
      aviso.includes('Bufón') && aviso.includes('«sobria»') && chocan.secciones.find(s => s.clave === 'voz')?.aviso === aviso,
      aviso
    );
    await guardarSeccion(sola.id, 'voz', { contenido: { texto: 'Cercana y con humor, nada formal: habla como la gente en la calle, con una sonrisa.' } }, yo);
    const sinChoque = completitudAdn(await resolverAdn(sola.id));
    comprobar(
      'una voz negada («nada formal») no se avisa',
      sinChoque.secciones.every(s => s.aviso === null),
      JSON.stringify(sinChoque.secciones.filter(s => s.aviso).map(s => s.aviso))
    );
  } finally {
    await prisma.notificacion.deleteMany({ where: { workspaceId: workspace.id } });
    await prisma.contentDNAProfile.deleteMany({ where: { client: { workspaceId: workspace.id } } });
    await prisma.client.deleteMany({ where: { workspaceId: workspace.id } });
    await prisma.workspace.delete({ where: { id: workspace.id } });
  }
  console.log(fallas ? `\n${fallas} comprobación(es) fallaron.` : '\nADN por capas: todo en orden.');
  if (fallas) process.exit(1);
}

main()
  .catch(err => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
