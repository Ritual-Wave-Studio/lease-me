/** Un lugar encontrado por nombre o dirección. */
export interface Place {
  name: string;
  address: string;
  lat: number;
  lng: number;
}

export type PlaceSearch = (query: string) => Promise<Place[]>;

const CDMX = "-99.1332,19.4326";
/** Rectángulo que contiene a la CDMX; deja pasar orillas del Edomex, que se quitan por la dirección. */
const CDMX_BBOX = [-99.365, 19.048, -98.94, 19.593] as const;
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const inCdmx = (lat: number, lng: number, address: string) =>
  lng >= CDMX_BBOX[0] && lat >= CDMX_BBOX[1] && lng <= CDMX_BBOX[2] && lat <= CDMX_BBOX[3] &&
  /ciudad de mexico|cdmx/.test(plain(address));

interface Feature {
  geometry?: { coordinates?: [number, number] } | null;
  properties?: { name?: string; full_address?: string; place_formatted?: string };
}

/** Búsqueda de lugares con Mapbox Search Box (forward). Solo con un token público (pk.). */
export function createPlaceSearch(token: string | undefined, doFetch: typeof fetch = fetch): PlaceSearch | null {
  if (!token || !token.startsWith("pk.")) return null;
  return async (query) => {
    const q = query.trim();
    if (q.length < 3) return []; // cada búsqueda cuesta
    const url = new URL("https://api.mapbox.com/search/searchbox/v1/forward");
    url.searchParams.set("q", q.slice(0, 256));
    url.searchParams.set("language", "es");
    url.searchParams.set("country", "mx");
    url.searchParams.set("proximity", CDMX);
    url.searchParams.set("bbox", CDMX_BBOX.join(","));
    // Se piden 10 porque lo que cae fuera de la CDMX se descarta; se muestran hasta 5.
    url.searchParams.set("limit", "10");
    url.searchParams.set("access_token", token);
    let res: Response;
    try {
      res = await doFetch(url, { signal: AbortSignal.timeout(8_000) });
    } catch {
      throw new Error("No se pudo buscar el lugar");
    }
    if (!res.ok) throw new Error("No se pudo buscar el lugar");
    const features = ((await res.json()) as { features?: Feature[] }).features ?? [];
    return features.flatMap((f) => {
      const c = f.geometry?.coordinates;
      if (!c || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) return [];
      const name = f.properties?.name ?? "";
      const address = f.properties?.full_address ?? f.properties?.place_formatted ?? "";
      // Por ahora la app solo busca en la CDMX.
      if (!inCdmx(c[1], c[0], address)) return [];
      return [{ name, address, lat: c[1], lng: c[0] }];
    }).slice(0, 5);
  };
}
