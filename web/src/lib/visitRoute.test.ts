import { describe, expect, it } from "vitest";
import { card, listing } from "../test/cards";
import { nextSaturdayAt10, visitRoute } from "./visitRoute";

describe("visitRoute", () => {
  it("empieza por la de mayor match y sigue con la más cercana", () => {
    const far = card({ id: "far", match: 70, listing: listing({ lat: 19.5, lng: -99.1 }) });
    const top = card({ id: "top", match: 90, listing: listing({ lat: 19.38, lng: -99.17 }) });
    const near = card({ id: "near", match: 60, listing: listing({ lat: 19.381, lng: -99.171 }) });
    expect(visitRoute([far, top, near]).map((c) => c.id)).toEqual(["top", "near", "far"]);
  });
  it("sin cartas no hay ruta, y no cambia la lista original", () => {
    expect(visitRoute([])).toEqual([]);
    const list = [card({ id: "a", match: 1 }), card({ id: "b", match: 2 })];
    visitRoute(list);
    expect(list.map((c) => c.id)).toEqual(["a", "b"]);
  });
});

describe("nextSaturdayAt10", () => {
  it("da el sábado siguiente a las 10:00 hora local", () => {
    const d = nextSaturdayAt10(new Date(2026, 11, 10, 19, 0)); // jueves
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 11, 12, 10, 0]);
  });
  it("en sábado da el de la semana siguiente", () => {
    expect(nextSaturdayAt10(new Date(2026, 11, 12, 8, 0)).getDate()).toBe(19);
  });
});
