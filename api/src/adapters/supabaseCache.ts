// Caché compartido en una tabla de Supabase (leaseme_cache), por la API REST con la llave de
// servidor. La tabla tiene RLS sin políticas: con la llave pública nadie la lee ni la escribe.
import type { JsonCache } from "./cachedJacobs";

const TIMEOUT_MS = 5_000;

export function supabaseCache(opts: { url: string; key: string; table?: string; fetch?: typeof fetch }): JsonCache {
  const doFetch = opts.fetch ?? fetch;
  const endpoint = `${opts.url.replace(/\/+$/, "")}/rest/v1/${opts.table ?? "leaseme_cache"}`;
  const headers = { apikey: opts.key, Authorization: `Bearer ${opts.key}` };
  return {
    async get(key) {
      const url = new URL(endpoint);
      url.searchParams.set("key", `eq.${key}`);
      url.searchParams.set("select", "value,stored_at");
      const res = await doFetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`Supabase respondió ${res.status} al leer el caché`);
      const [row] = (await res.json()) as { value: unknown; stored_at: string }[];
      return row ? { value: row.value, storedAt: Date.parse(row.stored_at) } : null;
    },
    async set(key, value, storedAt) {
      const res = await doFetch(`${endpoint}?on_conflict=key`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ key, value, stored_at: new Date(storedAt).toISOString() }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`Supabase respondió ${res.status} al guardar el caché`);
    },
  };
}
