import { describe, expect, it } from "vitest";
import { verify } from "../src/mission/verify";
import { sample } from "./helpers";

describe("verify", () => {
  it("el mismo anuncio en otro portal es duplicado y se queda el primero", () => {
    const a = sample({ price: 18000, m2: 64 });
    const b = sample({ price: 18000, m2: 64, source: "muestra_2" });
    const out = verify([a, b]);
    expect(out.issues.get(a.listing.id)).toBeUndefined();
    expect(out.issues.get(b.listing.id)).toMatchObject({ status: "duplicate" });
    expect(out.issues.get(b.listing.id)!.reason).toMatch(/mismo anuncio/);
    expect(out.unique.map((s) => s.listing.id)).toEqual([a.listing.id]);
  });

  it("mismo precio y m² en otra colonia no es duplicado", () => {
    const a = sample({ price: 18000, m2: 64 });
    const b = sample({ price: 18000, m2: 64, source: "muestra_2", colonia: "Álamos" });
    expect(verify([a, b]).issues.size).toBe(0);
  });

  it("muy por debajo de la mediana de su colonia es sospechoso y dice cuánto", () => {
    const normal = [1, 2, 3, 4, 5].map(() => sample({ price: 20000 }));
    const cheap = sample({ price: 8000 });
    const issue = verify([...normal, cheap]).issues.get(cheap.listing.id)!;
    expect(issue.status).toBe("suspicious");
    expect(issue.reason).toBe("Cuesta 60% menos que la mediana de la colonia.");
  });

  it("barato pero dentro de lo normal no es sospechoso", () => {
    const normal = [1, 2, 3, 4, 5].map(() => sample({ price: 20000 }));
    const fair = sample({ price: 15000 });
    expect(verify([...normal, fair]).issues.size).toBe(0);
  });

  it("pedir dinero antes de la visita es sospechoso aunque no haya mediana", () => {
    const bait = sample({ description: "Se pide el depósito antes de la visita para apartar." });
    const issue = verify([bait]).issues.get(bait.listing.id)!;
    expect(issue.status).toBe("suspicious");
    expect(issue.reason).toBe("Pide dinero antes de la visita.");
  });

  it("junta las dos razones", () => {
    const normal = [1, 2, 3, 4, 5].map(() => sample({ price: 20000 }));
    const bait = sample({ price: 8000, description: "Deposita el anticipo antes de visitar." });
    expect(verify([...normal, bait]).issues.get(bait.listing.id)!.reason).toBe(
      "Cuesta 60% menos que la mediana de la colonia y pide dinero antes de la visita.",
    );
  });

  it("la mediana no cuenta los duplicados", () => {
    // 4 normales + 1 duplicado: sin el duplicado no hay 5 anuncios, así que no hay mediana ni sospecha
    const normal = [1, 2, 3, 4].map((i) => sample({ price: 20000, m2: 60 + i }));
    const dup = { ...normal[0], listing: { ...normal[0].listing, id: "dup", source: "muestra_3" } };
    const cheap = sample({ price: 8000, colonia: "Otra", alcaldia: "Otra" });
    const out = verify([...normal, dup, cheap]);
    expect(out.issues.get("dup")!.status).toBe("duplicate");
    expect(out.issues.get(cheap.listing.id)).toBeUndefined();
  });
});
