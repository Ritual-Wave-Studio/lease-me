import type { ChipId, ChipState, Listing, MatchParts, Poi, PoiCategory } from "./types";

const WEIGHTS = { commute: 40, price: 25, nearby: 20, nice: 15 } as const;
/** Lo importante cerca de un hogar. Todas cuentan igual para "vida cerca". */
export const POI_CATEGORIES: PoiCategory[] = [
  "shop",
  "mall",
  "transit",
  "park",
  "pharmacy",
  "hospital",
  "school",
  "gym",
  "pet",
  "food",
];
const NEARBY_WALK_MIN = 10;
const BUDGET_FULL_SCORE_RATIO = 0.85;
const MEDIAN_BAND = 0.2;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export type ChipFacts = Record<ChipId, "yes" | "no" | "no_dice">;

/** 1 dentro del ideal, 0 en el máximo o más, lineal entre ambos. */
export function commuteScore(worstMinutes: number, idealMin: number, maxMin: number): number {
  return clamp01((maxMin - worstMinutes) / (maxMin - idealMin));
}

/** Renta más mantenimiento cuando el anuncio lo dice. */
export function comparablePrice(listing: Pick<Listing, "price" | "maintenance">): number {
  return listing.price + (listing.maintenance ?? 0);
}

/** Promedio de la mitad contra el presupuesto y la mitad contra la mediana (si hay). */
export function priceScore(price: number, budget: number, median: number | null): number {
  const floor = BUDGET_FULL_SCORE_RATIO * budget;
  const vsBudget = clamp01((budget - price) / (budget - floor));
  if (median === null || median <= 0) return vsBudget;
  const d = price / median - 1;
  const vsMedian = clamp01((MEDIAN_BAND - d) / (2 * MEDIAN_BAND));
  return (vsBudget + vsMedian) / 2;
}

/** Categorías con al menos un lugar a 10 min a pie, entre las 10 categorías. */
export function nearbyScore(pois: Poi[]): number {
  const near = new Set(pois.filter((p) => p.walkMin <= NEARBY_WALK_MIN).map((p) => p.category));
  return POI_CATEGORIES.filter((c) => near.has(c)).length / POI_CATEGORIES.length;
}

const chipsIn = (chips: Record<ChipId, ChipState>, state: ChipState) =>
  (Object.keys(chips) as ChipId[]).filter((id) => chips[id] === state);

/** "Me gustaría" que el anuncio cumple, entre los marcados. Sin marcados vale 1. */
export function niceScore(chips: Record<ChipId, ChipState>, facts: ChipFacts): number {
  const wanted = chipsIn(chips, "nice");
  if (wanted.length === 0) return 1;
  return wanted.filter((id) => facts[id] === "yes").length / wanted.length;
}

/** Indispensables: "no" saca la carta; "no dice" la deja pendiente de confirmar. */
export function mustCheck(
  chips: Record<ChipId, ChipState>,
  facts: ChipFacts,
): { excluded: boolean; pending: ChipId[] } {
  const musts = chipsIn(chips, "must");
  if (musts.some((id) => facts[id] === "no")) return { excluded: true, pending: [] };
  return { excluded: false, pending: musts.filter((id) => facts[id] === "no_dice") };
}

export function matchScore(parts: MatchParts): number {
  return Math.round(
    WEIGHTS.commute * clamp01(parts.commute) +
      WEIGHTS.price * clamp01(parts.price) +
      WEIGHTS.nearby * clamp01(parts.nearby) +
      WEIGHTS.nice * clamp01(parts.nice),
  );
}
