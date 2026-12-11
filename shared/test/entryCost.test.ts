import { describe, expect, it } from "vitest";
import { entryCost } from "../src/entryCost";

describe("entryCost", () => {
  it("es el primer mes más el depósito", () => {
    expect(entryCost({ price: 18000, deposit: 18000 })).toEqual({ amount: 36000, estimated: false });
    expect(entryCost({ price: 18000, deposit: 36000 })).toEqual({ amount: 54000, estimated: false });
  });
  it("estima un mes de depósito cuando el anuncio no lo dice", () => {
    expect(entryCost({ price: 18000 })).toEqual({ amount: 36000, estimated: true });
  });
});

describe("entryCost con depósito nulo", () => {
  it("un depósito null (JSON) cuenta como que el anuncio no lo dice", async () => {
    const { entryCost } = await import("../src/entryCost");
    expect(entryCost({ price: 15000, deposit: null as unknown as undefined })).toEqual({ amount: 30000, estimated: true });
  });
});
