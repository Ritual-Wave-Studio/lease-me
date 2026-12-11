// Convierte una carta de la misión (shared/Card) en la entrada de add_candidate del panel.

const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function cardToCandidate(card) {
  const to = card.commutes.filter((c) => c.direction === "to");
  const car = card.commutes.filter((c) => c.mode === "car" && typeof c.freeFlowMinutes === "number");
  return {
    title: cut(card.listing.title, 120),
    price: card.listing.price,
    m2: card.listing.m2,
    colonia: cut(card.listing.colonia, 80),
    url: card.listing.url, // nunca se recorta: un enlace cortado no sirve
    match: Math.round(card.match),
    why: cut(card.why, 300),
    commuteMin: Math.max(0, ...to.map((c) => c.minutes)),
    zone: card.zone,
    trafficCostMin: Math.max(0, ...car.map((c) => c.minutes - c.freeFlowMinutes)),
  };
}
