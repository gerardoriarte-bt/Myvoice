import React from 'react';
import { Loader2 } from 'lucide-react';
import ResultadosPorPieza from '../../components/ResultadosPorPieza';
import { CANTIDAD, SLIDES, acotar, nombreDePiezas } from '../../piezas';
import { generationApi, libraryApi } from '../../services/api';
import type { ClaveAdn, CampaignSpine, Client, ContentDNAProfile, CopyParameters, CopyVariation, Platform, PedidoDeCopy } from '../../types';
import { ETAPA_DEL_MOTOR, parametrosDelBrief } from './parametrosDelBrief';
import { NOMBRE_SECCION, SECCIONES_QUE_GUIAN } from './trazasDelAdn';

const ETAPA_NOMBRE = { RECONOCIMIENTO: 'Reconocimiento', CONSIDERACION: 'Consideración', CONVERSION: 'Conversión', RETENCION: 'Retención' } as const;
const dia = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : null;

/**
 * Escribir un pedido de CDM dentro de su tarjeta (F4, 2026-11-20). Las reglas vienen del pedido —el medio, la
 * etapa y cuántas piezas— y la voz del brief de la campaña, así que no hay formulario: se genera, se revisa y
 * se guarda aquí, y lo guardado cuenta para el pedido. Con la plataforma por procesos no hay «Generar suelto» (decisión 36).
 *
 * Antes de gastar (2026-12-02, frame QoesE del .pen): un panel muestra qué se va a escribir —lo que ya decidió la
 * sábana, los largos, el ADN que guía al redactor y lo que sale del brief— y un solo botón genera. Hasta el
 * 2026-12-01 se generaba al abrir, sin que nadie viera qué.
 */

interface Props {
  pedido: PedidoDeCopy;
  campanaId: string;
  brief: ContentDNAProfile;
  marca: Client | undefined;
  onGuardado: (cuantas: number) => void;
  onCerrar: () => void;
  onAviso: (mensaje: string, tipo: 'success' | 'error' | 'info' | 'warning') => void;
  /** Lleva a una sección del ADN (de dónde sale cada texto, 2026-11-25). */
  onIrAlAdn?: (clave: ClaveAdn) => void;
}

export default function EscribirPedido({ pedido, campanaId, brief, marca, onGuardado, onCerrar, onAviso, onIrAlAdn }: Props) {
  const [fase, setFase] = React.useState<'preparar' | 'concepto' | 'escribiendo' | 'listo' | 'error'>('preparar');
  const [detalle, setDetalle] = React.useState<string | null>(null);
  const [spine, setSpine] = React.useState<CampaignSpine | null>(null);
  const [textos, setTextos] = React.useState<CopyVariation[]>([]);
  const [guardados, setGuardados] = React.useState<string[]>([]);

  const platform = pedido.canal as Platform;
  // Las slides del carrusel salen del pedido: cuántos textos «slide…» trae la pieza.
  const slides = pedido.textos.filter(t => /^slide/i.test(t.clave)).reduce((n, t) => n + t.repeticiones, 0);
  const params: CopyParameters = React.useMemo(
    () => ({
      ...parametrosDelBrief(brief, marca, {
        platform,
        funnelStage: ETAPA_DEL_MOTOR[pedido.etapa],
        cantidad: acotar(pedido.piezas - pedido.escritas, CANTIDAD),
        slides: slides >= SLIDES.min ? acotar(slides, SLIDES) : undefined,
      }),
      // Qué textos lleva la pieza y su largo, según las ubicaciones que eligió CDM (Meta Ads: un video 4:5 no lleva
      // descripción, y el texto principal de Stories es más corto que el del feed).
      // Cuántos de cada texto también manda la biblioteca (Google: «Título (3-15)», 2026-11-25).
      textosDelPedido: pedido.textos.map(t => ({ slot: t.clave, max: t.maximo, porPieza: t.repeticiones ?? null })),
      // Sin «Generar suelto» (2026-11-30): con la plataforma por procesos el servidor solo genera para un pedido.
      lineaDePlanningId: pedido.id,
    }),
    [brief, marca, platform, pedido, slides]
  );

  const generar = React.useCallback(async () => {
    setFase('concepto');
    setDetalle(null);
    setTextos([]);
    const recogidos: CopyVariation[] = [];
    // `generateStream` se traga lo que se lance dentro del callback: el fallo se anota y se mira al final.
    let fallo: string | null = null;
    try {
      await generationApi.generateStream(brief.id, params, event => {
        if (event.type === 'spine') {
          setSpine(event.payload);
          setFase('escribiendo');
        } else if (event.type === 'channel') {
          recogidos.push(...event.payload.variations);
          setTextos([...recogidos]);
        } else if (event.type === 'channel-retry') {
          setDetalle(`Reintentando ${event.payload.intento}/${event.payload.intentosMax}…`);
        } else if (event.type === 'channel-error') {
          fallo = String(event.payload.message).replace('ALERTA_CREDITOS:', '').trim();
        }
      });
      setFase(recogidos.length ? 'listo' : 'error');
      if (!recogidos.length) setDetalle(fallo ?? 'El motor no devolvió piezas. Inténtalo otra vez.');
      else if (fallo) onAviso(`Faltaron piezas: ${fallo}`, 'warning');
    } catch (err) {
      setFase('error');
      setDetalle(err instanceof Error ? err.message : 'No se pudo escribir el pedido');
    }
  }, [brief.id, params]);

  // Las ★ del ADN que faltan: el servidor responde 409 si se intenta generar, así que se dice antes.
  const esenciales = marca?.adn?.esenciales ?? [];

  const guardar = async (deLasPiezas: CopyVariation[]) => {
    let ok = 0;
    for (const v of deLasPiezas) {
      try {
        await libraryApi.saveVariation({ ...v, clientId: brief.clientId, projectId: campanaId, lineaDePlanningId: pedido.id, tags: [] });
        ok++;
      } catch (err) {
        onAviso(err instanceof Error ? err.message : 'No se pudo guardar', 'error');
        break;
      }
    }
    if (ok) {
      const conjuntos = [...new Set(deLasPiezas.map(v => v.conjuntoId).filter((c): c is string => !!c))];
      setGuardados(prev => [...prev, ...conjuntos]);
      onGuardado(conjuntos.length);
    }
  };

  return (
    <div className="border-t border-violet-200 bg-violet-50/40 px-4 py-4">
      {fase === 'preparar' ? (
        <AntesDeEscribir
          pedido={pedido}
          brief={brief}
          marca={marca}
          cantidad={params.cantidad ?? 1}
          esenciales={esenciales}
          onIrAlAdn={onIrAlAdn}
          onEscribir={() => void generar()}
          onCancelar={onCerrar}
        />
      ) : fase === 'concepto' || fase === 'escribiendo' ? (
        <div className="flex items-center gap-2 text-[13px] text-violet-900">
          <Loader2 className="h-4 w-4 animate-spin" />
          {fase === 'concepto'
            ? 'Armando el concepto con el brief de la campaña…'
            : `Escribiendo ${nombreDePiezas(platform, params.cantidad ?? 1).toLowerCase()} para ${ETAPA_NOMBRE[pedido.etapa]}…`}
          {detalle && <span className="text-violet-700">· {detalle}</span>}
        </div>
      ) : fase === 'error' ? (
        <div className="flex flex-wrap items-center gap-3 text-[13px]">
          <span className="flex-1 text-red-700">{detalle}</span>
          <button type="button" onClick={() => void generar()} className="rounded-lg bg-[#1D1D1F] px-3 py-1.5 text-[12px] font-semibold text-white">
            Intentar otra vez
          </button>
          <button type="button" onClick={onCerrar} className="text-[12px] font-semibold text-[#6E6E73] hover:text-[#1D1D1F]">
            Cerrar
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <ResultadosPorPieza
            variations={textos}
            spine={spine}
            platform={platform}
            slides={params.slides}
            dnaProfileId={brief.id}
            clientId={brief.clientId}
            onIrAlAdn={onIrAlAdn}
            savedContentList={[]}
            savedConjuntos={guardados}
            onGuardar={guardar}
            onOtra={async (texto, deLaPieza) => {
              if (!spine) return;
              try {
                const r = await generationApi.regenerarTexto({
                  dnaProfileId: brief.id,
                  platform: String(texto.platform),
                  existingSpine: spine,
                  params,
                  pieza: texto.piezaIndex,
                  slot: texto.slot,
                  variationIndex: texto.variationIndex,
                  conjuntoId: texto.conjuntoId,
                  textos: deLaPieza.map(t => ({ slot: t.slot, slotLabel: t.slotLabel, content: t.content, variationIndex: t.variationIndex })),
                });
                if (r?.variation) setTextos(prev => prev.map(v => (v.id === texto.id ? r.variation : v)));
              } catch (err) {
                onAviso(err instanceof Error ? err.message : 'No se pudo reescribir el texto', 'error');
              }
            }}
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => void generar()} className="rounded-lg border border-[rgba(0,0,0,0.12)] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7]">
              Escribir otra versión
            </button>
            <button type="button" onClick={onCerrar} className="rounded-lg bg-[#1D1D1F] px-3 py-1.5 text-[12px] font-semibold text-white">
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Una fila «etiqueta · valor» de las tarjetas del panel. */
function Dato({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-0.5">
      <span className="w-24 shrink-0 text-[#86868B]">{k}</span>
      <span className="min-w-0 flex-1 text-[#1D1D1F]">{v}</span>
    </div>
  );
}

function Tarjeta({ titulo, nota, children }: { titulo: string; nota?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[12px] border border-[rgba(0,0,0,0.08)] bg-white px-4 py-3">
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#86868B]">{titulo}</p>
      {nota && <p className="mt-0.5 text-[11.5px] text-[#6E6E73]">{nota}</p>}
      <div className="mt-2 text-[12.5px]">{children}</div>
    </section>
  );
}

/**
 * Lo que se va a escribir, antes de gastar crédito. Cada dato sale de donde ya está: la sábana (el pedido), el ADN
 * de la marca (`GET /clients`) y el brief de la campaña. Aquí no se elige nada nuevo: el botón solo decide cuándo.
 */
function AntesDeEscribir({
  pedido,
  brief,
  marca,
  cantidad,
  esenciales,
  onIrAlAdn,
  onEscribir,
  onCancelar,
}: {
  pedido: PedidoDeCopy;
  brief: ContentDNAProfile;
  marca: Client | undefined;
  cantidad: number;
  esenciales: { clave: ClaveAdn; nombre: string }[];
  onIrAlAdn?: (clave: ClaveAdn) => void;
  onEscribir: () => void;
  onCancelar: () => void;
}) {
  const faltan = Math.max(0, pedido.piezas - pedido.escritas);
  const desde = dia(pedido.desde);
  const hasta = dia(pedido.hasta);
  const adn = marca?.adn;
  const faltaEnAdn = new Set((adn?.faltan ?? []).map(f => f.clave));
  const bloqueado = esenciales.length > 0;
  const delBrief: [string, string][] = (
    [
      ['Objetivo', brief.goal],
      ['Tema', brief.theme],
      ['Producto', brief.product],
      ['Audiencia', brief.targetAudience],
      ['Llamado', brief.primaryCTA],
    ] as [string, string | undefined][]
  ).filter((d): d is [string, string] => !!d[1]?.trim());

  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        <Tarjeta titulo="Ya decidido" nota="Viene de la sábana aprobada; no se cambia aquí.">
          <Dato k="Formato" v={pedido.formato} />
          <Dato k="Medio" v={pedido.medio} />
          <Dato k="Etapa" v={ETAPA_NOMBRE[pedido.etapa]} />
          <Dato k="Piezas" v={pedido.piezas} />
          {pedido.ubicaciones && pedido.ubicaciones.length > 0 && <Dato k="Ubicaciones" v={pedido.ubicaciones.join(' · ')} />}
          <Dato k="Fechas" v={desde ? (hasta ? `${desde} – ${hasta}` : `Desde el ${desde}`) : 'Sin fecha'} />
        </Tarjeta>

        <Tarjeta titulo="Largos" nota="Lo que lleva cada pieza. El motor no se pasa de estos máximos.">
          {pedido.textos.length === 0 ? (
            <p className="text-[#6E6E73]">Los del canal.</p>
          ) : (
            pedido.textos.map(t => (
              <div key={t.clave} className="flex items-baseline gap-3 py-0.5">
                <span className="min-w-0 flex-1 text-[#1D1D1F]">
                  {t.repeticiones > 1 && <span className="tabular-nums">{t.repeticiones} × </span>}
                  {t.nombre}
                  {t.fijaElLargo && <span className="text-[11.5px] text-[#86868B]"> · lo fija {t.fijaElLargo}</span>}
                </span>
                <span className="tabular-nums text-[#6E6E73]">{t.maximo ? `${t.maximo} car.` : 'libre'}</span>
              </div>
            ))
          )}
        </Tarjeta>

        <Tarjeta titulo="Del ADN" nota={adn ? `${adn.porcentaje} % completo · estas secciones guían al redactor.` : 'Estas secciones guían al redactor.'}>
          {bloqueado && (
            <p className="mb-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[12px] text-amber-800">
              Falta {esenciales.map(e => e.nombre).join(', ')} (★). Sin eso no se puede escribir: complétalo en el ADN.
            </p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {SECCIONES_QUE_GUIAN.map(clave => {
              const falta = faltaEnAdn.has(clave);
              const nombre = NOMBRE_SECCION[clave] ?? clave;
              const clase = `rounded-full px-2.5 py-0.5 text-[11.5px] ${
                falta ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200' : 'bg-[#F5F5F7] text-[#3A3A3C]'
              }`;
              return onIrAlAdn ? (
                <button key={clave} type="button" onClick={() => onIrAlAdn(clave)} className={`${clase} hover:ring-1 hover:ring-[rgba(0,0,0,0.12)]`} title={falta ? 'Falta completarla' : 'Ver la sección'}>
                  {falta ? '○ ' : '✓ '}
                  {nombre}
                </button>
              ) : (
                <span key={clave} className={clase}>
                  {falta ? '○ ' : '✓ '}
                  {nombre}
                </span>
              );
            })}
          </div>
        </Tarjeta>

        <Tarjeta titulo="Del brief de la campaña" nota={`«${brief.name}». Se cambia en el brief, no aquí.`}>
          {delBrief.length === 0 ? <p className="text-[#6E6E73]">El brief no tiene objetivo, tema ni audiencia.</p> : delBrief.map(([k, v]) => <Dato key={k} k={k} v={<span className="line-clamp-2">{v}</span>} />)}
        </Tarjeta>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3">
        <span className="mr-auto text-[12px] text-[#6E6E73]">
          {pedido.escritas > 0 ? `${pedido.escritas} de ${pedido.piezas} piezas ya escritas · se escriben las que faltan` : null}
          {faltan > cantidad ? `${pedido.escritas > 0 ? ' · ' : ''}de a ${cantidad} por vez` : null}
        </span>
        {bloqueado && onIrAlAdn && (
          <button
            type="button"
            onClick={() => onIrAlAdn(esenciales[0].clave)}
            className="rounded-lg border border-[rgba(0,0,0,0.12)] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7]"
          >
            Ir al ADN
          </button>
        )}
        <button type="button" onClick={onCancelar} className="text-[12px] font-semibold text-[#6E6E73] hover:text-[#1D1D1F]">
          Cancelar
        </button>
        <button
          type="button"
          onClick={onEscribir}
          disabled={bloqueado}
          className="rounded-lg bg-[#047857] px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-[#065F46] disabled:cursor-not-allowed disabled:opacity-40"
        >
          Escribir el copy de {cantidad} {cantidad === 1 ? 'pieza' : 'piezas'}
        </button>
      </div>
    </div>
  );
}
