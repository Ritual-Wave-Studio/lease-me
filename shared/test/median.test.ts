import { describe, expect, it } from "vitest";
import { medianFor } from "../src/median";
import { listing } from "./helpers";

const inColonia = (prices: number[], colonia = "Del Valle", alcaldia = "Benito Juárez") =>
  prices.map((price, i) => listing({ id: `${colonia}-${i}`, price, colonia, alcaldia }));

describe("medianFor", () => {
  it("usa la colonia cuando tiene 5 anuncios o más", () => {
    const all = inColonia([10000, 12000, 14000, 16000, 18000]);
    expect(medianFor(all[0], all)).toEqual({ amount: 14000, scope: "colonia" });
  });

  it("promedia los dos centrales cuando el número es par", () => {
    const all = inColonia([10000, 12000, 14000, 16000, 18000, 20000]);
    expect(medianFor(all[0], all)).toEqual({ amount: 15000, scope: "colonia" });
  });

  it("cae a la alcaldía cuando la colonia tiene menos de 5", () => {
    const all = [
      ...inColonia([10000, 11000, 12000, 13000]),
      ...inColonia([20000, 22000], "Narvarte"),
    ];
    expect(medianFor(all[0], all)).toEqual({ amount: 12500, scope: "alcaldia" });
  });

  it("no da mediana cuando tampoco hay 5 en la alcaldía", () => {
    const all = [...inColonia([10000, 11000, 12000]), ...inColonia([20000], "Narvarte")];
    expect(medianFor(all[0], all)).toBeNull();
  });

  it("no mezcla anuncios de otra alcaldía", () => {
    const all = [
      ...inColonia([10000, 11000, 12000, 13000]),
      ...inColonia([30000, 31000, 32000], "Roma Norte", "Cuauhtémoc"),
    ];
    expect(medianFor(all[0], all)).toBeNull();
  });

  it("compara renta más mantenimiento", () => {
    const all = inColonia([10000, 12000, 14000, 16000, 18000]).map((l) => ({
      ...l,
      maintenance: 1000,
    }));
    expect(medianFor(all[0], all)).toEqual({ amount: 15000, scope: "colonia" });
  });
});
