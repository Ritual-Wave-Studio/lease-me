import { haversineMeters } from "@leaseme/shared";
import { describe, expect, it } from "vitest";
import { circle, inMultiPolygon, toMinutes, toHHMM } from "../src/geo";

const center = { lat: 19.4, lng: -99.16 };

describe("circle", () => {
  it("devuelve un anillo cerrado cuyos puntos quedan al radio pedido", () => {
    const ring = circle(center, 2000);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    for (const [lng, lat] of ring) {
      expect(haversineMeters(center, { lat, lng })).toBeGreaterThan(1960);
      expect(haversineMeters(center, { lat, lng })).toBeLessThan(2040);
    }
  });
});

describe("inMultiPolygon", () => {
  const disk: GeoJSON.MultiPolygon = { type: "MultiPolygon", coordinates: [[circle(center, 2000)]] };
  const ringShape: GeoJSON.MultiPolygon = {
    type: "MultiPolygon",
    coordinates: [[circle(center, 2000), circle(center, 1000)]],
  };

  it("está dentro en el centro y fuera lejos", () => {
    expect(inMultiPolygon(center, disk)).toBe(true);
    expect(inMultiPolygon({ lat: 19.5, lng: -99.16 }, disk)).toBe(false);
  });

  it("respeta los huecos", () => {
    expect(inMultiPolygon(center, ringShape)).toBe(false);
    expect(inMultiPolygon({ lat: 19.4135, lng: -99.16 }, ringShape)).toBe(true);
  });

  it("sin polígono no hay nada dentro", () => {
    expect(inMultiPolygon(center, null)).toBe(false);
  });
});

describe("horas", () => {
  it("convierte entre HH:MM y minutos, sin salirse del día", () => {
    expect(toMinutes("09:05")).toBe(545);
    expect(toHHMM(545)).toBe("09:05");
    expect(toHHMM(-20)).toBe("23:40");
    expect(toHHMM(1450)).toBe("00:10");
  });
});
