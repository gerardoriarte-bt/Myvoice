-- Un cambio después de aprobado devuelve el anuncio a «por aprobar» (2026-11-30). Aditiva.
-- La huella es lo aprobado (un hash por parte); NULL en las filas de antes: se toma la primera vez que se leen.
ALTER TABLE "Anuncio" ADD COLUMN "huella" JSONB;
ALTER TYPE "TipoEventoAnuncio" ADD VALUE 'CAMBIO';
