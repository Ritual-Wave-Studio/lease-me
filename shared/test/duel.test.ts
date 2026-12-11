import { describe, expect, it } from "vitest";
import { avalFact, duel, type CriterionId } from "../src/duel";
import { card, commute, listing } from "./helpers";

const poi = (category: "shop" | "park" | "food", walkMin: number) => ({ category, name: category, lat: 0, lng: 0, walkMin });
const row = (result: ReturnType<typeof duel>, id: CriterionId) => result.rows.find((r) => r.id === id);
const none = { a: "no_dice", b: "no_dice" } as const;

describe("duel", () => {
  it("en precio, trayecto, entrada y pendientes gana el menor", () => {
    const a = card({
      listing: listing({ price: 15000 }),
      commutes: [commute({ minutes: 20 })],
      entryCost: { amount: 30000, estimated: false },
      pending: [],
    });
    const b = card({
      listing: listing({ price: 18000 }),
      commutes: [commute({ minutes: 35 })],
      entryCost: { amount: 36000, estimated: true },
      pending: ["no_aval"],
    });
    const result = duel(a, b, {}, none);
    for (const id of ["price", "commute", "entry", "pending"] as const) expect(row(result, id)?.winner).toBe("a");
    expect(row(result, "price")).toMatchObject({ a: 15000, b: 18000 });
    expect(row(result, "pending")).toMatchObject({ a: 0, b: 1 });
  });

  it("el precio compara renta más mantenimiento cuando el anuncio lo dice", () => {
    const a = card({ listing: listing({ price: 15000, maintenance: 2500 }) });
    const b = card({ listing: listing({ price: 17000 }) });
    expect(row(duel(a, b, {}, none), "price")).toMatchObject({ a: 17500, b: 17000, winner: "b" });
  });

  it("en vida cerca y metros gana el mayor", () => {
    const a = card({ listing: listing({ m2: 50 }), pois: [poi("shop", 5), poi("park", 9), poi("food", 12)] });
    const b = card({ listing: listing({ m2: 70 }), pois: [poi("shop", 5)] });
    const result = duel(a, b, {}, none);
    expect(row(result, "nearby")).toMatchObject({ a: 2, b: 1, winner: "a" });
    expect(row(result, "m2")).toMatchObject({ winner: "b" });
  });

  it("el tráfico solo se compara si las dos tienen un trayecto de ida en auto con tiempo sin tráfico", () => {
    const car = (minutes: number, free: number) => card({ commutes: [commute({ minutes, freeFlowMinutes: free })] });
    const result = duel(car(40, 20), car(30, 22), {}, none);
    expect(row(result, "traffic")).toMatchObject({ a: 20, b: 8, winner: "b" });
    expect(row(duel(car(40, 20), card({ commutes: [commute({ mode: "transit" })] }), {}, none), "traffic")).toBeUndefined();
    expect(row(duel(car(40, 20), card({ commutes: [commute({ minutes: 30 })] }), {}, none), "traffic")).toBeUndefined();
    expect(
      row(duel(car(40, 20), card({ commutes: [commute({ direction: "from", minutes: 30, freeFlowMinutes: 20 })] }), {}, none), "traffic"),
    ).toBeUndefined();
  });

  it("sin aval: gana la que no lo pide; iguales o con un 'no dice' es empate", () => {
    const a = card();
    const b = card();
    expect(row(duel(a, b, {}, { a: "yes", b: "no" }), "no_aval")?.winner).toBe("a");
    expect(row(duel(a, b, {}, { a: "no", b: "yes" }), "no_aval")?.winner).toBe("b");
    expect(row(duel(a, b, {}, { a: "yes", b: "yes" }), "no_aval")?.winner).toBe("tie");
    expect(row(duel(a, b, {}, { a: "no", b: "no" }), "no_aval")?.winner).toBe("tie");
    expect(row(duel(a, b, {}, { a: "yes", b: "no_dice" }), "no_aval")?.winner).toBe("tie");
    expect(row(duel(a, b, {}, { a: "no_dice", b: "no" }), "no_aval")?.winner).toBe("tie");
  });

  it("cada fila da 1 punto, medio a cada una en empate, y el doble si pesa 2", () => {
    const a = card({ listing: listing({ price: 15000 }) });
    const b = card({ listing: listing({ price: 18000 }) });
    // Solo precio difiere: a gana 1 y las otras 6 filas empatan (3 y 3).
    expect(duel(a, b, {}, none).score).toEqual([4, 3]);
    expect(duel(a, b, { price: 2 }, none).score).toEqual([5, 3]);
    expect(duel(a, b, { m2: 2 }, none).score).toEqual([4.5, 3.5]);
    expect(row(duel(a, b, { price: 2 }, none), "price")?.weight).toBe(2);
  });

  it("con puntos empatados gana la de mayor match; con el mismo match es empate", () => {
    expect(duel(card({ match: 70 }), card({ match: 80 }), {}, none).winner).toBe("b");
    expect(duel(card({ match: 80 }), card({ match: 80 }), {}, none)).toMatchObject({ winner: "tie", score: [3.5, 3.5] });
  });

  it("ejemplo completo: 4.5 a 2.5", () => {
    const a = card({
      match: 60,
      listing: listing({ price: 15000, m2: 50 }),
      commutes: [commute({ minutes: 20 })],
      pois: [poi("shop", 5), poi("park", 8)],
      pending: [],
      entryCost: { amount: 30000, estimated: false },
    });
    const b = card({
      match: 90,
      listing: listing({ price: 18000, m2: 70 }),
      commutes: [commute({ minutes: 35 })],
      pois: [poi("shop", 5)],
      pending: [],
      entryCost: { amount: 28000, estimated: false },
    });
    const result = duel(a, b, {}, { a: "no_dice", b: "yes" });
    expect(result.rows.map((r) => [r.id, r.winner])).toEqual([
      ["price", "a"],
      ["commute", "a"],
      ["nearby", "a"],
      ["m2", "b"],
      ["pending", "tie"],
      ["no_aval", "tie"],
      ["entry", "b"],
    ]);
    expect(result.score).toEqual([4, 3]);
    expect(duel(a, { ...b, pending: ["terrace"] }, {}, { a: "no_dice", b: "yes" })).toMatchObject({
      score: [4.5, 2.5],
      winner: "a",
    });
  });
});

describe("avalFact", () => {
  it("lee la evidencia de 'sin aval' y sin evidencia es 'no dice'", () => {
    expect(avalFact(card({ evidence: [{ field: "no_aval", value: "yes" }] }))).toBe("yes");
    expect(avalFact(card({ evidence: [{ field: "no_aval", value: "no" }] }))).toBe("no");
    expect(avalFact(card({ evidence: [{ field: "no_aval", value: "no_dice" }] }))).toBe("no_dice");
    expect(avalFact(card())).toBe("no_dice");
    expect(avalFact(card({ evidence: [{ field: "no_aval", value: "quizá" }] }))).toBe("no_dice");
  });
});
