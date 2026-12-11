import type { Geocoder, LatLng } from "../ports";

type Fetch = (url: string, init: { headers: Record<string, string>; signal?: AbortSignal }) => Promise<Response>;

const ENDPOINT = "https://nominatim.openstreetmap.org/search";
/** El servicio público pide como máximo una consulta por segundo. */
const MIN_GAP_MS = 1100;
/** Media caja de búsqueda alrededor del centro de la colonia, en grados (unos 3 km). */
const BOX = 0.03;

/**
 * Ubica direcciones con Nominatim (OpenStreetMap), sin llave. Va despacio, guarda lo ya
 * preguntado y nunca lanza: lo que no se puede ubicar vuelve como nulo.
 */
export function nominatimGeocoder(
  opts: { fetch?: Fetch; now?: () => number; wait?: (ms: number) => Promise<void>; timeoutMs?: number } = {},
): Geocoder {
  const f: Fetch = opts.fetch ?? ((url, init) => fetch(url, init));
  const now = opts.now ?? Date.now;
  const wait = opts.wait ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const cache = new Map<string, LatLng | null>();
  let queue: Promise<unknown> = Promise.resolve();
  let last = -Infinity;

  /** Indefinido cuando el servicio no respondió: eso no se guarda, para poder reintentar después. */
  async function ask(q: string, center: LatLng): Promise<LatLng | null | undefined> {
    const gap = last + MIN_GAP_MS - now();
    if (gap > 0) await wait(gap);
    last = now();
    const params = new URLSearchParams({
      q,
      format: "jsonv2",
      limit: "1",
      countrycodes: "mx",
      viewbox: [center.lng - BOX, center.lat + BOX, center.lng + BOX, center.lat - BOX].join(","),
      bounded: "1",
    });
    try {
      const response = await f(`${ENDPOINT}?${params}`, {
        headers: { "User-Agent": "leaseme-api/0.1", "Accept-Language": "es" },
        signal: AbortSignal.timeout(opts.timeoutMs ?? 8000),
      });
      if (!response.ok) return undefined;
      const body: unknown = await response.json();
      const first = Array.isArray(body) ? body[0] : undefined;
      const lat = Number(first?.lat);
      const lng = Number(first?.lon);
      return first && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
    } catch {
      return undefined;
    }
  }

  return {
    label: "Nominatim (OpenStreetMap)",
    locate({ street, colonia }) {
      const q = `${street}, ${colonia.name}, ${colonia.alcaldia}, Ciudad de México`;
      const known = cache.get(q);
      if (known !== undefined) return Promise.resolve(known);
      const result = queue.then(async () => {
        if (cache.has(q)) return cache.get(q)!;
        const point = await ask(q, colonia);
        if (point !== undefined) cache.set(q, point);
        return point ?? null;
      });
      queue = result;
      return result;
    },
  };
}
