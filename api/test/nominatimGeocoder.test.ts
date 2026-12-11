import { describe, expect, it } from "vitest";
import { nominatimGeocoder } from "../src/adapters/nominatimGeocoder";
import type { Colonia } from "../src/ports";

const ROMA: Colonia = { name: "Roma Norte", alcaldia: "Cuauhtémoc", lat: 19.4195, lng: -99.1625 };

function setup(body: unknown, status = 200) {
  const calls: { url: URL; headers: Record<string, string> }[] = [];
  const waits: number[] = [];
  let clock = 1000;
  const geocoder = nominatimGeocoder({
    fetch: async (url, init) => {
      calls.push({ url: new URL(url), headers: init.headers });
      return new Response(JSON.stringify(body), { status });
    },
    now: () => clock,
    wait: async (ms) => {
      waits.push(ms);
      clock += ms;
    },
  });
  return { geocoder, calls, waits };
}

describe("nominatimGeocoder", () => {
  it("pregunta por calle, colonia y alcaldía dentro de México, acotado a la zona de la colonia", async () => {
    const { geocoder, calls } = setup([{ lat: "19.4165", lon: "-99.1585" }]);
    const point = await geocoder.locate({ street: "Orizaba 101", colonia: ROMA });
    expect(point).toEqual({ lat: 19.4165, lng: -99.1585 });
    const { url, headers } = calls[0];
    expect(url.origin + url.pathname).toBe("https://nominatim.openstreetmap.org/search");
    expect(url.searchParams.get("q")).toBe("Orizaba 101, Roma Norte, Cuauhtémoc, Ciudad de México");
    expect(url.searchParams.get("format")).toBe("jsonv2");
    expect(url.searchParams.get("limit")).toBe("1");
    expect(url.searchParams.get("countrycodes")).toBe("mx");
    expect(url.searchParams.get("bounded")).toBe("1");
    const [x1, y1, x2, y2] = url.searchParams.get("viewbox")!.split(",").map(Number);
    expect(x1).toBeLessThan(ROMA.lng);
    expect(x2).toBeGreaterThan(ROMA.lng);
    expect(Math.min(y1, y2)).toBeLessThan(ROMA.lat);
    expect(Math.max(y1, y2)).toBeGreaterThan(ROMA.lat);
    expect(headers["User-Agent"]).toMatch(/leaseme/);
  });

  it("sin resultados, con respuesta rara o con error del servicio devuelve nulo", async () => {
    expect(await setup([]).geocoder.locate({ street: "X 1", colonia: ROMA })).toBeNull();
    expect(await setup([{ lat: "abc", lon: "1" }]).geocoder.locate({ street: "X 1", colonia: ROMA })).toBeNull();
    expect(await setup({ error: "x" }, 503).geocoder.locate({ street: "X 1", colonia: ROMA })).toBeNull();
  });

  it("no repite la misma pregunta y deja al menos un segundo entre consultas", async () => {
    const { geocoder, calls, waits } = setup([{ lat: "19.4165", lon: "-99.1585" }]);
    await geocoder.locate({ street: "Orizaba 101", colonia: ROMA });
    await geocoder.locate({ street: "Orizaba 101", colonia: ROMA });
    expect(calls).toHaveLength(1);
    await geocoder.locate({ street: "Tonalá 20", colonia: ROMA });
    expect(calls).toHaveLength(2);
    expect(waits.at(-1)).toBeGreaterThanOrEqual(1000);
  });
});
