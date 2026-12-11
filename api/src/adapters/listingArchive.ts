// Archivo de anuncios: cada anuncio encontrado queda como una fila (colonia, precio, m², recámaras...).
// Con él se sabe qué colonias no tienen nada en el presupuesto, y sirve de base para consultas.
// En Supabase: tabla leaseme_listings y vista leaseme_colonia_prices (api/supabase/leaseme_listings.sql).
import { comparablePrice } from "@leaseme/shared";
import type { Colonia, ListingArchive, SourceListing } from "../ports";

const TIMEOUT_MS = 5_000;
/** Lo que no se ha vuelto a ver en este tiempo no cuenta para el piso de precios. */
const WINDOW_MS = 30 * 86_400_000;

const plain = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export const coloniaKey = (c: Pick<Colonia, "name" | "alcaldia">) => `${plain(c.name)}|${plain(c.alcaldia)}`;

export function memoryArchive(opts: { now?: () => number } = {}): ListingArchive {
  const now = opts.now ?? Date.now;
  // colonia -> anuncio -> { precio, visto }
  const rows = new Map<string, Map<string, { price: number; seen: number }>>();
  return {
    async record(items, colonia) {
      const key = coloniaKey(colonia);
      const byId = rows.get(key) ?? new Map();
      rows.set(key, byId);
      for (const item of items) byId.set(item.listing.id, { price: comparablePrice(item.listing), seen: now() });
    },
    async priceFloor(colonias) {
      const since = now() - WINDOW_MS;
      return colonias.map((c) => {
        const recent = [...(rows.get(coloniaKey(c))?.values() ?? [])].filter((r) => r.seen >= since);
        return recent.length ? { min: Math.min(...recent.map((r) => r.price)), count: recent.length } : null;
      });
    },
  };
}

const row = (item: SourceListing, colonia: Colonia, seenAt: string) => {
  const l = item.listing;
  // Sin teléfono ni quién publica: aquí solo va lo del inmueble.
  return {
    id: l.id,
    portal: l.source,
    url: l.url,
    title: l.title,
    colonia: colonia.name,
    alcaldia: colonia.alcaldia,
    colonia_key: coloniaKey(colonia),
    price: l.price,
    maintenance: l.maintenance ?? null,
    m2: l.m2,
    beds: l.beds,
    baths: l.baths,
    parking: l.parking ?? null,
    lat: l.lat,
    lng: l.lng,
    last_seen: seenAt,
  };
};

export function supabaseArchive(opts: { url: string; key: string; fetch?: typeof fetch; now?: () => number }): ListingArchive {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const base = `${opts.url.replace(/\/+$/, "")}/rest/v1`;
  const headers = { apikey: opts.key, Authorization: `Bearer ${opts.key}` };
  const quote = (k: string) => `"${k.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  return {
    async record(items, colonia) {
      if (items.length === 0) return;
      const seenAt = new Date(now()).toISOString();
      // Un mismo anuncio puede venir dos veces en la misma búsqueda: una fila por id.
      const unique = [...new Map(items.map((i) => [i.listing.id, row(i, colonia, seenAt)])).values()];
      const res = await doFetch(`${base}/leaseme_listings?on_conflict=id`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify(unique),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`Supabase respondió ${res.status} al guardar anuncios`);
    },
    async priceFloor(colonias) {
      const keys = colonias.map(coloniaKey);
      const found = new Map<string, { min: number; count: number }>();
      for (let i = 0; i < keys.length; i += 50) {
        const url = new URL(`${base}/leaseme_colonia_prices`);
        url.searchParams.set("colonia_key", `in.(${keys.slice(i, i + 50).map(quote).join(",")})`);
        url.searchParams.set("select", "colonia_key,min_price,n");
        const res = await doFetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!res.ok) throw new Error(`Supabase respondió ${res.status} al leer precios por colonia`);
        for (const r of (await res.json()) as { colonia_key: string; min_price: number; n: number }[]) {
          found.set(r.colonia_key, { min: Number(r.min_price), count: Number(r.n) });
        }
      }
      return keys.map((k) => found.get(k) ?? null);
    },
  };
}
