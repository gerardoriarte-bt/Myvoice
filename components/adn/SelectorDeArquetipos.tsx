import React from 'react';
import { AlertTriangle, ArrowUp, Sparkles, X } from 'lucide-react';
import { ARQUETIPOS, type ArquetipoElegido, MAX_ARQUETIPOS, arquetipo, avisoDeChoque, choquesConLaVoz, pesosPorOrden } from '../../server/src/contrato/arquetipos';
import type { ContenidoSeccionAdn } from '../../types';

/**
 * Elegir los arquetipos de la marca (ADN, «Cómo suena», 2026-12-03; diseño en el `.pen`, «§ ADN 2.0 ·
 * Arquetipos»): hasta 3 de los 12, y cómo se reparte su peso. Por orden, la posición lo decide (50 · 30 · 20);
 * por porcentaje, el equipo lo escribe y tiene que sumar 100. El servidor lo vuelve a validar.
 */
export interface ArquetiposEnEdicion {
  lista: { clave: string; peso: number }[];
  reparto: 'orden' | 'porcentaje';
}

const COLORES = ['bg-teal-700', 'bg-teal-500', 'bg-teal-200'];

const normal = (t: string) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/^el\s+/, '').trim();

/** La huella de voz escribe «Sabio» o «Hombre Común»: se lleva a la clave del catálogo. */
const claveDeNombre = (nombre?: string | null) => (nombre ? ARQUETIPOS.find(a => normal(a.nombre) === normal(nombre))?.clave : undefined);

const conPesos = (v: ArquetiposEnEdicion): ArquetiposEnEdicion =>
  v.reparto === 'orden' ? { ...v, lista: v.lista.map((a, i) => ({ ...a, peso: pesosPorOrden(v.lista.length)[i] })) } : v;

export const totalDe = (v: ArquetiposEnEdicion) => v.lista.reduce((n, a) => n + (a.peso || 0), 0);

/** Lo que se manda al servidor, o por qué todavía no. */
export const arquetiposParaGuardar = (v: ArquetiposEnEdicion): Pick<ContenidoSeccionAdn, 'texto' | 'arquetipos' | 'reparto'> | { error: string } => {
  const listo = conPesos(v);
  if (listo.lista.length && totalDe(listo) !== 100) return { error: `Los porcentajes tienen que sumar 100 (suman ${totalDe(listo)})` };
  return { texto: '', arquetipos: listo.lista, reparto: listo.reparto };
};

const SelectorDeArquetipos: React.FC<{
  valor: ArquetiposEnEdicion;
  onCambio: (v: ArquetiposEnEdicion) => void;
  sugerido?: string | null;
  /** La voz escrita de la marca: si tira contra lo elegido, se avisa mientras se elige (lo mismo que la tarjeta). */
  vozEscrita?: string;
}> = ({ valor, onCambio, sugerido, vozEscrita }) => {
  const v = conPesos(valor);
  const lleno = v.lista.length >= MAX_ARQUETIPOS;
  const claveSugerida = claveDeNombre(sugerido);
  const total = totalDe(v);
  const choque = avisoDeChoque(choquesConLaVoz(v.lista as ArquetipoElegido[], vozEscrita ?? ''));
  const cambiar = (siguiente: ArquetiposEnEdicion) => onCambio(conPesos(siguiente));

  const alternar = (clave: string) => {
    if (v.lista.some(a => a.clave === clave)) return cambiar({ ...v, lista: v.lista.filter(a => a.clave !== clave) });
    if (lleno) return;
    // Por porcentaje, el nuevo toma lo que falta para 100; el equipo lo ajusta.
    cambiar({ ...v, lista: [...v.lista, { clave, peso: Math.max(0, 100 - total) }] });
  };
  const subir = (i: number) => {
    if (i === 0) return;
    const lista = [...v.lista];
    [lista[i - 1], lista[i]] = [lista[i], lista[i - 1]];
    cambiar({ ...v, lista });
  };
  const peso = (i: number, texto: string) => {
    const n = Math.max(0, Math.min(100, Math.round(Number(texto.replace(/\D/g, '')) || 0)));
    cambiar({ ...v, lista: v.lista.map((a, j) => (j === i ? { ...a, peso: n } : a)) });
  };

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_300px]">
      <div className="space-y-3">
        {claveSugerida && (
          <p className="flex items-center gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-[11.5px] text-indigo-800">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            La huella de voz ve a esta marca como {arquetipo(claveSugerida)?.nombre}, por su copy aprobado. Es solo una sugerencia.
          </p>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {ARQUETIPOS.map(a => {
            const i = v.lista.findIndex(x => x.clave === a.clave);
            const elegido = i >= 0;
            const apagado = !elegido && lleno;
            return (
              <button
                key={a.clave}
                type="button"
                onClick={() => alternar(a.clave)}
                disabled={apagado}
                className={`rounded-lg border p-2.5 text-left transition ${
                  elegido ? 'border-teal-700 bg-teal-50 ring-1 ring-teal-700' : 'border-gray-200 bg-white hover:border-gray-400'
                } ${apagado ? 'cursor-not-allowed opacity-50' : ''}`}
              >
                <span className="flex items-center gap-1.5">
                  {elegido && (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-teal-700 text-[9.5px] font-bold text-white">{i + 1}</span>
                  )}
                  <span className="text-[12.5px] font-semibold text-gray-900">{a.nombre}</span>
                  {a.clave === claveSugerida && (
                    <span className="rounded-full bg-indigo-50 px-1.5 text-[9.5px] font-semibold text-indigo-600">sugerido</span>
                  )}
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-gray-500">{a.comoSuena}</span>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-gray-400">
          {lleno ? 'Con 3 elegidos, el resto se apaga. Quita uno para cambiarlo.' : `Elige hasta ${MAX_ARQUETIPOS}. El primero es el que más se nota.`}
        </p>
      </div>

      <div className="space-y-3 rounded-xl border border-gray-200 p-3.5">
        <p className="text-[13px] font-semibold text-gray-900">Cómo se reparte</p>
        <div className="flex rounded-lg bg-gray-100 p-0.5">
          {(['orden', 'porcentaje'] as const).map(m => (
            <button
              key={m}
              type="button"
              onClick={() => cambiar({ ...v, reparto: m })}
              className={`flex-1 rounded-md px-2 py-1 text-[11.5px] ${
                v.reparto === m ? 'bg-white font-semibold text-gray-900 shadow-sm' : 'text-gray-500'
              }`}
            >
              {m === 'orden' ? 'Por orden' : 'Por porcentaje'}
            </button>
          ))}
        </div>

        {v.lista.length === 0 ? (
          <p className="py-4 text-center text-[12px] text-gray-400">Sin arquetipos elegidos.</p>
        ) : (
          <>
            {v.lista.map((a, i) => (
              <div key={a.clave} className="flex items-center gap-2">
                <span
                  className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${COLORES[i]} ${
                    i < 2 ? 'text-white' : 'text-teal-800'
                  }`}
                >
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-gray-900">{arquetipo(a.clave)?.nombre ?? a.clave}</span>
                {v.reparto === 'orden' ? (
                  <>
                    <span className="text-[12px] font-semibold text-gray-700">{a.peso} %</span>
                    <button
                      type="button"
                      onClick={() => subir(i)}
                      disabled={i === 0}
                      className="rounded p-0.5 text-gray-400 hover:text-gray-700 disabled:invisible"
                      aria-label="Subir"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  <label className="flex w-16 items-center rounded-md border border-gray-200 px-2 py-1 focus-within:border-gray-500">
                    <input
                      inputMode="numeric"
                      value={a.peso}
                      onChange={e => peso(i, e.target.value)}
                      className="w-full bg-transparent text-right text-[12px] font-semibold text-gray-900 outline-none"
                      aria-label={`Porcentaje de ${arquetipo(a.clave)?.nombre ?? a.clave}`}
                    />
                    <span className="ml-0.5 text-[11px] text-gray-400">%</span>
                  </label>
                )}
                <button
                  type="button"
                  onClick={() => alternar(a.clave)}
                  className="rounded p-0.5 text-gray-300 hover:text-red-500"
                  aria-label="Quitar"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <div className="flex h-2 overflow-hidden rounded-full bg-gray-100">
              {v.lista.map((a, i) => (
                <div key={a.clave} className={COLORES[i]} style={{ width: `${Math.min(a.peso, 100)}%` }} />
              ))}
            </div>
            <div className="flex items-center justify-between text-[11.5px]">
              <span className="text-gray-500">Total</span>
              <span className={`font-bold ${total === 100 ? 'text-teal-700' : 'text-red-600'}`}>{total} %</span>
            </div>
          </>
        )}
        {choque && (
          <p className="flex gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] leading-snug text-amber-800">
            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
            <span>{choque}</span>
          </p>
        )}
        <p className="text-[11px] leading-snug text-gray-500">
          Por orden reparte 50 · 30 · 20 (con dos, 65 · 35). Con porcentaje, tiene que sumar 100.
        </p>
      </div>
    </div>
  );
};

export default SelectorDeArquetipos;
