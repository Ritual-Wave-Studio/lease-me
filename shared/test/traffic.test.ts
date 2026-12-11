import { describe, expect, it } from "vitest";
import { trafficCost, trafficLevel } from "../src/traffic";

describe("trafficLevel", () => {
  it("es ligero por debajo de 1.25", () => {
    expect(trafficLevel(24, 20)).toBe("light");
  });
  it("es moderado desde 1.25 y por debajo de 1.5", () => {
    expect(trafficLevel(25, 20)).toBe("moderate");
    expect(trafficLevel(29, 20)).toBe("moderate");
  });
  it("es pesado desde 1.5 y por debajo de 2.0", () => {
    expect(trafficLevel(30, 20)).toBe("heavy");
    expect(trafficLevel(39, 20)).toBe("heavy");
  });
  it("es muy pesado desde 2.0", () => {
    expect(trafficLevel(40, 20)).toBe("very_heavy");
  });
  it("no da nivel sin tiempo sin tráfico", () => {
    expect(trafficLevel(30, 0)).toBeNull();
    expect(trafficLevel(30, undefined)).toBeNull();
  });
});

describe("trafficCost", () => {
  it("es la diferencia entre hora pico y sin tráfico", () => {
    expect(trafficCost(39, 19)).toBe(20);
  });
  it("no existe sin tiempo sin tráfico", () => {
    expect(trafficCost(39, undefined)).toBeNull();
    expect(trafficCost(39, 0)).toBeNull();
  });
});
