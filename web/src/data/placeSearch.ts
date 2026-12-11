/** Un lugar encontrado por nombre o dirección. */
export interface Place {
  name: string;
  address: string;
  lat: number;
  lng: number;
}

export type PlaceSearch = (query: string) => Promise<Place[]>;

const CDMX = "-99.1332,19.4326";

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
    url.searchParams.set("limit", "5");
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
      return [{ name, address: f.properties?.full_address ?? f.properties?.place_formatted ?? "", lat: c[1], lng: c[0] }];
    });
  };
}
