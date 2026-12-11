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
