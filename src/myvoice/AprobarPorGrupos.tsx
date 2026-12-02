import React from 'react';
import { AlertTriangle, Check, ChevronDown, ChevronRight } from 'lucide-react';
import { copywritingApi } from '../../services/api';
import type { CopyVariation, EtapaDeFunnel, GruposDeCopy, PiezaDelGrupo } from '../../types';
import { alertasDelAdn } from './trazasDelAdn';

/**
 * MV2 · Aprobar por grupos (diseñado el 2026-11-17; construido el 2026-11-30 y alineado con el `.pen` el 2026-12-02):
 * la vista «Por grupos» de Copy. El copy de una sábana grande se aprueba por etapa y formato, en tres bloques —con
 * algo que mirar, listos para aprobar, aprobados—, leyendo una muestra de piezas que se ven distintas. «Aprobar» aprueba
 * solo lo que no tiene alertas; lo que las tiene se revisa de a uno. Qué se aprueba lo decide el servidor: la pantalla
 * solo manda la clave del grupo.
 *
 * Dos diferencias con el `.pen`, a propósito: se cuenta en piezas (la unidad de la sábana), y la muestra nunca incluye una
 * pieza con alertas, para que lo que se lee sea exactamente lo que se aprueba.
 */

const ETAPA: Record<EtapaDeFunnel, string> = {
  RECONOCIMIENTO: 'Reconocimiento',
  CONSIDERACION: 'Consideración',
  CONVERSION: 'Conversión',
  RETENCION: 'Retención',
};

/** El nombre corto de cada alerta, para el resumen del grupo («2 con alertas: genérico, largo»). */
const CORTA: Record<string, string> = {
  generic: 'genérico',
  'tone-mismatch': 'tono',
  'agency-speak': 'suena a agencia',
  decorative: 'decorativo',
  'prohibition-paraphrase': 'prohibición',
  'tuteo-violation': 'tratamiento',
  'asset-altered': 'frase que no se cambia',
  'concept-drift': 'concepto',
  'weak-cta': 'llamado débil',
  redundant: 'repetido',
  filler: 'relleno',
  'lazy-question': 'pregunta de relleno',
  manifesto: 'manifiesto',
  'semantic-mix': 'metáforas',
  'budget-violation': 'largo',
};

type Texto = PiezaDelGrupo['textos'][number];

const tiposDeAlerta = (piezas: PiezaDelGrupo[]) => {
  const tipos = new Set<string>();
  for (const t of piezas.flatMap(p => p.textos)) {
    if (t.budgetOk === false) tipos.add('largo');
    if (t.prohibitionsHit?.length) tipos.add('prohibida');
    if (t.tuteoHits?.length) tipos.add('tratamiento');
    if (t.adnHits?.length) tipos.add('ADN');
    if (t.oficioHits?.length) tipos.add('oficio');
    for (const f of t.editorFlags) tipos.add(CORTA[f] ?? 'revisor');
  }
  return [...tipos];
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

interface Props {
  campanaId: string;
  /** Vuelve a «De a uno»; con `soloPorAprobar`, filtrado en lo que espera aprobación (lo marcado se corrige ahí). */
  onDeAUno: (soloPorAprobar: boolean) => void;
  onAviso: (mensaje: string, tipo: 'success' | 'error' | 'info' | 'warning') => void;
}

/** Una pieza, en una fila: su número a la izquierda y sus textos en orden, cada uno con su lugar y sus alertas. */
function Pieza({ p }: { p: PiezaDelGrupo }) {
  return (
    <div className="flex gap-3 border-t border-[rgba(0,0,0,0.06)] py-2 first:border-t-0">
      <p className="w-16 shrink-0 pt-0.5 text-[11px] font-semibold text-[#86868B]">{p.piezaIndex ? `Pieza ${p.piezaIndex}` : 'Pieza'}</p>
      <div className="min-w-0 flex-1 space-y-1">
        {p.textos.map((t: Texto) => {
          const alertas = alertasDelAdn(t as unknown as CopyVariation);
          const largo = t.budgetOk === false;
          return (
            <div key={t.id} className="text-[12.5px]">
              <span className="text-[11px] text-[#86868B]">{t.slotLabel ?? t.slot ?? 'Texto'} · </span>
              <span className="text-[#1D1D1F]">{t.content}</span>
              {(largo || alertas.length > 0) && (
                <p className="mt-0.5 flex gap-1 text-[11.5px] text-amber-800">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                  {[...(largo ? [`Se pasa del largo (${t.charCount} de ${t.budget})`] : []), ...alertas.map(a => a.mensaje)].join(' · ')}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function AprobarPorGrupos({ campanaId, onDeAUno, onAviso }: Props) {
  const [datos, setDatos] = React.useState<GruposDeCopy | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [ocupado, setOcupado] = React.useState<string | null>(null);
  // Lo abierto: «Ver todos» de un grupo listo, las marcadas de uno con alertas, y el bloque de aprobados.
  const [abiertos, setAbiertos] = React.useState<Set<string>>(new Set());
  const alternar = (k: string) =>
    setAbiertos(s => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  const leer = React.useCallback(() => {
    copywritingApi
      .grupos(campanaId)
      .then(setDatos)
      .catch(err => setError(err instanceof Error ? err.message : 'No se pudo leer el copy'));
  }, [campanaId]);
  React.useEffect(() => {
    setDatos(null);
    leer();
  }, [leer]);

  const aprobar = async (clave: string) => {
    setOcupado(clave);
    try {
      const r = await copywritingApi.aprobarGrupo(campanaId, clave);
      onAviso(
        `${plural(r.piezas, 'pieza aprobada', 'piezas aprobadas')}${r.quedanMarcadas ? `; ${plural(r.quedanMarcadas, 'queda', 'quedan')} con alertas para revisar de a una` : ''}`,
        r.rechazados.length ? 'warning' : 'success'
      );
      leer();
    } catch (err) {
      onAviso(err instanceof Error ? err.message : 'No se pudo aprobar el grupo', 'error');
    } finally {
      setOcupado(null);
    }
  };

  if (error) return <p className="text-[13px] text-red-600">{error}</p>;
  if (!datos) return <div className="h-48" />;
  const { campana, etapas, grupos } = datos;

  const pedidas = etapas.reduce((s, e) => s + e.pedidas, 0);
  const lineas = grupos.reduce((s, g) => s + g.lineas, 0);
  const conAlertas = grupos.filter(g => g.marcadas.length > 0);
  const listos = grupos.filter(g => !g.marcadas.length && g.limpias.length > 0);
  const aprobados = grupos.filter(g => !g.porAprobar);

  const encabezado = (g: GruposDeCopy['grupos'][number], estado?: React.ReactNode) => (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="rounded-md bg-[#F0F0F2] px-2 py-0.5 text-[11px] font-semibold text-[#3A3A3C]">{ETAPA[g.etapa]}</span>
      <h3 className="text-[14px] font-bold text-[#1D1D1F]">
        {g.medio} · {g.formato}
      </h3>
      <span className="text-[12px] text-[#6E6E73]">
        {plural(g.lineas, 'línea', 'líneas')} · {plural(g.porAprobar || g.aprobadas, 'pieza', 'piezas')}
        {g.porAprobar ? ' por aprobar' : ' aprobadas'}
      </span>
      <div className="flex-1" />
      {estado}
    </div>
  );

  const boton = (clave: string, texto: string) =>
    campana.puedoAprobar && (
      <button
        type="button"
        disabled={ocupado !== null}
        onClick={() => void aprobar(clave)}
        className="flex items-center gap-1.5 rounded-lg bg-[#047857] px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-40"
      >
        <Check className="h-3.5 w-3.5" />
        {ocupado === clave ? 'Aprobando…' : texto}
      </button>
    );

  const secundario = 'rounded-lg border border-[rgba(0,0,0,0.12)] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7]';
  const rotulo = 'text-[11px] font-semibold uppercase tracking-[0.08em]';

  // Sin sábana no hay grupos: solo se dice que se aprueba de a uno (2026-12-02, recorrido en producción: salía
  // «0 piezas en 0 líneas · 0 etapas» y el aviso del cliente).
  if (!grupos.length && !etapas.length)
    return (
      <div className="rounded-[12px] border border-dashed border-[rgba(0,0,0,0.12)] bg-white px-6 py-10 text-center text-[13px] text-[#6E6E73]">
        Esta campaña no tiene copy de una sábana: se aprueba de a uno.
        <button type="button" onClick={() => onDeAUno(false)} className="ml-2 font-semibold text-[#1D1D1F] underline">
          Ir a «De a uno»
        </button>
      </div>
    );

  return (
    <div className="space-y-5">
      <p className="text-[12.5px] text-[#6E6E73]">
        {plural(pedidas, 'pieza', 'piezas')} en {plural(lineas, 'línea', 'líneas')} · aprueba{' '}
        {campana.modoAprobacion === 'CLIENTE' ? 'el cliente, por enlace' : campana.aprueban.map(a => a.nombre).join(' o ') || 'quien aprueba la campaña'} ·{' '}
        {plural(etapas.length, 'etapa', 'etapas')}
      </p>

      {!campana.puedoAprobar && (
        <p className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-[12.5px] text-violet-900">
          {campana.modoAprobacion === 'CLIENTE'
            ? 'Esta campaña la aprueba el cliente: el copy se le manda por enlace desde «De a uno».'
            : 'No apruebas esta campaña: puedes leerla.'}
        </p>
      )}

      {/* El avance por etapa, en piezas. */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {etapas.map(e => (
          <div key={e.etapa} className="rounded-[12px] border border-[rgba(0,0,0,0.08)] bg-white px-3 py-2.5">
            <p className="text-[12.5px] font-semibold text-[#1D1D1F]">{ETAPA[e.etapa]}</p>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#F0F0F2]">
              <div className="h-full rounded-full bg-[#047857]" style={{ width: `${e.pedidas ? (Math.min(e.aprobadas, e.pedidas) / e.pedidas) * 100 : 0}%` }} />
            </div>
            <p className="mt-1 text-[12px] tabular-nums text-[#6E6E73]">
              {plural(e.pedidas, 'pieza', 'piezas')} · {e.aprobadas ? `${Math.min(e.aprobadas, e.pedidas)} aprobadas` : e.escritas ? `${e.escritas} escritas` : 'sin empezar'}
            </p>
          </div>
        ))}
      </div>

      {conAlertas.length === 0 && listos.length === 0 && (
        <div className="rounded-[12px] border border-dashed border-[rgba(0,0,0,0.12)] bg-white px-6 py-10 text-center text-[13px] text-[#6E6E73]">
          {grupos.length ? 'Nada de la sábana espera aprobación.' : 'Esta campaña no tiene copy de una sábana: se aprueba de a uno.'}
        </div>
      )}

      {conAlertas.length > 0 && (
        <section className="space-y-2">
          <p className={`${rotulo} text-amber-800`}>Con algo que mirar · {plural(conAlertas.length, 'grupo', 'grupos')}</p>
          {conAlertas.map(g => {
            const verMarcadas = abiertos.has(`m:${g.clave}`);
            return (
              <div key={g.clave} className="overflow-hidden rounded-[12px] border border-amber-200 bg-white">
                <div className="px-4 py-3">
                  {encabezado(
                    g,
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11.5px] font-semibold text-amber-800">
                      {g.marcadas.length} con alertas: {tiposDeAlerta(g.marcadas).join(', ')}
                    </span>
                  )}
                </div>
                {g.muestra.length > 0 && (
                  <div className="border-t border-[rgba(0,0,0,0.06)] bg-[#FAFAFB] px-4 py-2.5">
                    <p className={`${rotulo} mb-1 text-[#86868B]`}>
                      Muestra · {g.muestra.length} de {g.limpias.length}, elegidas para que se vean distintas
                    </p>
                    {g.muestra.map(p => (
                      <Pieza key={p.conjuntoId} p={p} />
                    ))}
                  </div>
                )}
                {verMarcadas && (
                  <div className="border-t border-amber-100 bg-amber-50/40 px-4 py-2.5">
                    <p className={`${rotulo} mb-1 text-amber-800`}>Con alertas · no entran al aprobar</p>
                    {g.marcadas.map(p => (
                      <Pieza key={p.conjuntoId} p={p} />
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 border-t border-[rgba(0,0,0,0.06)] px-4 py-2.5">
                  <p className="flex-1 text-[12px] text-[#6E6E73]">
                    {g.limpias.length ? 'Aprobar aprueba las piezas sin alertas; las que tienen alertas quedan para revisar de a una.' : 'Todas tienen alertas: se revisan de a una.'}
                  </p>
                  <button type="button" onClick={() => alternar(`m:${g.clave}`)} className="text-[12px] font-semibold text-[#1D1D1F] underline">
                    {verMarcadas ? 'Ocultar las alertas' : 'Ver cuáles'}
                  </button>
                  <button type="button" onClick={() => onDeAUno(true)} className={secundario}>
                    Revisar {g.marcadas.length === 1 ? 'la que tiene' : `las ${g.marcadas.length} con`} alertas
                  </button>
                  {g.limpias.length > 0 && boton(g.clave, `Aprobar ${g.limpias.length === 1 ? 'la otra' : `las otras ${g.limpias.length}`}`)}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {listos.length > 0 && (
        <section className="space-y-2">
          <p className={`${rotulo} text-[#047857]`}>Listos para aprobar · {plural(listos.length, 'grupo', 'grupos')}</p>
          {listos.map(g => {
            const todos = abiertos.has(`t:${g.clave}`);
            return (
              <div key={g.clave} className="overflow-hidden rounded-[12px] border border-[rgba(0,0,0,0.08)] bg-white">
                <div className="px-4 py-3">
                  {encabezado(g, <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11.5px] font-semibold text-[#047857]">largos y ADN: bien</span>)}
                </div>
                <div className="border-t border-[rgba(0,0,0,0.06)] bg-[#FAFAFB] px-4 py-2.5">
                  <p className={`${rotulo} mb-1 text-[#86868B]`}>
                    {todos ? `Las ${g.limpias.length}` : `Muestra · ${g.muestra.length} de ${g.limpias.length}, elegidas para que se vean distintas`}
                  </p>
                  {(todos ? g.limpias : g.muestra).map(p => (
                    <Pieza key={p.conjuntoId} p={p} />
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-[rgba(0,0,0,0.06)] px-4 py-2.5">
                  <p className="flex-1 text-[12px] text-[#6E6E73]">Aprobar el grupo aprueba todas sus piezas; puedes abrirlas antes.</p>
                  {g.limpias.length > g.muestra.length && (
                    <button type="button" onClick={() => alternar(`t:${g.clave}`)} className={secundario}>
                      {todos ? 'Ver la muestra' : 'Ver todas'}
                    </button>
                  )}
                  {boton(g.clave, 'Aprobar el grupo')}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {aprobados.length > 0 && (
        <section>
          <button type="button" onClick={() => alternar('aprobados')} className={`${rotulo} flex items-center gap-1 text-[#86868B] hover:text-[#1D1D1F]`}>
            {abiertos.has('aprobados') ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            Aprobados · {plural(aprobados.length, 'grupo', 'grupos')} ({plural(aprobados.reduce((s, g) => s + g.aprobadas, 0), 'pieza', 'piezas')})
          </button>
          {abiertos.has('aprobados') && (
            <div className="mt-2 space-y-1.5">
              {aprobados.map(g => (
                <div key={g.clave} className="rounded-[12px] border border-[rgba(0,0,0,0.06)] bg-white px-4 py-2.5">
                  {encabezado(g, <span className="text-[11.5px] font-semibold text-[#047857]">{g.aprobadas} de {g.pedidas} aprobadas</span>)}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
