import { describe, expect, it } from "vitest";
import { haversineMeters, walkMinutes } from "../src/walk";

describe("walkMinutes", () => {
  it("camina 80 m por minuto", () => {
    expect(walkMinutes(800)).toBe(10);
    expect(walkMinutes(400)).toBe(5);
  });
  it("redondea hacia arriba", () => {
    expect(walkMinutes(100)).toBe(2);
  });
});

describe("haversineMeters", () => {
  it("es 0 entre el mismo punto", () => {
    const p = { lat: 19.4326, lng: -99.1332 };
    expect(haversineMeters(p, p)).toBe(0);
  });
  it("mide cerca de 1 km para 0.009 grados de latitud", () => {
    expect(
      haversineMeters({ lat: 19.4326, lng: -99.1332 }, { lat: 19.4416, lng: -99.1332 }),
    ).toBeCloseTo(1000, -2);
  });
});
