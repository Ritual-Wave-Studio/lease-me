// Contrato entre el front y la API de Lease.me. Ver docs/spec/leaseme-spec-v0.4.md, sección 10.

export type Mode = "car" | "transit" | "bike" | "walk";
export type ChipId =
  | "pet_small"
  | "pet_large"
  | "furnished"
  | "parking"
  | "terrace"
  | "elevator"
  | "no_aval";
export type ChipState = "off" | "nice" | "must";
export type TrafficLevel = "light" | "moderate" | "heavy" | "very_heavy";
export type Zone = "gold" | "blue";
export type PoiCategory =
  | "shop"
  | "mall"
  | "transit"
  | "park"
  | "pharmacy"
  | "hospital"
  | "school"
  | "gym"
  | "pet"
  | "food";
export type AgentId =
  | "orchestrator"
  | "explorer"
  | "reader"
  | "verifier"
  | "commutes"
  | "neighborhood"
  | "curator";

export interface Anchor {
  id: string;
  label: string;
  kind: string;
  lat: number;
  lng: number;
  /** Hora de llegada, "HH:MM". */
  arriveAt: string;
  mode: Mode;
}

export interface Criteria {
  maxPrice: number;
  beds: number;
  baths: number;
  minM2: number;
  idealMin: number;
  maxMin: number;
  chips: Record<ChipId, ChipState>;
  /** No buscar en colonias del 10 % con más delitos violentos. Apagado si no viene. */
  avoidHighCrime?: boolean;
  /** "Buscar otras": busca colonias nuevas aunque lo guardado alcance. */
  more?: boolean;
  /** Anuncios que el usuario ya vio: no se vuelven a ofrecer. */
  excludeListingIds?: string[];
}

export interface Listing {
  id: string;
  source: string;
  sourceId: string;
  url: string;
  title: string;
  price: number;
  m2: number;
  beds: number;
  baths: number;
  parking?: number;
  lat: number;
  lng: number;
  colonia: string;
  alcaldia: string;
  photos: string[];
  description: string;
  phone?: string;
  deposit?: number;
  maintenance?: number;
  publishedAt?: string;
  publisher?: "particular" | "inmobiliaria";
}

export interface Evidence {
  field: string;
  value: string | "no_dice";
  quote?: string;
  apiSource?: string;
}

export interface Check {
  status: "ok" | "suspicious" | "duplicate";
  reasons: string[];
}

export interface Commute {
  anchorId: string;
  mode: Mode;
  direction: "to" | "from";
  departAt: string;
  minutes: number;
  /** Solo en auto. */
  freeFlowMinutes?: number;
  /** Solo en auto. */
  trafficLevel?: TrafficLevel;
}

export interface Poi {
  category: PoiCategory;
  name: string;
  lat: number;
  lng: number;
  walkMin: number;
}

export interface MatchParts {
  commute: number;
  price: number;
  nearby: number;
  nice: number;
}

export type SafetyLevel = "baja" | "media" | "alta";

/** Delitos denunciados en la colonia del depa, comparados con el resto de la ciudad. */
export interface Safety {
  level: SafetyLevel;
  colonia: string;
  alcaldia: string;
  /** Carpetas de investigación del periodo, solo los delitos que cuentan. */
  crimes: number;
  ratePer10k: number;
  period: string;
  crimeTypes: string;
  source: string;
}

export interface Card {
  id: string;
  listing: Listing;
  evidence: Evidence[];
  check: Check;
  commutes: Commute[];
  pois: Poi[];
  zone: Zone;
  zoneShifted: boolean;
  match: number;
  matchParts: MatchParts;
  pending: ChipId[];
  median: { amount: number; scope: "colonia" | "alcaldia" } | null;
  entryCost: { amount: number; estimated: boolean };
  why: string;
  message: string;
  /** Traducción de cortesía; el mensaje siempre se envía en español. */
  messageEn?: string;
  questions: string[];
  /** Seguridad de la colonia; nulo si no hay datos de esa zona. */
  safety?: Safety | null;
  /** Apareció al volver a buscar una colonia que ya estaba guardada. */
  isNew?: boolean;
}

export interface Zones {
  gold: GeoJSON.MultiPolygon | null;
  blue: GeoJSON.MultiPolygon | null;
  /** Anclas cuya zona es un círculo aproximado (transporte público). */
  approximateAnchorIds: string[];
}

export interface Discarded {
  listingId: string;
  title: string;
  status: "suspicious" | "duplicate" | "out_of_zone" | "must_not_met";
  reason: string;
}

export interface MissionResult {
  missionId: string;
  status: "running" | "done" | "error";
  cards: Card[];
  discarded: Discarded[];
}

interface EventBase {
  missionId: string;
  seq: number;
  /** Milisegundos desde el inicio de la misión. */
  at: number;
  agent: AgentId;
}

export type MissionEvent =
  | (EventBase & { type: "mission_started"; payload: { colonias: string[]; zoneColonias?: number } })
  | (EventBase & {
      type: "agent_status";
      payload: { status: "working" | "done"; count: number; note?: string };
    })
  | (EventBase & {
      type: "listing_found";
      payload: { listingId: string; source: string; title: string };
    })
  | (EventBase & { type: "listing_discarded"; payload: Discarded })
  | (EventBase & { type: "card_ready"; payload: { card: Card } })
  | (EventBase & { type: "mission_done"; payload: { cards: number; discarded: number; colonias?: number } })
  | (EventBase & { type: "mission_error"; payload: { message: string } });
