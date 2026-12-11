// Lugares cercanos sin costo por consulta: un archivo con los lugares de la CDMX (Overture Maps)
// y una rejilla para encontrar los más cercanos. El transporte puede venir de otro proveedor,
// porque en el archivo hay pocas estaciones.
import { readFileSync } from "node:fs";
import { haversineMeters, walkMinutes, type Poi, type PoiCategory } from "@leaseme/shared";
import type { LatLng, PoiProvider } from "../ports";

export interface PlacesData {
  fuente: string;
  categorias: string[];
  /** [lat, lng, índice de categoría, nombre] */
  lugares: [number, number, number, string][];
}

const FILE = new URL("../../data/lugares-cdmx.json", import.meta.url);

export function loadPlaces(): PlacesData {
  return JSON.parse(readFileSync(FILE, "utf8")) as PlacesData;
}

const RADIUS_M = 1200; // unos 15 min a pie, como con Mapbox
const PER_CATEGORY = 3;
const CELL = 0.01; // grados, poco más de 1 km

const cellKey = (lat: number, lng: number) => `${Math.floor(lat / CELL)}|${Math.floor(lng / CELL)}`;

export function localPois(opts: { data?: PlacesData; transit?: PoiProvider; log?: (error: unknown) => void } = {}): PoiProvider {
  const data = opts.data ?? loadPlaces();
  const grid = new Map<string, PlacesData["lugares"]>();
  for (const place of data.lugares) {
    const key = cellKey(place[0], place[1]);
    const bucket = grid.get(key);
    if (bucket) bucket.push(place);
    else grid.set(key, [place]);
  }

  function around(point: LatLng, skip?: PoiCategory): Poi[] {
    const cy = Math.floor(point.lat / CELL);
    const cx = Math.floor(point.lng / CELL);
    const byCategory = new Map<PoiCategory, { poi: Poi; meters: number }[]>();
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const [lat, lng, index, name] of grid.get(`${cy + dy}|${cx + dx}`) ?? []) {
          const category = data.categorias[index] as PoiCategory;
          if (category === skip) continue;
          const meters = haversineMeters(point, { lat, lng });
          if (meters > RADIUS_M) continue;
          const list = byCategory.get(category) ?? [];
          list.push({ poi: { category, name, lat, lng, walkMin: walkMinutes(meters) }, meters });
          byCategory.set(category, list);
        }
      }
    }
    return [...byCategory.values()].flatMap((list) =>
      list.sort((a, b) => a.meters - b.meters).slice(0, PER_CATEGORY).map(({ poi }) => poi),
    );
  }

  const source = data.fuente.split(",")[0];
  return {
    label: opts.transit ? `${source} (transporte: ${opts.transit.label})` : source,
    async near(points) {
      if (!opts.transit) return points.map((p) => around(p));
      let transit: Poi[][] | null = null;
      try {
        transit = await opts.transit.near(points);
      } catch (error) {
        opts.log?.(error);
      }
      if (!transit || transit.length !== points.length) return points.map((p) => around(p));
      return points.map((p, i) => [
        ...around(p, "transit"),
        ...transit![i].filter((poi) => poi.category === "transit"),
      ]);
    },
  };
}
