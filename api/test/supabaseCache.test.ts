import { describe, expect, it, vi } from "vitest";
import { supabaseCache } from "../src/adapters/supabaseCache";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("supabaseCache", () => {
  it("lee por llave con la llave de servidor y devuelve valor y fecha", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(json([{ value: { a: 1 }, stored_at: "2026-12-11T00:00:00.000Z" }]));
    const cache = supabaseCache({ url: "https://x.supabase.co/", key: "sk", fetch: fetchFn });
    expect(await cache.get("buscar|a b")).toEqual({ value: { a: 1 }, storedAt: Date.parse("2026-12-11T00:00:00.000Z") });
    const [url, init] = fetchFn.mock.calls[0];
    const u = new URL(String(url));
    expect(u.origin + u.pathname).toBe("https://x.supabase.co/rest/v1/leaseme_cache");
    expect(u.searchParams.get("key")).toBe("eq.buscar|a b");
    expect((init?.headers as Record<string, string>).apikey).toBe("sk");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer sk");
  });

  it("si no hay fila, nulo", async () => {
    const cache = supabaseCache({ url: "https://x.supabase.co", key: "sk", fetch: async () => json([]) });
    expect(await cache.get("nada")).toBeNull();
  });

  it("guarda con upsert", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 201 }));
    await supabaseCache({ url: "https://x.supabase.co", key: "sk", fetch: fetchFn }).set("k", { b: 2 }, 0);
    const [url, init] = fetchFn.mock.calls[0];
    expect(String(url)).toBe("https://x.supabase.co/rest/v1/leaseme_cache?on_conflict=key");
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>).Prefer).toMatch(/resolution=merge-duplicates/);
    expect(JSON.parse(String(init?.body))).toEqual({ key: "k", value: { b: 2 }, stored_at: "1970-01-01T00:00:00.000Z" });
  });

  it("si Supabase responde con error, lanza (el caché lo registra y sigue sin él)", async () => {
    const cache = supabaseCache({ url: "https://x.supabase.co", key: "sk", fetch: async () => json({}, 500) });
    await expect(cache.get("k")).rejects.toThrow(/500/);
    await expect(cache.set("k", 1, 0)).rejects.toThrow(/500/);
  });

  it("getMany lee muchas llaves en pocas consultas, con comillas para valores raros", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async () =>
      json([{ key: 'b|x, "y"', value: 2, stored_at: "2026-12-11T00:00:00.000Z" }]),
    );
    const cache = supabaseCache({ url: "https://x.supabase.co", key: "sk", fetch: fetchFn });
    const keys = ["a", 'b|x, "y"', ...Array.from({ length: 60 }, (_, i) => `k${i}`)];
    const got = await cache.getMany!(keys);
    expect(fetchFn).toHaveBeenCalledTimes(2); // de 50 en 50
    expect(got.get('b|x, "y"')).toEqual({ value: 2, storedAt: Date.parse("2026-12-11T00:00:00.000Z") });
    expect(got.has("a")).toBe(false);
    const u = new URL(String(fetchFn.mock.calls[0][0]));
    expect(u.searchParams.get("key")).toContain('"b|x, \\"y\\""');
  });

  it("stampsMany pide solo llave y fecha, sin bajar el contenido", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(json([{ key: "a", stored_at: "2026-12-11T00:00:00.000Z" }]));
    const cache = supabaseCache({ url: "https://x.supabase.co", key: "sk", fetch: fetchFn });
    const got = await cache.stampsMany!(["a", "b"]);
    expect(got).toEqual(new Map([["a", Date.parse("2026-12-11T00:00:00.000Z")]]));
    expect(new URL(String(fetchFn.mock.calls[0][0])).searchParams.get("select")).toBe("key,stored_at");
  });
});
