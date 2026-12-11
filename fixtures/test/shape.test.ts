import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  entryCost,
  matchScore,
  worstAnchor,
  zoneFor,
  type Anchor,
  type Card,
  type Criteria,
  type MissionEvent,
  type MissionResult,
  type Zones,
} from "@leaseme/shared";

interface Demo {
  anchors: Anchor[];
  criteria: Criteria;
  zones: Zones;
  events: MissionEvent[];
  result: MissionResult;
}

const demo: Demo = JSON.parse(readFileSync(join(__dirname, "..", "mission-demo.json"), "utf8"));
const { cards, discarded } = demo.result;

describe("misión grabada", () => {
  it("trae 6 cartas: 4 doradas y 2 azules", () => {
    expect(cards).toHaveLength(6);
    expect(cards.filter((c) => c.zone === "gold")).toHaveLength(4);
    expect(cards.filter((c) => c.zone === "blue")).toHaveLength(2);
  });

  it("trae un descartado por cada razón", () => {
    expect(discarded.map((d) => d.status).sort()).toEqual([
      "duplicate",
      "must_not_met",
      "out_of_zone",
      "suspicious",
    ]);
  });

  it("tiene un ancla en auto y otra en transporte", () => {
    expect(demo.anchors.map((a) => a.mode).sort()).toEqual(["car", "transit"]);
  });

  it.each(cards.map((c) => [c.id, c] as const))("%s es coherente con las reglas", (_id, c: Card) => {
    expect(c.match).toBe(matchScore(c.matchParts));
    const worst = worstAnchor(c.commutes);
    expect(worst).not.toBeNull();
    expect(c.zone).toBe(zoneFor(worst!.minutes, demo.criteria.idealMin, demo.criteria.maxMin));
    expect(c.entryCost).toEqual(entryCost(c.listing));
    expect(c.listing.price + (c.listing.maintenance ?? 0)).toBeLessThanOrEqual(demo.criteria.maxPrice);
    for (const anchor of demo.anchors) {
      expect(c.commutes.some((x) => x.anchorId === anchor.id && x.direction === "to")).toBe(true);
    }
    for (const x of c.commutes) {
      if (x.mode === "car") {
        expect(x.freeFlowMinutes).toBeGreaterThan(0);
        expect(x.trafficLevel).toBeDefined();
      } else {
        expect(x.freeFlowMinutes).toBeUndefined();
        expect(x.trafficLevel).toBeUndefined();
      }
    }
    expect(c.message.length).toBeGreaterThan(40);
    expect(c.messageEn).toMatch(/^Hello/);
  });

  it("cubre los casos de 'no dice'", () => {
    expect(cards.some((c) => c.listing.deposit === undefined)).toBe(true);
    expect(cards.some((c) => c.listing.maintenance === undefined)).toBe(true);
    expect(cards.some((c) => c.pending.length > 0)).toBe(true);
    expect(cards.some((c) => c.zoneShifted)).toBe(true);
    expect(cards.some((c) => c.median === null)).toBe(true);
  });

  it("tiene los eventos en orden, sin huecos, y termina con mission_done", () => {
    expect(demo.events.map((e) => e.seq)).toEqual(demo.events.map((_, i) => i + 1));
    const times = demo.events.map((e) => e.at);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(demo.events[0].type).toBe("mission_started");
    expect(demo.events.at(-1)!.type).toBe("mission_done");
    expect(demo.events.at(-1)!.at).toBeGreaterThanOrEqual(30000);
    expect(demo.events.at(-1)!.at).toBeLessThanOrEqual(45000);
  });

  it("los eventos reproducen el resultado", () => {
    const ready = demo.events.flatMap((e) => (e.type === "card_ready" ? [e.payload.card] : []));
    expect(ready.map((c) => c.id).sort()).toEqual(cards.map((c) => c.id).sort());
    expect(ready.find((c) => c.id === cards[0].id)).toEqual(cards[0]);
    const dropped = demo.events.flatMap((e) => (e.type === "listing_discarded" ? [e.payload] : []));
    expect(dropped).toEqual(discarded);
    const done = demo.events.at(-1)!;
    expect(done.type === "mission_done" && done.payload).toEqual({ cards: 6, discarded: 4 });
  });

  it("trae zonas dorada y azul y marca como aproximada el ancla en transporte", () => {
    expect(demo.zones.gold?.type).toBe("MultiPolygon");
    expect(demo.zones.blue?.type).toBe("MultiPolygon");
    const transit = demo.anchors.find((a) => a.mode === "transit")!;
    expect(demo.zones.approximateAnchorIds).toEqual([transit.id]);
  });
});
