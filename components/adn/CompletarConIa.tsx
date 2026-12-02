import React from 'react';
import { FileText, Globe, MessageSquare, Quote, Sparkles } from 'lucide-react';
import { clientApi } from '../../services/api';
import EntrevistaAdn from './EntrevistaAdn';

/**
 * «Completar con IA» siempre a la vista (frame Uno1D del .pen, 2026-12-02): cuatro fuentes de las que la IA saca
 * propuestas para el ADN —el manual en PDF, el copy aprobado, el sitio web y la entrevista de a una—. Ninguna escribe el
 * ADN: todas dejan propuestas que alguien aprueba, corrige o descarta en cada sección (la IA sugiere, el equipo decide).
 *
 * El manual no se duplica: la tarjeta lleva al bloque de `ManualYHuella` (id `adn-manual-pdf`), que ya deja propuestas.
 */

type Estado = Awaited<ReturnType<typeof clientApi.asistenteAdn>>;
type Resultado = { secciones: string[]; audiencias: number };

interface Props {
  clientId: string;
  marca: string;
  /** Cambia cuando algo tocó el ADN (p. ej. se aprobó una propuesta): se vuelven a contar las preguntas. */
  recarga?: unknown;
  onPropuesto: (r: Resultado) => void | Promise<void>;
}

const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

const dominio = (url: string) => {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

const Tarjeta: React.FC<{
  icono: React.ReactNode;
  titulo: string;
  detalle: React.ReactNode;
  children: React.ReactNode;
}> = ({ icono, titulo, detalle, children }) => (
  <div className="flex min-h-[132px] flex-col rounded-xl border-[1.5px] border-gray-200 bg-white p-3.5">
    <div className="flex items-start gap-2">
      <span className="mt-0.5 text-violet-600">{icono}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold leading-snug text-gray-900">{titulo}</p>
        <p className="mt-0.5 truncate text-[11.5px] text-gray-500">{detalle}</p>
      </div>
    </div>
    <div className="mt-auto pt-3">{children}</div>
  </div>
);

const boton =
  'inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1 text-[11.5px] font-medium text-gray-800 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40';

export default function CompletarConIa({ clientId, marca, recarga, onPropuesto }: Props) {
  const [estado, setEstado] = React.useState<Estado | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [ocupado, setOcupado] = React.useState<'copy' | 'web' | null>(null);
  const [url, setUrl] = React.useState('');
  const [entrevista, setEntrevista] = React.useState(false);

  const cargar = React.useCallback(
    () =>
      clientApi
        .asistenteAdn(clientId)
        .then(e => {
          setEstado(e);
          setUrl(actual => actual || e.sitioWeb || '');
        })
        .catch((e: Error) => setError(e.message)),
    [clientId]
  );
  React.useEffect(() => {
    setEstado(null);
    setUrl('');
  }, [clientId]);
  React.useEffect(() => {
    void cargar();
  }, [cargar, recarga]);

  const usar = async (fuente: 'copy' | 'web', llamada: () => Promise<Resultado>) => {
    setOcupado(fuente);
    setError(null);
    try {
      const r = await llamada();
      await onPropuesto(r);
      void cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'La IA no pudo proponer nada');
    } finally {
      setOcupado(null);
    }
  };

  const irAlManual = () => {
    const el = document.getElementById('adn-manual-pdf');
    if (!el) return setError('El manual en PDF se sube en «De dónde sale», en la ficha de la marca.');
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('ring-2', 'ring-violet-500', 'ring-offset-2', 'rounded-xl');
    setTimeout(() => el.classList.remove('ring-2', 'ring-violet-500', 'ring-offset-2'), 2400);
  };

  const copy = estado?.copyAprobado;
  const pocos = copy ? copy.textos < copy.minimo : true;
  const preguntas = estado?.preguntas.length ?? 0;

  return (
    <section>
      <h4 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
        <Sparkles className="h-3 w-3 text-violet-600" /> Completar con IA
        <span className="font-normal normal-case tracking-normal text-gray-400">
          · propone desde cuatro fuentes; nada cuenta hasta que lo apruebes. Usa crédito de IA.
        </span>
      </h4>
      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
        <Tarjeta
          icono={<FileText className="h-4 w-4" />}
          titulo="Manual PDF"
          detalle={estado?.pdf ? `leído ${fecha(estado.pdf.leidoEn)}${estado.pdf.archivo ? ` · ${estado.pdf.archivo}` : ''}` : 'Sin manual todavía'}
        >
          <button type="button" onClick={irAlManual} className={boton}>
            {estado?.pdf ? 'Ver o cambiar el manual' : 'Subir el manual'}
          </button>
        </Tarjeta>

        <Tarjeta
          icono={<Quote className="h-4 w-4" />}
          titulo="Copy aprobado"
          detalle={
            !copy
              ? '…'
              : pocos
                ? `${copy.textos} ${copy.textos === 1 ? 'texto' : 'textos'} · hacen falta ${copy.minimo}`
                : `${copy.textos} textos · voz, reglas y tratamiento`
          }
        >
          <button
            type="button"
            disabled={pocos || ocupado !== null}
            title={pocos && copy ? `Hacen falta al menos ${copy.minimo} textos aprobados para leer cómo suena la marca.` : undefined}
            onClick={() => void usar('copy', () => clientApi.copyAprobadoAdn(clientId))}
            className={boton}
          >
            {ocupado === 'copy' ? 'Leyendo…' : 'Leer el copy'}
          </button>
        </Tarjeta>

        <Tarjeta
          icono={<Globe className="h-4 w-4" />}
          titulo="Sitio web"
          detalle={estado?.sitioWeb ? dominio(estado.sitioWeb) : 'Propuesta de valor, productos y voz'}
        >
          <form
            className="flex gap-1.5"
            onSubmit={e => {
              e.preventDefault();
              if (url.trim()) void usar('web', () => clientApi.webAdn(clientId, url.trim()));
            }}
          >
            <input
              value={url}
              onChange={e => setUrl(e.target.value)}
              placeholder="marca.com"
              aria-label="Dirección del sitio web"
              className="min-w-0 flex-1 rounded-lg border border-gray-200 px-2 py-1 text-[11.5px] focus:border-gray-400 focus:outline-none"
            />
            <button type="submit" disabled={!url.trim() || ocupado !== null} className={boton}>
              {ocupado === 'web' ? 'Leyendo…' : 'Leer'}
            </button>
          </form>
        </Tarjeta>

        <Tarjeta
          icono={<MessageSquare className="h-4 w-4" />}
          titulo="Entrevista"
          detalle={!estado ? '…' : preguntas ? `de a una · ${preguntas} ${preguntas === 1 ? 'pregunta' : 'preguntas'}` : 'Lo esencial ya está completo'}
        >
          <button type="button" disabled={!preguntas || ocupado !== null} onClick={() => setEntrevista(true)} className={boton}>
            Empezar
          </button>
        </Tarjeta>
      </div>
      {error && <p className="mt-2 text-[12px] text-red-600">{error}</p>}

      {entrevista && estado && (
        <EntrevistaAdn
          clientId={clientId}
          marca={marca}
          preguntas={estado.preguntas}
          onCerrar={() => setEntrevista(false)}
          onPropuesto={async r => {
            setEntrevista(false);
            await onPropuesto(r);
            void cargar();
          }}
        />
      )}
    </section>
  );
}
