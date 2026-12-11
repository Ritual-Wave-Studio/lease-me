import { describe, expect, it } from "vitest";
import { estimateRoutes, reachMeters } from "../src/adapters/estimateRoutes";

const home = { lat: 19.386, lng: -99.167 };
const work = { lat: 19.428, lng: -99.163 };
const routes = estimateRoutes();

describe("estimateRoutes", () => {
  it("en auto da tiempo con tráfico y sin tráfico, y el primero nunca es menor", async () => {
    const r = await routes.route({ from: home, to: work, mode: "car", arriveAt: "09:00" });
    expect(r.freeFlowMinutes).toBeGreaterThan(0);
    expect(r.minutes).toBeGreaterThanOrEqual(r.freeFlowMinutes!);
    expect(Number.isInteger(r.minutes)).toBe(true);
  });

  it("fuera de hora pico el auto va casi sin tráfico", async () => {
    const peak = await routes.route({ from: home, to: work, mode: "car", arriveAt: "09:00" });
    const night = await routes.route({ from: home, to: work, mode: "car", arriveAt: "03:00" });
    expect(night.minutes).toBeLessThan(peak.minutes);
    expect(night.minutes).toBe(night.freeFlowMinutes);
  });

  it("en transporte, bici y a pie no hay tiempo sin tráfico", async () => {
    for (const mode of ["transit", "bike", "walk"] as const) {
      const r = await routes.route({ from: home, to: work, mode, arriveAt: "09:00" });
      expect(r.freeFlowMinutes).toBeUndefined();
      expect(r.minutes).toBeGreaterThan(0);
    }
  });

  it("es determinista y más lejos tarda más", async () => {
    const q = { from: home, to: work, mode: "car", arriveAt: "09:00" } as const;
    expect(await routes.route(q)).toEqual(await routes.route(q));
    const far = await routes.route({ ...q, from: { lat: 19.3, lng: -99.2 } });
    expect(far.minutes).toBeGreaterThan((await routes.route(q)).minutes);
  });

  it("el alcance sin tráfico es coherente con el tiempo estimado", async () => {
    // Un punto justo al alcance de 30 min en auto debe tardar unos 30 min sin tráfico.
    const meters = reachMeters("car", 30);
    const to = { lat: home.lat + meters / 111320, lng: home.lng };
    const r = await routes.route({ from: home, to, mode: "car", arriveAt: "03:00" });
    expect(Math.abs(r.freeFlowMinutes! - 30)).toBeLessThanOrEqual(1);
    expect(reachMeters("transit", 5)).toBe(0);
  });
});
