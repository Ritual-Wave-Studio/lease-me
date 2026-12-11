// Puertos de la API: cada dependencia externa entra por una de estas interfaces,
// así se cambia un adaptador (catálogo de muestra, agente investigador, Google Routes...)
// sin tocar la misión ni los endpoints.
import type {
  Anchor,
  ChipFacts,
  ChipId,
  Criteria,
  Listing,
  MissionEvent,
  MissionResult,
  Mode,
  Safety,
  Poi,
  Zones,
} from "@leaseme/shared";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Colonia extends LatLng {
  name: string;
  alcaldia: string;
  /** Entre dos colonias de la misma zona se busca primero la de más prioridad. */
  priority?: number;
  /** Entre el 10 % de colonias con más delitos violentos contra personas. */
  highCrime?: boolean;
}

/** Un anuncio leído: lo que dice, lo que cumple y la cita de cada dato. */
export interface SourceListing {
  listing: Listing;
  facts: Partial<ChipFacts>;
  quotes: Partial<Record<ChipId, string>>;
}

export interface ListingSource {
  /** Nombre que se declara en la misión, para saber de dónde salieron los anuncios. */
  readonly label: string;
  /** Colonias donde este buscador sabe buscar. */
  colonias(): Colonia[];
  /** Tope de colonias por misión, cuando cada búsqueda cuesta tiempo o dinero. */
  readonly maxColonias?: number;
  /** Cuáles de estas colonias ya tienen su búsqueda guardada y vigente (repetirla no cuesta). */
  cachedAmong?(colonias: Colonia[], criteria: Criteria): Promise<boolean[]>;
  /** Los anuncios de renta de una colonia. La ficha sirve para acotar la búsqueda; el filtro final lo hace la misión. */
  /** Edad en ms de lo guardado de cada colonia; nulo si no está guardada. */
  cachedAges?(colonias: Colonia[], criteria: Criteria): Promise<(number | null)[]>;
  /** Con refresh, vuelve a pagar la búsqueda aunque esté guardada, para ver anuncios nuevos. */
  search(colonia: Colonia, criteria: Criteria, opts?: { refresh?: boolean }): Promise<SourceListing[]>;
  /** Lector: completa el detalle de los candidatos. Devuelve la misma lista, en el mismo orden. */
  enrich?(items: SourceListing[]): Promise<SourceListing[]>;
}

export interface Geocoder {
  readonly label: string;
  /** Punto de una dirección dentro de una colonia, o nulo si no se encuentra. */
  locate(query: { street: string; colonia: Colonia }): Promise<LatLng | null>;
}

export interface Issue {
  status: "suspicious" | "duplicate";
  reason: string;
}

export interface Verifier {
  readonly label: string;
  /** Revisa todo lo leído: qué queda como único y qué sale, con su razón. */
  verify(read: SourceListing[]): Promise<{ unique: SourceListing[]; issues: Map<string, Issue> }>;
}

export interface RouteEstimate {
  minutes: number;
  /** Solo en auto. */
  freeFlowMinutes?: number;
}

export interface RouteQuery {
  from: LatLng;
  to: LatLng;
  mode: Mode;
  /** "HH:MM". Exactamente una de las dos. */
  arriveAt?: string;
  departAt?: string;
}

export interface RouteProvider {
  readonly label: string;
  route(query: RouteQuery): Promise<RouteEstimate>;
}

export interface SafetyProvider {
  readonly label: string;
  /** Seguridad de la colonia que contiene el punto, o nulo si no se sabe. */
  at(point: LatLng): Safety | null;
}

/** Anuncios marcados como "ya se rentó". */
/**
 * Archivo de anuncios: cada anuncio que se encuentra queda como fila (colonia, precio, m², etc.).
 * Sirve para saber qué colonias no tienen nada en el presupuesto y como base para consultas.
 */
export interface ListingArchive {
  record(items: SourceListing[], colonia: Colonia): Promise<void>;
  /** Por colonia, el precio más barato visto (renta más mantenimiento) y cuántos anuncios en los últimos días. */
  priceFloor(colonias: Colonia[]): Promise<({ min: number; count: number } | null)[]>;
}

export interface RentedListings {
  mark(listingId: string): Promise<void>;
  /** Cuáles de estos ya se rentaron. */
  among(listingIds: string[]): Promise<Set<string>>;
}

export interface PoiProvider {
  readonly label: string;
  /** Lugares alrededor de cada punto, en el mismo orden. */
  near(points: LatLng[]): Promise<Poi[][]>;
}

export interface ZoneProvider {
  zones(anchors: Anchor[], idealMin: number, maxMin: number): Promise<Zones>;
}

export interface MissionRecord {
  missionId: string;
  anchors: Anchor[];
  criteria: Criteria;
}

export interface MissionStore {
  create(record: MissionRecord): void;
  has(missionId: string): boolean;
  /** Las anclas y la ficha con que se lanzó, o nulo si no existe. */
  record(missionId: string): MissionRecord | null;
  append(event: MissionEvent): void;
  events(missionId: string): MissionEvent[];
  result(missionId: string): MissionResult | null;
  /** Avisa de cada evento nuevo. Devuelve la función para dejar de escuchar. */
  subscribe(missionId: string, listener: (event: MissionEvent) => void): () => void;
  running(): number;
}
