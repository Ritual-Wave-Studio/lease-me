import { describe, expect, it } from "vitest";
import type { BuscarAnunciosIn, JacobsAnuncio, LeerAnuncioIn, SenalesRiesgoIn } from "../agents/src/contrato-jacobs.ts";
import type { ClienteJacobs } from "../agents/src/jacobs.ts";
import { factsFromText, jacobsAgents } from "../src/adapters/jacobsAgents";
import type { Colonia } from "../src/ports";
import { criteria } from "./helpers";

const ROMA: Colonia = { name: "Roma Norte", alcaldia: "Cuauhtémoc", lat: 19.4195, lng: -99.1625 };

let n = 0;
function anuncio(over: Partial<JacobsAnuncio> = {}): JacobsAnuncio {
  n += 1;
  return {
    source: "inmuebles24",
    sourceId: `j${n}`,
    url: `https://example.com/j/${n}`,
    title: `Depa ${n}`,
    price: 18000,
    maintenance: null,
    deposit: null,
    m2: 70,
    beds: 2,
    baths: 1,
    parking: 1,
    colonia: "Roma Nte.",
    alcaldia: "Cuauhtemoc",
    street: null,
    description: `Departamento iluminado número ${n} con vista al parque`,
    phone: null,
    publisher: "Nombre De Alguien",
    publishedAt: null,
    petsAllowed: true,
    furnished: null,
    requiresAval: true,
    evidence: [
      { field: "petsAllowed", value: "true", quote: "Se aceptan mascotas" },
      { field: "requiresAval", value: "true", quote: "Se pide aval con propiedad" },
    ],
    ...over,
  };
}

interface Fake {
  jacobs: ClienteJacobs;
  searches: BuscarAnunciosIn[];
  reads: LeerAnuncioIn[];
  signals: SenalesRiesgoIn[];
}

function fake(opts: {
  byPortal?: Partial<Record<string, JacobsAnuncio[]>>;
  down?: boolean;
  detail?: (url: string) => JacobsAnuncio | null;
  fraudFor?: string;
}): Fake {
  const f: Fake = { searches: [], reads: [], signals: [], jacobs: null as unknown as ClienteJacobs };
  const down = { error: { codigo: "proveedor" as const, motivo: "sin respuesta", costo_usd: 0 } };
  f.jacobs = {
    buscarAnuncios: async (i) => {
      f.searches.push(i);
      if (opts.down) return down;
      return {
        anuncios: opts.byPortal?.[i.portal] ?? [],
        parcial: false,
        citas_descartadas: 0,
        provider_status: {},
        costo_usd: 0.01,
        url_listado: null,
      };
    },
    leerAnuncio: async (i) => {
      f.reads.push(i);
      return { anuncio: opts.detail?.(i.url) ?? null, parcial: false, citas_descartadas: 0, provider_status: {}, costo_usd: 0.01 };
    },
    senalesDeRiesgo: async (i) => {
      f.signals.push(i);
      const senales =
        opts.fraudFor && i.phone === opts.fraudFor
          ? [{ tipo: "reporte_fraude" as const, detalle: "foro", url: "https://example.com/foro", quote: "Este número pide depósito y desaparece" }]
          : [];
      return { senales, provider_status: {}, costo_usd: 0.01 };
    },
  };
  return f;
}

const meters = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
  Math.hypot((a.lat - b.lat) * 111_320, (a.lng - b.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180));

describe("jacobsAgents · buscador", () => {
  it("busca en los cuatro portales base con la ficha y sin Facebook si no se pide", async () => {
    const f = fake({ byPortal: { inmuebles24: [anuncio()] } });
    const { source } = jacobsAgents({ jacobs: f.jacobs, colonias: [ROMA] });
    await source.search(ROMA, criteria);
    expect(f.searches.map((s) => s.portal).sort()).toEqual(["inmuebles24", "lamudi", "pincali", "trovit", "vivanuncios"]);
    expect(f.searches[0]).toMatchObject({ colonia: "Roma Norte", alcaldia: "Cuauhtémoc" });
    expect(f.searches[0].filtros).toEqual({ max_price: 30000, beds: 2, baths: 1, min_m2: 50 });
  });

  it("convierte un anuncio de Jacobs al contrato de la misión, con datos y citas", async () => {
    const a = anuncio({ deposit: 18000, phone: "5512345678" });
    const { source } = jacobsAgents({ jacobs: fake({ byPortal: { inmuebles24: [a] } }).jacobs, colonias: [ROMA] });
    const [item] = await source.search(ROMA, criteria);
    expect(item.listing).toMatchObject({
      id: `inmuebles24:${a.sourceId}`,
      source: "inmuebles24",
      url: a.url,
      title: a.title,
      price: 18000,
      m2: 70,
      beds: 2,
      baths: 1,
      parking: 1,
      deposit: 18000,
      phone: "5512345678",
      colonia: "Roma Norte",
      alcaldia: "Cuauhtémoc",
      photos: [],
    });
    expect(item.listing.maintenance).toBeUndefined();
    expect(item.facts).toEqual({ pet_small: "yes", parking: "yes", no_aval: "no" });
    expect(item.quotes).toEqual({ pet_small: "Se aceptan mascotas", no_aval: "Se pide aval con propiedad" });
  });

  it("no pasa el nombre de quien publica y ubica el anuncio cerca del centro de la colonia", async () => {
    const { source } = jacobsAgents({ jacobs: fake({ byPortal: { lamudi: [anuncio({ source: "lamudi" })] } }).jacobs, colonias: [ROMA] });
    const [item] = await source.search(ROMA, criteria);
    expect(JSON.stringify(item)).not.toContain("Nombre De Alguien");
    expect(item.listing.publisher).toBeUndefined();
    expect(meters(item.listing, ROMA)).toBeLessThan(400);
  });

  it("deja fuera los anuncios sin precio, m², recámaras o baños", async () => {
    const ok = anuncio();
    const lista = [anuncio({ price: null }), anuncio({ m2: null }), anuncio({ beds: null }), anuncio({ baths: null }), ok];
    const { source } = jacobsAgents({ jacobs: fake({ byPortal: { pincali: lista } }).jacobs, colonias: [ROMA] });
    const found = await source.search(ROMA, criteria);
    expect(found.map((i) => i.listing.sourceId)).toEqual([ok.sourceId]);
  });

  it("deja fuera los anuncios de otro estado que el portal mezcla con la colonia", async () => {
    const ags = anuncio({
      source: "lamudi",
      title: "Departamento en zona centro, Aguascalientes.",
      colonia: "Zona Centro",
      alcaldia: null,
      evidence: [{ field: "colonia", value: "Zona Centro", quote: "Zona Centro, Aguascalientes, Aguascalientes" }],
    });
    const otroSinTitulo = anuncio({
      source: "lamudi",
      title: "Departamento en renta",
      colonia: "Centro",
      alcaldia: null,
      evidence: [{ field: "colonia", value: "Centro", quote: "Centro, Querétaro, Querétaro" }],
    });
    const naucalpan = anuncio({
      source: "lamudi",
      title: "Departamento en Satélite",
      colonia: "Ciudad Satélite",
      alcaldia: null,
      evidence: [{ field: "colonia", value: "Ciudad Satélite", quote: "Ciudad Satélite, Naucalpan de Juárez" }],
    });
    const enCalleDurango = anuncio({
      title: "Depa en calle Durango",
      colonia: "Roma Norte",
      evidence: [{ field: "colonia", value: "Roma Norte", quote: "Roma Norte, Cuauhtémoc" }],
    });
    const { source } = jacobsAgents({ jacobs: fake({ byPortal: { lamudi: [ags, otroSinTitulo, naucalpan], inmuebles24: [enCalleDurango] } }).jacobs, colonias: [ROMA] });
    const found = await source.search(ROMA, criteria);
    expect(found.map((i) => i.listing.sourceId)).toEqual([enCalleDurango.sourceId]);
  });

  it("si el investigador no responde, falla en vez de devolver una lista vacía", async () => {
    const { source } = jacobsAgents({ jacobs: fake({ down: true }).jacobs, colonias: [ROMA] });
    await expect(source.search(ROMA, criteria)).rejects.toThrow(/investigador/i);
  });

  it("declara sus colonias y un tope por misión", () => {
    const { source } = jacobsAgents({ jacobs: fake({}).jacobs, colonias: [ROMA] });
    expect(source.colonias()).toEqual([ROMA]);
    expect(source.maxColonias).toBe(6);
    expect(source.label).toMatch(/Jacobs/);
  });
});

describe("jacobsAgents · lector", () => {
  it("completa lo que faltaba con el detalle del anuncio", async () => {
    const a = anuncio({ petsAllowed: null, evidence: [] });
    const f = fake({
      byPortal: { inmuebles24: [a] },
      detail: () => ({ ...a, deposit: 36000, petsAllowed: false, evidence: [{ field: "petsAllowed", value: "false", quote: "No mascotas" }] }),
    });
    const { source } = jacobsAgents({ jacobs: f.jacobs, colonias: [ROMA] });
    const found = await source.search(ROMA, criteria);
    const [item] = await source.enrich!(found);
    expect(f.reads).toEqual([{ url: a.url, portal: "inmuebles24" }]);
    expect(item.listing.id).toBe(found[0].listing.id);
    expect(item.listing.deposit).toBe(36000);
    expect(item.facts.pet_small).toBe("no");
    expect(item.facts.pet_large).toBe("no");
    expect(item.quotes.pet_small).toBe("No mascotas");
    expect(item.listing).toMatchObject({ lat: found[0].listing.lat, lng: found[0].listing.lng });
  });
});

describe("jacobsAgents · lector en tandas", () => {
  it("no lee más de 6 páginas a la vez aunque haya muchos candidatos", async () => {
    const lista = Array.from({ length: 15 }, () => anuncio({ petsAllowed: null, evidence: [] }));
    const f = fake({ byPortal: { inmuebles24: lista } });
    let enCurso = 0;
    let maximo = 0;
    const leer = f.jacobs.leerAnuncio;
    f.jacobs.leerAnuncio = async (i) => {
      enCurso += 1;
      maximo = Math.max(maximo, enCurso);
      await new Promise((r) => setTimeout(r, 5));
      enCurso -= 1;
      return leer(i);
    };
    const { source } = jacobsAgents({ jacobs: f.jacobs, colonias: [ROMA] });
    const found = await source.search(ROMA, criteria);
    const out = await source.enrich!(found);
    expect(out).toHaveLength(15);
    expect(f.reads).toHaveLength(15);
    expect(maximo).toBeLessThanOrEqual(6);
    expect(maximo).toBeGreaterThan(1);
  });
});

describe("jacobsAgents · verificador", () => {
  it("marca el duplicado entre portales y se queda con el portal de mayor prioridad", async () => {
    const texto = "Hermoso departamento con balcón, cocina integral y mucha luz natural";
    const a = anuncio({ description: texto });
    const b = anuncio({ source: "vivanuncios", description: texto });
    const f = fake({ byPortal: { inmuebles24: [a], vivanuncios: [b] } });
    const { source, verifier } = jacobsAgents({ jacobs: f.jacobs, colonias: [ROMA] });
    const read = await source.search(ROMA, criteria);
    const { unique, issues } = await verifier.verify(read);
    expect(unique.map((i) => i.listing.id)).toEqual([`inmuebles24:${a.sourceId}`]);
    expect(issues.get(`vivanuncios:${b.sourceId}`)).toEqual({
      status: "duplicate",
      reason: `Duplicado de inmuebles24:${a.sourceId}.`,
    });
  });

  it("marca sospechoso por frase de riesgo y por reporte de fraude del teléfono", async () => {
    const frase = anuncio({ description: "Urge. Pago por adelantado para apartar, estoy fuera del país" });
    const fraude = anuncio({ phone: "5500000000" });
    const limpio = anuncio({ phone: "5511111111" });
    const f = fake({ byPortal: { inmuebles24: [frase, fraude, limpio] }, fraudFor: "5500000000" });
    const { source, verifier } = jacobsAgents({ jacobs: f.jacobs, colonias: [ROMA] });
    const read = await source.search(ROMA, criteria);
    const { unique, issues } = await verifier.verify(read);
    expect(unique).toHaveLength(3);
    expect(issues.get(`inmuebles24:${frase.sourceId}`)).toMatchObject({ status: "suspicious", reason: expect.stringMatching(/frase de riesgo/i) });
    expect(issues.get(`inmuebles24:${fraude.sourceId}`)).toMatchObject({ status: "suspicious", reason: expect.stringMatching(/reporte de fraude/i) });
    expect(issues.has(`inmuebles24:${limpio.sourceId}`)).toBe(false);
    expect(f.signals.map((s) => s.phone).sort()).toEqual(["5500000000", "5511111111"]);
  });
});

describe("jacobsAgents · anuncios incompletos", () => {
  const sinPrecio = (over: Partial<JacobsAnuncio> = {}) => anuncio({ source: "pincali", price: null, ...over });

  it("lee la página del anuncio para sacar el precio que el listado no trae, con su cita", async () => {
    const a = sinPrecio();
    const f = fake({
      byPortal: { pincali: [a] },
      detail: () => ({ ...a, price: 17500, evidence: [{ field: "price", value: "17500", quote: "$17,500 MXN al mes" }] }),
    });
    const { source } = jacobsAgents({ jacobs: f.jacobs, colonias: [ROMA] });
    const found = await source.search(ROMA, criteria);
    expect(f.reads).toEqual([{ url: a.url, portal: "pincali" }]);
    expect(found.map((i) => i.listing)).toMatchObject([{ id: `pincali:${a.sourceId}`, price: 17500, m2: 70 }]);
  });

  it("solo descarta el anuncio que sigue sin esos datos después de leerlo", async () => {
    const conDato = sinPrecio();
    const sinDato = sinPrecio();
    const f = fake({
      byPortal: { pincali: [conDato, sinDato] },
      detail: (url) => (url === conDato.url ? { ...conDato, price: 16000 } : { ...sinDato }),
    });
    const { source } = jacobsAgents({ jacobs: f.jacobs, colonias: [ROMA] });
    const found = await source.search(ROMA, criteria);
    expect(found.map((i) => i.listing.sourceId)).toEqual([conDato.sourceId]);
    expect(f.reads).toHaveLength(2);
  });

  it("no gasta una lectura en un anuncio que ya se sabe que no cumple la ficha", async () => {
    const f = fake({ byPortal: { pincali: [sinPrecio({ beds: 1 }), sinPrecio({ m2: 30 }), sinPrecio({ baths: 0 })] } });
    const { source } = jacobsAgents({ jacobs: f.jacobs, colonias: [ROMA] });
    expect(await source.search(ROMA, criteria)).toEqual([]);
    expect(f.reads).toEqual([]);
  });

  it("respeta el tope de lecturas por colonia", async () => {
    const lista = Array.from({ length: 6 }, () => sinPrecio());
    const f = fake({ byPortal: { pincali: lista }, detail: (url) => ({ ...lista.find((a) => a.url === url)!, price: 15000 }) });
    const { source } = jacobsAgents({ jacobs: f.jacobs, colonias: [ROMA], maxDetailReads: 2 });
    const found = await source.search(ROMA, criteria);
    expect(f.reads).toHaveLength(2);
    expect(found).toHaveLength(2);
  });

  it("el lector no vuelve a leer un anuncio cuya página ya se leyó", async () => {
    const a = sinPrecio();
    const f = fake({ byPortal: { pincali: [a] }, detail: () => ({ ...a, price: 17500 }) });
    const { source } = jacobsAgents({ jacobs: f.jacobs, colonias: [ROMA] });
    const found = await source.search(ROMA, criteria);
    await source.enrich!(found);
    expect(f.reads).toHaveLength(1);
  });

  it("si la lectura falla, el anuncio incompleto se descarta sin tumbar la búsqueda", async () => {
    const ok = anuncio();
    const f = fake({ byPortal: { inmuebles24: [ok], pincali: [sinPrecio()] } });
    f.jacobs.leerAnuncio = async () => ({ error: { codigo: "proveedor", motivo: "caído", costo_usd: 0 } });
    const { source } = jacobsAgents({ jacobs: f.jacobs, colonias: [ROMA] });
    const found = await source.search(ROMA, criteria);
    expect(found.map((i) => i.listing.sourceId)).toEqual([ok.sourceId]);
  });
});

describe("jacobsAgents · ubicación", () => {
  const ORIZABA = { lat: 19.4165, lng: -99.1585 }; // a unos 500 m del centro de la colonia
  const geocoder = (answer: (street: string) => { lat: number; lng: number } | null) => {
    const asked: { street: string; colonia: string }[] = [];
    return {
      asked,
      label: "de prueba",
      locate: async (q: { street: string; colonia: Colonia }) => {
        asked.push({ street: q.street, colonia: q.colonia.name });
        return answer(q.street);
      },
    };
  };

  it("con dirección, el anuncio se ubica donde dice el geocodificador", async () => {
    const g = geocoder(() => ORIZABA);
    const f = fake({ byPortal: { inmuebles24: [anuncio({ street: "Orizaba 101" })] } });
    const { source } = jacobsAgents({ jacobs: f.jacobs, colonias: [ROMA], geocoder: g });
    const [item] = await source.enrich!(await source.search(ROMA, criteria));
    expect(g.asked).toEqual([{ street: "Orizaba 101", colonia: "Roma Norte" }]);
    expect(item.listing).toMatchObject(ORIZABA);
  });

  it("usa la dirección que aparece hasta leer la página del anuncio", async () => {
    const a = anuncio({ street: null });
    const g = geocoder(() => ORIZABA);
    const f = fake({ byPortal: { inmuebles24: [a] }, detail: () => ({ ...a, street: "Orizaba 101" }) });
    const { source } = jacobsAgents({ jacobs: f.jacobs, colonias: [ROMA], geocoder: g });
    const [item] = await source.enrich!(await source.search(ROMA, criteria));
    expect(item.listing).toMatchObject(ORIZABA);
  });

  it("sin dirección no pregunta y deja el anuncio cerca del centro de la colonia", async () => {
    const g = geocoder(() => ORIZABA);
    const f = fake({ byPortal: { inmuebles24: [anuncio({ street: null })] } });
    const { source } = jacobsAgents({ jacobs: f.jacobs, colonias: [ROMA], geocoder: g });
    const [item] = await source.enrich!(await source.search(ROMA, criteria));
    expect(g.asked).toEqual([]);
    expect(meters(item.listing, ROMA)).toBeLessThan(400);
  });

  it("si la dirección no se encuentra, cae lejos de la colonia o el servicio falla, usa el centro de la colonia", async () => {
    const lejos = { lat: 19.7, lng: -99.0 };
    const g = geocoder((street) => {
      if (street === "Falla 1") throw new Error("sin red");
      return street === "Lejos 1" ? lejos : null;
    });
    const lista = [anuncio({ street: "Nada 1" }), anuncio({ street: "Lejos 1" }), anuncio({ street: "Falla 1" })];
    const f = fake({ byPortal: { inmuebles24: lista } });
    const { source } = jacobsAgents({ jacobs: f.jacobs, colonias: [ROMA], geocoder: g });
    const items = await source.enrich!(await source.search(ROMA, criteria));
    expect(g.asked).toHaveLength(3);
    for (const item of items) expect(meters(item.listing, ROMA)).toBeLessThan(400);
  });

  it("cachedAmong: una colonia está guardada si los tres portales base ya se buscaron con esa ficha", async () => {
    const asked: string[] = [];
    const base = fake({ byPortal: {} }).jacobs;
    const jacobs = {
      ...base,
      hasSearches: async (inputs: { portal: string; colonia: string; filtros: { max_price: number } }[]) => {
        asked.push(...inputs.map((i) => `${i.portal}|${i.colonia}|${i.filtros.max_price}`));
        return inputs.map((i) => i.colonia === "Roma Norte");
      },
    };
    const { source } = jacobsAgents({ jacobs, colonias: [ROMA] });
    expect(await source.cachedAmong!([ROMA, { ...ROMA, name: "Otra" }], criteria)).toEqual([true, false]);
    expect(asked.slice(0, 3)).toEqual(["inmuebles24", "vivanuncios", "pincali"].map((p) => `${p}|Roma Norte|${Math.round(criteria.maxPrice * 1.5)}`));
  });

  it("cachedAges: la edad de una colonia guardada es la de su portal base más viejo", async () => {
    const base = fake({ byPortal: {} }).jacobs;
    const ages: Record<string, number> = { inmuebles24: 1000, vivanuncios: 5000, pincali: 3000 };
    const jacobs = {
      ...base,
      hasSearches: async (inputs: { colonia: string }[]) => inputs.map(() => true),
      searchAges: async (inputs: { portal: string; colonia: string }[]) =>
        inputs.map((i) => (i.colonia === "Roma Norte" ? ages[i.portal]! : i.portal === "pincali" ? null : 10)),
    };
    const { source } = jacobsAgents({ jacobs, colonias: [ROMA] });
    expect(await source.cachedAges!([ROMA, { ...ROMA, name: "Otra" }], criteria)).toEqual([5000, null]);
  });

  it("pide 30 anuncios por portal y, al refrescar, vuelve a pagar la búsqueda", async () => {
    const f = fake({ byPortal: {} });
    const refreshed: string[] = [];
    const jacobs = { ...f.jacobs, refrescarAnuncios: async (i: Parameters<ClienteJacobs["buscarAnuncios"]>[0]) => { refreshed.push(i.portal); return f.jacobs.buscarAnuncios(i); } };
    const { source } = jacobsAgents({ jacobs, colonias: [ROMA] });
    await source.search(ROMA, criteria);
    expect(f.searches[0]!.max).toBe(30);
    expect(refreshed).toEqual([]);
    await source.search(ROMA, criteria, { refresh: true });
    expect(refreshed).toEqual(["inmuebles24", "vivanuncios", "pincali", "lamudi", "trovit"].slice(0, refreshed.length));
    expect(refreshed.length).toBeGreaterThanOrEqual(3);
  });

  it("sin caché delante del investigador, no hay cachedAmong", () => {
    const { source } = jacobsAgents({ jacobs: fake({ byPortal: {} }).jacobs, colonias: [ROMA] });
    expect(source.cachedAmong).toBeUndefined();
  });
});

describe("deseos desde el título", () => {
  it("si el campo no lo dice pero el título sí, la carta lo toma del título", async () => {
    const a = anuncio({ title: "Depa amueblado pet friendly en Roma", furnished: null, petsAllowed: null });
    const { source } = jacobsAgents({ jacobs: fake({ byPortal: { inmuebles24: [a] } }).jacobs, colonias: [ROMA] });
    const [item] = await source.search(ROMA, criteria);
    expect(item.facts).toMatchObject({ furnished: "yes", pet_small: "yes" });
  });
});

describe("factsFromText", () => {
  it("lee deseos del título y del texto del listado", () => {
    const { facts } = factsFromText("Depa amueblado pet friendly con terraza y elevador, sin aval");
    expect(facts).toMatchObject({ furnished: "yes", pet_small: "yes", terrace: "yes", elevator: "yes", no_aval: "yes" });
  });
  it("entiende las negaciones comunes", () => {
    const { facts } = factsFromText("No se aceptan mascotas. Sin amueblar. Requiere aval");
    expect(facts).toMatchObject({ pet_small: "no", pet_large: "no", furnished: "no", no_aval: "no" });
  });
  it("semi amueblado no cuenta como amueblado y lo que no se menciona no se inventa", () => {
    const { facts } = factsFromText("Departamento semi amueblado en Narvarte");
    expect(facts.furnished).toBeUndefined();
    expect(Object.keys(facts)).toEqual([]);
  });
  it("planta baja cuenta como elevador o planta baja, y guarda la frase como cita", () => {
    const { facts, quotes } = factsFromText("Casa en planta baja con jardín");
    expect(facts).toMatchObject({ elevator: "yes", terrace: "yes" });
    expect(quotes.elevator).toMatch(/planta baja/i);
  });
});
