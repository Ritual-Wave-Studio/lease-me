import { comparablePrice } from "./match";
import { trafficCost } from "./traffic";
import type { Card } from "./types";
import { worstAnchor } from "./zones";

export type CriterionId = "price" | "commute" | "traffic" | "nearby" | "m2" | "pending" | "no_aval" | "entry";
export type AvalFact = "yes" | "no" | "no_dice";
type Side = "a" | "b" | "tie";

export interface DuelRow {
  id: CriterionId;
  a: number | null;
  b: number | null;
  winner: Side;
  weight: 1 | 2;
}

export interface DuelResult {
  rows: DuelRow[];
  score: [number, number];
  winner: Side;
}

const NEAR_MINUTES = 10;

/** ¿El anuncio dice que no pide aval? Sin evidencia clara es "no dice". */
export function avalFact(card: Card): AvalFact {
  const value = card.evidence.find((e) => e.field === "no_aval")?.value;
  return value === "yes" || value === "no" ? value : "no_dice";
}

/** Minutos que el tráfico le suma al peor trayecto de ida en auto, o null si falta el dato. */
function trafficMinutes(card: Card): number | null {
  const costs = card.commutes
    .filter((c) => c.direction === "to" && c.mode === "car")
    .map((c) => trafficCost(c.minutes, c.freeFlowMinutes))
    .filter((c): c is number => c !== null);
  return costs.length > 0 ? Math.max(...costs) : null;
}

const nearbyCount = (card: Card) =>
  new Set(card.pois.filter((p) => p.walkMin <= NEAR_MINUTES).map((p) => p.category)).size;

const lower = (a: number | null, b: number | null): Side =>
  a === null || b === null || a === b ? "tie" : a < b ? "a" : "b";
const higher = (a: number | null, b: number | null): Side =>
  a === null || b === null || a === b ? "tie" : a > b ? "a" : "b";
const avalValue = (fact: AvalFact) => (fact === "no_dice" ? null : fact === "yes" ? 1 : 0);

/** Compara dos cartas criterio por criterio. Cada criterio vale 1 punto, o 2 si la persona lo marcó. */
export function duel(
  a: Card,
  b: Card,
  weights: Partial<Record<CriterionId, 1 | 2>>,
  avalFacts: { a: AvalFact; b: AvalFact },
): DuelResult {
  const rows: DuelRow[] = [];
  const add = (id: CriterionId, va: number | null, vb: number | null, winner: Side) =>
    rows.push({ id, a: va, b: vb, winner, weight: weights[id] ?? 1 });

  const priceA = comparablePrice(a.listing);
  const priceB = comparablePrice(b.listing);
  add("price", priceA, priceB, lower(priceA, priceB));

  const commuteA = worstAnchor(a.commutes)?.minutes ?? null;
  const commuteB = worstAnchor(b.commutes)?.minutes ?? null;
  add("commute", commuteA, commuteB, lower(commuteA, commuteB));

  const trafficA = trafficMinutes(a);
  const trafficB = trafficMinutes(b);
  if (trafficA !== null && trafficB !== null) add("traffic", trafficA, trafficB, lower(trafficA, trafficB));

  add("nearby", nearbyCount(a), nearbyCount(b), higher(nearbyCount(a), nearbyCount(b)));
  add("m2", a.listing.m2, b.listing.m2, higher(a.listing.m2, b.listing.m2));
  add("pending", a.pending.length, b.pending.length, lower(a.pending.length, b.pending.length));

  const avalA = avalValue(avalFacts.a);
  const avalB = avalValue(avalFacts.b);
  add("no_aval", avalA, avalB, higher(avalA, avalB));

  add("entry", a.entryCost.amount, b.entryCost.amount, lower(a.entryCost.amount, b.entryCost.amount));

  const score: [number, number] = [0, 0];
  for (const row of rows) {
    if (row.winner === "a") score[0] += row.weight;
    else if (row.winner === "b") score[1] += row.weight;
    else {
      score[0] += row.weight / 2;
      score[1] += row.weight / 2;
    }
  }
  const byScore = higher(score[0], score[1]);
  return { rows, score, winner: byScore !== "tie" ? byScore : higher(a.match, b.match) };
}
