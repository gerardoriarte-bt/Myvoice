import React from 'react';
import { ArrowLeft, ArrowRight, Check, Sparkles, X } from 'lucide-react';
import { clientApi } from '../../services/api';

/**
 * «Completar con IA › Entrevista» (Gerardo, 2026-11-25): una pregunta por cada sección esencial que falta o está débil,
 * y dos opcionales; la IA redacta una propuesta por sección con las respuestas. Nada se guarda en el ADN: las
 * propuestas quedan para que alguien las apruebe, corrija o descarte.
 *
 * Desde el 2026-12-02 va de a una (frame Uno1D del .pen y el «recorrido lineal»): «Pregunta 2 de 5», la sección que
 * alimenta, Anterior · Saltar · Siguiente y, al final, un resumen con «Proponer» —una sola llamada con todas las
 * respuestas, como antes—.
 */

export type PreguntaAdn = Awaited<ReturnType<typeof clientApi.asistenteAdn>>['preguntas'][number];

interface Props {
  clientId: string;
  marca: string;
  preguntas: PreguntaAdn[];
  onCerrar: () => void;
  /** Terminó: cuántas secciones y audiencias quedaron propuestas. */
  onPropuesto: (r: { secciones: string[]; audiencias: number }) => void;
}

export default function EntrevistaAdn({ clientId, marca, preguntas, onCerrar, onPropuesto }: Props) {
  const [respuestas, setRespuestas] = React.useState<Record<string, string>>({});
  /** La pregunta en pantalla; `preguntas.length` es el resumen del final. */
  const [paso, setPaso] = React.useState(0);
  const [ocupado, setOcupado] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const total = preguntas.length;
  const enResumen = paso >= total;
  const p = enResumen ? null : preguntas[paso];
  const respondida = (clave: string) => Boolean(respuestas[clave]?.trim());
  const respondidas = preguntas.filter(q => respondida(q.clave)).length;

  const responder = (clave: string, valor: string) => setRespuestas(r => ({ ...r, [clave]: valor }));
  const saltar = () => {
    if (p) setRespuestas(({ [p.clave]: _fuera, ...resto }) => resto);
    setPaso(n => n + 1);
  };

  const enviar = async () => {
    setOcupado(true);
    setError(null);
    try {
      const solo = Object.fromEntries(Object.entries(respuestas).filter(([, v]) => v.trim()));
      onPropuesto(await clientApi.entrevistaAdn(clientId, solo));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron redactar las propuestas');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={onCerrar}>
      <div className="flex max-h-[90vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
        <header className="flex items-start gap-3 border-b border-gray-100 px-5 py-4">
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-violet-600" />
          <div className="min-w-0 flex-1">
            <h3 className="text-[16px] font-semibold text-gray-900">Entrevista · {marca}</h3>
            <p className="mt-0.5 text-[12px] text-gray-500">Responde con tus palabras, aunque sea corto. Nada entra al ADN sin que alguien lo apruebe.</p>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded-lg p-1 text-gray-400 hover:bg-gray-100">
            <X className="h-5 w-5" />
          </button>
        </header>

        {total > 0 && (
          // El avance: un tramo por pregunta, lleno si está respondida.
          <div className="flex gap-1 px-5 pt-3" aria-hidden>
            {preguntas.map((q, i) => (
              <button
                key={q.clave}
                type="button"
                tabIndex={-1}
                onClick={() => setPaso(i)}
                className={`h-1 flex-1 rounded-full ${i === paso ? 'bg-violet-600' : respondida(q.clave) ? 'bg-violet-300' : 'bg-gray-200'}`}
              />
            ))}
          </div>
        )}

        <div className="min-h-[220px] flex-1 overflow-y-auto px-5 py-4">
          {total === 0 && <p className="text-[13px] text-gray-600">Lo esencial del ADN ya está completo. Puedes mejorar cada sección desde su tarjeta.</p>}
          {p && (
            <div key={p.clave}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-400">
                Pregunta {paso + 1} de {total} · <span className="text-violet-700">alimenta {p.seccion}</span>
              </p>
              <p className="mt-1.5 text-[15px] font-medium leading-snug text-gray-900">{p.pregunta}</p>
              {p.opciones ? (
                <>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {p.opciones.map(o => (
                      <button
                        key={o.valor}
                        type="button"
                        onClick={() => responder(p.clave, o.valor)}
                        className={`rounded-lg px-3.5 py-2 text-[13px] font-semibold ${
                          respuestas[p.clave] === o.valor ? 'bg-gray-900 text-white' : 'bg-white text-gray-800 ring-1 ring-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        {o.nombre}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-[11.5px] text-gray-500">{p.ayuda}</p>
                </>
              ) : (
                <textarea
                  autoFocus
                  value={respuestas[p.clave] ?? ''}
                  onChange={e => responder(p.clave, e.target.value)}
                  rows={5}
                  placeholder={p.ayuda}
                  className="mt-3 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] focus:border-gray-400 focus:outline-none"
                />
              )}
            </div>
          )}
          {enResumen && total > 0 && (
            <div>
              <p className="text-[13.5px] font-medium text-gray-900">
                Respondiste {respondidas} de {total}. La IA redacta una propuesta por cada respuesta.
              </p>
              <ul className="mt-3 space-y-1.5">
                {preguntas.map((q, i) => (
                  <li key={q.clave}>
                    <button
                      type="button"
                      onClick={() => setPaso(i)}
                      className="flex w-full items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-left text-[12.5px] hover:border-gray-400"
                    >
                      {respondida(q.clave) ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      ) : (
                        <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-gray-300" />
                      )}
                      <span className="flex-1 font-medium text-gray-800">{q.seccion}</span>
                      <span className="text-[11px] text-gray-400">{respondida(q.clave) ? 'Respondida' : 'Saltada'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-2 border-t border-gray-100 bg-gray-50 px-5 py-3">
          <button
            type="button"
            disabled={paso === 0 || ocupado}
            onClick={() => setPaso(n => Math.max(0, n - 1))}
            className="flex items-center gap-1 rounded-lg px-2.5 py-2 text-[13px] font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-30"
          >
            <ArrowLeft className="h-4 w-4" /> Anterior
          </button>
          <p className="min-w-0 flex-1 text-center text-[11.5px] text-gray-500">
            {error ? <span className="text-red-600">{error}</span> : enResumen ? 'Usa crédito de IA. Tarda unos segundos.' : ''}
          </p>
          {p && (
            <>
              <button type="button" onClick={saltar} className="rounded-lg px-3 py-2 text-[13px] font-medium text-gray-600 hover:bg-gray-100">
                Saltar
              </button>
              <button
                type="button"
                disabled={!respondida(p.clave)}
                onClick={() => setPaso(n => n + 1)}
                className="flex items-center gap-1 rounded-lg bg-gray-900 px-4 py-2 text-[13px] font-semibold text-white hover:bg-black disabled:opacity-30"
              >
                Siguiente <ArrowRight className="h-4 w-4" />
              </button>
            </>
          )}
          {enResumen && total > 0 && (
            <button
              type="button"
              disabled={ocupado || respondidas === 0}
              onClick={() => void enviar()}
              className="flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-[13px] font-semibold text-white hover:bg-violet-700 disabled:opacity-40"
            >
              <Sparkles className="h-4 w-4" /> {ocupado ? 'Redactando…' : 'Proponer'}
            </button>
          )}
          {total === 0 && (
            <button type="button" onClick={onCerrar} className="rounded-lg bg-gray-900 px-4 py-2 text-[13px] font-semibold text-white">
              Cerrar
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
