import React from 'react';
import { IdentidadDelPortal, PieDelPortal } from '../../components/ui/IdentidadDelPortal';
import { reviewApi } from '../../services/api';
import type { ReviewSession } from '../../types';
import SabanaPorEtapa from './SabanaPorEtapa';

/**
 * El cliente aprueba la sábana por enlace, sin cuenta (F3b; P5 de las campañas «con cliente», decisión 24).
 * Ve la campaña, las fechas y las líneas por etapa; aprueba o devuelve con un comentario. Mismo marco que la
 * revisión de piezas del portal. El cuerpo (`SabanaPorEtapa`) es el mismo que ve el responsable en P5.
 */

interface Props {
  token: string;
  sesion: ReviewSession;
  onEnviada: () => void;
  onError: () => void;
}

export default function RevisionDeSabana({ token, sesion, onEnviada, onError }: Props) {
  const s = sesion.sabana!;
  const [quien, setQuien] = React.useState('');
  const [comentario, setComentario] = React.useState('');
  const [falta, setFalta] = React.useState<string | null>(null);
  const [enviando, setEnviando] = React.useState(false);

  const responder = async (decision: 'APPROVED' | 'REJECTED') => {
    if (!quien.trim()) return setFalta('Escribe tu nombre para firmar la respuesta.');
    if (decision === 'REJECTED' && !comentario.trim()) return setFalta('Para devolverla, escribe qué hay que cambiar.');
    setFalta(null);
    setEnviando(true);
    try {
      const r = await reviewApi.submit(token, {
        reviewerName: quien.trim(),
        feedbacks: [{ planningId: s.id, decision, feedbackCopy: comentario.trim() || undefined }],
      });
      if (r?.error) throw new Error(r.error);
      onEnviada();
    } catch {
      onError();
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F7]">
      <header className="border-b border-[rgba(0,0,0,0.06)] bg-white">
        <div className="mx-auto flex max-w-[1080px] items-center px-6 py-4">
          <IdentidadDelPortal marca={s.marca} logo={sesion.marcaLogo} que="Aprobación de la sábana" titulo={s.campana} />
        </div>
      </header>

      <main className="mx-auto max-w-[1080px] space-y-5 px-6 py-7">
        <p className="text-[13px] text-[#6E6E73]">
          Estos son los medios, formatos y piezas que proponemos para la campaña. Revísalos y apruébalos, o devuélvelos con lo que
          haya que cambiar.
        </p>

        <SabanaPorEtapa desde={s.desde} hasta={s.hasta} etapas={s.etapas} lineas={s.lineas} />

        <section className="space-y-3 rounded-[12px] border border-[rgba(0,0,0,0.08)] bg-white p-4">
          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#86868B]">Tu nombre</span>
            <input value={quien} onChange={e => setQuien(e.target.value)} className="mt-1 block w-full max-w-[360px] rounded-md border border-[rgba(0,0,0,0.12)] px-3 py-2 text-[13px]" />
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#86868B]">Comentario (obligatorio si la devuelves)</span>
            <textarea
              value={comentario}
              onChange={e => setComentario(e.target.value)}
              placeholder="Ej.: sumar TikTok también en Consideración"
              className="mt-1 h-20 w-full rounded-md border border-[rgba(0,0,0,0.12)] px-3 py-2 text-[13px]"
            />
          </label>
          {falta && <p className="text-[12.5px] text-red-600">{falta}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={enviando}
              onClick={() => void responder('REJECTED')}
              className="rounded-lg border border-[rgba(0,0,0,0.12)] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7] disabled:opacity-40"
            >
              Devolver con comentario
            </button>
            <button
              type="button"
              disabled={enviando}
              onClick={() => void responder('APPROVED')}
              className="rounded-lg bg-[#1D1D1F] px-3.5 py-2 text-[13px] font-semibold text-white disabled:opacity-40"
            >
              Aprobar la sábana
            </button>
          </div>
        </section>
        <PieDelPortal enviadoPor={sesion.enviadoPor} />
      </main>
    </div>
  );
}
