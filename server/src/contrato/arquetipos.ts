/**
 * Los arquetipos de comunicación de una marca (ADN, «Cómo suena», 2026-12-03): los 12 clásicos de Jung y
 * Mark & Pearson, los mismos que usa la huella de voz. Una marca elige hasta 3 y reparte su peso, por orden
 * (50 · 30 · 20) o por porcentaje (suma 100). El primero es el que más se nota.
 *
 * Vive en el contrato porque lo leen el front (el selector) y el server (validar y armar el prompt): no
 * puede importar nada.
 */
export type ClaveArquetipo =
  | 'inocente'
  | 'hombreComun'
  | 'explorador'
  | 'sabio'
  | 'heroe'
  | 'rebelde'
  | 'mago'
  | 'amante'
  | 'bufon'
  | 'cuidador'
  | 'gobernante'
  | 'creador';

export interface Arquetipo {
  clave: ClaveArquetipo;
  nombre: string;
  /** Cómo suena en un texto: lo lee el redactor y lo ve el equipo al elegir. */
  comoSuena: string;
}

export const ARQUETIPOS: Arquetipo[] = [
  { clave: 'inocente', nombre: 'Inocente', comoSuena: 'Optimista, simple, sin dobleces' },
  { clave: 'hombreComun', nombre: 'Hombre común', comoSuena: 'Cercano, sin pretensiones, habla como la gente' },
  { clave: 'explorador', nombre: 'Explorador', comoSuena: 'Invita a descubrir, a salir, al camino' },
  { clave: 'sabio', nombre: 'Sabio', comoSuena: 'Explica, da datos, calmado y preciso' },
  { clave: 'heroe', nombre: 'Héroe', comoSuena: 'Reta, empuja a lograr y superarse' },
  { clave: 'rebelde', nombre: 'Rebelde', comoSuena: 'Frontal, rompe lo de siempre, provoca' },
  { clave: 'mago', nombre: 'Mago', comoSuena: 'Transforma, promete lo sorprendente' },
  { clave: 'amante', nombre: 'Amante', comoSuena: 'Sensorial, cálido, emocional' },
  { clave: 'bufon', nombre: 'Bufón', comoSuena: 'Humor, juego, ligereza' },
  { clave: 'cuidador', nombre: 'Cuidador', comoSuena: 'Protege, acompaña, tranquiliza' },
  { clave: 'gobernante', nombre: 'Gobernante', comoSuena: 'Seguro, ordenado, de liderazgo y calidad' },
  { clave: 'creador', nombre: 'Creador', comoSuena: 'Imaginativo, original, hace cosas nuevas' },
];

export const MAX_ARQUETIPOS = 3;

/** Un arquetipo elegido y su peso (1–100). Los de una marca suman 100. */
export interface ArquetipoElegido {
  clave: ClaveArquetipo;
  peso: number;
}

/** `orden`: el peso sale de la posición; `porcentaje`: lo escribe el equipo. */
export type RepartoArquetipos = 'orden' | 'porcentaje';

/** El reparto por orden: uno 100; dos 65 · 35; tres 50 · 30 · 20. */
export const pesosPorOrden = (n: number): number[] => (n <= 1 ? [100] : n === 2 ? [65, 35] : [50, 30, 20]).slice(0, Math.max(n, 0));

export const arquetipo = (clave: string): Arquetipo | undefined => ARQUETIPOS.find(a => a.clave === clave);

/**
 * Los arquetipos para un prompt (director y redactor): el principal marca el registro, los de apoyo se notan en
 * proporción. Sin ninguno, vacío: el prompt de una marca sin arquetipos queda igual byte por byte.
 */
export const arquetiposParaPrompt = (lista: { nombre: string; comoSuena: string; peso: number }[] | undefined, para: 'director' | 'redactor'): string => {
  if (!lista?.length) return '';
  const [principal, ...apoyo] = lista;
  const lineas = [
    `- Principal (${principal.peso} %): ${principal.nombre} — ${principal.comoSuena}.`,
    ...apoyo.map(a => `- De apoyo (${a.peso} %): ${a.nombre} — ${a.comoSuena}.`),
  ].join('\n');
  const regla =
    para === 'director'
      ? `REGLA: el "tone" de la campaña y el registro de cada ángulo salen de estos arquetipos: el principal en la mayoría de los ángulos y los de apoyo en proporción a su peso. Si la voz descrita arriba tira hacia otro arquetipo, ganan estos: la marca los eligió.`
      : `REGLA: el principal marca el registro de cada texto; los de apoyo se notan en proporción a su peso, nunca por encima del principal. Mézclalos en un mismo texto: no escribas un texto por arquetipo ni nombres el arquetipo. Si la huella o los ejemplos suenan a otro arquetipo, toma de ellos el ritmo y las palabras, no el carácter.`;
  return `\n## ARQUETIPOS DE LA MARCA (los eligió la marca)\n${lineas}\n${regla}\n`;
};

/** «Cuidador 60 % · Hombre común 25 % · Bufón 15 %»: el texto de la sección (herencia, tarjeta, versiones). */
export const arquetiposEnTexto = (lista: ArquetipoElegido[]): string =>
  lista.map(a => `${arquetipo(a.clave)?.nombre ?? a.clave} ${a.peso} %`).join(' · ');
