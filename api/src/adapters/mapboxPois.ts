import { haversineMeters, walkMinutes, type Poi, type PoiCategory } from "@leaseme/shared";
import type { LatLng, PoiProvider } from "../ports";

const BASE = "https://api.mapbox.com/search/searchbox/v1/category";
const RADIUS_M = 1200; // unos 15 min a pie
const PER_CATEGORY = 3;
const TIMEOUT_MS = 10_000;
// Mapbox permite 10 consultas por segundo con la cuenta normal: se espacian un poco más.
const DEFAULT_GAP_MS = 110;
const CACHE_MAX = 5000;

// Una categoría de Mapbox por cada una de las nuestras (cuentan igual en "vida cerca").
const CATEGORIES: [string, PoiCategory][] = [
  ["supermarket", "shop"],
  ["shopping_mall", "mall"],
  ["public_transportation_station", "transit"],
  ["park", "park"],
  ["pharmacy", "pharmacy"],
  ["hospital", "hospital"],
  ["school", "school"],
  ["fitness_center", "gym"],
  ["veterinarian", "pet"],
  ["restaurant", "food"],
];

interface Feature {
  geometry?: { coordinates?: [number, number] };
  properties?: { name?: string };
}

function bbox(p: LatLng): string {
  const dLat = RADIUS_M / 111_320;
  const dLng = dLat / Math.cos((p.lat * Math.PI) / 180);
  return [p.lng - dLng, p.lat - dLat, p.lng + dLng, p.lat + dLat].map((v) => v.toFixed(5)).join(",");
}

/**
 * Lugares cercanos con la búsqueda por categoría de Mapbox (se cobra por consulta).
 * Si ninguna consulta responde, usa el respaldo; si no hay, lanza un error.
 */
export function mapboxPois(opts: {
  token: string;
  fetch?: typeof fetch;
  fallback?: PoiProvider;
  gapMs?: number;
  /** Solo estas categorías (cada una es una consulta cobrada). Sin lista, las diez. */
  categories?: PoiCategory[];
}): PoiProvider {
  const wanted = opts.categories ? CATEGORIES.filter(([, c]) => opts.categories!.includes(c)) : CATEGORIES;
  const fetchFn = opts.fetch ?? fetch;
  const gapMs = opts.gapMs ?? DEFAULT_GAP_MS;
  const cache = new Map<string, Poi[]>();
  let nextSlot = 0;

  async function turn(): Promise<void> {
    if (gapMs <= 0) return;
    const now = Date.now();
    const wait = Math.max(0, nextSlot - now);
    nextSlot = Math.max(now, nextSlot) + gapMs;
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  }

  async function lookup(point: LatLng, mapboxId: string, category: PoiCategory): Promise<Poi[]> {
    const key = `${point.lat.toFixed(4)},${point.lng.toFixed(4)}|${mapboxId}`;
    const hit = cache.get(key);
    if (hit) return hit;
    await turn();
    const url = new URL(`${BASE}/${mapboxId}`);
    url.searchParams.set("access_token", opts.token);
    url.searchParams.set("language", "es");
    url.searchParams.set("country", "mx");
    url.searchParams.set("limit", "10");
    url.searchParams.set("proximity", `${point.lng},${point.lat}`);
    url.searchParams.set("bbox", bbox(point));
    const res = await fetchFn(url.toString(), { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`Mapbox respondió ${res.status} al buscar ${mapboxId}`);
    const { features = [] } = (await res.json()) as { features?: Feature[] };
    const pois = features
      .flatMap((f) => {
        const [lng, lat] = f.geometry?.coordinates ?? [];
        const name = f.properties?.name;
        if (lat === undefined || lng === undefined || !name) return [];
        const meters = haversineMeters(point, { lat, lng });
        return meters <= RADIUS_M ? [{ name, category, lat, lng, meters }] : [];
      })
      .sort((a, b) => a.meters - b.meters)
      .slice(0, PER_CATEGORY)
      .map(({ meters, ...place }) => ({ ...place, walkMin: walkMinutes(meters) }));
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
    cache.set(key, pois);
    return pois;
  }

  return {
    label: "Mapbox",
    async near(points) {
      if (points.length === 0) return [];
      let answered = 0;
      let lastError: unknown;
      const result = await Promise.all(
        points.map(async (point) => {
          const groups = await Promise.all(
            wanted.map(([id, category]) =>
              lookup(point, id, category).then(
                (pois) => {
                  answered += 1;
                  return pois;
                },
                (error) => {
                  lastError = error;
                  return [] as Poi[];
                },
              ),
            ),
          );
          return groups.flat().sort((a, b) => a.walkMin - b.walkMin);
        }),
      );
      if (answered > 0) return result;
      if (opts.fallback) return opts.fallback.near(points);
      throw lastError instanceof Error ? lastError : new Error("Mapbox no respondió la búsqueda de lugares");
    },
  };
}
