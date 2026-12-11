import { haversineMeters, walkMinutes, type Poi, type PoiCategory } from "@leaseme/shared";
import type { LatLng, PoiProvider } from "../ports";

const ENDPOINT = "https://overpass-api.de/api/interpreter";
const RADIUS_M = 1200; // unos 15 min a pie: también se muestra lo que queda un poco más lejos
const PER_CATEGORY = 3;
const TIMEOUT_MS = 25_000;

// Etiquetas de OpenStreetMap que cuentan para cada categoría.
const RULES: { key: string; values: string[]; category: PoiCategory }[] = [
  { key: "shop", values: ["supermarket", "convenience", "greengrocer"], category: "shop" },
  { key: "shop", values: ["mall", "department_store"], category: "mall" },
  { key: "amenity", values: ["marketplace"], category: "shop" },
  { key: "railway", values: ["station", "subway_entrance"], category: "transit" },
  { key: "public_transport", values: ["station"], category: "transit" },
  { key: "amenity", values: ["bus_station"], category: "transit" },
  { key: "leisure", values: ["park"], category: "park" },
  { key: "amenity", values: ["pharmacy"], category: "pharmacy" },
  { key: "amenity", values: ["hospital", "clinic", "doctors"], category: "hospital" },
  { key: "amenity", values: ["school", "kindergarten", "college", "university"], category: "school" },
  { key: "leisure", values: ["fitness_centre", "sports_centre"], category: "gym" },
  { key: "amenity", values: ["veterinary"], category: "pet" },
  { key: "shop", values: ["pet"], category: "pet" },
  { key: "leisure", values: ["dog_park"], category: "pet" },
  { key: "amenity", values: ["restaurant", "cafe"], category: "food" },
];

interface Element {
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

function query(points: LatLng[]): string {
  const pad = RADIUS_M / 111_320;
  const padLng = pad / Math.cos((points[0].lat * Math.PI) / 180);
  const s = Math.min(...points.map((p) => p.lat)) - pad;
  const n = Math.max(...points.map((p) => p.lat)) + pad;
  const w = Math.min(...points.map((p) => p.lng)) - padLng;
  const e = Math.max(...points.map((p) => p.lng)) + padLng;
  const bbox = [s, w, n, e].map((v) => v.toFixed(5)).join(",");
  const byKey = new Map<string, string[]>();
  for (const rule of RULES) byKey.set(rule.key, [...(byKey.get(rule.key) ?? []), ...rule.values]);
  const filters = [...byKey].map(([key, values]) => `nwr["${key}"~"^(${values.join("|")})$"]["name"](${bbox});`);
  return `[out:json][timeout:20];(${filters.join("")});out center tags;`;
}

function categoryOf(tags: Record<string, string>): PoiCategory | null {
  return RULES.find((rule) => rule.values.includes(tags[rule.key]))?.category ?? null;
}

/** Lugares de OpenStreetMap vía Overpass. No necesita llave. */
export function overpassPois(opts: { fetch?: typeof fetch; endpoint?: string } = {}): PoiProvider {
  const fetchFn = opts.fetch ?? fetch;
  return {
    label: "OpenStreetMap",
    async near(points) {
      if (points.length === 0) return [];
      const res = await fetchFn(opts.endpoint ?? ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "leaseme/0.1 (github.com/Ritual-Wave-Studio/lease-me)",
        },
        body: `data=${encodeURIComponent(query(points))}`,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`Overpass respondió ${res.status}`);
      const { elements = [], remark } = (await res.json()) as { elements?: Element[]; remark?: string };
      // Overpass contesta 200 aunque la consulta se haya cortado: lo dice en "remark".
      if (remark && /error/i.test(remark)) throw new Error(`Overpass: ${remark}`);

      const places = elements.flatMap((el) => {
        const lat = el.lat ?? el.center?.lat;
        const lng = el.lon ?? el.center?.lon;
        const name = el.tags?.name;
        const category = el.tags ? categoryOf(el.tags) : null;
        return lat === undefined || lng === undefined || !name || !category ? [] : [{ lat, lng, name, category }];
      });

      return points.map((point) => {
        const nearby = places
          .map((place) => ({ place, meters: haversineMeters(point, place) }))
          .filter(({ meters }) => meters <= RADIUS_M)
          .sort((a, b) => a.meters - b.meters);
        const taken = new Map<PoiCategory, number>();
        const pois: Poi[] = [];
        for (const { place, meters } of nearby) {
          const count = taken.get(place.category) ?? 0;
          if (count >= PER_CATEGORY) continue;
          taken.set(place.category, count + 1);
          pois.push({ ...place, walkMin: walkMinutes(meters) });
        }
        return pois;
      });
    },
  };
}
