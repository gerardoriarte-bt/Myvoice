
export const VOICES = [
  'Cercana y Amigable',
  'Profesional y Experta',
  'Inspiradora y Aspiracional',
  'Directa y Enérgica',
  'Divertida y Juvenil'
];

export const GOALS = [
  'Conversión (Venta)',
  'Fidelización (Retención)',
  'Información (Noticias)',
  'Brand Awareness (Marca)'
];

export const BRAND_COLORS = {
  accent: '#f97316',
  gray: '#64748b',
  lightGray: '#e5e7eb',
  light: '#f8fafc',
  dark: '#0f172a'
};

/**
 * Dónde va cada texto de una pieza, con las mismas palabras en la biblioteca, el pedido, la sábana y los portales
 * (2026-12-02). Los nombres no se unifican —cada plataforma dice el caption a su manera: primera línea, cuerpo y
 * hashtags en Instagram; caption en Reel y TikTok; descripción en YouTube—, pero todos dejan claro que el caption
 * va en la plataforma, no en el arte. Un texto `copyOut` (zona PLATAFORMA en CDM) va bajo ZONA_PLATAFORMA.
 */
export const ZONA_PIEZA = 'En el arte';
export const ZONA_PLATAFORMA = 'Caption · va en la publicación, no en el arte';
export const ZONA_INDICACION = 'Para Diseño · no se publica';
