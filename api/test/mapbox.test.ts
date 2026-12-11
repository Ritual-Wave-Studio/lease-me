import type { Anchor } from "@leaseme/shared";
import { describe, expect, it, vi } from "vitest";
import { mapboxRoutes, mapboxZones, nextWeekday } from "../src/adapters/mapbox";
import { inMultiPolygon } from "../src/geo";
import type { RouteProvider } from "../src/ports";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const home = { lat: 19.41, lng: -99.17 };
const work = { lat: 19.43, lng: -99.14 };
// Martes 15-dic-2026 a las 10:00 de CDMX
const now = () => Date.parse("2026-12-11T16:00:00Z");

const fallbackRoutes: RouteProvider = { label: "estimación", route: async () => ({ minutes: 99, freeFlowMinutes: 50 }) };

describe("nextWeekday", () => {
  it("da la fecha del siguiente martes en CDMX, para medir un día hábil típico", () => {
    expect(nextWeekday(now(), 2)).toBe("2026-12-15");
  });
});

describe("mapboxRoutes", () => {
  it("en auto mide con tráfico (driving-traffic) y sin tráfico (driving) con salida en día hábil", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (url) =>
      String(url).includes("driving-traffic")
        ? json({ code: "Ok", routes: [{ duration: 40 * 60 }] })
        : json({ code: "Ok", routes: [{ duration: 25 * 60 }] }),
    );
    const r = mapboxRoutes({ token: "sk.x", fetch: fetchMock, now, fallback: fallbackRoutes });
    const out = await r.route({ from: home, to: work, mode: "car", departAt: "18:30" });
    expect(out).toEqual({ minutes: 40, freeFlowMinutes: 25 });
    const traffic = new URL(String(fetchMock.mock.calls.find(([u]) => String(u).includes("driving-traffic"))![0]));
    expect(traffic.pathname).toBe("/directions/v5/mapbox/driving-traffic/-99.17,19.41;-99.14,19.43");
    expect(traffic.searchParams.get("depart_at")).toBe("2026-12-15T18:30");
    expect(traffic.searchParams.get("access_token")).toBe("sk.x");
  });

  it("con hora de llegada calcula la salida hacia atrás con el tiempo medido", async () => {
    const departs: string[] = [];
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      const u = new URL(String(url));
      if (u.pathname.includes("driving-traffic")) departs.push(u.searchParams.get("depart_at")!);
      return json({ code: "Ok", routes: [{ duration: 45 * 60 }] });
    });
    const r = mapboxRoutes({ token: "t", fetch: fetchMock, now, fallback: fallbackRoutes });
    const out = await r.route({ from: home, to: work, mode: "car", arriveAt: "09:00" });
    expect(out.minutes).toBe(45);
    expect(departs[0]).toBe("2026-12-15T08:30"); // primera suposición: 30 min
    expect(departs.at(-1)).toBe("2026-12-15T08:15"); // ajustada con los 45 medidos
  });

  it("a pie y en bici usa sus perfiles; en transporte público se queda con la estimación", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(json({ code: "Ok", routes: [{ duration: 600 }] }));
    const r = mapboxRoutes({ token: "t", fetch: fetchMock, now, fallback: fallbackRoutes });
    expect(await r.route({ from: home, to: work, mode: "walk", arriveAt: "09:00" })).toEqual({ minutes: 10 });
    expect(String(fetchMock.mock.calls[0][0])).toContain("/mapbox/walking/");
    fetchMock.mockClear();
    expect((await r.route({ from: home, to: work, mode: "transit", arriveAt: "09:00" })).minutes).toBe(99);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("si Mapbox falla o no encuentra ruta, usa la estimación", async () => {
    const down = mapboxRoutes({ token: "t", fetch: async () => { throw new Error("red"); }, now, fallback: fallbackRoutes });
    expect((await down.route({ from: home, to: work, mode: "car", departAt: "18:00" })).minutes).toBe(99);
    const none = mapboxRoutes({ token: "t", fetch: async () => json({ code: "NoRoute", routes: [] }), now, fallback: fallbackRoutes });
    expect((await none.route({ from: home, to: work, mode: "car", departAt: "18:00" })).minutes).toBe(99);
  });

  it("si falla solo el tiempo sin tráfico, conserva el tiempo con tráfico medido", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (url) =>
      String(url).includes("driving-traffic") ? json({ code: "Ok", routes: [{ duration: 40 * 60 }] }) : json({}, 500),
    );
    const r = mapboxRoutes({ token: "t", fetch: fetchMock, now, fallback: fallbackRoutes });
    const out = await r.route({ from: home, to: work, mode: "car", departAt: "18:30" });
    expect(out.minutes).toBe(40);
    expect(out.freeFlowMinutes).toBe(40); // la estimación (50) no puede pasar del tiempo con tráfico
  });

  it("la semana siguiente vuelve a medir: la fecha es parte de la consulta", async () => {
    let t = now();
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(json({ code: "Ok", routes: [{ duration: 600 }] }));
    const r = mapboxRoutes({ token: "t", fetch: fetchMock, now: () => t, fallback: fallbackRoutes });
    await r.route({ from: home, to: work, mode: "car", departAt: "18:00" });
    const calls = fetchMock.mock.calls.length;
    t += 7 * 86_400_000;
    await r.route({ from: home, to: work, mode: "car", departAt: "18:00" });
    expect(fetchMock.mock.calls.length).toBeGreaterThan(calls);
  });

  it("recuerda la misma consulta para no pagarla dos veces", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(json({ code: "Ok", routes: [{ duration: 600 }] }));
    const r = mapboxRoutes({ token: "t", fetch: fetchMock, now, fallback: fallbackRoutes });
    await r.route({ from: home, to: work, mode: "walk", departAt: "18:00" });
    await r.route({ from: home, to: work, mode: "walk", departAt: "18:00" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

const anchor = (id: string, lat: number, lng: number, mode: Anchor["mode"] = "car"): Anchor => ({
  id, label: id, kind: "work", lat, lng, arriveAt: "09:00", mode,
});
const square = (lat: number, lng: number, d: number) => [[
  [lng - d, lat - d], [lng + d, lat - d], [lng + d, lat + d], [lng - d, lat + d], [lng - d, lat - d],
]];
const iso = (lat: number, lng: number) =>
  json({
    type: "FeatureCollection",
    features: [
      { properties: { contour: 45 }, geometry: { type: "Polygon", coordinates: square(lat, lng, 0.1) } },
      { properties: { contour: 30 }, geometry: { type: "Polygon", coordinates: square(lat, lng, 0.05) } },
    ],
  });
describe("mapboxZones", () => {
  it("pide isócronas con tráfico a la hora pico y arma dorada y azul", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => iso(19.4, -99.16));
    const z = await mapboxZones({ token: "pk.x", fetch: fetchMock, now }).zones([anchor("a1", 19.4, -99.16)], 30, 45);
    const u = new URL(String(fetchMock.mock.calls[0][0]));
    expect(u.pathname).toBe("/isochrone/v1/mapbox/driving-traffic/-99.16,19.4");
    expect(u.searchParams.get("contours_minutes")).toBe("30,45");
    expect(u.searchParams.get("polygons")).toBe("true");
    expect(u.searchParams.get("depart_at")).toBe("2026-12-15T08:30");
    expect(inMultiPolygon({ lat: 19.4, lng: -99.16 }, z.gold)).toBe(true);
    expect(inMultiPolygon({ lat: 19.48, lng: -99.16 }, z.gold)).toBe(false);
    expect(inMultiPolygon({ lat: 19.48, lng: -99.16 }, z.blue)).toBe(true);
    expect(z.approximateAnchorIds).toEqual([]);
  });

  it("con dos anclas la dorada es la intersección", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (url) =>
      String(url).includes("-99.16,19.4") ? iso(19.4, -99.16) : iso(19.4, -99.08),
    );
    const z = await mapboxZones({ token: "t", fetch: fetchMock, now })
      .zones([anchor("a1", 19.4, -99.16), anchor("a2", 19.4, -99.08)], 30, 45);
    expect(inMultiPolygon({ lat: 19.4, lng: -99.12 }, z.gold)).toBe(true);
    expect(inMultiPolygon({ lat: 19.4, lng: -99.2 }, z.gold)).toBe(false);
  });

  it("transporte público y fallos de Mapbox van con círculo y se marcan aproximados", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => { throw new Error("red"); });
    const z = await mapboxZones({ token: "t", fetch: fetchMock, now })
      .zones([anchor("a1", 19.4, -99.16, "transit"), anchor("a2", 19.4, -99.15)], 30, 45);
    expect([...z.approximateAnchorIds].sort()).toEqual(["a1", "a2"]);
    expect(inMultiPolygon({ lat: 19.4, lng: -99.155 }, z.gold)).toBe(true);
  });

  it("un máximo de más de 60 min no cabe en una isócrona: la dorada sale de Mapbox y la azul de un círculo aproximado", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => iso(19.4, -99.16));
    const z = await mapboxZones({ token: "t", fetch: fetchMock, now }).zones([anchor("a1", 19.4, -99.16)], 30, 120);
    expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get("contours_minutes")).toBe("30");
    expect(inMultiPolygon({ lat: 19.4, lng: -99.16 }, z.gold)).toBe(true);
    // A 120 min en auto el círculo llega mucho más lejos que el cuadro de prueba de 0.1°.
    expect(inMultiPolygon({ lat: 19.6, lng: -99.16 }, z.blue)).toBe(true);
    expect(z.approximateAnchorIds).toEqual(["a1"]);
  });

  it("si hasta el ideal pasa de 60 min, todo va con círculos", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const z = await mapboxZones({ token: "t", fetch: fetchMock, now }).zones([anchor("a1", 19.4, -99.16)], 70, 120);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(z.approximateAnchorIds).toEqual(["a1"]);
    expect(inMultiPolygon({ lat: 19.4, lng: -99.16 }, z.gold)).toBe(true);
  });
});
