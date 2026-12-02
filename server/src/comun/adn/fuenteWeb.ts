import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';
import type { Readable } from 'node:stream';
import { TenantError } from '../../lib/tenancy.js';

/**
 * «Completar con IA › Sitio web» (2026-12-02): el servidor descarga la página de la marca que pega el equipo. Una URL
 * que escribe una persona y que el servidor va a pedir es la puerta clásica de SSRF (pedirle al servidor la red interna o
 * la metadata de la nube, 169.254.169.254). Las defensas, todas obligatorias:
 *
 * - solo http/https, sin usuario ni clave en la URL y solo los puertos 80 y 443;
 * - el nombre se resuelve y se rechaza si CUALQUIERA de sus IP es privada, loopback, link-local, metadata, multicast,
 *   reservada o de documentación (IPv4 e IPv6, incluidas las IPv4 metidas en IPv6);
 * - la conexión usa la IP ya validada (`lookup` propio), para que un DNS que cambia entre la validación y la conexión
 *   (DNS rebinding) no se cuele;
 * - las redirecciones se siguen a mano, máximo 3, validando cada destino igual que el primero;
 * - 10 s en total, 1,5 MB como máximo (descomprimido) y solo text/html.
 */

export const LIMITES_WEB = { timeoutMs: 10_000, maxBytes: 1_500_000, maxRedirecciones: 3, maxTexto: 15_000 };

// ------------------------------------------------------------------ IP públicas y privadas

const bytesIpv4 = (ip: string): number[] | null => {
  const partes = ip.split('.');
  if (partes.length !== 4) return null;
  const n = partes.map(p => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  return n.every(x => x >= 0 && x <= 255) ? n : null;
};

/** Los 16 bytes de una IPv6 (acepta «::» y una IPv4 al final). null si no es válida. */
const bytesIpv6 = (ip: string): number[] | null => {
  let s = ip.replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  let cola: number[] = [];
  const v4 = s.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4) {
    const b = bytesIpv4(v4[1]);
    if (!b) return null;
    cola = b;
    s = s.slice(0, -v4[1].length);
    if (s.endsWith(':') && !s.endsWith('::')) s = s.slice(0, -1);
  }
  const hextetos = (t: string) => (t ? t.split(':') : []);
  const dobles = s.split('::');
  if (dobles.length > 2) return null;
  const izq = hextetos(dobles[0]);
  const der = dobles.length === 2 ? hextetos(dobles[1]) : [];
  const total = 8 - cola.length / 2;
  const relleno = dobles.length === 2 ? total - izq.length - der.length : 0;
  if (relleno < 0 || (dobles.length === 1 && izq.length !== total)) return null;
  const grupos = [...izq, ...Array(relleno).fill('0'), ...der];
  if (grupos.length !== total || !grupos.every(g => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return [...grupos.flatMap(g => [parseInt(g, 16) >> 8, parseInt(g, 16) & 255]), ...cola];
};

const enRango = (bytes: number[], prefijo: number[], bits: number) => {
  for (let i = 0; i < bits; i++) {
    const byte = Math.floor(i / 8);
    const bit = 7 - (i % 8);
    if (((bytes[byte] >> bit) & 1) !== ((prefijo[byte] ?? 0) >> bit & 1)) return false;
  }
  return true;
};

/** Rangos IPv4 que no son internet público (RFC 6890 y compañía). */
const PRIVADAS_V4: [number[], number][] = [
  [[0, 0, 0, 0], 8], // «esta red»
  [[10, 0, 0, 0], 8], // privada
  [[100, 64, 0, 0], 10], // CGNAT
  [[127, 0, 0, 0], 8], // loopback
  [[169, 254, 0, 0], 16], // link-local y metadata de la nube (169.254.169.254)
  [[172, 16, 0, 0], 12], // privada
  [[192, 0, 0, 0], 24], // asignaciones IETF
  [[192, 0, 2, 0], 24], // documentación
  [[192, 88, 99, 0], 24], // 6to4 relay
  [[192, 168, 0, 0], 16], // privada
  [[198, 18, 0, 0], 15], // pruebas de rendimiento
  [[198, 51, 100, 0], 24], // documentación
  [[203, 0, 113, 0], 24], // documentación
  [[224, 0, 0, 0], 4], // multicast
  [[240, 0, 0, 0], 4], // reservada y broadcast
];

const esPrivadaV4 = (b: number[]) => PRIVADAS_V4.some(([p, bits]) => enRango(b, p, bits));

/**
 * true si la IP NO es de internet público. Una IP que no se entiende también cuenta como privada: ante la duda, no se
 * pide.
 */
export const esIpPrivada = (ip: string): boolean => {
  const tipo = net.isIP(ip.replace(/^\[|\]$/g, '').split('%')[0]);
  if (tipo === 4) {
    const b = bytesIpv4(ip);
    return !b || esPrivadaV4(b);
  }
  const b = tipo === 6 ? bytesIpv6(ip) : null;
  if (!b) return true;
  const cero = (desde: number, hasta: number) => b.slice(desde, hasta).every(x => x === 0);
  // IPv4 dentro de IPv6: ::ffff:a.b.c.d (mapeada), ::a.b.c.d (compatible), 64:ff9b::a.b.c.d (NAT64).
  if (cero(0, 10) && b[10] === 255 && b[11] === 255) return esPrivadaV4(b.slice(12));
  if (cero(0, 12)) return true; // :: , ::1 y las «compatibles», todas fuera de internet
  if (enRango(b, [0x00, 0x64, 0xff, 0x9b], 96 - 64) && cero(4, 12)) return esPrivadaV4(b.slice(12));
  // 6to4 (2002::/16) lleva una IPv4 en los bytes 2–5.
  if (enRango(b, [0x20, 0x02], 16)) return esPrivadaV4(b.slice(2, 6));
  return (
    enRango(b, [0xfc], 7) || // ULA fc00::/7
    enRango(b, [0xfe, 0x80], 10) || // link-local fe80::/10
    enRango(b, [0xfe, 0xc0], 10) || // site-local (obsoleta)
    enRango(b, [0xff], 8) || // multicast
    enRango(b, [0x20, 0x01, 0x0d, 0xb8], 32) || // documentación
    enRango(b, [0x01, 0x00, 0, 0, 0, 0, 0, 0], 64) || // descarte
    enRango(b, [0x20, 0x01, 0x00, 0x00], 32) // Teredo
  );
};

// ------------------------------------------------------------------ la URL

export type Resolver = (host: string) => Promise<string[]>;

const resolverDns: Resolver = async host => (await dns.promises.lookup(host, { all: true, verbatim: true })).map(a => a.address);

const rechazo = (motivo: string) => new TenantError(`No se puede leer esa dirección: ${motivo}`, 400);

/** Forma de la URL, sin red: protocolo, credenciales, puerto y nombres que nunca son públicos. */
export const revisarFormaDeUrl = (cruda: string): URL => {
  const texto = (cruda ?? '').trim();
  if (!texto) throw new TenantError('Pega la dirección del sitio web de la marca', 400);
  if (texto.length > 2000) throw rechazo('es demasiado larga');
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(texto) ? texto : `https://${texto}`);
  } catch {
    throw rechazo('no es una dirección web válida');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw rechazo('solo se aceptan direcciones http o https');
  if (url.username || url.password) throw rechazo('no puede llevar usuario ni clave');
  if (url.port && url.port !== '80' && url.port !== '443') throw rechazo('solo se aceptan los puertos 80 y 443');
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (!host) throw rechazo('le falta el dominio');
  if (host === 'localhost' || /\.(localhost|local|internal|lan|home|corp|intranet)$/.test(host)) throw rechazo('no es un sitio público');
  if (net.isIP(host) && esIpPrivada(host)) throw rechazo('apunta a una red privada');
  // Un nombre sin punto (p. ej. «intranet» o un contenedor de Docker como «backend») no es un sitio público.
  if (!net.isIP(host) && !host.includes('.')) throw rechazo('no es un sitio público');
  url.hash = '';
  return url;
};

/**
 * La URL lista para pedir: forma correcta y TODAS las IP de su nombre públicas. Devuelve también las IP validadas, que
 * son las únicas a las que se conecta.
 */
export const validarUrlPublica = async (cruda: string, resolver: Resolver = resolverDns): Promise<{ url: URL; ips: string[] }> => {
  const url = revisarFormaDeUrl(cruda);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  let ips: string[];
  if (net.isIP(host)) ips = [host];
  else {
    try {
      ips = await resolver(host);
    } catch {
      throw rechazo('ese dominio no existe o no responde');
    }
  }
  if (!ips.length) throw rechazo('ese dominio no existe o no responde');
  if (ips.some(esIpPrivada)) throw rechazo('apunta a una red privada');
  return { url, ips };
};

// ------------------------------------------------------------------ la descarga

interface Respuesta {
  status: number;
  location?: string;
  tipo: string;
  html?: string;
}

/** Una sola petición, conectada a una IP ya validada y con el tope de bytes y de tiempo que le queda. */
const pedirUnaVez = (url: URL, ips: string[], hasta: number): Promise<Respuesta> =>
  new Promise((resolve, reject) => {
    const restante = hasta - Date.now();
    if (restante <= 0) return reject(rechazo('el sitio tardó demasiado en responder'));
    // IPv4 primero: un servidor sin salida IPv6 no debe fallar con un sitio que tiene las dos.
    const ip = ips.find(x => net.isIP(x) === 4) ?? ips[0];
    const familia = net.isIP(ip) as 4 | 6;
    const modulo = url.protocol === 'https:' ? https : http;
    const req = modulo.request(
      url,
      {
        method: 'GET',
        // La conexión va a la IP validada; el nombre sigue en el Host y en el SNI, así el certificado se verifica igual.
        lookup: ((_host: string, opciones: { all?: boolean } | undefined, cb: (...args: unknown[]) => void) => {
          if (opciones?.all) cb(null, [{ address: ip, family: familia }]);
          else cb(null, ip, familia);
        }) as unknown as net.LookupFunction,
        headers: {
          'User-Agent': 'MyVoice-ADN/1.0 (+https://myvoice.lobueno.co)',
          Accept: 'text/html,application/xhtml+xml;q=0.9',
          'Accept-Encoding': 'gzip, deflate, br',
          'Accept-Language': 'es-CO,es;q=0.9',
        },
        timeout: restante,
      },
      res => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          return resolve({ status, location: res.headers.location, tipo: '' });
        }
        const tipo = String(res.headers['content-type'] ?? '').toLowerCase();
        if (status < 200 || status >= 300 || !/^(text\/html|application\/xhtml\+xml)/.test(tipo)) {
          res.resume();
          return resolve({ status, tipo });
        }
        const largo = Number(res.headers['content-length'] ?? 0);
        if (largo > LIMITES_WEB.maxBytes) {
          req.destroy();
          return reject(rechazo('la página pesa más de 1,5 MB'));
        }
        const codif = String(res.headers['content-encoding'] ?? '').toLowerCase().trim();
        let cuerpo: Readable = res;
        if (codif === 'gzip' || codif === 'x-gzip') cuerpo = res.pipe(zlib.createGunzip());
        else if (codif === 'deflate') cuerpo = res.pipe(zlib.createInflate());
        else if (codif === 'br') cuerpo = res.pipe(zlib.createBrotliDecompress());
        const trozos: Buffer[] = [];
        let total = 0;
        cuerpo.on('data', (t: Buffer) => {
          total += t.length;
          if (total > LIMITES_WEB.maxBytes) {
            req.destroy();
            cuerpo.destroy();
            reject(rechazo('la página pesa más de 1,5 MB'));
            return;
          }
          trozos.push(t);
        });
        cuerpo.on('error', () => reject(rechazo('no se pudo leer la página')));
        cuerpo.on('end', () => {
          const charset = tipo.match(/charset=([\w-]+)/)?.[1] ?? 'utf-8';
          let html: string;
          try {
            html = new TextDecoder(charset).decode(Buffer.concat(trozos));
          } catch {
            html = new TextDecoder('utf-8').decode(Buffer.concat(trozos));
          }
          resolve({ status, tipo, html });
        });
      }
    );
    const corte = setTimeout(() => req.destroy(new Error('timeout')), restante);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e: Error) => reject(e.message === 'timeout' ? rechazo('el sitio tardó demasiado en responder') : rechazo('el sitio no respondió')));
    req.on('close', () => clearTimeout(corte));
    req.end();
  });

/**
 * Descarga la página con todas las defensas y devuelve su texto legible, recortado. Las redirecciones se siguen a mano
 * (máximo 3) y cada destino se valida como el primero.
 */
export const leerSitioWeb = async (
  cruda: string,
  resolver: Resolver = resolverDns
): Promise<{ url: string; titulo: string; texto: string }> => {
  const hasta = Date.now() + LIMITES_WEB.timeoutMs;
  let destino = cruda;
  for (let salto = 0; salto <= LIMITES_WEB.maxRedirecciones; salto++) {
    const { url, ips } = await validarUrlPublica(destino, resolver);
    const r = await pedirUnaVez(url, ips, hasta);
    if (r.status >= 300 && r.status < 400) {
      if (!r.location) throw rechazo('el sitio redirige sin decir a dónde');
      destino = new URL(r.location, url).toString();
      continue;
    }
    if (r.status < 200 || r.status >= 300) throw rechazo(`el sitio respondió ${r.status}`);
    if (r.html === undefined) throw rechazo('no es una página web (HTML)');
    const { titulo, texto } = htmlATexto(r.html);
    if (texto.length < 80) throw rechazo('la página casi no tiene texto (quizá se arma con JavaScript): prueba con otra de sus páginas');
    return { url: url.toString(), titulo, texto };
  }
  throw rechazo('el sitio redirige demasiadas veces');
};

// ------------------------------------------------------------------ del HTML al texto

const ENTIDADES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', ntilde: 'ñ', Ntilde: 'Ñ', uuml: 'ü', Uuml: 'Ü', iexcl: '¡',
  iquest: '¿', laquo: '«', raquo: '»', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', ldquo: '“',
  rdquo: '”', lsquo: '‘', rsquo: '’', bull: '•', middot: '·', deg: '°', euro: '€',
};

const decodificar = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (todo, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENTIDADES[e] ?? todo;
  });

/** El texto legible de una página: sin scripts, estilos, navegación ni pie; con el título y la descripción. */
export const htmlATexto = (html: string): { titulo: string; texto: string } => {
  const titulo = decodificar(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').replace(/\s+/g, ' ').trim();
  const meta = (nombre: string) =>
    html.match(new RegExp(`<meta[^>]+(?:name|property)=["']${nombre}["'][^>]*content=["']([^"']*)["']`, 'i'))?.[1] ??
    html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["']${nombre}["']`, 'i'))?.[1] ??
    '';
  const descripcion = decodificar(meta('description') || meta('og:description')).trim();
  let s = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg|iframe|canvas|nav|footer|head)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<(br|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/?(p|div|section|article|header|main|aside|li|ul|ol|h[1-6]|tr|table|blockquote|figcaption)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  s = decodificar(s)
    .replace(/[ \t\f\v ]+/g, ' ')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    // Las líneas que se repiten (menús que quedan fuera de <nav>, botones) se dejan una vez.
    .filter((l, i, todas) => todas.indexOf(l) === i)
    .join('\n');
  const cabeza = [titulo && `Título: ${titulo}`, descripcion && `Descripción: ${descripcion}`].filter(Boolean).join('\n');
  return { titulo, texto: [cabeza, s].filter(Boolean).join('\n\n').slice(0, LIMITES_WEB.maxTexto) };
};
