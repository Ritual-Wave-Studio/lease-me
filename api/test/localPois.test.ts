import { describe, expect, it } from "vitest";
import { loadPlaces, localPois, type PlacesData } from "../src/adapters/localPois";
import type { PoiProvider } from "../src/ports";

const CATS = ["shop", "mall", "transit", "park", "pharmacy", "hospital", "school", "gym", "pet", "food"];
const home = { lat: 19.39, lng: -99.16 };
// 0.001° de latitud son unos 111 m.
const data: PlacesData = {
  fuente: "Overture Maps Foundation, places de prueba",
  categorias: CATS,
  lugares: [
    [19.391, -99.16, 0, "Súper cerca"],
    [19.393, -99.16, 0, "Súper medio"],
    [19.395, -99.16, 0, "Súper lejos"],
    [19.396, -99.16, 0, "Súper cuarto"],
    [19.402, -99.16, 0, "Súper fuera"], // 1.3 km: fuera del radio
    [19.39, -99.159, 3, "Parque"],
    [19.39, -99.161, 2, "Metro del archivo"],
  ],
};

describe("localPois", () => {
  it("da los 3 más cercanos de cada tipo a menos de 1.2 km, con minutos a pie", async () => {
    const [found] = await localPois({ data }).near([home]);
    const shops = found.filter((p) => p.category === "shop");
    expect(shops.map((p) => p.name)).toEqual(["Súper cerca", "Súper medio", "Súper lejos"]);
    expect(shops[0].walkMin).toBeGreaterThan(0);
    expect(found.find((p) => p.category === "park")?.name).toBe("Parque");
    expect(found.some((p) => p.name === "Súper fuera")).toBe(false);
  });

  it("con otro proveedor para transporte, toma de ahí el transporte y del archivo lo demás", async () => {
    const transit: PoiProvider = {
      label: "Mapbox",
      near: async (points) => points.map((p) => [{ category: "transit", name: "Metro de Mapbox", lat: p.lat, lng: p.lng, walkMin: 1 }]),
    };
    const provider = localPois({ data, transit });
    const [found] = await provider.near([home]);
    expect(found.filter((p) => p.category === "transit").map((p) => p.name)).toEqual(["Metro de Mapbox"]);
    expect(found.some((p) => p.category === "shop")).toBe(true);
    expect(provider.label).toMatch(/Overture/);
    expect(provider.label).toMatch(/Mapbox/);
  });

  it("si el de transporte falla, usa el transporte del archivo", async () => {
    const transit: PoiProvider = { label: "Mapbox", near: async () => { throw new Error("caído"); } };
    const [found] = await localPois({ data, transit }).near([home]);
    expect(found.filter((p) => p.category === "transit").map((p) => p.name)).toEqual(["Metro del archivo"]);
  });

  it("el archivo real trae lugares de los diez tipos", () => {
    const real = loadPlaces();
    expect(real.lugares.length).toBeGreaterThan(10_000);
    expect(new Set(real.lugares.map((l) => l[2])).size).toBe(10);
  });
});
