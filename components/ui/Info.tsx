import React from 'react';

/**
 * Un «i» que muestra la explicación al pasar el mouse (docs/diseno-sistema.md: las explicaciones largas
 * van detrás de un «i»). `arriba` la abre hacia arriba: en tarjetas al borde de la pantalla, a la
 * derecha se cortaba.
 */
const Info: React.FC<{ texto: string; arriba?: boolean }> = ({ texto, arriba = false }) => (
  <span className="group relative inline-flex">
    <span className="flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-gray-300 bg-white text-[9.5px] font-bold text-gray-500">
      i
    </span>
    <span
      // Oculta con `hidden`, no con opacidad: invisible igual ocupaba lugar y estiraba la página hacia la derecha
      // (2026-12-02, ADN: la fila del «i» es `whitespace-nowrap` y la ayuda medía 740 px). Y `whitespace-normal`
      // para que nunca herede el nowrap de su fila.
      className={`pointer-events-none absolute z-20 hidden w-64 whitespace-normal rounded-lg bg-gray-900 px-2.5 py-2 text-[11px] font-normal normal-case leading-snug tracking-normal text-gray-50 shadow-lg group-hover:block ${
        arriba ? 'bottom-6 left-0' : 'left-6 top-1/2 -translate-y-1/2'
      }`}
    >
      {texto}
    </span>
  </span>
);

export default Info;
