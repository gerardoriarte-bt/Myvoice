import { ChannelSpec } from "../types.js";
import { Platform } from "../../types.js";

export const googleAds: ChannelSpec = {
  id: Platform.GOOGLE_ADS,
  group: "performance",
  description: "Google Ads RSA — 10 títulos cortos (≤30) + 4 títulos largos (≤90) + descripciones.",
  slots: [
    { id: "shortTitle", label: "Título Corto", porPieza: 10, unit: "char", max: 30,
      guidance: "Beneficio directo, verbo de acción. MAX 30 CARACTERES exactos. Sin keywords genéricas." },
    { id: "longTitle", label: "Título Largo", porPieza: 4, unit: "char", max: 90,
      guidance: "Más contexto, propuesta de valor extendida. MAX 90 CARACTERES exactos." },
    { id: "description", label: "Descripción", porPieza: 4, unit: "char", max: 90,
      guidance: "Descripciones que se rotarán con los títulos. MAX 90 CARACTERES. Cada una con un beneficio distinto." },
    // Búsqueda con extensiones (Gerardo, 2026-11-30): solo si el pedido de CDM las trae, según las ubicaciones que eligió
    // Planning en «Anuncio de búsqueda». Sin pedido, el anuncio sale como siempre.
    { id: "ruta", label: "Ruta de la URL", porPieza: 2, unit: "char", max: 15, soloSiSePide: true,
      guidance: "Una palabra o dos, sin espacios ni tildes, que digan adónde lleva: «ofertas», «planes»." },
    { id: "negocio", label: "Nombre del negocio", porPieza: 1, unit: "char", max: 25, soloSiSePide: true,
      guidance: "El nombre de la marca tal como se escribe. Nada más." },
    { id: "enlaceTexto", label: "Texto del enlace de sitio", porPieza: 4, unit: "char", max: 25, soloSiSePide: true,
      guidance: "Cada enlace lleva a una página distinta del sitio: nómbrala por lo que la persona encuentra ahí («Planes de datos»), no «Haz clic»." },
    { id: "enlaceDescripcion", label: "Descripción del enlace de sitio", porPieza: 8, unit: "char", max: 35, soloSiSePide: true,
      guidance: "Dos por enlace, en el orden de los enlaces: la primera dice qué hay, la segunda el beneficio. No repitas el texto del enlace." },
    { id: "destacado", label: "Texto destacado", porPieza: 4, unit: "char", max: 25, soloSiSePide: true,
      guidance: "Un dato concreto que diferencia a la marca («Envío gratis», «Atención 24/7»). Sin signos de exclamación; cada uno distinto." },
    { id: "fragmento", label: "Valor del fragmento estructurado", porPieza: 4, unit: "char", max: 25, soloSiSePide: true,
      guidance: "Elementos de una misma lista (servicios, modelos, destinos): solo el nombre, sin verbos ni adjetivos." },
    { id: "precioEncabezado", label: "Encabezado del precio", porPieza: 3, unit: "char", max: 25, soloSiSePide: true,
      guidance: "El producto o plan que tiene ese precio. Solo precios que estén en el brief." },
    { id: "precioDescripcion", label: "Descripción del precio", porPieza: 3, unit: "char", max: 25, soloSiSePide: true,
      guidance: "Qué incluye, en el orden de los encabezados. Sin inventar condiciones." },
    { id: "promocion", label: "Artículo de la promoción", porPieza: 1, unit: "char", max: 20, soloSiSePide: true,
      guidance: "Lo que está en promoción, tal como lo dice el brief. El descuento y las fechas los carga el trafficker." },
    { id: "formularioTitulo", label: "Título del formulario", porPieza: 1, unit: "char", max: 30, soloSiSePide: true,
      guidance: "Lo que la persona recibe si deja sus datos, no «Déjanos tus datos»." },
    { id: "formularioDescripcion", label: "Descripción del formulario", porPieza: 1, unit: "char", max: 30, soloSiSePide: true,
      guidance: "Qué pasa después de enviarlo y en cuánto tiempo, si el brief lo dice." },
    { id: "avisoLegal", label: "Aviso legal", porPieza: 1, unit: "char", max: 90, soloSiSePide: true,
      guidance: "Solo las condiciones que trae el brief, en una frase clara. Si el brief no trae ninguna, escribe «Aplican términos y condiciones»." }
  ],
  guidance: "Optimizado para CTR y Quality Score. Diferentes ángulos: precio, beneficio, urgencia, social proof.",
  pieza: null,
};
