// Caché compartido delante del investigador: una búsqueda de colonia y portal, o la lectura
// de un anuncio, se paga una vez y se reutiliza para cualquier usuario mientras siga vigente.
import type { BuscarAnunciosIn, BuscarAnunciosOut, LeerAnuncioOut } from "../../agents/src/contrato-jacobs.ts";
import type { ClienteJacobs } from "../../agents/src/jacobs.ts";

/** Almacén de llave y valor con fecha. Puede vivir en memoria, Redis o una tabla. */
export interface JsonCache {
  get(key: string): Promise<{ value: unknown; storedAt: number } | null>;
  set(key: string, value: unknown, storedAt: number): Promise<void>;
  /** Varias llaves de una vez. Solo devuelve las que existen. */
  getMany?(keys: string[]): Promise<Map<string, { value: unknown; storedAt: number }>>;
  /** Solo la fecha de varias llaves, sin bajar el contenido. */
  stampsMany?(keys: string[]): Promise<Map<string, number>>;
}

/** Lee varias llaves con getMany si el almacén lo tiene; si no, una por una. */
export async function readMany(cache: JsonCache, keys: string[]): Promise<Map<string, { value: unknown; storedAt: number }>> {
  if (cache.getMany) return cache.getMany(keys);
  const hits = await Promise.all(keys.map((k) => cache.get(k)));
  return new Map(keys.flatMap((k, i) => (hits[i] ? [[k, hits[i]!] as const] : [])));
}

/** En memoria, con tope de llaves: al pasarlo se va la más vieja. */
export function memoryCache(maxKeys = 5_000): JsonCache {
  const map = new Map<string, { value: unknown; storedAt: number }>();
  return {
    get: async (key) => map.get(key) ?? null,
    getMany: async (keys) => new Map(keys.flatMap((k) => (map.has(k) ? [[k, map.get(k)!] as const] : []))),
    set: async (key, value, storedAt) => {
      map.delete(key);
      map.set(key, { value, storedAt });
      if (map.size > maxKeys) map.delete(map.keys().next().value!);
    },
  };
}

/** Topes de precio parecidos comparten búsqueda: se redondea hacia arriba a múltiplos de 10 mil. */
const PRICE_STEP = 10_000;
const bucket = (price: number) => Math.ceil(price / PRICE_STEP) * PRICE_STEP;

const plain = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export type CachedJacobs = ClienteJacobs & {
  hasSearch(input: BuscarAnunciosIn): Promise<boolean>;
  /** Lo mismo para muchas búsquedas, en pocas consultas al almacén. */
  hasSearches(inputs: BuscarAnunciosIn[]): Promise<boolean[]>;
}

export function cachedJacobs(
  jacobs: ClienteJacobs,
  opts: {
    cache: JsonCache;
    ttlMs: number;
    /** Vigencia de las lecturas de anuncio; por omisión la misma que las búsquedas. */
    readTtlMs?: number;
    now?: () => number;
    log?: (error: unknown) => void;
  },
): CachedJacobs {
  const now = opts.now ?? Date.now;
  const fresh = (hit: { storedAt: number } | null, ttl: number) => hit !== null && now() - hit.storedAt <= ttl;

  async function read<T>(key: string, ttl = opts.ttlMs): Promise<T | null> {
    try {
      const hit = await opts.cache.get(key);
      return fresh(hit, ttl) ? (hit!.value as T) : null;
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

  // m² mínimo fuera de la llave: se filtra después, y así más fichas comparten la búsqueda.
  const searchKey = (input: BuscarAnunciosIn) => {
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
    return { key, filtros };
  };

  return {
    /** La búsqueda ya está guardada y vigente: repetirla no cuesta. */
    async hasSearch(input: BuscarAnunciosIn) {
      return (await read(searchKey(input).key)) !== null;
    },

    async hasSearches(inputs: BuscarAnunciosIn[]) {
      const keys = inputs.map((i) => searchKey(i).key);
      try {
        // Para saber si siguen vigentes basta la fecha: no se baja el contenido de cada búsqueda.
        if (opts.cache.stampsMany) {
          const stamps = await opts.cache.stampsMany(keys);
          return keys.map((k) => (stamps.has(k) ? fresh({ storedAt: stamps.get(k)! }, opts.ttlMs) : false));
        }
        const hits = await readMany(opts.cache, keys);
        return keys.map((k) => fresh(hits.get(k) ?? null, opts.ttlMs));
      } catch (error) {
        opts.log?.(error);
        return keys.map(() => false);
      }
    },

    async buscarAnuncios(input: BuscarAnunciosIn) {
      const { key, filtros } = searchKey(input);
      const hit = await read<BuscarAnunciosOut>(key);
      if (hit) return { ...hit, costo_usd: 0 };
      const out = await jacobs.buscarAnuncios({ ...input, filtros });
      if (!("error" in out) && !out.parcial) await write(key, out);
      return out;
    },

    async leerAnuncio(input) {
      const key = `leer|${input.url}`;
      const hit = await read<LeerAnuncioOut>(key, opts.readTtlMs ?? opts.ttlMs);
      if (hit) return { ...hit, costo_usd: 0 };
      const out = await jacobs.leerAnuncio(input);
      if (!("error" in out) && out.anuncio && !out.parcial) await write(key, out);
      return out;
    },

    senalesDeRiesgo: (input) => jacobs.senalesDeRiesgo(input),
  };
}
