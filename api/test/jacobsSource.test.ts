import { describe, expect, it } from "vitest";
import { jacobsSource } from "../src/adapters/jacobsSource";
import type { Colonia } from "../src/ports";
import { criteria } from "./helpers";

// Jacobs falso: responde por portal con lo que diga `porPortal`. Sin red.
function jacobsFalso(porPortal: Record<string, unknown>) {
  const pedidos: any[] = [];
  return {
    pedidos,
    cliente: {
      async buscarAnuncios(i: any) {
        pedidos.push(i);
        return (porPortal[i.portal] ?? { anuncios: [], parcial: false, citas_descartadas: 0, provider_status: {}, costo_usd: 0 }) as any;
      },
      async leerAnuncio() {
        return { error: { codigo: "entrada", motivo: "no se usa", costo_usd: 0 } } as any;
      },
      async senalesDeRiesgo() {
        return { error: { codigo: "entrada", motivo: "no se usa", costo_usd: 0 } } as any;
      },
    },
  };
}

const ROMA: Colonia = { name: "Roma Sur", alcaldia: "Cuauhtémoc", lat: 19.407, lng: -99.162 };

function anuncio(over: Record<string, unknown> = {}) {
  return {
    source: "inmuebles24", sourceId: "77", url: "https://www.inmuebles24.com/x-77.html",
    title: "Depa con terraza", price: 18500, maintenance: 900, deposit: null, m2: 70, beds: 2, baths: 1, parking: 1,
    colonia: "Roma Sur", alcaldia: null, street: null, description: "Se aceptan mascotas", phone: null,
    publisher: null, publishedAt: null, petsAllowed: true, furnished: null, requiresAval: true,
    evidence: [
      { field: "price", value: "18500", quote: "$18,500 MN", apiSource: "inmuebles24" },
      { field: "petsAllowed", value: "true", quote: "Se aceptan mascotas", apiSource: "inmuebles24" },
      { field: "requiresAval", value: "true", quote: "Se requiere aval", apiSource: "inmuebles24" },
    ],
    ...over,
  };
}

const salida = (anuncios: unknown[]) => ({
  anuncios, parcial: false, citas_descartadas: 0, provider_status: {}, costo_usd: 0.004,
});

describe("jacobsSource", () => {
  it("convierte un anuncio de Jacobs en un anuncio de la misión, con hechos y citas", async () => {
    const { cliente } = jacobsFalso({ inmuebles24: salida([anuncio()]) });
    const [item] = await jacobsSource({ jacobs: cliente, facebook: false }).search(ROMA, criteria);
    expect(item.listing.id).toBe("inmuebles24:77");
    expect(item.listing.price).toBe(18500);
    expect(item.listing.maintenance).toBe(900);
    expect(item.listing.colonia).toBe("Roma Sur");
    expect(item.listing.alcaldia).toBe("Cuauhtémoc");
    expect(item.facts.pet_small).toBe("yes");
    expect(item.facts.no_aval).toBe("no");
    expect(item.facts.parking).toBe("yes");
    expect(item.quotes.pet_small).toBe("Se aceptan mascotas");
    expect(item.quotes.no_aval).toBe("Se requiere aval");
    // Sin coordenadas del anuncio: cerca del centro de la colonia.
    expect(Math.abs(item.listing.lat - ROMA.lat)).toBeLessThan(0.005);
    expect(Math.abs(item.listing.lng - ROMA.lng)).toBeLessThan(0.005);
  });

  it("descarta los anuncios sin precio: no se puede comparar con el presupuesto", async () => {
    const { cliente } = jacobsFalso({ pincali: salida([anuncio({ source: "pincali", sourceId: "1", price: null })]) });
    expect(await jacobsSource({ jacobs: cliente, facebook: false }).search(ROMA, criteria)).toEqual([]);
  });

  it("lo que el anuncio no dice de recámaras, baños o m² no lo deja fuera", async () => {
    const { cliente } = jacobsFalso({ lamudi: salida([anuncio({ source: "lamudi", beds: null, baths: null, m2: null })]) });
    const [item] = await jacobsSource({ jacobs: cliente, facebook: false }).search(ROMA, criteria);
    expect(item.listing.beds).toBe(criteria.beds);
    expect(item.listing.baths).toBe(criteria.baths);
    expect(item.listing.m2).toBe(criteria.minM2);
    expect(item.listing.description).toContain("no lo dice");
  });

  it("pide a Jacobs con el presupuesto y lo básico de la ficha", async () => {
    const falso = jacobsFalso({});
    await jacobsSource({ jacobs: falso.cliente, facebook: false }).search(ROMA, criteria);
    expect(falso.pedidos.length).toBeGreaterThan(0);
    expect(falso.pedidos[0].filtros).toEqual({ max_price: 20000, beds: 2, baths: 1, min_m2: 50 });
    expect(falso.pedidos[0].alcaldia).toBe("Cuauhtémoc");
  });

  it("si Jacobs falla no lanza: la colonia queda sin anuncios", async () => {
    const { cliente } = jacobsFalso({
      inmuebles24: { error: { codigo: "proveedor", motivo: "caído", costo_usd: 0 } },
    });
    await expect(jacobsSource({ jacobs: cliente, facebook: false }).search(ROMA, criteria)).resolves.toEqual([]);
  });

  it("conoce las mismas colonias que el catálogo y se declara como fuente real", () => {
    const source = jacobsSource({ jacobs: jacobsFalso({}).cliente, facebook: false });
    expect(source.colonias().length).toBeGreaterThanOrEqual(20);
    expect(source.label).toMatch(/Jacobs/);
  });
});
