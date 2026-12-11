import { crearClienteJacobs } from "../agents/src/jacobs.ts";
import type { GastoDiario } from "../mcp/src/servicio.ts";
import { cachedJacobs, memoryCache } from "./adapters/cachedJacobs";
import { catalogSource } from "./adapters/catalogSource";
import { circleZones } from "./adapters/circleZones";
import { estimateRoutes } from "./adapters/estimateRoutes";
import { mapboxRoutes, mapboxZones } from "./adapters/mapbox";
import { localPois } from "./adapters/localPois";
import { mapboxPois } from "./adapters/mapboxPois";
import { overpassPois } from "./adapters/overpassPois";
import { loadSafety, safetyIndex } from "./adapters/safetyIndex";
import { coloniasCdmx } from "./adapters/coloniasCdmx";
import { jacobsAgents } from "./adapters/jacobsAgents";
import { nominatimGeocoder } from "./adapters/nominatimGeocoder";
import { pincaliPrice } from "./adapters/pincaliPrice";
import { supabaseAuth } from "./adapters/supabaseAuth";
import { supabaseCache } from "./adapters/supabaseCache";
import { rentedListings } from "./adapters/rentedListings";
import { memoryArchive, supabaseArchive } from "./adapters/listingArchive";
import { gastoDiario } from "./mcp/servicio";
import { cardDetails, type CardDetails } from "./mission/detail";
import type { ListingArchive, ListingSource, PoiProvider, RentedListings, SafetyProvider, RouteProvider, Verifier, ZoneProvider } from "./ports";

type Env = Record<string, string | undefined>;

/**
 * Quién busca y verifica los anuncios. Con JACOBS_MCP_URL y JACOBS_MCP_TOKEN, los agentes
 * que llaman a Jacobs; sin ellos, el catálogo de muestra y las reglas locales.
 */
export function listingAgents(env: Env): {
  source: ListingSource;
  verifier?: Verifier;
  timeoutMs: number;
  detailsOnDemand?: boolean;
  details?: CardDetails;
  rented?: RentedListings;
  archive?: ListingArchive;
} {
  const catalog = catalogSource();
  const timeout = Number(env.MISSION_TIMEOUT_MS);
  if (!env.JACOBS_MCP_URL || !env.JACOBS_MCP_TOKEN) {
    return { source: catalog, timeoutMs: timeout > 0 ? timeout : 120_000, rented: rentedListings(memoryCache()) };
  }
  const client = crearClienteJacobs({ url: env.JACOBS_MCP_URL, token: env.JACOBS_MCP_TOKEN });
  // Una búsqueda de colonia y portal se paga una vez y se reutiliza mientras siga vigente (4 días por omisión).
  // Vacía o mal escrita no apaga el caché; solo un 0 explícito lo apaga.
  const rawDays = Number(env.LISTINGS_CACHE_DAYS);
  const days = env.LISTINGS_CACHE_DAYS?.trim() && Number.isFinite(rawDays) ? rawDays : 4;
  // Lo que dice cada anuncio casi no cambia: su lectura dura más (21 días por omisión).
  const readDays = Number(env.LISTINGS_READ_DAYS) > 0 ? Number(env.LISTINGS_READ_DAYS) : 21;
  const cached = days > 0;
  // Con la llave de servidor de Supabase, el caché sobrevive a los despliegues.
  const persisted =
    env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY ? supabaseCache({ url: env.SUPABASE_URL, key: env.SUPABASE_SERVICE_KEY }) : undefined;
  const store = persisted ?? memoryCache();
  // Cada anuncio encontrado queda como fila: sirve para saltar colonias sin nada en el presupuesto.
  const archive =
    env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY ? supabaseArchive({ url: env.SUPABASE_URL, key: env.SUPABASE_SERVICE_KEY }) : memoryArchive();
  // Encima del caché: también completa el precio de Pincali en búsquedas guardadas sin él.
  const jacobs = pincaliPrice(
    cached
      ? cachedJacobs(client, { cache: store, ttlMs: days * 86_400_000, readTtlMs: readDays * 86_400_000, log: (m) => console.warn(m) })
      : client,
  );
  const agents = jacobsAgents({
    jacobs,
    // Toda la CDMX, con las del catálogo primero; 10 por misión, mitad dorada y mitad azul.
    // Con AVOID_HIGH_CRIME=1 se saltan las colonias del 10 % más violento (menos búsquedas, pero
    // quedan fuera colonias céntricas con muchas rentas, como Roma o Juárez).
    colonias: coloniasCdmx(loadSafety(), catalog.colonias(), { skipHigh: env.AVOID_HIGH_CRIME === "1" }),
    maxColonias: 10,
    facebook: env.LISTINGS_FACEBOOK === "1",
    ...(env.GEOCODER === "none" ? {} : { geocoder: nominatimGeocoder() }),
  });
  // Leer portales en vivo tarda (Lamudi llega a 40 s por consulta) y una misión revisa hasta 60 anuncios.
  const source = cached
    ? { ...agents.source, label: `${agents.source.label}; caché de ${days} ${days === 1 ? "día" : "días"} ${persisted ? "en Supabase" : "en memoria"}, lecturas ${readDays} días` }
    : agents.source;
  // La página de cada anuncio (lo caro) se lee al abrir la carta, salvo DETAILS=mission.
  const detailsOnDemand = env.DETAILS !== "mission";
  return { ...agents, source, timeoutMs: timeout > 0 ? timeout : 480_000, detailsOnDemand, details: cardDetails(), rented: rentedListings(store), archive };
}

/** Conector MCP: solo con LEASEME_MCP_TOKENS (separados por coma). Tope diario en LEASEME_TOPE_DIARIO_USD, 25 por omisión. */
export function mcpConfig(env: Env): { tokens: string[]; gasto: GastoDiario } | undefined {
  const tokens = (env.LEASEME_MCP_TOKENS ?? "").split(",").map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) return undefined;
  const tope = Number(env.LEASEME_TOPE_DIARIO_USD);
  return { tokens, gasto: gastoDiario({ topeUsd: tope > 0 ? tope : 25 }) };
}

/** Sesión obligatoria para lanzar misiones: solo con SUPABASE_URL y SUPABASE_KEY (la llave pública). */
export function authConfig(env: Env): ((token: string) => Promise<boolean>) | undefined {
  if (!env.SUPABASE_URL || !env.SUPABASE_KEY) return undefined;
  return supabaseAuth({ url: env.SUPABASE_URL, key: env.SUPABASE_KEY });
}

/** Trayectos y zonas: con MAPBOX_TOKEN, Mapbox (con respaldo en la estimación); sin él, estimación y círculos. */
export function geoProviders(env: Env): { routes: RouteProvider; zones: ZoneProvider } {
  const estimate = estimateRoutes();
  if (!env.MAPBOX_TOKEN) return { routes: estimate, zones: circleZones() };
  return {
    routes: mapboxRoutes({ token: env.MAPBOX_TOKEN, fallback: estimate }),
    zones: mapboxZones({ token: env.MAPBOX_TOKEN }),
  };
}

const noPois: PoiProvider = { label: "sin servicio de lugares", near: async (points) => points.map(() => []) };

/**
 * Lugares cercanos: el archivo de Overture (sin costo por consulta) y, con MAPBOX_TOKEN, Mapbox
 * solo para transporte, que en el archivo viene incompleto. POIS=mapbox pide todo a Mapbox
 * (con OpenStreetMap de respaldo) y POIS=none los apaga.
 */
export function poiProvider(env: Env): PoiProvider {
  if (env.POIS === "none") return noPois;
  if (env.POIS === "mapbox" && env.MAPBOX_TOKEN) return mapboxPois({ token: env.MAPBOX_TOKEN, fallback: overpassPois() });
  const transit = env.MAPBOX_TOKEN ? mapboxPois({ token: env.MAPBOX_TOKEN, categories: ["transit"] }) : undefined;
  return localPois({ ...(transit ? { transit } : {}), log: (error) => console.warn(error) });
}

/** Seguridad por colonia con los datos incluidos en api/data. SAFETY=none la apaga. */
export function safetyProvider(env: Env): SafetyProvider | undefined {
  return env.SAFETY === "none" ? undefined : safetyIndex();
}

/** Topes diarios de misiones: MISSIONS_PER_USER_DAY (5) y MISSIONS_PER_DAY (50). Con 0 en ambas, sin topes. */
export function limitsConfig(env: Env): { perUser: number; perDay: number } | undefined {
  const read = (value: string | undefined, fallback: number) => {
    if (value === undefined || value.trim() === "") return fallback;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
  };
  const perUser = read(env.MISSIONS_PER_USER_DAY, 5);
  const perDay = read(env.MISSIONS_PER_DAY, 50);
  if (perUser === 0 && perDay === 0) return undefined;
  return { perUser: perUser || Infinity, perDay: perDay || Infinity };
}
