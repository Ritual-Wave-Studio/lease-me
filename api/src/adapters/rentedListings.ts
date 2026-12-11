// Anuncios que algún usuario marcó como "ya se rentó": dejan de ofrecerse a todos.
// Viven en el mismo almacén que el caché (memoria o la tabla de Supabase).
import type { RentedListings } from "../ports";
import type { JsonCache } from "./cachedJacobs";

const key = (id: string) => `rentado|${id}`;

export function rentedListings(cache: JsonCache): RentedListings {
  return {
    async mark(id) {
      await cache.set(key(id), true, Date.now());
    },
    async among(ids) {
      const hits = await Promise.all(ids.map((id) => cache.get(key(id)).catch(() => null)));
      return new Set(ids.filter((_, i) => hits[i] !== null));
    },
  };
}
