import { describe, expect, it, vi } from "vitest";
import { mapboxPois } from "../src/adapters/mapboxPois";
import type { PoiProvider } from "../src/ports";

const home = { lat: 19.4194, lng: -99.1626 };
const north = (meters: number): [number, number] => [home.lng, home.lat + meters / 111320];

function feature(name: string, meters: number) {
  return { type: "Feature", geometry: { type: "Point", coordinates: north(meters) }, properties: { name } };
}

/** Responde según la categoría pedida en la ruta. */
function fakeFetch(byCategory: Record<string, unknown[]>, status = 200) {
  return vi.fn(async (url: string | URL) => {
    const category = new URL(String(url)).pathname.split("/").pop() ?? "";
    return new Response(JSON.stringify({ type: "FeatureCollection", features: byCategory[category] ?? [] }), { status });
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

const noWait = { gapMs: 0 };

describe("mapboxPois", () => {
  it("pide cada categoría alrededor del punto y la traduce a la nuestra", async () => {
    const fetchFn = fakeFetch({
      pharmacy: [feature("Farmacia Uno", 300)],
      supermarket: [feature("Súper Dos", 500)],
      public_transportation_station: [feature("Metro Tres", 600)],
      fitness_center: [feature("Gym Cuatro", 650)],
    });
    const [pois] = await mapboxPois({ token: "pk.test", fetch: fetchFn, ...noWait }).near([home]);
    const byName = Object.fromEntries(pois.map((p) => [p.name, p]));
    expect(byName["Farmacia Uno"]).toMatchObject({ category: "pharmacy", walkMin: 4 });
    expect(byName["Súper Dos"].category).toBe("shop");
    expect(byName["Metro Tres"].category).toBe("transit");
    expect(byName["Gym Cuatro"].category).toBe("gym");
    expect(fetchFn).toHaveBeenCalledTimes(10);
    const url = new URL(String(fetchFn.mock.calls[0][0]));
    expect(url.origin + url.pathname).toMatch(/^https:\/\/api\.mapbox\.com\/search\/searchbox\/v1\/category\//);
    expect(url.searchParams.get("access_token")).toBe("pk.test");
    expect(url.searchParams.get("proximity")).toBe("-99.1626,19.4194");
    expect(url.searchParams.get("bbox")).toBeTruthy();
  });

  it("con categories solo pide esas (una consulta por punto para transporte)", async () => {
    const fetchFn = fakeFetch({ public_transportation_station: [feature("Metro Tres", 600)] });
    const [pois] = await mapboxPois({ token: "pk.test", fetch: fetchFn, categories: ["transit"], ...noWait }).near([home]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(pois.map((p) => p.category)).toEqual(["transit"]);
  });

  it("deja fuera lo que queda a más de 1.2 km y a lo más 3 por categoría", async () => {
    const fetchFn = fakeFetch({
      restaurant: [feature("A", 100), feature("B", 150), feature("C", 160), feature("D", 170)],
      hospital: [feature("Hospital Lejos", 5000)],
    });
    const [pois] = await mapboxPois({ token: "pk.test", fetch: fetchFn, ...noWait }).near([home]);
    expect(pois.filter((p) => p.category === "food").map((p) => p.name)).toEqual(["A", "B", "C"]);
    expect(pois.some((p) => p.name === "Hospital Lejos")).toBe(false);
  });

  it("si una categoría falla, las demás siguen", async () => {
    const fetchFn = vi.fn(async (url: string | URL) => {
      if (String(url).includes("/pharmacy")) return new Response("boom", { status: 500 });
      return new Response(JSON.stringify({ features: [feature("Parque", 200)] }), { status: 200 });
    }) as unknown as typeof fetch;
    const [pois] = await mapboxPois({ token: "pk.test", fetch: fetchFn, ...noWait }).near([home]);
    expect(pois.length).toBeGreaterThan(0);
  });

  it("si Mapbox no responde nada, usa el respaldo", async () => {
    const fetchFn = fakeFetch({}, 401);
    const fallback: PoiProvider = { label: "OSM", near: async (points) => points.map(() => [{ name: "Respaldo", category: "park", lat: home.lat, lng: home.lng, walkMin: 1 }]) };
    const [pois] = await mapboxPois({ token: "pk.test", fetch: fetchFn, fallback, ...noWait }).near([home]);
    expect(pois.map((p) => p.name)).toEqual(["Respaldo"]);
  });

  it("si Mapbox no responde nada y no hay respaldo, avisa con un error", async () => {
    const fetchFn = fakeFetch({}, 401);
    await expect(mapboxPois({ token: "pk.test", fetch: fetchFn, ...noWait }).near([home])).rejects.toThrow(/Mapbox/);
  });

  it("guarda lo ya consultado para no volver a pedirlo", async () => {
    const fetchFn = fakeFetch({ park: [feature("Parque", 200)] });
    const provider = mapboxPois({ token: "pk.test", fetch: fetchFn, ...noWait });
    await provider.near([home]);
    await provider.near([home]);
    expect(fetchFn).toHaveBeenCalledTimes(10);
  });

  it("sin puntos no consulta", async () => {
    const fetchFn = fakeFetch({});
    expect(await mapboxPois({ token: "pk.test", fetch: fetchFn, ...noWait }).near([])).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
