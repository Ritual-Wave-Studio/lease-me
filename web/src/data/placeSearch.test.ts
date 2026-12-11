import { describe, expect, it, vi } from "vitest";
import { createPlaceSearch } from "./placeSearch";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const feature = (name: string, address: string, lng: number, lat: number) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [lng, lat] },
  properties: { name, full_address: address, place_formatted: address },
});

describe("createPlaceSearch", () => {
  it("busca lugares por nombre en Mapbox, en español, en México y cerca de CDMX", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      json({ features: [feature("Torre Reforma", "Paseo de la Reforma 483, Cuauhtémoc, CDMX", -99.1756, 19.4235)] }),
    );
    const search = createPlaceSearch("pk.x", fetchMock)!;
    const places = await search("torre reforma");
    expect(places).toEqual([
      { name: "Torre Reforma", address: "Paseo de la Reforma 483, Cuauhtémoc, CDMX", lat: 19.4235, lng: -99.1756 },
    ]);
    const u = new URL(String(fetchMock.mock.calls[0][0]));
    expect(u.origin + u.pathname).toBe("https://api.mapbox.com/search/searchbox/v1/forward");
    expect(u.searchParams.get("q")).toBe("torre reforma");
    expect(u.searchParams.get("language")).toBe("es");
    expect(u.searchParams.get("country")).toBe("mx");
    expect(u.searchParams.get("proximity")).toBe("-99.1332,19.4326");
    expect(u.searchParams.get("access_token")).toBe("pk.x");
  });

  it("solo busca dentro de la CDMX y descarta lo que caiga fuera", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      json({
        features: [
          feature("Torre Reforma", "Cuauhtémoc, CDMX", -99.1756, 19.4235),
          feature("Plaza Satélite", "Naucalpan, Edomex", -99.236, 19.51),
          feature("Centro", "Guadalajara, Jalisco", -103.35, 20.67),
        ],
      }),
    );
    const places = await createPlaceSearch("pk.x", fetchMock)!("plaza");
    expect(places.map((p) => p.name)).toEqual(["Torre Reforma"]);
    const u = new URL(String(fetchMock.mock.calls[0][0]));
    expect(u.searchParams.get("bbox")).toBe("-99.365,19.048,-98.94,19.593");
  });

  it("pide 10 a Mapbox para que lo de fuera de la CDMX no deje la lista vacía, y muestra hasta 5", async () => {
    const outside = Array.from({ length: 5 }, (_, i) => feature(`Fuera ${i}`, "Naucalpan, Estado de México", -99.24, 19.47));
    const inside = Array.from({ length: 5 }, (_, i) => feature(`Dentro ${i}`, "Cuauhtémoc, Ciudad de México", -99.15, 19.42));
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(json({ features: [...outside, ...inside, feature("Dentro 5", "Cuauhtémoc, CDMX", -99.15, 19.42)] }));
    const places = await createPlaceSearch("pk.x", fetchMock)!("plaza");
    expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get("limit")).toBe("10");
    expect(places.map((p) => p.name)).toEqual(["Dentro 0", "Dentro 1", "Dentro 2", "Dentro 3", "Dentro 4"]);
  });

  it("menos de 3 letras no busca (cada búsqueda cuesta)", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    expect(await createPlaceSearch("pk.x", fetchMock)!("to")).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("si Mapbox falla avisa con un error claro", async () => {
    const search = createPlaceSearch("pk.x", async () => json({}, 401))!;
    await expect(search("torre reforma")).rejects.toThrow("No se pudo buscar el lugar");
  });

  it("descarta resultados sin coordenadas", async () => {
    const search = createPlaceSearch("pk.x", async () =>
      json({ features: [{ type: "Feature", geometry: null, properties: { name: "x" } }] }),
    )!;
    expect(await search("algo raro")).toEqual([]);
  });

  it("sin token público no hay búsqueda", () => {
    expect(createPlaceSearch(undefined)).toBeNull();
    expect(createPlaceSearch("sk.secreto")).toBeNull();
  });
});
