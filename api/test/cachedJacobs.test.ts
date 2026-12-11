import { describe, expect, it } from "vitest";
import type { BuscarAnunciosIn } from "../agents/src/contrato-jacobs.ts";
import type { ClienteJacobs } from "../agents/src/jacobs.ts";
import { cachedJacobs, memoryCache } from "../src/adapters/cachedJacobs";

const DAY = 24 * 60 * 60 * 1000;

function fakeJacobs(opts: { fail?: boolean; parcial?: boolean } = {}) {
  const calls = { buscar: 0, leer: 0, senales: 0 };
  const jacobs: ClienteJacobs = {
    buscarAnuncios: async (i) => {
      calls.buscar += 1;
      if (opts.fail) return { error: { codigo: "proveedor", motivo: "caído", costo_usd: 0 } };
      return {
        anuncios: [],
        parcial: opts.parcial ?? false,
        citas_descartadas: 0,
        provider_status: {},
        costo_usd: 0.01,
        url_listado: `https://example.com/${i.colonia}/${i.portal}/${i.filtros.max_price}`,
      };
    },
    leerAnuncio: async (i) => {
      calls.leer += 1;
      return { anuncio: { url: i.url }, parcial: false, citas_descartadas: 0, provider_status: {}, costo_usd: 0.01 } as never;
    },
    senalesDeRiesgo: async () => {
      calls.senales += 1;
      return { senales: [], provider_status: {}, costo_usd: 0.01 };
    },
  };
  return { jacobs, calls };
}

const query = (over: Partial<BuscarAnunciosIn> = {}): BuscarAnunciosIn => ({
  colonia: "Roma Norte",
  alcaldia: "Cuauhtémoc",
  portal: "inmuebles24",
  filtros: { max_price: 27000, beds: 2, baths: 1, min_m2: 50 },
  ...over,
});

describe("cachedJacobs", () => {
  it("una búsqueda repetida dentro de la vigencia no vuelve a pagar y cuesta 0", async () => {
    const { jacobs, calls } = fakeJacobs();
    let now = 0;
    const c = cachedJacobs(jacobs, { cache: memoryCache(), ttlMs: 3 * DAY, now: () => now });
    await c.buscarAnuncios(query());
    now = 2 * DAY;
    const again = await c.buscarAnuncios(query());
    expect(calls.buscar).toBe(1);
    expect("error" in again ? null : again.costo_usd).toBe(0);
  });

  it("pasada la vigencia vuelve a buscar", async () => {
    const { jacobs, calls } = fakeJacobs();
    let now = 0;
    const c = cachedJacobs(jacobs, { cache: memoryCache(), ttlMs: 3 * DAY, now: () => now });
    await c.buscarAnuncios(query());
    now = 3 * DAY + 1;
    await c.buscarAnuncios(query());
    expect(calls.buscar).toBe(2);
  });

  it("presupuestos parecidos comparten la búsqueda: el tope se redondea hacia arriba a miles de 10", async () => {
    const { jacobs, calls } = fakeJacobs();
    const c = cachedJacobs(jacobs, { cache: memoryCache(), ttlMs: DAY });
    const first = await c.buscarAnuncios(query({ filtros: { max_price: 27000, beds: 2, baths: 1, min_m2: 50 } }));
    await c.buscarAnuncios(query({ filtros: { max_price: 29500, beds: 2, baths: 1, min_m2: 60 } }));
    expect(calls.buscar).toBe(1);
    expect("error" in first ? null : first.url_listado).toContain("/30000");
    await c.buscarAnuncios(query({ filtros: { max_price: 31000, beds: 2, baths: 1, min_m2: 50 } }));
    await c.buscarAnuncios(query({ portal: "pincali" }));
    await c.buscarAnuncios(query({ colonia: "Condesa" }));
    expect(calls.buscar).toBe(4);
  });

  it("no guarda errores ni respuestas parciales", async () => {
    for (const opts of [{ fail: true }, { parcial: true }]) {
      const { jacobs, calls } = fakeJacobs(opts);
      const c = cachedJacobs(jacobs, { cache: memoryCache(), ttlMs: DAY });
      await c.buscarAnuncios(query());
      await c.buscarAnuncios(query());
      expect(calls.buscar).toBe(2);
    }
  });

  it("la lectura de un anuncio se guarda por URL", async () => {
    const { jacobs, calls } = fakeJacobs();
    const c = cachedJacobs(jacobs, { cache: memoryCache(), ttlMs: DAY });
    await c.leerAnuncio({ url: "https://example.com/a", portal: "inmuebles24" });
    await c.leerAnuncio({ url: "https://example.com/a", portal: "inmuebles24" });
    await c.leerAnuncio({ url: "https://example.com/b", portal: "inmuebles24" });
    expect(calls.leer).toBe(2);
  });

  it("si el almacén falla, se pregunta al investigador como si no hubiera caché", async () => {
    const { jacobs, calls } = fakeJacobs();
    const broken = {
      get: async () => {
        throw new Error("sin red");
      },
      set: async () => {
        throw new Error("sin red");
      },
    };
    const c = cachedJacobs(jacobs, { cache: broken, ttlMs: DAY });
    const out = await c.buscarAnuncios(query());
    expect("error" in out).toBe(false);
    expect(calls.buscar).toBe(1);
  });

  it("hasSearch dice si una búsqueda ya está guardada y vigente, sin pagar", async () => {
    const { jacobs, calls } = fakeJacobs();
    let clock = 0;
    const cached = cachedJacobs(jacobs, { cache: memoryCache(), ttlMs: 3 * DAY, now: () => clock });
    expect(await cached.hasSearch(query())).toBe(false);
    await cached.buscarAnuncios(query());
    expect(await cached.hasSearch(query({ filtros: { max_price: 25000, beds: 2, baths: 1, min_m2: 60 } }))).toBe(true);
    clock = 4 * DAY;
    expect(await cached.hasSearch(query())).toBe(false);
    expect(calls.buscar).toBe(1);
  });

  it("las lecturas de anuncio pueden durar más que las búsquedas (readTtlMs)", async () => {
    const { jacobs, calls } = fakeJacobs();
    let clock = 0;
    const c = cachedJacobs(jacobs, { cache: memoryCache(), ttlMs: 7 * DAY, readTtlMs: 14 * DAY, now: () => clock });
    await c.leerAnuncio({ url: "https://example.com/a", portal: "inmuebles24" });
    await c.buscarAnuncios(query());
    clock = 10 * DAY;
    await c.leerAnuncio({ url: "https://example.com/a", portal: "inmuebles24" });
    await c.buscarAnuncios(query());
    expect(calls.leer).toBe(1);
    expect(calls.buscar).toBe(2);
  });

  it("el caché en memoria tiene tope: al pasarlo se va la llave más vieja", async () => {
    const cache = memoryCache(3);
    for (const k of ["a", "b", "c", "d"]) await cache.set(k, k, 0);
    expect(await cache.get("a")).toBeNull();
    expect(await cache.get("d")).toMatchObject({ value: "d" });
  });

  it("para saber qué búsquedas siguen vigentes usa solo las fechas si el almacén las da", async () => {
    const { jacobs } = fakeJacobs();
    const base = memoryCache();
    let full = 0;
    const cache = {
      ...base,
      getMany: async (keys: string[]) => { full += 1; return base.getMany!(keys); },
      stampsMany: async (keys: string[]) => new Map([...(await base.getMany!(keys))].map(([k, v]) => [k, v.storedAt] as const)),
    };
    const c = cachedJacobs(jacobs, { cache, ttlMs: 3 * DAY, now: () => 0 });
    await c.buscarAnuncios(query());
    expect(await c.hasSearches([query(), query({ colonia: "Otra" })])).toEqual([true, false]);
    expect(full).toBe(0);
  });

  it("searchAges da la edad de cada búsqueda vigente, o nulo si falta o venció", async () => {
    const { jacobs } = fakeJacobs();
    let clock = 0;
    const c = cachedJacobs(jacobs, { cache: memoryCache(), ttlMs: 4 * DAY, now: () => clock });
    await c.buscarAnuncios(query());
    clock = DAY;
    await c.buscarAnuncios(query({ colonia: "Narvarte" }));
    clock = 2 * DAY;
    expect(await c.searchAges([query(), query({ colonia: "Narvarte" }), query({ colonia: "Nada" })])).toEqual([2 * DAY, DAY, null]);
  });

  it("refrescar vuelve a pagar aunque esté guardada y deja la nueva en la caché", async () => {
    const { jacobs, calls } = fakeJacobs();
    let clock = 0;
    const c = cachedJacobs(jacobs, { cache: memoryCache(), ttlMs: 4 * DAY, now: () => clock });
    await c.buscarAnuncios(query());
    clock = 2 * DAY;
    await c.refrescarAnuncios(query());
    expect(calls.buscar).toBe(2);
    expect(await c.searchAges([query()])).toEqual([0]);
  });

  it("dos misiones que piden la misma búsqueda a la vez pagan una sola", async () => {
    const { jacobs, calls } = fakeJacobs();
    const c = cachedJacobs(jacobs, { cache: memoryCache(), ttlMs: 4 * DAY, now: () => 0 });
    await Promise.all([c.refrescarAnuncios(query()), c.refrescarAnuncios(query()), c.buscarAnuncios(query({ colonia: "Otra" })), c.buscarAnuncios(query({ colonia: "Otra" }))]);
    expect(calls.buscar).toBe(2);
  });
});
