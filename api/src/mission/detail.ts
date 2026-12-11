// Detalle bajo demanda: la misión arma las cartas con lo que trae el listado, y la página de
// cada anuncio (lo caro) se lee solo cuando alguien abre esa carta.
import type { Card } from "@leaseme/shared";
import type { ListingSource } from "../ports";
import { buildCard, type CardInput } from "./card";

interface Entry {
  input: CardInput;
  card: Card;
  read: boolean;
}

export interface CardDetails {
  remember(missionId: string, input: CardInput, card: Card): void;
  get(missionId: string, cardId: string): Entry | undefined;
  set(missionId: string, cardId: string, entry: Entry): void;
}

/** En memoria, con tope: las misiones más viejas se olvidan primero. */
export function cardDetails(maxMissions = 200): CardDetails {
  const missions = new Map<string, Map<string, Entry>>();
  const bucket = (missionId: string) => {
    let cards = missions.get(missionId);
    if (!cards) {
      cards = new Map();
      missions.set(missionId, cards);
      if (missions.size > maxMissions) missions.delete(missions.keys().next().value!);
    }
    return cards;
  };
  return {
    remember: (missionId, input, card) => bucket(missionId).set(card.id, { input, card, read: false }),
    get: (missionId, cardId) => missions.get(missionId)?.get(cardId),
    // Si la misión ya se olvidó mientras se leía el anuncio, no se revive (echaría a otra).
    set: (missionId, cardId, entry) => void missions.get(missionId)?.set(cardId, entry),
  };
}

/**
 * Lee la página del anuncio de una carta y la vuelve a armar con lo nuevo. Los trayectos,
 * lugares y seguridad se quedan como estaban. Nulo si la misión o la carta no existen.
 */
// Lecturas en curso: dos clics seguidos en la misma carta esperan la misma lectura (se paga una vez).
const inFlight = new Map<string, Promise<Card | null>>();

export function readCardDetail(
  deps: { source: ListingSource; details?: CardDetails; log?: (error: unknown) => void },
  missionId: string,
  cardId: string,
): Promise<Card | null> {
  const key = `${missionId}\n${cardId}`;
  const pending = inFlight.get(key);
  if (pending) return pending;
  const run = readOnce(deps, missionId, cardId).finally(() => inFlight.delete(key));
  inFlight.set(key, run);
  return run;
}

async function readOnce(
  deps: { source: ListingSource; details?: CardDetails; log?: (error: unknown) => void },
  missionId: string,
  cardId: string,
): Promise<Card | null> {
  const entry = deps.details?.get(missionId, cardId);
  if (!entry) return null;
  if (entry.read || !deps.source.enrich) return entry.card;
  let fresh;
  try {
    [fresh] = await deps.source.enrich([entry.input.source]);
  } catch (error) {
    deps.log?.(error);
    return entry.card;
  }
  if (!fresh) return entry.card;
  const old = entry.input.source.listing;
  // El punto se queda donde se midieron los trayectos.
  const source = { ...fresh, listing: { ...fresh.listing, lat: old.lat, lng: old.lng } };
  const input = { ...entry.input, source };
  const card: Card = { ...buildCard(input), safety: entry.card.safety, ...(entry.card.isNew ? { isNew: true } : {}) };
  deps.details!.set(missionId, cardId, { input, card, read: true });
  return card;
}
