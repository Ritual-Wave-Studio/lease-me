// Caché compartido delante del investigador: una búsqueda de colonia y portal, o la lectura
// de un anuncio, se paga una vez y se reutiliza para cualquier usuario mientras siga vigente.
import type { BuscarAnunciosIn, BuscarAnunciosOut, LeerAnuncioOut } from "../../agents/src/contrato-jacobs.ts";
import type { ClienteJacobs } from "../../agents/src/jacobs.ts";

/** Almacén de llave y valor con fecha. Puede vivir en memoria, Redis o una tabla. */
export interface JsonCache {
  get(key: string): Promise<{ value: unknown; storedAt: number } | null>;
  set(key: string, value: unknown, storedAt: number): Promise<void>;
}

export function memoryCache(): JsonCache {
  const map = new Map<string, { value: unknown; storedAt: number }>();
  return {
    get: async (key) => map.get(key) ?? null,
    set: async (key, value, storedAt) => {
      map.set(key, { value, storedAt });
    },
  };
}

/** Topes de precio parecidos comparten búsqueda: se redondea hacia arriba a múltiplos de 10 mil. */
const PRICE_STEP = 10_000;
const bucket = (price: number) => Math.ceil(price / PRICE_STEP) * PRICE_STEP;

const plain = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function cachedJacobs(
  jacobs: ClienteJacobs,
  opts: { cache: JsonCache; ttlMs: number; now?: () => number; log?: (error: unknown) => void },
): ClienteJacobs {
  const now = opts.now ?? Date.now;
  const fresh = (hit: { storedAt: number } | null) => hit !== null && now() - hit.storedAt <= opts.ttlMs;

  async function read<T>(key: string): Promise<T | null> {
    try {
      const hit = await opts.cache.get(key);
      return fresh(hit) ? (hit!.value as T) : null;
    } catch (error) {
      opts.log?.(error);
      return null;
    }
  }
  async function write(key: string, value: unknown) {
    try {
      await opts.cache.set(key, value, now());
    } catch (error) {
      opts.log?.(error);
    }
  }

  return {
    async buscarAnuncios(input: BuscarAnunciosIn) {
      // m² mínimo fuera de la llave: se filtra después, y así más fichas comparten la búsqueda.
      const filtros = { ...input.filtros, max_price: bucket(input.filtros.max_price), min_m2: null };
      const key = [
        "buscar",
        input.portal,
        plain(input.colonia),
        plain(input.alcaldia ?? ""),
        filtros.max_price,
        filtros.beds ?? "",
        filtros.baths ?? "",
      ].join("|");
      const hit = await read<BuscarAnunciosOut>(key);
      if (hit) return { ...hit, costo_usd: 0 };
      const out = await jacobs.buscarAnuncios({ ...input, filtros });
      if (!("error" in out) && !out.parcial) await write(key, out);
      return out;
    },

    async leerAnuncio(input) {
      const key = `leer|${input.url}`;
      const hit = await read<LeerAnuncioOut>(key);
      if (hit) return { ...hit, costo_usd: 0 };
      const out = await jacobs.leerAnuncio(input);
      if (!("error" in out) && out.anuncio && !out.parcial) await write(key, out);
      return out;
    },

    senalesDeRiesgo: (input) => jacobs.senalesDeRiesgo(input),
  };
}
