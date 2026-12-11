import { describe, expect, it, vi } from "vitest";
import { overpassPois } from "../src/adapters/overpassPois";

const home = { lat: 19.386, lng: -99.167 };
const north = (meters: number) => ({ lat: home.lat + meters / 111320, lon: home.lng });

const elements = [
  { type: "node", ...north(300), tags: { amenity: "pharmacy", name: "Farmacia Uno" } },
  { type: "node", ...north(500), tags: { shop: "supermarket", name: "Súper Dos" } },
  { type: "way", center: north(700), tags: { leisure: "park", name: "Parque Tres" } },
  { type: "node", ...north(400), tags: { amenity: "cafe", name: "Café Cuatro" } },
  { type: "node", ...north(600), tags: { railway: "station", name: "Metro Cinco" } },
  { type: "node", ...north(350), tags: { amenity: "veterinary", name: "Veterinaria Seis" } },
  { type: "node", ...north(200), tags: { amenity: "restaurant" } }, // sin nombre
  { type: "node", ...north(5000), tags: { amenity: "hospital", name: "Hospital Lejos" } },
  { type: "node", ...north(450), tags: { amenity: "clinic", name: "Clínica Siete" } },
  { type: "way", center: north(550), tags: { amenity: "school", name: "Escuela Ocho" } },
  { type: "node", ...north(650), tags: { leisure: "fitness_centre", name: "Gimnasio Nueve" } },
  { type: "way", center: north(750), tags: { shop: "mall", name: "Plaza Diez" } },
  { type: "node", ...north(100), tags: { amenity: "cafe", name: "Café A" } },
  { type: "node", ...north(150), tags: { amenity: "cafe", name: "Café B" } },
  { type: "node", ...north(160), tags: { amenity: "restaurant", name: "Fonda C" } },
];

const okFetch = () =>
  vi.fn(async () => new Response(JSON.stringify({ elements }), { status: 200 })) as unknown as typeof fetch;

describe("overpassPois", () => {
  it("clasifica por categoría, calcula minutos a pie y ordena por cercanía", async () => {
    const [pois] = await overpassPois({ fetch: okFetch() }).near([home]);
    const byName = Object.fromEntries(pois.map((p) => [p.name, p]));
    expect(byName["Farmacia Uno"]).toMatchObject({ category: "pharmacy", walkMin: 4 });
    expect(byName["Súper Dos"].category).toBe("shop");
    expect(byName["Parque Tres"]).toMatchObject({ category: "park", walkMin: 9 });
    expect(byName["Metro Cinco"].category).toBe("transit");
    expect(byName["Veterinaria Seis"].category).toBe("pet");
    expect(byName["Café A"].category).toBe("food");
    expect(byName["Clínica Siete"].category).toBe("hospital");
    expect(byName["Escuela Ocho"].category).toBe("school");
    expect(byName["Gimnasio Nueve"].category).toBe("gym");
    expect(byName["Plaza Diez"].category).toBe("mall");
  });

  it("deja fuera lo que no tiene nombre o queda lejos, y a lo más 3 por categoría", async () => {
    const [pois] = await overpassPois({ fetch: okFetch() }).near([home]);
    expect(pois.some((p) => p.name === "Hospital Lejos")).toBe(false);
    const food = pois.filter((p) => p.category === "food").map((p) => p.name);
    expect(food).toEqual(["Café A", "Café B", "Fonda C"]);
  });

  it("hace una sola consulta para todos los puntos y reparte por cercanía", async () => {
    const fetchFn = okFetch();
    const far = { lat: 19.45, lng: -99.1 };
    const [near, none] = await overpassPois({ fetch: fetchFn }).near([home, far]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(near.length).toBeGreaterThan(0);
    expect(none).toEqual([]);
  });

  it("sin puntos no consulta", async () => {
    const fetchFn = okFetch();
    expect(await overpassPois({ fetch: fetchFn }).near([])).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("si el servicio responde mal, falla con un mensaje claro", async () => {
    const bad = vi.fn(async () => new Response("busy", { status: 429 })) as unknown as typeof fetch;
    await expect(overpassPois({ fetch: bad }).near([home])).rejects.toThrow("Overpass respondió 429");
  });

  it("manda la consulta con plazo", async () => {
    const fetchFn = okFetch();
    await overpassPois({ fetch: fetchFn }).near([home]);
    const init = (fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(String(init.body)).toContain("pharmacy");
  });
  it("si Overpass contesta 200 con un error de ejecución, lo trata como falla", async () => {
    const fetchFn = vi.fn(
      async () => new Response(JSON.stringify({ elements: [], remark: "runtime error: Query timed out" }), { status: 200 }),
    ) as unknown as typeof fetch;
    await expect(overpassPois({ fetch: fetchFn }).near([home])).rejects.toThrow(/runtime error/);
  });

  it("se identifica con un User-Agent propio, como pide Overpass", async () => {
    const fetchFn = okFetch();
    await overpassPois({ fetch: fetchFn }).near([home]);
    const init = (fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as RequestInit;
    expect(new Headers(init.headers).get("User-Agent")).toMatch(/leaseme/i);
  });
});
