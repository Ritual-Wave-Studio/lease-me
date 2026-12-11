import { describe, expect, it, vi } from "vitest";
import { coloniaKey, memoryArchive, supabaseArchive } from "../src/adapters/listingArchive";
import type { Colonia } from "../src/ports";
import { sample } from "./helpers";

const ROMA: Colonia = { name: "Roma Norte", alcaldia: "Cuauhtémoc", lat: 19.42, lng: -99.16 };
const DEL_VALLE: Colonia = { name: "Del Valle Centro", alcaldia: "Benito Juárez", lat: 19.38, lng: -99.17 };
const DAY = 86_400_000;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("coloniaKey", () => {
  it("ignora acentos y mayúsculas", () => {
    expect(coloniaKey({ name: "Roma  Norte ", alcaldia: "CUAUHTÉMOC" })).toBe("roma norte|cuauhtemoc");
  });
});

describe("memoryArchive", () => {
  it("da el precio más barato (renta más mantenimiento) y cuántos anuncios vio por colonia", async () => {
    const archive = memoryArchive({ now: () => 0 });
    await archive.record(
      [
        sample({ id: "a", price: 30000, maintenance: 2000 }),
        sample({ id: "b", price: 28000 }),
        sample({ id: "a", price: 30000, maintenance: 2000 }),
      ],
      ROMA,
    );
    expect(await archive.priceFloor([ROMA, DEL_VALLE])).toEqual([{ min: 28000, count: 2 }, null]);
  });

  it("olvida lo que no se ha vuelto a ver en 30 días", async () => {
    let clock = 0;
    const archive = memoryArchive({ now: () => clock });
    await archive.record([sample({ id: "a", price: 30000 })], ROMA);
    clock = 31 * DAY;
    expect(await archive.priceFloor([ROMA])).toEqual([null]);
  });
});

describe("supabaseArchive", () => {
  it("guarda cada anuncio como fila con upsert por id, sin teléfono ni quien publica", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 201 }));
    const archive = supabaseArchive({ url: "https://x.supabase.co/", key: "sk", fetch: fetchFn, now: () => 0 });
    await archive.record([sample({ id: "a", price: 30000, maintenance: 1500, phone: "5555555555" })], ROMA);
    const [url, init] = fetchFn.mock.calls[0];
    expect(String(url)).toBe("https://x.supabase.co/rest/v1/leaseme_listings?on_conflict=id");
    expect((init?.headers as Record<string, string>).Prefer).toMatch(/resolution=merge-duplicates/);
    const [row] = JSON.parse(String(init?.body));
    expect(row).toMatchObject({ id: "a", colonia_key: "roma norte|cuauhtemoc", price: 30000, maintenance: 1500, last_seen: new Date(0).toISOString() });
    expect(row).not.toHaveProperty("phone");
    expect(row).not.toHaveProperty("publisher");
  });

  it("lee el piso de precios por colonia desde la vista", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(json([{ colonia_key: "roma norte|cuauhtemoc", min_price: 25000, n: 7 }]));
    const archive = supabaseArchive({ url: "https://x.supabase.co", key: "sk", fetch: fetchFn });
    expect(await archive.priceFloor([ROMA, DEL_VALLE])).toEqual([{ min: 25000, count: 7 }, null]);
    const u = new URL(String(fetchFn.mock.calls[0][0]));
    expect(u.pathname).toBe("/rest/v1/leaseme_colonia_prices");
    expect(u.searchParams.get("colonia_key")).toBe('in.("roma norte|cuauhtemoc","del valle centro|benito juarez")');
  });

  it("si Supabase falla, lanza para que la misión siga sin el archivo", async () => {
    const archive = supabaseArchive({ url: "https://x.supabase.co", key: "sk", fetch: async () => json({}, 500) });
    await expect(archive.priceFloor([ROMA])).rejects.toThrow(/500/);
  });
});
