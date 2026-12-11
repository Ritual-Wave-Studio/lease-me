import type { Anchor } from "@leaseme/shared";
import { describe, expect, it } from "vitest";
import { circleZones } from "../src/adapters/circleZones";
import { inMultiPolygon } from "../src/geo";

const anchor = (id: string, lat: number, lng: number, mode: Anchor["mode"] = "car"): Anchor => ({
  id, label: id, kind: "work", lat, lng, arriveAt: "09:00", mode,
});
const provider = circleZones();

describe("circleZones", () => {
  it("con un ancla: dorada alrededor, azul en anillo, y todo marcado como aproximado", async () => {
    const z = await provider.zones([anchor("a1", 19.4, -99.16)], 30, 45);
    expect(inMultiPolygon({ lat: 19.4, lng: -99.16 }, z.gold)).toBe(true);
    expect(inMultiPolygon({ lat: 19.4, lng: -99.16 }, z.blue)).toBe(false);
    // unos 9 km al norte: fuera de la dorada (30 min) y dentro de la azul (45 min)
    expect(inMultiPolygon({ lat: 19.485, lng: -99.16 }, z.gold)).toBe(false);
    expect(inMultiPolygon({ lat: 19.485, lng: -99.16 }, z.blue)).toBe(true);
    expect(z.approximateAnchorIds).toEqual(["a1"]);
  });

  it("con dos anclas la dorada es la intersección", async () => {
    const z = await provider.zones([anchor("a1", 19.4, -99.16), anchor("a2", 19.4, -99.08)], 30, 45);
    expect(inMultiPolygon({ lat: 19.4, lng: -99.12 }, z.gold)).toBe(true);
    expect(inMultiPolygon({ lat: 19.4, lng: -99.2 }, z.gold)).toBe(false);
  });

  it("anclas demasiado lejos: sin dorada ni azul", async () => {
    const z = await provider.zones([anchor("a1", 19.4, -99.16), anchor("a2", 20.4, -99.16)], 30, 45);
    expect(z.gold).toBeNull();
    expect(z.blue).toBeNull();
  });

  it("dorada vacía pero azul no", async () => {
    // a 19 km: los círculos de 30 min no se tocan, los de 45 sí
    const z = await provider.zones([anchor("a1", 19.4, -99.16), anchor("a2", 19.571, -99.16)], 30, 45);
    expect(z.gold).toBeNull();
    expect(inMultiPolygon({ lat: 19.4855, lng: -99.16 }, z.blue)).toBe(true);
  });
});
