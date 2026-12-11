// Trayectos y zonas con Mapbox: Directions (driving-traffic contra driving) e Isochrone.
// Sin token o si Mapbox falla, cada consulta cae a la estimación o al círculo de siempre.
import type { Anchor, Mode } from "@leaseme/shared";
import { toMinutes } from "../geo";
import type { RouteProvider, RouteQuery, ZoneProvider } from "../ports";
import { anchorDisk, combineZones, type MultiPolygon } from "./circleZones";

const BASE = "https://api.mapbox.com";
const TZ = "America/Mexico_City";
const TUESDAY = 2;

/** Fecha (AAAA-MM-DD) del siguiente día de la semana en CDMX: un día hábil típico para medir tráfico. */
export function nextWeekday(nowMs: number, weekday: number): string {
  for (let i = 1; i <= 7; i++) {
    const d = new Date(nowMs + i * 86_400_000);
    const name = d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "short" });
    if (["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(name) === weekday) {
      return d.toLocaleDateString("en-CA", { timeZone: TZ });
    }
  }
  throw new Error("sin día");
}

const hhmm = (minutes: number) => {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

const PROFILE: Partial<Record<Mode, string>> = { car: "driving-traffic", walk: "walking", bike: "cycling" };

interface Opts {
  token: string;
  fetch?: typeof fetch;
  now?: () => number;
}

export function mapboxRoutes(opts: Opts & { fallback: RouteProvider }): RouteProvider {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const cache = new Map<string, Promise<number>>();

  /** Minutos de una ruta, o error si Mapbox no la da. */
  const minutes = (profile: string, q: RouteQuery, departAt?: string): Promise<number> => {
    const path = `${q.from.lng},${q.from.lat};${q.to.lng},${q.to.lat}`;
    const url = new URL(`${BASE}/directions/v5/mapbox/${profile}/${path}`);
    url.searchParams.set("overview", "false");
    const when = departAt ? `${nextWeekday(now(), TUESDAY)}T${departAt}` : "";
    if (when) url.searchParams.set("depart_at", when);
    url.searchParams.set("access_token", opts.token);
    const key = `${profile}|${path}|${when}`; // con fecha: la semana siguiente se vuelve a medir
    let hit = cache.get(key);
    if (!hit) {
      hit = (async () => {
        const res = await doFetch(url, { signal: AbortSignal.timeout(8_000) });
        if (!res.ok) throw new Error(`Mapbox ${res.status}`);
        const body = (await res.json()) as { code?: string; routes?: { duration: number }[] };
        const seconds = body.routes?.[0]?.duration;
        if (body.code !== "Ok" || typeof seconds !== "number") throw new Error(`Mapbox ${body.code}`);
        return seconds / 60;
      })();
      hit.catch(() => cache.delete(key)); // un fallo no se recuerda
      cache.set(key, hit);
      if (cache.size > 5000) cache.delete(cache.keys().next().value!);
    }
    return hit;
  };

  return {
    label: "Mapbox (tráfico de un martes típico)",
    async route(q) {
      const profile = PROFILE[q.mode];
      if (!profile) return opts.fallback.route(q); // Mapbox no hace transporte público
      try {
        if (q.mode !== "car") return { minutes: Math.max(1, Math.round(await minutes(profile, q))) };
        let depart = q.departAt;
        let traffic: number;
        if (depart) traffic = await minutes(profile, q, depart);
        else {
          // driving-traffic no acepta hora de llegada: se calcula la salida hacia atrás.
          const arrive = toMinutes(q.arriveAt ?? "09:00");
          traffic = await minutes(profile, q, hhmm(arrive - 30));
          depart = hhmm(arrive - traffic);
          if (Math.abs(traffic - 30) > 5) traffic = await minutes(profile, q, depart);
        }
        // Si falla solo el tiempo sin tráfico, se estima, sin pasar del medido con tráfico.
        const free = await minutes("driving", q).catch(async () => {
          const est = await opts.fallback.route(q);
          return est.freeFlowMinutes ?? est.minutes;
        });
        const freeFlowMinutes = Math.max(1, Math.round(Math.min(free, traffic)));
        return { minutes: Math.max(freeFlowMinutes, Math.round(traffic)), freeFlowMinutes };
      } catch {
        return opts.fallback.route(q);
      }
    },
  };
}

interface Feature {
  properties: { contour: number };
  geometry: { type: string; coordinates: number[][][] };
}

const ISOCHRONE_MAX_MIN = 60;

export function mapboxZones(opts: Opts): ZoneProvider {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;

  /** Isócronas de un ancla para cada contorno pedido (todos ≤ 60 min), o nulo si no hay. */
  async function isochrones(a: Anchor, contours: number[]): Promise<MultiPolygon[] | null> {
    const profile = PROFILE[a.mode];
    if (!profile) return null;
    const url = new URL(`${BASE}/isochrone/v1/mapbox/${profile}/${a.lng},${a.lat}`);
    url.searchParams.set("contours_minutes", contours.join(","));
    url.searchParams.set("polygons", "true");
    url.searchParams.set("denoise", "1");
    if (a.mode === "car") url.searchParams.set("depart_at", `${nextWeekday(now(), TUESDAY)}T${hhmm(toMinutes(a.arriveAt) - contours[0])}`);
    url.searchParams.set("access_token", opts.token);
    try {
      const res = await doFetch(url, { signal: AbortSignal.timeout(8_000) });
      if (!res.ok) return null;
      const features = ((await res.json()) as { features?: Feature[] }).features ?? [];
      const shapes = contours.map((min) => {
        const f = features.find((x) => x.properties?.contour === min && x.geometry?.type === "Polygon");
        return f ? [f.geometry.coordinates as [number, number][][]] : null;
      });
      return shapes.every(Boolean) ? (shapes as MultiPolygon[]) : null;
    } catch {
      return null;
    }
  }

  return {
    async zones(anchors, idealMin, maxMin) {
      // Una isócrona llega a 60 minutos como mucho: lo que pase de ahí va con círculo aproximado.
      const ideal = Math.round(idealMin);
      const max = Math.max(ideal + 1, Math.round(maxMin));
      const contours = [ideal, max].filter((m) => m <= ISOCHRONE_MAX_MIN);
      const results = await Promise.all(
        anchors.map((a) => (contours.length > 0 ? isochrones(a, contours) : Promise.resolve(null))),
      );
      const approximateAnchorIds: string[] = [];
      const idealShapes: MultiPolygon[] = [];
      const maxShapes: MultiPolygon[] = [];
      anchors.forEach((a, i) => {
        const got = results[i];
        idealShapes.push(got ? got[0] : anchorDisk(a, idealMin));
        maxShapes.push(got && got[1] ? got[1] : anchorDisk(a, maxMin));
        if (!got || !got[1]) approximateAnchorIds.push(a.id);
      });
      return { ...combineZones(idealShapes, maxShapes), approximateAnchorIds };
    },
  };
}
