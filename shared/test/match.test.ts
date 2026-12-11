import { describe, expect, it } from "vitest";
import {
  commuteScore,
  comparablePrice,
  matchScore,
  mustCheck,
  nearbyScore,
  POI_CATEGORIES,
  niceScore,
  priceScore,
  type ChipFacts,
} from "../src/match";
import type { ChipId, ChipState, Poi } from "../src/types";

const chips = (over: Partial<Record<ChipId, ChipState>> = {}): Record<ChipId, ChipState> => ({
  pet_small: "off",
  pet_large: "off",
  furnished: "off",
  parking: "off",
  terrace: "off",
  elevator: "off",
  no_aval: "off",
  ...over,
});

const facts = (over: Partial<ChipFacts> = {}): ChipFacts => ({
  pet_small: "no_dice",
  pet_large: "no_dice",
  furnished: "no_dice",
  parking: "no_dice",
  terrace: "no_dice",
  elevator: "no_dice",
  no_aval: "no_dice",
  ...over,
});

const poi = (category: Poi["category"], walkMin: number): Poi => ({
  category,
  name: "x",
  lat: 0,
  lng: 0,
  walkMin,
});

describe("commuteScore", () => {
  it("vale 1 dentro del ideal", () => {
    expect(commuteScore(30, 30, 45)).toBe(1);
    expect(commuteScore(10, 30, 45)).toBe(1);
  });
  it("baja en línea recta entre el ideal y el máximo", () => {
    expect(commuteScore(37.5, 30, 45)).toBe(0.5);
  });
  it("vale 0 en el máximo o más", () => {
    expect(commuteScore(45, 30, 45)).toBe(0);
    expect(commuteScore(60, 30, 45)).toBe(0);
  });
});

describe("comparablePrice", () => {
  it("suma el mantenimiento cuando el anuncio lo dice", () => {
    expect(comparablePrice({ price: 18000, maintenance: 1500 })).toBe(19500);
  });
  it("usa solo la renta cuando no lo dice", () => {
    expect(comparablePrice({ price: 18000 })).toBe(18000);
  });
});

describe("priceScore", () => {
  it("promedia la mitad de presupuesto y la mitad de mediana", () => {
    expect(priceScore(17000, 20000, 17000)).toBeCloseTo(0.75);
    expect(priceScore(18500, 20000, 18500)).toBeCloseTo(0.5);
    expect(priceScore(16000, 20000, 20000)).toBeCloseTo(1);
    expect(priceScore(20000, 20000, 10000)).toBeCloseTo(0);
  });
  it("usa solo el presupuesto cuando no hay mediana", () => {
    expect(priceScore(18500, 20000, null)).toBeCloseTo(0.5);
  });
});

describe("nearbyScore", () => {
  it("cuenta categorías con un lugar a 10 min o menos, entre las 10 categorías", () => {
    expect(nearbyScore([poi("shop", 4), poi("park", 10), poi("food", 11)])).toBeCloseTo(2 / 10);
  });
  it("no cuenta dos veces la misma categoría", () => {
    expect(nearbyScore([poi("shop", 4), poi("shop", 6)])).toBeCloseTo(1 / 10);
  });
  it("cuentan farmacias, hospitales, escuelas, gimnasios y centros comerciales", () => {
    const all = POI_CATEGORIES.map((c) => poi(c, 5));
    expect(POI_CATEGORIES).toEqual(["shop", "mall", "transit", "park", "pharmacy", "hospital", "school", "gym", "pet", "food"]);
    expect(nearbyScore(all)).toBe(1);
    expect(nearbyScore([poi("pharmacy", 5), poi("hospital", 5), poi("school", 5), poi("gym", 5), poi("mall", 5)])).toBeCloseTo(0.5);
  });
  it("vale 0 sin lugares", () => {
    expect(nearbyScore([])).toBe(0);
  });
});

describe("niceScore", () => {
  it("es la parte de los 'me gustaría' que el anuncio cumple", () => {
    expect(
      niceScore(chips({ parking: "nice", terrace: "nice" }), facts({ parking: "yes" })),
    ).toBe(0.5);
  });
  it("vale 1 cuando no hay ninguno marcado", () => {
    expect(niceScore(chips({ parking: "must" }), facts())).toBe(1);
  });
});

describe("mustCheck", () => {
  it("excluye la carta cuando el anuncio dice que no cumple un indispensable", () => {
    expect(mustCheck(chips({ pet_large: "must" }), facts({ pet_large: "no" }))).toEqual({
      excluded: true,
      pending: [],
    });
  });
  it("deja pendiente el indispensable que el anuncio no dice", () => {
    expect(
      mustCheck(chips({ pet_large: "must", parking: "must" }), facts({ parking: "yes" })),
    ).toEqual({ excluded: false, pending: ["pet_large"] });
  });
});

describe("matchScore", () => {
  it("pondera 40, 25, 20 y 15 y redondea", () => {
    expect(matchScore({ commute: 1, price: 0.5, nearby: 0.5, nice: 1 })).toBe(78);
    expect(matchScore({ commute: 0, price: 0, nearby: 0, nice: 0 })).toBe(0);
    expect(matchScore({ commute: 1, price: 1, nearby: 1, nice: 1 })).toBe(100);
  });
});
