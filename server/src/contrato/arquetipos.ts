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

/**
 * Lo que en una voz escrita tira contra cada arquetipo (2026-12-03). `verify:calidad -- --arquetipos` mostró que
 * los arquetipos no le ganan a una voz escrita que dice otra cosa: LoBueno, «sobria, directa y demostrativa», no
 * sonó a Bufón aunque lo eligió al 50 %. Sin IA y sin gasto: palabras de la voz y de las notas de estilo. Una frase
 * con «sin» o «no» (`sin humor`) choca tal cual; una palabra sola no cuenta si va negada («nada formal»).
 */
const CHOQUES: Record<ClaveArquetipo, string[]> = {
  inocente: ['ironic', 'sarcas', 'provoca', 'crud', 'acid', 'cinic'],
  hombreComun: ['sofisticad', 'exclusiv', 'elitista', 'lujo', 'tecnic', 'institucional', 'solemne'],
  explorador: ['conservador', 'tradicional', 'predecible', 'quiet'],
  sabio: ['chistos', 'juguet', 'irreveren', 'desenfad', 'exagerad', 'sin datos', 'sin cifras'],
  heroe: ['pausad', 'suave', 'relajad', 'tranquil', 'conformis'],
  rebelde: ['conservador', 'tradicional', 'prudente', 'mesurad', 'institucional', 'formal', 'neutral'],
  mago: ['literal', 'demostrativ', 'sobri', 'sin promesas', 'sin exagerar'],
  amante: ['sobri', 'tecnic', 'fri', 'distante', 'neutral', 'demostrativ'],
  bufon: ['sobri', 'seri', 'formal', 'solemne', 'institucional', 'demostrativ', 'sin humor', 'sin chistes', 'sin bromas'],
  cuidador: ['agresiv', 'provoca', 'irreveren', 'sarcas', 'desafiant', 'frontal'],
  gobernante: ['informal', 'irreveren', 'desenfad', 'juguet', 'chistos', 'relajad'],
  creador: ['conservador', 'tradicional', 'convencional', 'predecible', 'sobri'],
};

const NEGACION = /(?:^|\s)(?:no|nunca|sin|nada|ni|jamas|evita|evitar|evitamos|cero)\s+(?:\S+\s+)?$/;

const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Las palabras de `texto` que tiran contra un arquetipo, como aparecen en el texto. */
export const palabrasQueChocan = (clave: string, texto: string): string[] => {
  const raices = CHOQUES[clave as ClaveArquetipo];
  if (!raices || !texto) return [];
  const t = plano(texto);
  const original = texto;
  const halladas: string[] = [];
  for (const raiz of raices) {
    const re = new RegExp(`\\b${raiz}[a-z]*`, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(t))) {
      const frase = raiz.includes(' ');
      if (!frase && NEGACION.test(t.slice(0, m.index))) continue;
      // El plano tiene el mismo largo que el original salvo tildes combinadas: se toma del original si cuadra.
      const palabra = plano(original.slice(m.index, m.index + m[0].length)) === m[0] ? original.slice(m.index, m.index + m[0].length) : m[0];
      if (!halladas.some(h => plano(h) === plano(palabra))) halladas.push(palabra.toLowerCase());
      break;
    }
  }
  return halladas;
};

export interface ChoqueConLaVoz {
  clave: ClaveArquetipo;
  nombre: string;
  peso: number;
  palabras: string[];
}

/**
 * Los arquetipos elegidos con los que choca la voz escrita (la voz y las notas de estilo, juntas). Solo cuentan los
 * de peso ≥ 25: uno de apoyo chico no cambia el texto y avisar por él sería ruido.
 */
export const choquesConLaVoz = (elegidos: ArquetipoElegido[] | undefined, voz: string): ChoqueConLaVoz[] =>
  (elegidos ?? [])
    .filter(a => a.peso >= 25)
    .map(a => ({ clave: a.clave, nombre: arquetipo(a.clave)?.nombre ?? a.clave, peso: a.peso, palabras: palabrasQueChocan(a.clave, voz) }))
    .filter(c => c.palabras.length > 0);

/** El aviso en palabras de la pantalla, o null si no hay choque. */
export const avisoDeChoque = (choques: ChoqueConLaVoz[]): string | null => {
  if (!choques.length) return null;
  const [c, ...resto] = choques;
  const palabras = (p: string[]) => p.slice(0, 3).map(x => `«${x}»`).join(', ');
  const otros = resto.length ? ` También choca con ${resto.map(r => r.nombre).join(' y ')}.` : '';
  return `La voz dice ${palabras(c.palabras)}: tira contra ${c.nombre} (${c.peso} %). Ajusta la voz o los arquetipos, o el peso no se va a notar.${otros}`;
};
