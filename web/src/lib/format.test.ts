import { describe, expect, it } from "vitest";
import { minutes, money } from "./format";

describe("formato", () => {
  it("money pone signo y separador de miles", () => {
    expect(money(18000, "es")).toBe("$18,000");
    expect(money(950, "en")).toBe("$950");
  });
  it("money sin dato dice 'revisar en el anuncio' en el idioma activo", () => {
    expect(money(undefined, "es")).toBe("revisar en el anuncio");
    expect(money(null, "en")).toBe("check the listing");
    expect(money(Number.NaN, "es")).toBe("revisar en el anuncio");
  });
  it("minutes", () => {
    expect(minutes(39, "es")).toBe("39 min");
    expect(minutes(undefined, "es")).toBe("revisar en el anuncio");
    expect(minutes(null, "en")).toBe("check the listing");
  });
});
