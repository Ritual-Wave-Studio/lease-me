import { describe, expect, it } from "vitest";
import { blueComparison, worstAnchor, zoneFor } from "../src/zones";
import { card, commute, listing } from "./helpers";

describe("zoneFor", () => {
  it("es dorada dentro del ideal", () => {
    expect(zoneFor(30, 30, 45)).toBe("gold");
  });
  it("es azul entre el ideal y el máximo", () => {
    expect(zoneFor(31, 30, 45)).toBe("blue");
    expect(zoneFor(45, 30, 45)).toBe("blue");
  });
  it("queda fuera arriba del máximo", () => {
    expect(zoneFor(46, 30, 45)).toBe("out");
  });
});

describe("worstAnchor", () => {
  it("es el trayecto de ida más largo", () => {
    expect(
      worstAnchor([
        commute({ anchorId: "a1", minutes: 22 }),
        commute({ anchorId: "a2", minutes: 39 }),
        commute({ anchorId: "a1", direction: "from", minutes: 50 }),
      ]),
    ).toEqual({ anchorId: "a2", minutes: 39 });
  });
  it("no existe sin trayectos de ida", () => {
    expect(worstAnchor([])).toBeNull();
    expect(worstAnchor([commute({ direction: "from" })])).toBeNull();
  });
});

describe("blueComparison", () => {
  const blue = card({
    id: "b",
    zone: "blue",
    listing: listing({ price: 14700 }),
    commutes: [commute({ minutes: 39 })],
  });
  const goldBest = card({
    id: "g1",
    match: 90,
    listing: listing({ price: 18000 }),
    commutes: [commute({ minutes: 22 })],
  });
  const goldCheap = card({
    id: "g2",
    match: 80,
    listing: listing({ price: 15000 }),
    commutes: [commute({ minutes: 20 })],
  });

  it("compara contra la carta dorada de mayor match", () => {
    expect(blueComparison(blue, [goldCheap, blue, goldBest])).toEqual({
      savingsPerMonth: 3300,
      extraMinutes: 17,
    });
  });
  it("no existe cuando no hay cartas doradas", () => {
    expect(blueComparison(blue, [blue])).toBeNull();
  });
});
