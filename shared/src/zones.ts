import type { Card, Commute, Zone } from "./types";

/** Peor ancla: el trayecto de ida más largo. */
export function worstAnchor(commutes: Commute[]): { anchorId: string; minutes: number } | null {
  const outbound = commutes.filter((c) => c.direction === "to");
  if (outbound.length === 0) return null;
  const worst = outbound.reduce((a, b) => (b.minutes > a.minutes ? b : a));
  return { anchorId: worst.anchorId, minutes: worst.minutes };
}

/** Zona real de una carta según los minutos medidos a su peor ancla. */
export function zoneFor(worstMinutes: number, idealMin: number, maxMin: number): Zone | "out" {
  if (worstMinutes <= idealMin) return "gold";
  if (worstMinutes <= maxMin) return "blue";
  return "out";
}

/** Lo que una carta azul ahorra y cuesta contra la carta dorada de mayor match. */
export function blueComparison(
  blue: Card,
  cards: Card[],
): { savingsPerMonth: number; extraMinutes: number } | null {
  const golds = cards.filter((c) => c.zone === "gold");
  if (golds.length === 0) return null;
  const best = golds.reduce((a, b) => (b.match > a.match ? b : a));
  const blueWorst = worstAnchor(blue.commutes);
  const bestWorst = worstAnchor(best.commutes);
  if (!blueWorst || !bestWorst) return null;
  return {
    savingsPerMonth: best.listing.price - blue.listing.price,
    extraMinutes: blueWorst.minutes - bestWorst.minutes,
  };
}
