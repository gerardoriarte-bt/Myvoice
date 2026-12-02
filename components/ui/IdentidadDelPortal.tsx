import React from 'react';
import Isotipo from './Isotipo';

/**
 * La identidad de los portales del cliente (copy, sábana e implementación), igual en los tres (D1-A, «manda la
 * marca»; docs/plan-a2-whitelabel.md, 2026-12-02). Quien revisa es el cliente de ESA marca: la cabecera lleva su
 * logo —o sus iniciales, si no tiene— y su nombre; My Voice y quien envía quedan en un pie discreto. El isotipo del
 * producto no desaparece: baja al pie.
 */

/** «Terpel CRM» → «TC»; «Huggies» → «HU». */
const iniciales = (nombre: string) => {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean);
  return (palabras.length > 1 ? palabras[0][0] + palabras[1][0] : nombre.trim().slice(0, 2)).toUpperCase();
};

/** El logo de la marca en un cuadro que aguanta un isotipo y una firma ancha sin deformarlos. */
export function AvatarDeMarca({ marca, logo, size = 40 }: { marca?: string | null; logo?: string | null; size?: number }) {
  const lado = { width: size, height: size };
  if (logo) {
    return (
      <span style={lado} className="flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white ring-1 ring-[rgba(0,0,0,0.08)]">
        <img src={logo} alt={marca ?? 'Marca'} className="h-full w-full object-contain p-1" />
      </span>
    );
  }
  return (
    <span
      style={lado}
      aria-hidden={!marca}
      className="flex shrink-0 items-center justify-center rounded-lg bg-[#1D1D1F] text-[13px] font-bold tracking-wide text-white"
    >
      {marca ? iniciales(marca) : '·'}
    </span>
  );
}

/** Avatar, qué se revisa y, en grande, la marca con el título (la campaña o la sesión). */
export function IdentidadDelPortal({ marca, logo, que, titulo }: { marca?: string | null; logo?: string | null; que: string; titulo?: string | null }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <AvatarDeMarca marca={marca} logo={logo} />
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#86868B]">{que}</p>
        <h1 className="truncate text-[15px] text-[#1D1D1F]">
          {marca && <span className="font-bold">{marca}</span>}
          {marca && titulo && <span className="text-[#86868B]"> · </span>}
          {titulo && <span className="font-semibold">{titulo}</span>}
        </h1>
      </div>
    </div>
  );
}

/** «Enviado por {workspace} · Motor de copy My Voice», al final de la página. */
export function PieDelPortal({ enviadoPor, className = '' }: { enviadoPor?: string | null; className?: string }) {
  return (
    <p className={`flex items-center justify-center gap-1.5 text-[11.5px] text-[#86868B] ${className}`}>
      <Isotipo size={14} className="rounded-[3px]" />
      Enviado por {enviadoPor || 'LoBueno'} · Motor de copy My Voice
    </p>
  );
}
