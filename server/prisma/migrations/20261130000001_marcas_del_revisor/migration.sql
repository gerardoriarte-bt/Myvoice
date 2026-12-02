-- MV2 (2026-11-30): las marcas del revisor al guardar, para que aprobar por grupos no apruebe lo marcado. Aditiva.
ALTER TABLE "SavedVariation" ADD COLUMN     "marcasDelRevisor" TEXT[] DEFAULT ARRAY[]::TEXT[];
