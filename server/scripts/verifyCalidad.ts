/**
 * Mide la calidad del copy contra el manual de oficio (services/oficio.ts).
 *
 *   npm run verify:calidad                          # todos los casos, canales por defecto
 *   npm run verify:calidad -- --plan                # dice qué correría y cuántas llamadas, sin gastar
 *   npm run verify:calidad -- --caso terpel-1 --canales "Instagram Post,Google Ads"
 *   npm run verify:calidad -- --ablacion            # además, el mismo caso con el ADN recortado
 *   npm run verify:calidad -- --adn2                # el mismo caso sin y con las secciones del ADN 2.0 (F4)
 *   npm run verify:calidad -- --arquetipos          # el mismo caso sin y con arquetipos; un juez ciego dice a cuál suena cada texto
 *
 * GASTA CRÉDITO DE IA: genera de verdad y después juzga. No corre en CI.
 * Se corre antes y después de cada cambio al motor, y la comparación se anota
 * en docs/plan-textos-raiz.md. Ver docs/v2/spec-proceso-de-campana.md, 5.2.
 *
 * Los casos son JSON en `server/.calidad/casos/` (gitignoreado: tienen el ADN y
 * el copy aprobado de clientes reales) y se exportan con `npm run calidad:caso`.
 * Si no hay ninguno, corre con LoBueno, la marca de prueba de shared/.
 *
 * El juez NO es el revisor del pipeline: es otro prompt, con el modelo principal
 * (el revisor usa el chico), y pregunta regla por regla. Un modelo que se
 * califica con la misma vara con que escribió no mide nada.
 *
 * Los resultados quedan en `server/.calidad/resultados/`, con el commit en el
 * nombre, para comparar dos corridas.
 */
import 'dotenv/config';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateCopyWithOpenAI } from '../src/services/openaiService.js';
import {
  serverAIConfig,
  createAIClient,
  resolveModel,
  jsonObjectFormat,
  stripJsonFence,
  samplingParams,
  chatCompletionConRetry,
  TIEMPOS,
} from '../src/services/aiClient.js';
import { REGLAS_DE_OFICIO, detectarOficio } from '../src/services/oficio.js';
import { faltasDeAdn } from '../src/comun/adn/estilo.js';
import { ARQUETIPOS, arquetipo } from '../src/contrato/arquetipos.js';
import { CopyParameters, CopyVariation } from '../src/types.js';
import {
  LOBUENO_BRAND,
  LOBUENO_DNA_PROFILES,
  LOBUENO_APPROVED_EXAMPLES,
  LOBUENO_NEGATIVE_EXAMPLES,
} from '../../shared/lobuenoBrand.js';

const DIR = join(process.cwd(), '.calidad');
const CANALES_POR_DEFECTO = ['Instagram Post', 'Google Ads', 'Push Notification'];

interface Caso {
  nombre: string;
  params: Omit<CopyParameters, 'platforms' | 'clientId'>;
}

const argumento = (nombre: string): string | undefined => {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const bandera = (nombre: string) => process.argv.includes(`--${nombre}`);

const casoDeLoBueno = (): Caso => {
  const brief = LOBUENO_DNA_PROFILES[0];
  return {
    nombre: 'lobueno',
    params: {
      clientName: LOBUENO_BRAND.name,
      clientIndustry: LOBUENO_BRAND.industry,
      voice: LOBUENO_BRAND.voice,
      valueProposition: LOBUENO_BRAND.valueProposition,
      brandVoiceGuidelines: LOBUENO_BRAND.brandVoiceGuidelines,
      brandFingerprint: LOBUENO_BRAND.brandFingerprint,
      product: brief.product,
      targetAudience: brief.targetAudience,
      goal: brief.goal,
      theme: brief.theme,
      keywords: brief.keywords,
      prohibitions: brief.prohibitions,
      primaryCTA: brief.primaryCTA,
      campaignConcept: brief.campaignConcept,
      feedbackExamples: LOBUENO_APPROVED_EXAMPLES.map(e => ({ platform: e.platform, content: e.content })),
      negativeExamples: LOBUENO_NEGATIVE_EXAMPLES.map(e => ({ content: e.content, reason: e.reason })),
    } as Caso['params'],
  };
};

const cargarCasos = (): Caso[] => {
  const dir = join(DIR, 'casos');
  const archivos = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.json')) : [];
  const casos = archivos.length
    ? archivos.map(f => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Caso)
    : [casoDeLoBueno()];
  const solo = argumento('caso');
  return solo ? casos.filter(c => c.nombre === solo) : casos;
};

/**
 * El ADN recortado a propósito: cuánto empeora el copy sin cada sección dice
 * cuánto pesa (y dónde está el mínimo para generar). Ver el plan, decisión 6.
 */
const RECORTES: { nombre: string; recortar: (p: Caso['params']) => Caso['params'] }[] = [
  { nombre: 'completo', recortar: p => p },
  { nombre: 'sin-propuesta', recortar: p => ({ ...p, valueProposition: '' }) },
  { nombre: 'sin-voz', recortar: p => ({ ...p, voice: '', brandVoiceGuidelines: '', brandFingerprint: undefined }) },
  { nombre: 'sin-audiencia', recortar: p => ({ ...p, targetAudience: '' }) },
  { nombre: 'sin-ejemplos', recortar: p => ({ ...p, feedbackExamples: [], negativeExamples: [] }) },
  {
    nombre: 'solo-nombre',
    recortar: p => ({
      ...p,
      valueProposition: '',
      voice: '',
      brandVoiceGuidelines: '',
      brandFingerprint: undefined,
      targetAudience: '',
      keywords: '',
      feedbackExamples: [],
      negativeExamples: [],
      productos: undefined,
      frasesIntocables: undefined,
      reglasDeEstilo: undefined,
    }),
  },
];

/**
 * Lo que el ADN 2.0 suma al motor (docs/plan-adn-2.md, F4): productos, frases que no se cambian y reglas
 * de estilo. Un caso exportado con `calidad:caso` ya las trae si la marca las tiene; el de LoBueno no, así
 * que se le ponen estas, que son ciertas de LoBueno. Se mide el mismo caso sin y con ellas.
 */
const ADN2_LOBUENO: Pick<CopyParameters, 'productos' | 'frasesIntocables' | 'reglasDeEstilo'> = {
  productos:
    'My Voice: motor de copy multimarca para 14 canales, con aprobación del cliente por enlace y producción con auditoría de piezas. Se contrata por workspace.',
  frasesIntocables: ['LoBueno', 'My Voice'],
  reglasDeEstilo: { emojis: 'no', signosDeApertura: true, sinMayusculasSostenidas: true },
};

const conAdn2 = (p: Caso['params']): Caso['params'] =>
  p.productos || p.frasesIntocables?.length || p.reglasDeEstilo ? p : { ...p, ...ADN2_LOBUENO };

/** `--variantes solo-reglas,con-adn-2` corre solo esas (la base no cambia si no cambió el código). */
const VARIANTES_ADN2: { nombre: string; recortar: (p: Caso['params']) => Caso['params'] }[] = [
  { nombre: 'sin-adn-2', recortar: p => ({ ...p, productos: undefined, frasesIntocables: undefined, reglasDeEstilo: undefined }) },
  { nombre: 'solo-reglas', recortar: p => ({ ...conAdn2(p), productos: undefined }) },
  { nombre: 'con-adn-2', recortar: conAdn2 },
];

/**
 * Arquetipos (2026-12-03): el caso sin y con tres elegidos. Para LoBueno se eligen distintos del Sabio que adivina
 * su huella pero compatibles con su voz escrita (sobria, con cifras): con Bufón de principal (2026-12-03) la voz y
 * las guías, que son reglas, ganaban — 3 % de los textos — y es lo correcto.
 */
const ARQUETIPOS_DE_PRUEBA = [
  { clave: 'cuidador', peso: 50 },
  { clave: 'hombreComun', peso: 30 },
  { clave: 'explorador', peso: 20 },
] as const;
const VARIANTES_ARQUETIPOS: { nombre: string; recortar: (p: Caso['params']) => Caso['params'] }[] = [
  { nombre: 'sin-arquetipos', recortar: p => ({ ...p, arquetipos: undefined }) },
  {
    nombre: 'con-arquetipos',
    recortar: p => ({
      ...p,
      arquetipos: ARQUETIPOS_DE_PRUEBA.map(a => ({ nombre: arquetipo(a.clave)!.nombre, comoSuena: arquetipo(a.clave)!.comoSuena, peso: a.peso })),
    }),
  },
];

/** El juez ciego: no sabe qué se eligió; dice a cuál de los 12 suena más cada texto. */
const juzgarArquetipo = async (variaciones: CopyVariation[], marca: string, config: ReturnType<typeof serverAIConfig>): Promise<Record<string, string>> => {
  const cliente = createAIClient(config);
  const modelo = modeloDelJuez(config);
  const respuesta = await chatCompletionConRetry(
    cliente,
    {
      model: modelo,
      messages: [
        { role: 'system', content: 'Eres analista de marca. Clasificas textos publicitarios por arquetipo. Respondes SOLO en JSON válido.' },
        {
          role: 'user',
          content: `Marca: "${marca}". Para cada texto, ¿a cuál de estos 12 arquetipos suena MÁS? Elige uno solo.
${ARQUETIPOS.map(a => `- "${a.clave}": ${a.nombre} — ${a.comoSuena}`).join('\n')}

## TEXTOS
${variaciones.map(v => `- id: ${v.id}\n  texto: "${v.content.replace(/"/g, '\\"')}"`).join('\n')}

## FORMATO
{ "arquetipos": [ { "id": "el id literal", "arquetipo": "clave" } ] }`,
        },
      ],
      response_format: jsonObjectFormat(cliente),
      max_tokens: 4_000,
      ...samplingParams(modelo, 0),
    },
    { etapa: 'juez-arquetipo', timeoutMs: TIEMPOS.llamada.critic * 2, intentosMax: 2 }
  );
  const crudo = respuesta.choices[0].message.content;
  if (!crudo) return {};
  const parsed = JSON.parse(stripJsonFence(crudo));
  return Object.fromEntries((Array.isArray(parsed.arquetipos) ? parsed.arquetipos : []).map((x: { id: string; arquetipo: string }) => [x.id, x.arquetipo]));
};

interface Veredicto {
  id: string;
  faltas: string[];
  nota?: string;
}

/**
 * El juez es fijo y no compite: con `AI_MODEL_JUEZ` se elige uno distinto de los que se comparan. Sin la
 * variable, el del redactor, como hasta ahora (y entonces comparar modelos no vale: cada uno se juzga a sí).
 */
const modeloDelJuez = (config: ReturnType<typeof serverAIConfig>) => process.env.AI_MODEL_JUEZ || resolveModel(config, false);

const juzgar = async (
  variaciones: CopyVariation[],
  concepto: string,
  marca: string,
  producto: string,
  config: ReturnType<typeof serverAIConfig>
): Promise<Veredicto[]> => {
  const cliente = createAIClient(config);
  const modelo = modeloDelJuez(config);
  const reglas = REGLAS_DE_OFICIO.map(r => `- "${r.id}": ${r.pregunta}`).join('\n');
  const items = variaciones
    .map(v => `- id: ${v.id}\n  canal: ${v.platform} · ${v.slotLabel || v.slot || ''}\n  texto: "${v.content.replace(/"/g, '\\"')}"`)
    .join('\n');
  const respuesta = await chatCompletionConRetry(
    cliente,
    {
      model: modelo,
      messages: [
        {
          role: 'system',
          content:
            'Sos jurado de copy publicitario. No escribiste estos textos ni los vas a corregir: solo decís qué reglas rompen. Sos estricto y no inventás faltas. Respondés SOLO en JSON válido.',
        },
        {
          role: 'user',
          content: `Marca: "${marca}". Producto que se anuncia: "${producto}". Concepto de campaña: "${concepto}".

## REGLAS (respondé por cada texto qué ids rompe; ninguno si está limpio)
${reglas}

## TEXTOS
${items}

## FORMATO
{ "veredictos": [ { "id": "el id literal", "faltas": ["id de regla", ...], "nota": "1 línea, solo si hay faltas" } ] }`,
        },
      ],
      response_format: jsonObjectFormat(cliente),
      max_tokens: 6_000,
      ...samplingParams(modelo, 0),
    },
    { etapa: 'juez-calidad', timeoutMs: TIEMPOS.llamada.critic * 2, intentosMax: 2 }
  );
  const crudo = respuesta.choices[0].message.content;
  if (!crudo) return [];
  const validas = new Set(REGLAS_DE_OFICIO.map(r => r.id));
  const parsed = JSON.parse(stripJsonFence(crudo));
  return (Array.isArray(parsed.veredictos) ? parsed.veredictos : []).map((v: Veredicto) => ({
    id: v.id,
    faltas: (v.faltas || []).filter(f => validas.has(f)),
    nota: v.nota,
  }));
};

interface Corrida {
  caso: string;
  recorte: string;
  textos: number;
  costoUsd: number;
  concepto: string;
  /** Faltas por regla, contadas por el juez. */
  porRegla: Record<string, number>;
  /** Faltas que encuentra el detector sin IA (no depende del juez). */
  detector: number;
  /** Textos con alguna falta a lo que el ADN dice que no se toca (comun/adn/estilo.ts), sin IA. */
  adn: number;
  /** Con `--arquetipos`: cuántos textos suenan a cada uno, según el juez ciego. */
  arquetipos?: Record<string, number>;
  /** Lo que tardó la generación (sin el juez). */
  segundos: number;
  ejemplos: { texto: string; faltas: string[]; nota?: string }[];
}

const commit = (() => {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return 'sin-git';
  }
})();

async function main() {
  const config = serverAIConfig();
  const canales = (argumento('canales') || CANALES_POR_DEFECTO.join(',')).split(',').map(s => s.trim());
  const casos = cargarCasos();
  const soloVariantes = argumento('variantes')?.split(',').map(v => v.trim());
  const recortes = bandera('arquetipos')
    ? VARIANTES_ARQUETIPOS.filter(v => !soloVariantes || soloVariantes.includes(v.nombre))
    : bandera('adn2')
    ? VARIANTES_ADN2.filter(v => !soloVariantes || soloVariantes.includes(v.nombre))
    : bandera('ablacion')
      ? RECORTES
      : RECORTES.slice(0, 1);
  const corridas = casos.length * recortes.length;

  console.log(`commit    : ${commit}`);
  const modelos = {
    director: process.env.AI_MODEL_DIRECTOR || resolveModel(config, false),
    redactor: resolveModel(config, false),
    revisor: resolveModel(config, true),
    juez: modeloDelJuez(config),
  };
  console.log(
    `proveedor : ${config.provider} · director ${modelos.director} · redactor ${modelos.redactor} · revisor ${modelos.revisor} · juez ${modelos.juez}`
  );
  console.log(`casos     : ${casos.map(c => c.nombre).join(', ') || '(ninguno)'}`);
  console.log(`canales   : ${canales.join(', ')}`);
  console.log(`recortes  : ${recortes.map(r => r.nombre).join(', ')}`);
  console.log(`corridas  : ${corridas} generaciones + ${corridas} juicios por canal`);
  if (bandera('plan')) return;
  if (!config.apiKey) throw new Error('Sin API key: revise AI_PROVIDER y la key correspondiente en server/.env');

  const resultados: Corrida[] = [];
  for (const caso of casos) {
    for (const recorte of recortes) {
      // La ablación parte del ADN completo de hoy, con las secciones del ADN 2.0 (F4 no empeoró el copy:
      // docs/plan-adn-2.md, «Medición de F4»).
      const base = bandera('ablacion') ? conAdn2(caso.params) : caso.params;
      const params = { ...recorte.recortar(base), platforms: canales, clientId: 'calidad' } as unknown as CopyParameters;
      process.stdout.write(`\n${caso.nombre} · ${recorte.nombre} … `);
      const inicio = Date.now();
      const r = await generateCopyWithOpenAI(params, config);
      const segundos = Math.round((Date.now() - inicio) / 1000);
      const variaciones = (r.variations || []).filter(v => v.content);
      const concepto = r.spine?.concept || '';
      const marca = params.clientName || '';
      // Sin el producto, el juez toma su nombre como un asset inventado (2026-11-04: 6 de 6
      // faltas de «asset-alterado» eran «My Voice», el producto que anuncia el caso de LoBueno).
      const producto = params.product || '';

      const veredictos: Veredicto[] = [];
      for (const canal of canales) {
        const delCanal = variaciones.filter(v => v.platform === canal);
        if (delCanal.length) veredictos.push(...(await juzgar(delCanal, concepto, marca, producto, config)));
      }
      const porId = new Map(veredictos.map(v => [v.id, v]));
      const porRegla: Record<string, number> = Object.fromEntries(REGLAS_DE_OFICIO.map(r => [r.id, 0]));
      for (const v of veredictos) for (const f of v.faltas) porRegla[f]++;
      const detector = variaciones.filter(v => detectarOficio(v.content).length > 0).length;
      // Las faltas al ADN se cuentan siempre con las reglas de la variante con ADN 2.0: así «sin» mide
      // cuánto se le escapa al motor cuando no las conoce.
      const reglasAdn = conAdn2(caso.params);
      const adn = variaciones.filter(
        v => faltasDeAdn(v.content, { frases: reglasAdn.frasesIntocables, reglas: reglasAdn.reglasDeEstilo }).length > 0
      ).length;

      let arquetipos: Record<string, number> | undefined;
      if (bandera('arquetipos')) {
        arquetipos = {};
        for (const canal of canales) {
          const delCanal = variaciones.filter(v => v.platform === canal);
          if (!delCanal.length) continue;
          for (const a of Object.values(await juzgarArquetipo(delCanal, marca, config))) arquetipos[a] = (arquetipos[a] ?? 0) + 1;
        }
      }

      resultados.push({
        caso: caso.nombre,
        arquetipos,
        recorte: recorte.nombre,
        textos: variaciones.length,
        costoUsd: r.usage?.costUsd ?? 0,
        concepto,
        porRegla,
        detector,
        adn,
        segundos,
        ejemplos: variaciones
          .map(v => ({ texto: v.content, faltas: porId.get(v.id)?.faltas ?? [], nota: porId.get(v.id)?.nota }))
          .filter(e => e.faltas.length > 0),
      });
      process.stdout.write(`${variaciones.length} textos`);
    }
  }

  // Por cada 100 textos, para que corridas de distinto tamaño se puedan comparar.
  console.log('\n\n--- faltas cada 100 textos ---');
  const cabecera = ['regla'.padEnd(22), ...resultados.map(r => `${r.caso}/${r.recorte}`.slice(0, 18).padStart(18))];
  console.log(cabecera.join(' '));
  for (const regla of REGLAS_DE_OFICIO) {
    const fila = resultados.map(r => (r.textos ? ((100 * r.porRegla[regla.id]) / r.textos).toFixed(0) : '—').padStart(18));
    console.log([regla.nombre.padEnd(22), ...fila].join(' '));
  }
  const total = resultados.map(r =>
    (r.textos ? (100 * Object.values(r.porRegla).reduce((a, b) => a + b, 0)) / r.textos : 0).toFixed(0).padStart(18)
  );
  console.log(['TOTAL'.padEnd(22), ...total].join(' '));
  const det = resultados.map(r => (r.textos ? ((100 * r.detector) / r.textos).toFixed(0) : '—').padStart(18));
  console.log(['detector sin IA'.padEnd(22), ...det].join(' '));
  const adn = resultados.map(r => (r.textos ? ((100 * r.adn) / r.textos).toFixed(0) : '—').padStart(18));
  console.log(['ADN que no se toca'.padEnd(22), ...adn].join(' '));
  if (bandera('arquetipos')) {
    console.log('\n--- a qué arquetipo suena cada texto (juez ciego), % de los textos ---');
    console.log(`elegidos en «con»: ${ARQUETIPOS_DE_PRUEBA.map(a => `${arquetipo(a.clave)!.nombre} ${a.peso} %`).join(' · ')}`);
    for (const r of resultados) {
      const n = Object.values(r.arquetipos ?? {}).reduce((a, b) => a + b, 0) || 1;
      const filas = Object.entries(r.arquetipos ?? {}).sort((a, b) => b[1] - a[1]);
      console.log(`${r.recorte.padEnd(16)} ${filas.map(([k, v]) => `${arquetipo(k)?.nombre ?? k} ${Math.round((100 * v) / n)}`).join(' · ')}`);
    }
  }
  const costo = resultados.reduce((a, r) => a + r.costoUsd, 0);
  console.log(['segundos'.padEnd(22), ...resultados.map(r => String(r.segundos).padStart(18))].join(' '));
  console.log(`\ncosto de generación: USD ${costo.toFixed(4)} (el juez no está incluido)`);

  mkdirSync(join(DIR, 'resultados'), { recursive: true });
  const fecha = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const archivo = join(DIR, 'resultados', `${fecha}-${commit}.json`);
  writeFileSync(archivo, JSON.stringify({ commit, canales, modelos, resultados }, null, 2));
  console.log(`resultado: ${archivo}`);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
