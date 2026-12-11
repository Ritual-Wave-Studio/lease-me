import { describe, expect, it } from "vitest";
import { mapConfig } from "./mapConfig";

describe("mapConfig", () => {
  it("con token de Mapbox usa Mapbox y su estilo claro (sus isócronas se muestran en su mapa)", () => {
    expect(mapConfig({ VITE_MAPBOX_TOKEN: "pk.x" })).toEqual({
      provider: "mapbox",
      token: "pk.x",
      style: "mapbox://styles/mapbox/light-v11",
    });
  });

  it("con token y un estilo propio de Mapbox respeta el estilo", () => {
    expect(mapConfig({ VITE_MAPBOX_TOKEN: "pk.x", VITE_MAP_STYLE: "mapbox://styles/yo/abc" }).style).toBe("mapbox://styles/yo/abc");
  });

  it("sin token sigue con MapLibre y OpenFreeMap", () => {
    expect(mapConfig({})).toEqual({ provider: "maplibre", style: "https://tiles.openfreemap.org/styles/positron" });
  });

  it("blank da el fondo liso sin red, con o sin token", () => {
    expect(mapConfig({ VITE_MAP_STYLE: "blank" })).toEqual({ provider: "maplibre", style: "blank" });
    expect(mapConfig({ VITE_MAP_STYLE: "blank", VITE_MAPBOX_TOKEN: "pk.x" }).provider).toBe("maplibre");
  });

  it("un token secreto (sk.) nunca va al navegador", () => {
    expect(mapConfig({ VITE_MAPBOX_TOKEN: "sk.secreto" }).provider).toBe("maplibre");
  });
});
