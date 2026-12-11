import { describe, expect, it } from "vitest";
import { catalogSource } from "../src/adapters/catalogSource";
import { criteria } from "./helpers";

const source = catalogSource();

async function all() {
  const lists = await Promise.all(source.colonias().map((c) => source.search(c, criteria)));
  return lists.flat();
}

describe("catalogSource", () => {
  it("conoce al menos 20 colonias de CDMX con su alcaldía y ubicación", () => {
    const colonias = source.colonias();
    expect(colonias.length).toBeGreaterThanOrEqual(20);
    for (const c of colonias) {
      expect(c.alcaldia).not.toBe("");
      expect(c.lat).toBeGreaterThan(19.2);
      expect(c.lat).toBeLessThan(19.6);
      expect(c.lng).toBeGreaterThan(-99.35);
      expect(c.lng).toBeLessThan(-99.0);
    }
  });

  it("cada colonia trae al menos 5 anuncios, suyos y con datos completos", async () => {
    for (const colonia of source.colonias()) {
      const found = await source.search(colonia, criteria);
      expect(found.length).toBeGreaterThanOrEqual(5);
      for (const { listing } of found) {
        expect(listing.colonia).toBe(colonia.name);
        expect(listing.alcaldia).toBe(colonia.alcaldia);
        expect(listing.price).toBeGreaterThan(3000);
        expect(listing.m2).toBeGreaterThan(20);
        expect(listing.beds).toBeGreaterThanOrEqual(1);
        expect(Math.abs(listing.lat - colonia.lat)).toBeLessThan(0.01);
      }
    }
  });

  it("los ids no se repiten y la búsqueda es determinista", async () => {
    const first = await all();
    expect(new Set(first.map((s) => s.listing.id)).size).toBe(first.length);
    expect(await all()).toEqual(first);
  });

  it("es de muestra y anónimo: sin teléfonos, correos, fotos ni portales reales", async () => {
    const text = JSON.stringify(await all());
    expect(text).not.toMatch(/\b\d{2}[\s-]?\d{4}[\s-]?\d{4}\b/);
    expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    expect(text).not.toMatch(/inmuebles24|lamudi|vivanuncios|pincali|trovit/i);
    expect(text).not.toMatch(/"phone"/);
    for (const { listing } of await all()) {
      expect(listing.photos).toEqual([]);
      expect(listing.url).toMatch(/^https:\/\/example\.com\//);
    }
  });

  it("cada dato que afirma trae su cita", async () => {
    for (const { facts, quotes } of await all()) {
      for (const [chip, value] of Object.entries(facts)) {
        if (value !== "no_dice") expect(quotes[chip as keyof typeof quotes], chip).toBeTruthy();
      }
    }
  });

  it("incluye casos para el verificador: un duplicado entre portales y uno demasiado barato", async () => {
    const listings = (await all()).map((s) => s.listing);
    const key = (l: (typeof listings)[number]) => `${l.colonia}|${l.price}|${l.m2}`;
    const seen = new Map<string, string>();
    let duplicate = false;
    for (const l of listings) {
      if (seen.has(key(l)) && seen.get(key(l)) !== l.source) duplicate = true;
      seen.set(key(l), l.source);
    }
    expect(duplicate).toBe(true);
    expect(listings.some((l) => /antes de la visita/i.test(l.description))).toBe(true);
  });
});
