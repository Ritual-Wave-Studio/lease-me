import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import demo from "@leaseme/fixtures";
import type { MissionEvent } from "@leaseme/shared";
import { createFixtureClient } from "./fixtureClient";

const total = demo.events.length;
const lastAt = demo.events[total - 1].at;

describe("fixtureClient", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("devuelve las zonas grabadas", async () => {
    const zones = await createFixtureClient().getZones([], 30, 45);
    expect(zones).toEqual(demo.zones);
  });

  it("inicia la misión grabada y devuelve su resultado", async () => {
    const client = createFixtureClient();
    const { missionId } = await client.startMission([], demo.criteria as never);
    expect(missionId).toBe("demo");
    expect(await client.getResult(missionId)).toEqual(demo.result);
  });

  it("entrega los eventos en orden respetando sus tiempos", () => {
    const seen: MissionEvent[] = [];
    createFixtureClient().streamEvents("demo", (e) => seen.push(e), () => {});
    expect(seen.map((e) => e.seq)).toEqual([1]);
    vi.advanceTimersByTime(600);
    expect(seen.map((e) => e.seq)).toEqual([1, 2]);
    vi.advanceTimersByTime(lastAt);
    expect(seen.map((e) => e.seq)).toEqual(demo.events.map((e) => e.seq));
  });

  it("con speed 10 termina en la décima parte del tiempo", () => {
    const seen: MissionEvent[] = [];
    createFixtureClient({ speed: 10 }).streamEvents("demo", (e) => seen.push(e), () => {});
    vi.advanceTimersByTime(lastAt / 10 - 100);
    expect(seen.length).toBeLessThan(total);
    vi.advanceTimersByTime(100);
    expect(seen).toHaveLength(total);
  });

  it("pausa y continúa sin repetir ni saltar eventos", () => {
    const seen: MissionEvent[] = [];
    const stream = createFixtureClient().streamEvents("demo", (e) => seen.push(e), () => {});
    vi.advanceTimersByTime(5000);
    const before = seen.length;
    stream.pause();
    vi.advanceTimersByTime(60000);
    expect(seen).toHaveLength(before);
    stream.resume();
    vi.advanceTimersByTime(lastAt);
    expect(seen.map((e) => e.seq)).toEqual(demo.events.map((e) => e.seq));
  });

  it("no entrega nada después de cerrar", () => {
    const seen: MissionEvent[] = [];
    const stream = createFixtureClient().streamEvents("demo", (e) => seen.push(e), () => {});
    vi.advanceTimersByTime(3000);
    const before = seen.length;
    stream.close();
    stream.resume();
    vi.advanceTimersByTime(lastAt);
    expect(seen).toHaveLength(before);
  });
});
