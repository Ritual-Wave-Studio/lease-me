import { haversineMeters, type Card } from "@leaseme/shared";

const meters = (a: Card, b: Card) =>
  haversineMeters({ lat: a.listing.lat, lng: a.listing.lng }, { lat: b.listing.lat, lng: b.listing.lng });

/** Orden de visita: la de mayor match primero y luego siempre la más cercana. */
export function visitRoute(cards: Card[]): Card[] {
  const pending = [...cards].sort((a, b) => b.match - a.match);
  const route: Card[] = [];
  let current = pending.shift();
  while (current) {
    route.push(current);
    const from = current;
    pending.sort((a, b) => meters(from, a) - meters(from, b));
    current = pending.shift();
  }
  return route;
}

/** El siguiente sábado a las 10:00, hora local. En sábado, el de la otra semana. */
export function nextSaturdayAt10(now: Date): Date {
  const days = (6 - now.getDay() + 7) % 7 || 7;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 10, 0, 0, 0);
}
