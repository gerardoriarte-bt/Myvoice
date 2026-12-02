import type { EtapaDeFunnel } from '../../types';

/**
 * La sábana como la lee quien la aprueba: cuatro tarjetas (piezas, medios, etapas, fechas) y las líneas
 * agrupadas por etapa. La ve el cliente en el portal (`RevisionDeSabana`, F3b) y el responsable en P5
 * (`Plannings`): quien decide ve lo mismo que el cliente, no la tabla de armado.
 */

const ETAPA: Record<EtapaDeFunnel, string> = {
  RECONOCIMIENTO: 'Reconocimiento',
  CONSIDERACION: 'Consideración',
  CONVERSION: 'Conversión',
  RETENCION: 'Retención',
};
const dia = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');
const rango = (desde: string | null, hasta: string | null) => (desde || hasta ? `${dia(desde)} a ${dia(hasta)}` : 'sin fechas');

export interface LineaPorEtapa {
  id: string;
  medio: string;
  formato: string;
  medidas: string | null;
  etapa: EtapaDeFunnel;
  piezas: number;
  desde: string | null;
  hasta: string | null;
}

interface Props {
  desde: string | null;
  hasta: string | null;
  etapas: EtapaDeFunnel[];
  lineas: LineaPorEtapa[];
}

export default function SabanaPorEtapa({ desde, hasta, etapas, lineas }: Props) {
  const piezas = lineas.reduce((t, l) => t + l.piezas, 0);
  const medios = new Set(lineas.map(l => l.medio));

  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          [String(piezas), piezas === 1 ? 'pieza' : 'piezas'],
          [String(medios.size), `${medios.size === 1 ? 'medio' : 'medios'} · ${[...medios].join(', ')}`],
          [String(etapas.length), `${etapas.length === 1 ? 'etapa' : 'etapas'} · ${etapas.map(e => ETAPA[e]).join(' y ')}`],
          [rango(desde, hasta), 'fechas'],
        ].map(([n, r]) => (
          <div key={r} className="rounded-[12px] border border-[rgba(0,0,0,0.08)] bg-white px-4 py-3">
            <div className="text-[18px] font-bold text-[#1D1D1F]">{n}</div>
            <div className="text-[12px] text-[#6E6E73] truncate">{r}</div>
          </div>
        ))}
      </div>

      {etapas.map(e => {
        const de = lineas.filter(l => l.etapa === e);
        if (!de.length) return null;
        return (
          <section key={e} className="overflow-hidden rounded-[12px] border border-[rgba(0,0,0,0.08)] bg-white">
            <h2 className="flex items-baseline justify-between px-4 py-3 text-[14px] font-bold text-[#1D1D1F]">
              {ETAPA[e]}
              <span className="text-[12px] font-normal text-[#6E6E73]">{de.reduce((t, l) => t + l.piezas, 0)} piezas</span>
            </h2>
            <ul className="divide-y divide-[rgba(0,0,0,0.05)] border-t border-[rgba(0,0,0,0.06)]">
              {de.map(l => (
                <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[13px]">
                  <span className="w-[120px] font-semibold text-[#1D1D1F]">{l.medio}</span>
                  <span className="flex-1 text-[#1D1D1F]">{l.formato}</span>
                  <span className="text-[12px] text-[#6E6E73]">{l.medidas ?? 'solo texto'}</span>
                  <span className="w-[80px] text-right font-semibold tabular-nums">
                    {l.piezas} {l.piezas === 1 ? 'pieza' : 'piezas'}
                  </span>
                  <span className="w-[120px] text-right text-[12px] text-[#6E6E73]">{rango(l.desde ?? desde, l.hasta ?? hasta)}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
