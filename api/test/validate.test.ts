import { describe, expect, it } from "vitest";
import { parseCriteria } from "../src/http/validate";
import { criteria } from "./helpers";

describe("parseCriteria", () => {
  it("acepta evitar colonias muy violentas; si no viene, queda apagado", () => {
    expect(parseCriteria({ ...criteria, avoidHighCrime: true }).avoidHighCrime).toBe(true);
    expect(parseCriteria(criteria).avoidHighCrime).toBeFalsy();
  });
  it("rechaza un valor que no es sí o no", () => {
    expect(() => parseCriteria({ ...criteria, avoidHighCrime: "sí" })).toThrow(/avoidHighCrime/);
  });
});
