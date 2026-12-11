import type { Card, MissionEvent } from "@leaseme/shared";
import { describe, expect, it } from "vitest";
import { memoryStore } from "../src/adapters/memoryStore";

const record = { missionId: "m1", anchors: [], criteria: {} as never };
const base = { missionId: "m1", at: 0, agent: "curator" as const };
const card = { id: "c1" } as Card;
const discarded = { listingId: "l9", title: "x", status: "duplicate" as const, reason: "r" };

describe("memoryStore", () => {
  it("una misión nueva está en curso y sin cartas", () => {
    const store = memoryStore();
    expect(store.has("m1")).toBe(false);
    expect(store.result("m1")).toBeNull();
    store.create(record);
    expect(store.has("m1")).toBe(true);
    expect(store.result("m1")).toEqual({ missionId: "m1", status: "running", cards: [], discarded: [] });
    expect(store.running()).toBe(1);
  });

  it("guarda las anclas y la ficha de cada misión, para poder repetirla", () => {
    const store = memoryStore();
    expect(store.record("m1")).toBeNull();
    store.create(record);
    expect(store.record("m1")).toEqual(record);
  });

  it("el resultado sale de los eventos, con las cartas de mayor a menor match", () => {
    const store = memoryStore();
    store.create(record);
    const low = { id: "c1", match: 60 } as Card;
    const high = { id: "c2", match: 90 } as Card;
    store.append({ ...base, seq: 1, type: "card_ready", payload: { card: low } });
    store.append({ ...base, seq: 2, type: "listing_discarded", payload: discarded });
    store.append({ ...base, seq: 3, type: "card_ready", payload: { card: high } });
    store.append({ ...base, seq: 4, type: "mission_done", payload: { cards: 2, discarded: 1 } });
    expect(store.result("m1")).toEqual({ missionId: "m1", status: "done", cards: [high, low], discarded: [discarded] });
    expect(store.events("m1").map((e) => e.seq)).toEqual([1, 2, 3, 4]);
    expect(store.running()).toBe(0);
  });

  it("un error deja la misión en error", () => {
    const store = memoryStore();
    store.create(record);
    store.append({ ...base, seq: 1, type: "mission_error", payload: { message: "x" } });
    expect(store.result("m1")!.status).toBe("error");
  });

  it("avisa a quien escucha hasta que deja de escuchar", () => {
    const store = memoryStore();
    store.create(record);
    const seen: MissionEvent[] = [];
    const stop = store.subscribe("m1", (e) => seen.push(e));
    store.append({ ...base, seq: 1, type: "card_ready", payload: { card } });
    stop();
    store.append({ ...base, seq: 2, type: "card_ready", payload: { card } });
    expect(seen.map((e) => e.seq)).toEqual([1]);
  });

  it("un oyente que falla no tumba la misión ni a los demás", () => {
    const store = memoryStore();
    store.create(record);
    const seen: number[] = [];
    store.subscribe("m1", () => {
      throw new Error("cliente roto");
    });
    store.subscribe("m1", (e) => seen.push(e.seq));
    expect(() => store.append({ ...base, seq: 1, type: "card_ready", payload: { card } })).not.toThrow();
    expect(seen).toEqual([1]);
  });

  it("olvida las misiones más viejas al pasar del límite", () => {
    const store = memoryStore({ maxMissions: 2 });
    for (const id of ["a", "b", "c"]) store.create({ ...record, missionId: id });
    expect(store.has("a")).toBe(false);
    expect(store.has("c")).toBe(true);
  });
});
