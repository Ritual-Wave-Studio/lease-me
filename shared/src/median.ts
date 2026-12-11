import { comparablePrice } from "./match";
import type { Listing } from "./types";

const MIN_LISTINGS = 5;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Mediana de renta más mantenimiento para comparar un anuncio.
 * `all` son todos los anuncios leídos en la misión, sin duplicados y antes de filtrar por presupuesto.
 * Usa la colonia si tiene 5 anuncios o más; si no, la alcaldía; si tampoco, no hay mediana.
 */
export function medianFor(
  listing: Pick<Listing, "colonia" | "alcaldia">,
  all: Listing[],
): { amount: number; scope: "colonia" | "alcaldia" } | null {
  const sameAlcaldia = all.filter((l) => l.alcaldia === listing.alcaldia);
  const sameColonia = sameAlcaldia.filter((l) => l.colonia === listing.colonia);
  if (sameColonia.length >= MIN_LISTINGS) {
    return { amount: median(sameColonia.map(comparablePrice)), scope: "colonia" };
  }
  if (sameAlcaldia.length >= MIN_LISTINGS) {
    return { amount: median(sameAlcaldia.map(comparablePrice)), scope: "alcaldia" };
  }
  return null;
}
