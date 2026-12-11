import { describe, expect, it } from "vitest";
import type { JacobsAnuncio } from "../agents/src/contrato-jacobs.ts";
import type { ClienteJacobs } from "../agents/src/jacobs.ts";
import { parsePincaliPrice, pincaliPrice } from "../src/adapters/pincaliPrice";

const anuncio = (over: Partial<JacobsAnuncio> = {}): JacobsAnuncio =>
  ({
    source: "pincali",
    sourceId: "3tjus",
    url: "https://www.pincali.com/en/home/loft-3tjus",
    title: "Loft",
    price: null,
    m2: 46,
    beds: 1,
    baths: 1,
    colonia: "Portales Sur",
    evidence: [{ field: "price", value: "no_dice", apiSource: "pincali" }],
    ...over,
  }) as JacobsAnuncio;

function fakeJacobs(list: JacobsAnuncio[]): ClienteJacobs {
  return {
    buscarAnuncios: async () => ({ anuncios: list, parcial: false, citas_descartadas: 0, provider_status: {}, costo_usd: 0.01 }) as never,
    leerAnuncio: async () => ({ anuncio: list[0], parcial: false, citas_descartadas: 0, provider_status: {}, costo_usd: 0.01 }) as never,
    senalesDeRiesgo: async () => ({ senales: [], provider_status: {}, costo_usd: 0 }),
  };
}

const page = (body: string) => async () => new Response(`<html><body>${body}</body></html>`, { status: 200 });
const search = { colonia: "Portales Sur", portal: "pincali", filtros: { max_price: 20000 } } as never;

describe("parsePincaliPrice", () => {
  it("toma el primer precio en pesos de la página", () => {
    expect(parsePincaliPrice('<div class="price">$10,000 MXN</div><a>$18,000 MXN</a>')).toEqual({ price: 10000, quote: "$10,000 MXN" });
  });
  it("sin precio en pesos da nulo", () => {
    expect(parsePincaliPrice("<p>Precio a consultar</p>")).toBeNull();
  });
});

describe("pincaliPrice", () => {
  it("rellena el precio de un anuncio de Pincali que llegó sin precio, con su cita", async () => {
    const jacobs = pincaliPrice(fakeJacobs([anuncio()]), { fetch: page("<b>$10,000 MXN</b>") });
    const out = await jacobs.buscarAnuncios(search);
    if ("error" in out) throw new Error("no esperado");
    expect(out.anuncios[0].price).toBe(10000);
    expect(out.anuncios[0].evidence).toContainEqual({ field: "price", value: "10000", quote: "$10,000 MXN", apiSource: "pincali" });
    expect(out.anuncios[0].evidence.some((e) => e.field === "price" && e.value === "no_dice")).toBe(false);
  });

  it("no toca anuncios de otros portales ni los que ya traen precio", async () => {
    let calls = 0;
    const fetch = async () => {
      calls += 1;
      return new Response("$9,000 MXN");
    };
    const list = [anuncio({ source: "inmuebles24", price: null }), anuncio({ price: 15000 })];
    const out = await pincaliPrice(fakeJacobs(list), { fetch }).buscarAnuncios(search);
    if ("error" in out) throw new Error("no esperado");
    expect(out.anuncios.map((a) => a.price)).toEqual([null, 15000]);
    expect(calls).toBe(0);
  });

  it("si la página falla, el anuncio queda como venía", async () => {
    const fetch = async () => {
      throw new Error("red");
    };
    const out = await pincaliPrice(fakeJacobs([anuncio()]), { fetch }).buscarAnuncios(search);
    if ("error" in out) throw new Error("no esperado");
    expect(out.anuncios[0].price).toBeNull();
  });

  it("también rellena al leer un anuncio y recuerda la página ya leída", async () => {
    let calls = 0;
    const fetch = async () => {
      calls += 1;
      return new Response("$12,500 MXN");
    };
    const jacobs = pincaliPrice(fakeJacobs([anuncio()]), { fetch });
    const read = await jacobs.leerAnuncio({ url: anuncio().url, portal: "pincali" });
    if ("error" in read) throw new Error("no esperado");
    expect(read.anuncio?.price).toBe(12500);
    await jacobs.buscarAnuncios(search);
    expect(calls).toBe(1);
  });

  it("solo pide páginas de pincali.com", async () => {
    let calls = 0;
    const fetch = async () => {
      calls += 1;
      return new Response("$1 MXN");
    };
    const out = await pincaliPrice(fakeJacobs([anuncio({ url: "https://evil.example/pincali.com" })]), { fetch }).buscarAnuncios(search);
    if ("error" in out) throw new Error("no esperado");
    expect(out.anuncios[0].price).toBeNull();
    expect(calls).toBe(0);
  });
});
