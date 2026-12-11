import { describe, expect, it } from "vitest";
import { en } from "./en";
import { es } from "./es";
import { t } from "./index";

describe("i18n", () => {
  it("español e inglés tienen las mismas llaves", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort());
  });

  it("sustituye variables", () => {
    expect(t("es", "blue_tradeoff", { savings: "$3,300", minutes: 17 })).toBe(
      "Ahorras $3,300 al mes a cambio de 17 min más por viaje",
    );
    expect(t("en", "blue_tradeoff", { savings: "$3,300", minutes: 17 })).toBe(
      "You save $3,300 a month for 17 more min per trip",
    );
  });

  it("ningún texto queda vacío", () => {
    for (const dict of [es, en]) {
      for (const value of Object.values(dict)) expect(value.trim()).not.toBe("");
    }
  });
});
