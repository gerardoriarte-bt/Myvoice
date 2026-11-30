import React from 'react';
import { AlertTriangle, ArrowLeft, Check } from 'lucide-react';
import { copywritingApi } from '../../services/api';
import type { CopyVariation, EtapaDeFunnel, GruposDeCopy, PiezaDelGrupo } from '../../types';
import { alertasDelAdn } from './trazasDelAdn';

/**
 * MV2 · Aprobar por grupos (diseñado el 2026-11-17; construido el 2026-11-30 sin el `.pen`, se compara cuando vuelva):
 * el copy de una sábana grande se aprueba por etapa y formato, leyendo una muestra de tres piezas que se ven
 * distintas. «Aprobar el grupo» aprueba solo lo que no tiene marcas; lo marcado queda abajo para revisar de a uno.
 * Qué se aprueba lo decide el servidor: la pantalla solo manda la clave del grupo.
 */

const ETAPA: Record<EtapaDeFunnel, string> = {
  RECONOCIMIENTO: 'Reconocimiento',
  CONSIDERACION: 'Consideración',
  CONVERSION: 'Conversión',
  RETENCION: 'Retención',
};

interface Props {
  campanaId: string;
  onVolver: () => void;
  /** Lo marcado se corrige en Copy, de a uno. */
  onVerCopy: (campanaId: string) => void;
  onAviso: (mensaje: string, tipo: 'success' | 'error' | 'info' | 'warning') => void;
}

/** Una pieza: sus textos en orden, cada uno con su lugar y, si tiene, sus marcas. */
function Pieza({ p }: { p: PiezaDelGrupo }) {
  return (
    <div className="space-y-1.5 rounded-lg border border-[rgba(0,0,0,0.08)] bg-white p-3">
      {p.piezaIndex && <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#86868B]">Pieza {p.piezaIndex}</p>}
      {p.textos.map(t => {
        const alertas = alertasDelAdn(t as unknown as CopyVariation);
        const largo = t.budgetOk === false;
        return (
          <div key={t.id} className="text-[12.5px]">
            <span className="text-[11px] text-[#86868B]">{t.slotLabel ?? t.slot ?? 'Texto'}</span>
            <p className="text-[#1D1D1F]">{t.content}</p>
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
  );
}

export default function AprobarPorGrupos({ campanaId, onVolver, onVerCopy, onAviso }: Props) {
  const [datos, setDatos] = React.useState<GruposDeCopy | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [ocupado, setOcupado] = React.useState<string | null>(null);
  const [abiertas, setAbiertas] = React.useState<Set<string>>(new Set());

  const leer = React.useCallback(() => {
    copywritingApi
      .grupos(campanaId)
      .then(setDatos)
      .catch(err => setError(err instanceof Error ? err.message : 'No se pudo leer el copy'));
  }, [campanaId]);
  React.useEffect(leer, [leer]);

  const aprobar = async (clave: string) => {
    setOcupado(clave);
    try {
      const r = await copywritingApi.aprobarGrupo(campanaId, clave);
      onAviso(
        `${r.piezas} ${r.piezas === 1 ? 'pieza aprobada' : 'piezas aprobadas'}${r.quedanMarcadas ? `; ${r.quedanMarcadas} con marcas quedan para revisar de a una` : ''}`,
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

  return (
    <div className="space-y-5">
      <div>
        <button type="button" onClick={onVolver} className="mb-2 flex items-center gap-1 text-[12.5px] font-semibold text-[#6E6E73] hover:text-[#1D1D1F]">
          <ArrowLeft className="h-3.5 w-3.5" /> Pedidos
        </button>
        <h1 className="text-[22px] font-bold text-[#1D1D1F]">Aprobar por grupos · {campana.nombre}</h1>
        <p className="mt-1 text-[13px] text-[#6E6E73]">
          Lee la muestra de cada grupo y apruébalo entero. Lo que tiene marcas nunca se aprueba así: queda abajo para revisarlo de a uno.
        </p>
      </div>

      {!campana.puedoAprobar && (
        <p className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-[12.5px] text-violet-900">
          {campana.modoAprobacion === 'CLIENTE'
            ? 'Esta campaña la aprueba el cliente: el copy se le manda por enlace desde Copy.'
            : `Lo aprueba ${campana.aprueban.map(a => a.nombre).join(' o ') || 'quien aprueba la campaña'}. Puedes leerlo.`}
        </p>
      )}

      {/* El avance por etapa, en piezas. */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {etapas.map(e => (
          <div key={e.etapa} className="rounded-[12px] border border-[rgba(0,0,0,0.08)] bg-white px-3 py-2.5">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#86868B]">{ETAPA[e.etapa]}</p>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#F0F0F2]">
              <div className="h-full rounded-full bg-[#047857]" style={{ width: `${e.pedidas ? (Math.min(e.aprobadas, e.pedidas) / e.pedidas) * 100 : 0}%` }} />
            </div>
            <p className="mt-1 text-[12px] tabular-nums text-[#3A3A3C]">
              {Math.min(e.aprobadas, e.pedidas)} de {e.pedidas} aprobadas · {e.escritas} escritas
            </p>
          </div>
        ))}
      </div>

      {grupos.length === 0 ? (
        <div className="rounded-[12px] border border-dashed border-[rgba(0,0,0,0.12)] bg-white px-6 py-10 text-center text-[13px] text-[#6E6E73]">
          No hay copy de la sábana esperando aprobación.
        </div>
      ) : (
        grupos.map(g => {
          const verMarcadas = abiertas.has(g.clave);
          return (
            <section key={g.clave} className="overflow-hidden rounded-[12px] border border-[rgba(0,0,0,0.08)] bg-white">
              <header className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <h2 className="text-[15px] font-bold text-[#1D1D1F]">
                    {g.formato} <span className="font-normal text-[#6E6E73]">· {g.medio} · {ETAPA[g.etapa]}</span>
                  </h2>
                  <p className="text-[12px] text-[#6E6E73]">
                    {g.porAprobar} por aprobar
                    {g.marcadas.length > 0 && <span className="text-amber-800"> · {g.marcadas.length} con marcas</span>}
                  </p>
                </div>
                {campana.puedoAprobar && g.limpias > 0 && (
                  <button
                    type="button"
                    disabled={ocupado !== null}
                    onClick={() => void aprobar(g.clave)}
                    className="flex items-center gap-1.5 rounded-lg bg-[#047857] px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-40"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {ocupado === g.clave ? 'Aprobando…' : `Aprobar el grupo (${g.limpias})`}
                  </button>
                )}
              </header>

              {g.muestra.length > 0 && (
                <div className="border-t border-[rgba(0,0,0,0.06)] bg-[#FAFAFB] px-4 py-3">
                  <p className="mb-2 text-[11px] text-[#6E6E73]">
                    Muestra: {g.muestra.length} de {g.limpias}, elegidas para que se vean distintas
                  </p>
                  <div className="grid gap-2 md:grid-cols-3">
                    {g.muestra.map(p => (
                      <Pieza key={p.conjuntoId} p={p} />
                    ))}
                  </div>
                </div>
              )}

              {g.marcadas.length > 0 && (
                <div className="border-t border-[rgba(0,0,0,0.06)] px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="flex-1 text-[12.5px] text-amber-900">
                      {g.marcadas.length} {g.marcadas.length === 1 ? 'pieza tiene' : 'piezas tienen'} algo que mirar: no entran al aprobar el grupo.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setAbiertas(s => {
                          const n = new Set(s);
                          if (n.has(g.clave)) n.delete(g.clave);
                          else n.add(g.clave);
                          return n;
                        })
                      }
                      className="text-[12px] font-semibold text-[#1D1D1F] underline"
                    >
                      {verMarcadas ? 'Ocultar' : 'Ver cuáles'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onVerCopy(campana.id)}
                      className="rounded-lg border border-[rgba(0,0,0,0.12)] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7]"
                    >
                      Revisar en Copy
                    </button>
                  </div>
                  {verMarcadas && (
                    <div className="mt-2 grid gap-2 md:grid-cols-3">
                      {g.marcadas.map(p => (
                        <Pieza key={p.conjuntoId} p={p} />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
