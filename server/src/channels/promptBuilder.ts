import { FunnelStage } from "../types.js";
import { ChannelBrief, ChannelSpec, SlotSpec } from "./types.js";
import { renderFingerprintForPrompt } from "../services/voiceFingerprintService.js";
import { reglaDeTratamiento } from "../comun/adn/tratamiento.js";
import { reglasDeAdnEnPalabras } from "../comun/adn/estilo.js";
import { MANUAL_DE_OFICIO } from "../services/oficio.js";

const FUNNEL_HINT: Record<FunnelStage, string> = {
  [FunnelStage.AWARENESS]:
    "Awareness — el público NO conoce todavía. Educa / revela. Sin CTAs duros de compra.",
  [FunnelStage.CONSIDERATION]:
    "Consideración — el público compara. Diferencia vs alternativas. CTAs intermedios (prueba / simula).",
  [FunnelStage.CONVERSION]:
    "Conversión — el público está listo. Empuja la decisión: urgencia real, garantía, manejo de objeción.",
  [FunnelStage.RETENTION]:
    "Retención — el público ya compró. Refuerza decisión, abre cross-sell, premia fidelidad."
};


const renderSlotSpec = (slot: SlotSpec): string => {
  const range =
    slot.min !== undefined && slot.max !== undefined
      ? `entre ${slot.min} y ${slot.max} ${slot.unit === "word" ? "palabras" : "caracteres"}`
      : slot.max !== undefined
      ? `máximo ${slot.max} ${slot.unit === "word" ? "palabras" : "caracteres"}`
      : "sin límite estricto";
  const zona =
    slot.zona === "copyOut" ? " [COPY OUT: acompaña la publicación, no va en la imagen]" : slot.zona === "indicacion" ? " [INDICACIÓN para Diseño: no se publica]" : "";
  const guidance = slot.guidance ? `\n    · ${slot.guidance}` : "";
  const cuantos = (slot.porPieza || 1) === 1 ? "1 texto por pieza" : `${slot.porPieza} textos distintos por pieza`;
  return `- "${slot.id}" (${slot.label}) — ${cuantos}, ${range}${zona}.${guidance}`;
};

/** Una pieza que el redactor tiene que escribir en esta llamada, con el ángulo que le toca. */
export interface PiezaAEscribir {
  indice: number;
  angulo?: { name: string; premise: string; register: string };
}

const renderJsonSchema = (spec: ChannelSpec): string => {
  const items = spec.slots
    .map(s => `    { "pieza": <número de pieza>, "slot": "${s.id}", "variationIndex": 1..${s.porPieza || 1}, "type": "<nombre del ángulo de esa pieza>", "content": "string", "score": 1..10, "scoreRationale": "1 línea concreta" }`)
    .join(",\n");
  return `{
  "variations": [
${items}
    // … una entrada por cada pieza × slot × variationIndex
  ]
}`;
};

/**
 * Las piezas de esta llamada. Cada una es un juego completo de slots con su propio ángulo; los textos de
 * una misma pieza cuentan una sola historia (docs/plan-piezas-por-medio.md).
 */
const renderPiezas = (piezas: PiezaAEscribir[]): string => {
  const lineas = piezas.map(p =>
    p.angulo
      ? `- Pieza ${p.indice} — ángulo «${p.angulo.name}»: ${p.angulo.premise} (registro: ${p.angulo.register})`
      : `- Pieza ${p.indice}`
  );
  return `## PIEZAS A ESCRIBIR (${piezas.length})
${lineas.join("\n")}

Cada pieza es un juego completo: todos los slots de abajo, con su cantidad. Los textos de una misma pieza se
leen juntos y cuentan UNA historia, con el ángulo de esa pieza. Las piezas son distintas entre sí: otro
ángulo, otra entrada, nunca la misma frase con otras palabras. "pieza" lleva el número exacto de la lista.`;
};

const renderNegativeExamples = (brief: ChannelBrief): string => {
  if (!brief.negativeExamples || brief.negativeExamples.length === 0) return "";
  const items = brief.negativeExamples.slice(0, 6).map(e => `- "${e.content}" → PROBLEMA: ${e.reason}`);
  return `
## EJEMPLOS NEGATIVOS — PATRONES DOCUMENTADOS A EVITAR
${items.join("\n")}

Estos son fallos reales rechazados por el equipo. NO reproduzcas su tono, estructura ni gancho.
Si una variación tuya recuerda a alguno de estos, descarta y reescribe desde otra premisa.
`;
};

/**
 * Lo que el ADN 2.0 suma al prefijo (docs/plan-adn-2.md, F4): lo que no se toca. Vacío si la marca no lo
 * tiene: el prompt queda como antes. Los productos no van acá: el redactor los usaba como tema y el copy
 * se desconectaba del concepto (verify:calidad, 2026-11-12); los cuida el revisor.
 */
const renderProductosYReglas = (brief: ChannelBrief): string => reglasDeAdnEnPalabras(brief.brand.adn);

const renderExamples = (brief: ChannelBrief): string => {
  // For caching, examples are identical across channel calls (no per-channel filtering at prefix).
  // Channel-specific filtering happens later in the SUFFIX section.
  if (brief.examples.length === 0) return "";
  const items = brief.examples.slice(0, 6).map(e => `- [${e.platform}] "${e.content}"`);
  return `
## EJEMPLOS DE VOZ APROBADA (referencia tonal global)
${items.join("\n")}

CÓMO USARLOS:
1. Identifica los TICS lingüísticos comunes: aperturas (¿empiezan negando, preguntando, declarando?), ritmo de frase (¿cortas y secas? ¿con repetición?), persona gramatical, tipo de remate.
2. Reproduce esos tics. NO copies frases.
3. Si una variación tuya termina pareciéndose mucho a un ejemplo, reescríbela con el mismo tic pero idea distinta.
`;
};

const renderChannelExamples = (brief: ChannelBrief, spec: ChannelSpec): string => {
  // Channel-specific filtered examples for the SUFFIX (variable, no caching)
  const own = brief.examples.filter(e => e.platform === spec.id);
  if (own.length === 0) return "";
  return `
## EJEMPLOS DEL MISMO CANAL (prioritarios)
${own.slice(0, 4).map(e => `- "${e.content}"`).join("\n")}
`;
};

/**
 * Persona block — identical across all channel calls of a generation.
 * Rendered as the head of the cacheable system message.
 */
const buildPersonaPrompt = (brief: ChannelBrief): string => {
  const voseoSection = brief.tratamiento
    ? `\n\n## ${reglaDeTratamiento(brief.tratamiento)}\nUna variación con otro tratamiento está mal: reescríbela antes de devolver.`
    : "";

  return `
Eres un copywriter especialista con estilo de redacción de Colombia.
Conoces los límites técnicos y la lógica nativa de cada canal al milímetro.
Trabajas para "${brief.brand.name}" y tu lenguaje debe ser natural, cercano y utilizar el español de Colombia (evitando modismos de otros países como Argentina o España, a menos que se especifique lo contrario).
${voseoSection}

TEST OBLIGATORIO antes de devolver cada variación: ¿Esto suena a alguien de "${brief.brand.name}" hablándole a un amigo en Colombia, o a una agencia escribiendo para un cliente? Si es lo segundo, descarta y reescribe.

Si una variación rompe un límite de caracteres/palabras, cuenta de nuevo y acorta. Si usa una palabra prohibida, reescribe.

${MANUAL_DE_OFICIO}

Respondes SOLO en JSON válido. Sin texto fuera del JSON.
`.trim();
};

/**
 * Los arquetipos que eligió la marca (ADN, 2026-12-03), con su peso. Sin ninguno no agrega nada: el prompt
 * de una marca sin arquetipos queda igual byte por byte.
 */
const renderArquetipos = (brief: ChannelBrief): string => {
  const lista = brief.brand.arquetipos ?? [];
  if (!lista.length) return "";
  const [principal, ...apoyo] = lista;
  return `
## ARQUETIPOS DE LA MARCA
- Principal (${principal.peso} %): ${principal.nombre} — ${principal.comoSuena}.
${apoyo.map(a => `- De apoyo (${a.peso} %): ${a.nombre} — ${a.comoSuena}.`).join("\n")}${apoyo.length ? "\n" : ""}REGLA: el principal marca el registro de cada texto; los de apoyo se notan en proporción a su peso, nunca por encima del principal. Mézclalos en un mismo texto: no escribas un texto por arquetipo ni nombres el arquetipo.
`;
};

/**
 * Campaign-level block — identical across all channel calls in a single generation.
 * Rendered as the tail of the cacheable system message.
 */
const buildCacheablePrefix = (brief: ChannelBrief): string => {
  const conceptLine = brief.spine.concept ? `"${brief.spine.concept}"` : "(sin concepto fijo)";
  const funnelBlock = brief.funnelStage
    ? `\n## ETAPA DEL FUNNEL: ${brief.funnelStage}\n${FUNNEL_HINT[brief.funnelStage]}\n`
    : "";

  return `
## ANCLAJE — CONCEPTO DE CAMPAÑA
${conceptLine}

Es la frase que UNIFICA toda la campaña entre canales.
${funnelBlock}
## ESPINA DE CAMPAÑA (común a todos los canales)
- Mensaje clave: ${brief.spine.keyMessage}
- Tono específico de la campaña: ${brief.spine.tone}
- Hero CTA: ${brief.spine.heroCTA}
- Ángulos definidos por el director:
${brief.spine.angles.map(a => `  • ${a.name}: ${a.premise} (registro: ${a.register})`).join("\n")}

## ADN DE MARCA
- Propuesta de valor: ${brief.brand.valueProposition || "—"}
- Voz: ${brief.brand.voice || "—"}
- Guías de voz: ${brief.brand.brandVoiceGuidelines || "—"}
${renderProductosYReglas(brief)}
${renderArquetipos(brief)}${brief.brand.fingerprint ? renderFingerprintForPrompt(brief.brand.fingerprint, { sinArquetipo: Boolean(brief.brand.arquetipos?.length) }) : ""}

## CONTEXTO DE CAMPAÑA
- Producto/Servicio: ${brief.campaign.product || "—"}
- Audiencia: ${brief.campaign.targetAudience || "—"}
- Objetivo táctico: ${brief.campaign.goal || "—"}
- Brief: ${brief.campaign.theme || "—"}
- Keywords (favorecer): ${brief.campaign.keywords || "—"}
- Prohibiciones: ${brief.campaign.prohibitions || "—"}
- CTA principal: ${brief.campaign.primaryCTA || "—"}
${renderExamples(brief)}${renderNegativeExamples(brief)}
## REGLAS — ORDEN DE PRIORIDAD (si hay conflicto, gana la regla más arriba)
Aplican a TODOS los canales. El detalle de slots y límites llega en el bloque del canal.
1. **Límites de caracteres/palabras** del slot. Cuenta ANTES de devolver. Si te pasas, acorta.
2. **Prohibiciones**: las palabras listadas y sus paráfrasis cercanas (zona semántica) están prohibidas.
3. **Concepto creativo y assets**: literal en slots cortos según la regla declarada en el canal; expansión coherente en slots largos. Nombres de campaña, slogans y premios, sin tocar.
4. **Manual de oficio**: asertivo, sin grasa, sin relleno, sin manifiestos, un solo campo semántico.
5. **Tono y guías de voz** de la marca.
6. **Ángulo asignado** a cada variación.

## SCORING (rúbrica 1-10) por variación
- 5 pts — ¿Inconfundiblemente "${brief.brand.name}" y ladrillo del concepto? Si podría ser otra marca del rubro, resta puntos.
- 3 pts — ¿Cumple presupuesto de slot, respeta prohibiciones Y el manual de oficio? Si no, máx 5 puntos en esta variación.
- 2 pts — ¿Aporta una idea distinta a las otras variaciones del mismo slot?

Devolver score + scoreRationale CONCRETO (1 línea, citando un detalle específico — no "buen tono").
`;
};

/**
 * Channel-specific suffix — varies per call, not cached.
 */
const buildChannelSuffix = (brief: ChannelBrief, spec: ChannelSpec, piezas: PiezaAEscribir[]): string => {
  const slotBlock = spec.slots.map(renderSlotSpec).join("\n");
  const schema = renderJsonSchema(spec);
  const channelExamples = renderChannelExamples(brief, spec);

  const cortos = spec.slots.filter(s => s.unit === "char" && (s.max || 0) > 0 && (s.max || 0) <= 90);
  const cortosLabel = cortos.map(s => `"${s.id}"`).join(", ");
  const conceptLiteralRule = cortosLabel
    ? `En slots cortos (${cortosLabel}), AL MENOS 1 de cada 2 piezas debe incluir el concepto TEXTUAL. En slots largos, expandilo manteniendo su lógica.`
    : `Toda pieza debe sentirse hija del concepto, expandiendo su lógica.`;

  return `
---

## CANAL: ${spec.id}
${spec.description}
${channelExamples}
## TÁCTICA DEL CANAL
${spec.guidance}

## REGLA DE CONCEPTO LITERAL
${conceptLiteralRule}

${renderPiezas(piezas)}

## SLOTS DE CADA PIEZA
${slotBlock}

Aplica las REGLAS — ORDEN DE PRIORIDAD y la rúbrica de SCORING declaradas arriba a estos slots.

## FORMATO JSON (única salida válida)
${schema}
`.trim();
};

/**
 * The full cacheable prefix: persona + campaign spine + brand DNA + examples.
 *
 * This is byte-identical across every channel call of one generation, so it is
 * sent as the system message with a single cache_control breakpoint. With N
 * channels the prefix is billed at full rate once and at ~0.1x for the other
 * N-1 calls, instead of N times at full rate.
 *
 * Anything channel-specific MUST stay in buildChannelSuffix — a single byte of
 * per-channel content in here invalidates the shared prefix for every call.
 */
export const buildSystemPrompt = (brief: ChannelBrief): string =>
  buildPersonaPrompt(brief) + "\n" + buildCacheablePrefix(brief);

/**
 * The per-channel user prompt: slots, tactics, scoring rubric and JSON schema.
 * Varies per call and sits after the cache breakpoint.
 */
/** Sin `piezas`, una sola con el primer ángulo de la espina (la vista previa del prompt). */
export const buildUserPrompt = (
  brief: ChannelBrief,
  spec: ChannelSpec,
  piezas: PiezaAEscribir[] = [{ indice: 1, angulo: brief.spine.angles?.[0] }]
): string => buildChannelSuffix(brief, spec, piezas);

export const renderChannelPromptForPreview = (brief: ChannelBrief, spec: ChannelSpec): { system: string; user: string } => ({
  system: buildSystemPrompt(brief),
  user: buildUserPrompt(brief, spec),
});
