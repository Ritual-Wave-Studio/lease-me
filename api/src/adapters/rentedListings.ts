// Anuncios que algún usuario marcó como "ya se rentó": dejan de ofrecerse a todos.
// Viven en el mismo almacén que el caché (memoria o la tabla de Supabase).
import type { RentedListings } from "../ports";
import { readMany, type JsonCache } from "./cachedJacobs";

const key = (id: string) => `rentado|${id}`;

export function rentedListings(cache: JsonCache): RentedListings {
  return {
    async mark(id) {
      await cache.set(key(id), true, Date.now());
    },
    async among(ids) {
      try {
        const hits = await readMany(cache, ids.map(key));
        return new Set(ids.filter((id) => hits.has(key(id))));
      } catch {
        return new Set(); // sin almacén no se da nada por rentado
      }
    },
  };
}
