import React from 'react';
import { ArrowRight, Check, ListChecks } from 'lucide-react';
import { aprobacionesApi, notificacionesApi } from '../../services/api';
import type { ItemDeCola, MiColaComun as Cola, Notificacion, PasoDeCola } from '../../types';
import { SCREENS } from '../../screens';
import { desde, llevaA, type DestinoDeAviso } from '../../components/Bandeja';
import { TRAMOS, tramoDe } from '../implementacion/MiCola';
import { PASOS } from './rutas';

/**
 * «Mi cola» común (2026-12-02, frame awc66 del .pen): todo lo que te toca en los cinco pasos, en todas tus marcas y
 * campañas, por fecha de salida, con tus avisos al lado. Cada fila tiene UN botón, que lleva a la pantalla exacta
 * (recorrido lineal). La calcula el servidor (`server/src/plataforma/miColaComun.ts`); los tramos son los de la Mi
 * cola de Implementación, para que las dos digan lo mismo.
 */

const NUMERO = ['①', '②', '③', '④', '⑤'];
const pasoDef = (paso: PasoDeCola) => PASOS[paso - 1];

const dia = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '');

const Chip = ({ paso }: { paso: PasoDeCola }) => {
  const def = pasoDef(paso);
  return (
    <span className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold" style={{ background: `${def.color}14`, color: def.color }}>
      {NUMERO[paso - 1]} {def.nombre}
    </span>
  );
};

/** El paso de un aviso, por adónde lleva. */
const PASO_DEL_AVISO: Record<DestinoDeAviso, PasoDeCola> = { adn: 1, planning: 2, copy: 3, produccion: 4, implementacion: 5 };
const LLEVA_A: Record<DestinoDeAviso, (a: Notificacion) => string> = {
  adn: () => SCREENS.adn.name,
  planning: () => SCREENS.plannings.name,
  copy: () => SCREENS.pedidos.name,
  produccion: a => (a.piezaId ? 'la pieza' : SCREENS.produccion.name),
  implementacion: () => SCREENS.implementacion.name,
};

/** «Mi cola · N», en la fila de arriba del marco, junto a «Por aprobar · N» y la campana. */
export function BotonMiCola({ pulso, activa, onAbrir }: { pulso: string; activa: boolean; onAbrir: () => void }) {
  const [total, setTotal] = React.useState(0);
  const cargar = React.useCallback(() => {
    aprobacionesApi
      .miCola()
      .then(c => setTotal(c.total))
      .catch(() => undefined);
  }, []);
  React.useEffect(() => {
    cargar();
  }, [cargar, pulso]);
  React.useEffect(() => {
    const t = setInterval(cargar, 60_000);
    window.addEventListener('focus', cargar);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', cargar);
    };
  }, [cargar]);
  return (
    <button
      type="button"
      onClick={onAbrir}
      aria-current={activa ? 'page' : undefined}
      className={`flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[12px] font-semibold transition-colors ${
        activa ? 'bg-[#1D1D1F] text-white' : 'text-[#3A3A3C] hover:bg-[rgba(0,0,0,0.04)] hover:text-[#1D1D1F]'
      }`}
    >
      <ListChecks className="h-[14px] w-[14px]" strokeWidth={2} />
      Mi cola{total > 0 ? ` · ${total}` : ''}
    </button>
  );
}

interface Props {
  /** Lleva a la pantalla de la fila: cambia marca, campaña y pantalla con lo que ya tiene App. */
  onIr: (item: ItemDeCola) => void;
  /** Abre un aviso con la misma regla que la campana. */
  onAbrirAviso: (aviso: Notificacion) => void;
  onAviso: (mensaje: string, tipo: 'success' | 'error' | 'info' | 'warning') => void;
}

export default function MiColaComun({ onIr, onAbrirAviso, onAviso }: Props) {
  const [cola, setCola] = React.useState<Cola | null>(null);
  const [filtro, setFiltro] = React.useState<PasoDeCola | null>(null);

  const aviso = React.useRef(onAviso);
  aviso.current = onAviso;
  React.useEffect(() => {
    aprobacionesApi
      .miCola()
      .then(setCola)
      .catch(err => aviso.current(err instanceof Error ? err.message : 'No se pudo leer tu cola', 'error'));
  }, []);

  if (!cola) return <div className="h-48" />;

  const visibles = filtro ? cola.items.filter(i => i.paso === filtro) : cola.items;
  const nombreCorto = (() => {
    const [nombre, apellido] = cola.quien.nombre.split(' ');
    return apellido ? `${nombre} ${apellido[0]}.` : nombre;
  })();
  const filtroBtn = (id: PasoDeCola | null, texto: string, n: number) => (
    <button
      key={id ?? 'todo'}
      type="button"
      onClick={() => setFiltro(id)}
      disabled={id !== null && n === 0}
      className={`rounded-full px-3 py-1.5 text-[12.5px] font-semibold disabled:opacity-40 ${
        filtro === id ? 'bg-[#1D1D1F] text-white' : 'bg-white text-[#3A3A3C] ring-1 ring-[rgba(0,0,0,0.1)] hover:bg-[#F5F5F7]'
      }`}
    >
      {texto} · {n}
    </button>
  );

  const fila = (i: ItemDeCola) => (
    <li key={i.clave} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[rgba(0,0,0,0.06)] px-4 py-3 hover:bg-[#FAFAFB]">
      <Chip paso={i.paso} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-semibold text-[#1D1D1F]">{i.que}</span>
        <span className="block truncate text-[12px] text-[#6E6E73]">
          {i.contexto}
          {i.fecha && (
            <span className={tramoDe(i.fecha) === 'Atrasado' ? 'text-amber-700' : undefined}> · sale el {dia(i.fecha)}</span>
          )}
        </span>
      </span>
      <button
        type="button"
        onClick={() => onIr(i)}
        className="flex items-center gap-1 rounded-[7px] bg-[#1D1D1F] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-black"
      >
        {i.accion.texto} <ArrowRight className="h-3.5 w-3.5" />
      </button>
    </li>
  );

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <div className="min-w-0 flex-1 space-y-5">
        <header>
          <h1 className="text-[22px] font-bold text-[#1D1D1F]">{SCREENS.miColaComun.name}</h1>
          <p className="mt-0.5 text-[13px] text-[#6E6E73]">{[nombreCorto, ...cola.quien.hace].filter(Boolean).join(' · ')}</p>
        </header>

        <div className="flex flex-wrap gap-1.5">
          {filtroBtn(null, 'Todo', cola.total)}
          {([1, 2, 3, 4, 5] as PasoDeCola[]).map(p => filtroBtn(p, NUMERO[p - 1], cola.porPaso[p]))}
        </div>

        {visibles.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-[rgba(0,0,0,0.12)] bg-white px-6 py-10 text-center text-[13px] text-[#6E6E73]">
            Estás al día: nada te espera en ninguna marca.
          </div>
        ) : (
          TRAMOS.map(tramo => {
            const deEste = visibles.filter(i => tramoDe(i.fecha) === tramo);
            if (!deEste.length) return null;
            return (
              <section key={tramo} className="overflow-hidden rounded-[12px] border border-[rgba(0,0,0,0.08)] bg-white">
                <h2
                  className={`px-4 py-2.5 text-[12px] font-bold uppercase tracking-[0.06em] ${
                    tramo === 'Atrasado' ? 'bg-amber-50 text-amber-800' : 'bg-[#FAFAFB] text-[#6E6E73]'
                  }`}
                >
                  {tramo} · {deEste.length}
                </h2>
                <ul>{deEste.map(fila)}</ul>
              </section>
            );
          })
        )}
      </div>

      <Avisos onAbrir={onAbrirAviso} />
    </div>
  );
}

/** Tus avisos, los mismos de la campana (modelo `Notificacion`), con su paso y adónde llevan. */
function Avisos({ onAbrir }: { onAbrir: (aviso: Notificacion) => void }) {
  const [avisos, setAvisos] = React.useState<Notificacion[] | null>(null);
  const [sinLeer, setSinLeer] = React.useState(0);
  const poner = (data: { notificaciones?: Notificacion[]; sinLeer?: number }) => {
    setAvisos(data.notificaciones ?? []);
    setSinLeer(data.sinLeer ?? 0);
  };
  React.useEffect(() => {
    notificacionesApi
      .listar()
      .then(poner)
      .catch(() => setAvisos([]));
  }, []);

  const abrir = (a: Notificacion) => {
    onAbrir(a);
    if (!a.leida) notificacionesApi.leida(a.id).catch(() => undefined);
  };
  const marcarTodas = () => {
    setSinLeer(0);
    setAvisos(l => (l ?? []).map(a => ({ ...a, leida: true })));
    notificacionesApi
      .todasLeidas()
      .then(poner)
      .catch(() => undefined);
  };

  return (
    <aside className="w-full shrink-0 overflow-hidden rounded-[12px] border border-[rgba(0,0,0,0.08)] bg-white lg:sticky lg:top-[150px] lg:w-[320px]">
      <div className="flex items-center justify-between border-b border-[rgba(0,0,0,0.06)] px-4 py-2.5">
        <span className="text-[12px] font-bold uppercase tracking-[0.06em] text-[#6E6E73]">Avisos{sinLeer > 0 ? ` · ${sinLeer}` : ''}</span>
        {sinLeer > 0 && (
          <button type="button" onClick={marcarTodas} className="flex items-center gap-1 text-[11px] font-medium text-[#6E6E73] hover:text-[#1D1D1F]">
            <Check className="h-3 w-3" />
            Marcar todo como leído
          </button>
        )}
      </div>
      {!avisos ? (
        <div className="h-24" />
      ) : avisos.length === 0 ? (
        <p className="px-4 py-8 text-center text-[12px] text-[#86868B]">Sin avisos.</p>
      ) : (
        <ul className="max-h-[calc(100vh-240px)] overflow-y-auto">
          {avisos.map(a => {
            const destino = llevaA(a);
            return (
              <li key={a.id} className="border-t border-[rgba(0,0,0,0.04)] first:border-t-0">
                <button
                  type="button"
                  onClick={() => abrir(a)}
                  disabled={!a.clientId}
                  className={`block w-full px-4 py-3 text-left hover:bg-[#F5F5F7] disabled:cursor-default ${a.leida ? '' : 'bg-[#FAFAFD]'}`}
                >
                  <span className="flex items-center gap-2">
                    <Chip paso={PASO_DEL_AVISO[destino]} />
                    <span className="text-[10.5px] text-[#86868B]">{desde(a.updatedAt)}</span>
                    {!a.leida && <span className="h-1.5 w-1.5 rounded-full bg-[#0071E3]" />}
                  </span>
                  <span className={`mt-1 block text-[12.5px] ${a.leida ? 'font-medium text-[#6E6E73]' : 'font-semibold text-[#1D1D1F]'}`}>{a.titulo}</span>
                  {a.detalle && <span className="mt-0.5 block text-[11.5px] text-[#86868B]">{a.detalle}</span>}
                  {a.clientId && <span className="mt-1 block text-[11px] font-medium text-[#3A3A3C]">Lleva a: {LLEVA_A[destino](a)}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
