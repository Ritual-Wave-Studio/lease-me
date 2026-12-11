import type { MissionEvent, Poi, Zones } from "@leaseme/shared";
import { describe, expect, it } from "vitest";
import { memoryStore } from "../src/adapters/memoryStore";
import { circle } from "../src/geo";
import { cardDetails, readCardDetail } from "../src/mission/detail";
import { runMission, type MissionDeps } from "../src/mission/runner";
import type { Colonia, ListingArchive, RouteQuery, SourceListing } from "../src/ports";
import { anchors, criteria, sample } from "./helpers";

const NARVARTE: Colonia = { name: "Narvarte Poniente", alcaldia: "Benito Juárez", lat: 19.39, lng: -99.16 };
const LEJOS: Colonia = { name: "Lejos", alcaldia: "Otra", lat: 19.6, lng: -99.0 };

const disk = (radius: number): GeoJSON.MultiPolygon => ({
  type: "MultiPolygon",
  coordinates: [[circle({ lat: 19.39, lng: -99.16 }, radius)]],
});
const zones: Zones = { gold: disk(1500), blue: disk(4000), approximateAnchorIds: [] };

const poi: Poi = { category: "shop", name: "Súper", lat: 19.39, lng: -99.16, walkMin: 5 };

/** Minutos en auto según la latitud del anuncio: 19.39 → 25, 19.40 → 40, 19.41 → 55. */
const carMinutes = (q: RouteQuery) => {
  const home = q.to.lat === anchors[0].lat ? q.from : q.to;
  return Math.round(25 + (home.lat - 19.39) * 1500);
};

function setup(listings: SourceListing[], over: Partial<MissionDeps> = {}) {
  const store = memoryStore();
  const searched: string[] = [];
  let clock = 0;
  const deps: MissionDeps = {
    store,
    source: {
      label: "prueba",
      colonias: () => [NARVARTE, LEJOS],
      search: async (c) => {
        searched.push(c.name);
        return c.name === NARVARTE.name ? listings : [sample({ colonia: "Lejos", alcaldia: "Otra" })];
      },
    },
    routes: {
      label: "fijo",
      route: async (q) =>
        q.mode === "car" ? { minutes: carMinutes(q), freeFlowMinutes: 20 } : { minutes: 12 },
    },
    pois: { label: "fijo", near: async (points) => points.map(() => [poi]) },
    zones: { zones: async () => zones },
    now: () => (clock += 10),
    ...over,
  };
  const record = { missionId: "m1", anchors, criteria };
  store.create(record);
  const run = async () => {
    await runMission(deps, record);
    return store.events("m1");
  };
  return { store, run, searched };
}

const ofType = <T extends MissionEvent["type"]>(events: MissionEvent[], type: T) =>
  events.filter((e): e is Extract<MissionEvent, { type: T }> => e.type === type);

describe("runMission", () => {
  it("numera los eventos, empieza con el plan y termina con el conteo", async () => {
    const { run, store, searched } = setup([sample(), sample()]);
    const events = await run();
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
    expect(events[0]).toMatchObject({ type: "mission_started", agent: "orchestrator", payload: { colonias: ["Narvarte Poniente"] } });
    expect(events.at(-1)).toMatchObject({ type: "mission_done", payload: { cards: 2, discarded: 0 } });
    expect(events.every((e, i) => i === 0 || e.at >= events[i - 1].at)).toBe(true);
    expect(searched).toEqual(["Narvarte Poniente"]); // solo busca en colonias dentro de las zonas
    expect(store.result("m1")!.status).toBe("done");
  });

  it("con índice de seguridad, cada carta trae la de su colonia; sin él, nada", async () => {
    const safety = { level: "media" as const, colonia: "Narvarte Poniente", alcaldia: "BENITO JUAREZ", crimes: 50, ratePer10k: 60, period: "2024", crimeTypes: "robos", source: "prueba" };
    const withIndex = setup([sample()], { safety: { label: "prueba", at: () => safety } });
    const [ready] = ofType(await withIndex.run(), "card_ready");
    expect(ready.payload.card.safety).toEqual(safety);
    const without = setup([sample()]);
    const [plain] = ofType(await without.run(), "card_ready");
    expect(plain.payload.card.safety).toBeNull();
  });

  it("si el índice de seguridad falla, la carta sale sin ese dato y la misión sigue", async () => {
    const broken = setup([sample()], { safety: { label: "roto", at: () => { throw new Error("boom"); } } });
    const events = await broken.run();
    expect(ofType(events, "card_ready")[0].payload.card.safety).toBeNull();
    expect(events.at(-1)?.type).toBe("mission_done");
  });

  it("solo reporta anuncios que cumplen recámaras, baños, m² y presupuesto", async () => {
    const ok = sample();
    const { run } = setup([
      ok,
      sample({ beds: 1 }),
      sample({ baths: 0 }),
      sample({ m2: 40 }),
      sample({ price: 19500, maintenance: 1000 }), // renta + mantenimiento pasa del presupuesto
    ]);
    const found = ofType(await run(), "listing_found");
    expect(found.map((e) => e.payload.listingId)).toEqual([ok.listing.id]);
    expect(found[0].agent).toBe("explorer");
  });

  it("el verificador descarta duplicados y sospechosos", async () => {
    const a = sample({ price: 18000, m2: 64 });
    const dup = sample({ price: 18000, m2: 64, source: "muestra_2" });
    const bait = sample({ description: "Deja un anticipo antes de la visita." });
    const events = await setup([a, dup, bait]).run();
    const discarded = ofType(events, "listing_discarded");
    expect(discarded.map((e) => [e.agent, e.payload.listingId, e.payload.status])).toEqual([
      ["verifier", dup.listing.id, "duplicate"],
      ["verifier", bait.listing.id, "suspicious"],
    ]);
    expect(ofType(events, "card_ready").map((e) => e.payload.card.listing.id)).toEqual([a.listing.id]);
  });

  it("mide ida y regreso a cada ancla, con tráfico solo en auto", async () => {
    const events = await setup([sample()]).run();
    const [{ payload }] = ofType(events, "card_ready");
    expect(payload.card.commutes).toEqual([
      { anchorId: "a1", mode: "car", direction: "to", departAt: "08:35", minutes: 25, freeFlowMinutes: 20, trafficLevel: "moderate" },
      { anchorId: "a1", mode: "car", direction: "from", departAt: "18:30", minutes: 25, freeFlowMinutes: 20, trafficLevel: "moderate" },
      { anchorId: "a2", mode: "walk", direction: "to", departAt: "06:48", minutes: 12 },
      { anchorId: "a2", mode: "walk", direction: "from", departAt: "18:30", minutes: 12 },
    ]);
    expect(payload.card.zone).toBe("gold");
    expect(payload.card.pois).toEqual([poi]);
  });

  it("lo que pasa del máximo sale por tiempo, nombrando el ancla", async () => {
    const far = sample({ lat: 19.41 });
    const events = await setup([sample(), far]).run();
    const [d] = ofType(events, "listing_discarded");
    expect(d.agent).toBe("commutes");
    expect(d.payload).toMatchObject({ listingId: far.listing.id, status: "out_of_zone", reason: "Queda a 55 min de tu ancla Trabajo." });
  });

  it("entre el ideal y el máximo es azul, y avisa si en el mapa se veía dorada", async () => {
    const blue = sample({ lat: 19.4 });
    const events = await setup([blue]).run();
    const [{ payload }] = ofType(events, "card_ready");
    expect(payload.card.zone).toBe("blue");
    expect(payload.card.zoneShifted).toBe(true); // a 1.1 km del centro: dentro de la dorada pintada
  });

  it("un indispensable que el anuncio niega saca la carta", async () => {
    const no = sample({}, { pet_small: "no" }, { pet_small: "No se aceptan mascotas" });
    const events = await setup([sample(), no]).run();
    const [d] = ofType(events, "listing_discarded");
    expect(d.agent).toBe("curator");
    expect(d.payload).toMatchObject({ listingId: no.listing.id, status: "must_not_met" });
    expect(d.payload.reason).toBe("El anuncio dice que no cumple con mascota chica y lo marcaste como indispensable.");
  });

  it("entrega las cartas de menor a mayor match", async () => {
    const events = await setup([sample({ price: 19900 }), sample({ price: 15000 }), sample({ price: 17000 })]).run();
    const matches = ofType(events, "card_ready").map((e) => e.payload.card.match);
    expect(matches).toEqual([...matches].sort((a, b) => a - b));
    expect(new Set(matches).size).toBeGreaterThan(1);
  });

  it("la mediana cuenta todos los anuncios leídos, también los que pasan del presupuesto", async () => {
    const cheap = sample({ price: 15000 });
    const pricey = [1, 2, 3, 4].map(() => sample({ price: 24000 }));
    const events = await setup([cheap, ...pricey]).run();
    const [{ payload }] = ofType(events, "card_ready");
    expect(payload.card.median).toEqual({ amount: 24000, scope: "colonia" });
  });

  it("cada agente abre y cierra su trabajo, y el explorador dice de dónde salen los anuncios", async () => {
    const events = await setup([sample()]).run();
    const status = ofType(events, "agent_status");
    for (const agent of ["orchestrator", "explorer", "reader", "verifier", "commutes", "neighborhood", "curator"]) {
      expect(status.some((e) => e.agent === agent && e.payload.status === "done"), agent).toBe(true);
    }
    const explorer = status.find((e) => e.agent === "explorer" && e.payload.status === "working");
    expect(explorer!.payload.note).toContain("prueba");
  });

  it("si los lugares no responden, las cartas salen sin lugares y se avisa", async () => {
    const { run } = setup([sample()], {
      pois: {
        label: "roto",
        near: async () => {
          throw new Error("Overpass respondió 429");
        },
      },
    });
    const events = await run();
    expect(ofType(events, "card_ready")[0].payload.card.pois).toEqual([]);
    const note = ofType(events, "agent_status").find((e) => e.agent === "neighborhood" && e.payload.status === "done");
    expect(note!.payload.note).toMatch(/no respondió/);
    expect(events.at(-1)!.type).toBe("mission_done");
  });

  it("si el buscador falla, la misión termina en error sin detalles internos", async () => {
    const logged: unknown[] = [];
    const { run, store } = setup([], {
      source: {
        label: "roto",
        colonias: () => [NARVARTE],
        search: async () => {
          throw new Error("token secreto caducado");
        },
      },
      log: (error) => logged.push(error),
    });
    const events = await run();
    const last = events.at(-1)!;
    expect(last).toMatchObject({ type: "mission_error", payload: { message: "La misión no pudo terminar. Intenta de nuevo." } });
    expect(JSON.stringify(events)).not.toContain("secreto");
    expect(store.result("m1")!.status).toBe("error");
    expect(logged).toHaveLength(1);
  });

  it("sin zonas no busca y termina con cero cartas explicando por qué", async () => {
    const { run, searched } = setup([sample()], {
      zones: { zones: async () => ({ gold: null, blue: null, approximateAnchorIds: [] }) },
    });
    const events = await run();
    expect(searched).toEqual([]);
    expect(events.at(-1)).toMatchObject({ type: "mission_done", payload: { cards: 0, discarded: 0 } });
    expect(ofType(events, "agent_status")[0].payload.note).toMatch(/zonas/);
  });

  it("con muchos candidatos mide solo hasta el tope y lo dice", async () => {
    const many = Array.from({ length: 8 }, () => sample());
    const events = await setup(many, { maxCandidates: 5 }).run();
    expect(ofType(events, "listing_found")).toHaveLength(5);
    const done = ofType(events, "agent_status").find((e) => e.agent === "explorer" && e.payload.status === "done");
    expect(done!.payload.note).toContain("5 de 8");
  });

  it("espera el ritmo pedido entre eventos", async () => {
    let waits = 0;
    const { run } = setup([sample()], {
      pace: async () => {
        waits += 1;
      },
    });
    const events = await run();
    expect(waits).toBe(events.length);
  });

  it("si una dependencia se cuelga, la misión termina en error al vencer el plazo y ya no emite más", async () => {
    let release: (v: SourceListing[]) => void = () => {};
    const { run, store } = setup([], {
      source: {
        label: "colgado",
        colonias: () => [NARVARTE],
        search: () => new Promise<SourceListing[]>((r) => (release = r)),
      },
      timeoutMs: 30,
    });
    const events = await run();
    expect(events.at(-1)).toMatchObject({ type: "mission_error" });
    expect(store.result("m1")!.status).toBe("error");
    release([sample()]);
    await new Promise((r) => setTimeout(r, 20));
    expect(store.events("m1").at(-1)!.type).toBe("mission_error");
    expect(store.events("m1").filter((e) => e.type === "mission_error")).toHaveLength(1);
  });
  it("un anuncio que sale al buscar en dos colonias da una sola carta", async () => {
    const CERCA: Colonia = { name: "Cerca", alcaldia: "Benito Juárez", lat: 19.392, lng: -99.16 };
    const same = sample();
    const { run } = setup([], {
      source: { label: "repetido", colonias: () => [NARVARTE, CERCA], search: async () => [same] },
    });
    const events = await run();
    expect(ofType(events, "listing_found").map((e) => e.payload.listingId)).toEqual([same.listing.id]);
    expect(ofType(events, "card_ready")).toHaveLength(1);
  });

  it("pasa la ficha al buscador y respeta su tope de colonias, primero las de la zona dorada", async () => {
    const CERCA: Colonia = { name: "Cerca azul", alcaldia: "Benito Juárez", lat: 19.41, lng: -99.16 };
    const asked: { name: string; maxPrice: number }[] = [];
    const { run } = setup([], {
      source: {
        label: "con tope",
        maxColonias: 1,
        colonias: () => [CERCA, NARVARTE],
        search: async (c, crit) => {
          asked.push({ name: c.name, maxPrice: crit.maxPrice });
          return [sample()];
        },
      },
    });
    const events = await run();
    expect(asked).toEqual([{ name: NARVARTE.name, maxPrice: criteria.maxPrice }]);
    expect(ofType(events, "mission_started")[0].payload.colonias).toEqual([NARVARTE.name]);
  });

  it("reparte el tope de colonias entre la zona dorada y la azul, primero las de más prioridad", async () => {
    const G1: Colonia = { name: "Dorada chica", alcaldia: "BJ", lat: 19.39, lng: -99.16, priority: 1 };
    const G2: Colonia = { name: "Dorada grande", alcaldia: "BJ", lat: 19.391, lng: -99.16, priority: 5 };
    const B1: Colonia = { name: "Azul chica", alcaldia: "BJ", lat: 19.41, lng: -99.16, priority: 1 };
    const B2: Colonia = { name: "Azul grande", alcaldia: "BJ", lat: 19.412, lng: -99.16, priority: 9 };
    const { run } = setup([], {
      source: { label: "reparto", maxColonias: 2, colonias: () => [G1, G2, B1, B2], search: async () => [] },
    });
    const events = await run();
    expect(ofType(events, "mission_started")[0].payload.colonias).toEqual(["Dorada grande", "Azul grande"]);
  });

  it("se queda con las mejores cartas de cada zona hasta el tope por zona", async () => {
    const listings = [
      ...[16000, 17000, 18000].map((price) => sample({ price, lat: 19.39 })),
      ...[16000, 17000, 18000].map((price) => sample({ price, lat: 19.4 })),
    ];
    const all = ofType(await setup(listings, { maxPerZone: 10 }).run(), "card_ready").map((e) => e.payload.card);
    const best = (zone: string) =>
      all.filter((c) => c.zone === zone).sort((a, b) => b.match - a.match).slice(0, 2).map((c) => c.listing.id).sort();
    expect(all.filter((c) => c.zone === "blue")).toHaveLength(3);

    const kept = ofType(await setup(listings, { maxPerZone: 2 }).run(), "card_ready").map((e) => e.payload.card);
    expect(kept.filter((c) => c.zone === "gold").map((c) => c.listing.id).sort()).toEqual(best("gold"));
    expect(kept.filter((c) => c.zone === "blue").map((c) => c.listing.id).sort()).toEqual(best("blue"));
  });

  it("el lector completa solo los candidatos y la carta sale con lo completado", async () => {
    const cheap = sample({ title: "Sin depósito" });
    const pricey = sample({ price: 90000 });
    const seen: string[][] = [];
    const { run } = setup([cheap, pricey], {
      source: {
        label: "con detalle",
        colonias: () => [NARVARTE],
        search: async () => [cheap, pricey],
        enrich: async (items) => {
          seen.push(items.map((i) => i.listing.id));
          return items.map((i) => ({ ...i, listing: { ...i.listing, deposit: 12345 } }));
        },
      },
    });
    const events = await run();
    expect(seen).toEqual([[cheap.listing.id]]);
    expect(ofType(events, "card_ready")[0].payload.card.listing.deposit).toBe(12345);
  });

  it("si el usuario pide evitar colonias muy violentas, no busca en las de incidencia alta", async () => {
    const MOVIDA: Colonia = { ...NARVARTE, name: "Movida", highCrime: true };
    const searched: string[] = [];
    const source = {
      label: "prueba",
      colonias: () => [NARVARTE, MOVIDA],
      search: async (c: Colonia) => {
        searched.push(c.name);
        return [sample({ colonia: c.name })];
      },
    };
    const store = memoryStore();
    const base: MissionDeps = {
      store,
      source,
      routes: { label: "fijo", route: async (q) => (q.mode === "car" ? { minutes: carMinutes(q), freeFlowMinutes: 20 } : { minutes: 12 }) },
      pois: { label: "fijo", near: async (points) => points.map(() => [poi]) },
      zones: { zones: async () => zones },
    };
    store.create({ missionId: "a", anchors, criteria: { ...criteria, avoidHighCrime: true } });
    await runMission(base, { missionId: "a", anchors, criteria: { ...criteria, avoidHighCrime: true } });
    expect(searched).toEqual(["Narvarte Poniente"]);
    searched.length = 0;
    store.create({ missionId: "b", anchors, criteria });
    await runMission(base, { missionId: "b", anchors, criteria });
    expect(searched.sort()).toEqual(["Movida", "Narvarte Poniente"]);
  });

  describe("primero lo guardado", () => {
    const A: Colonia = { ...NARVARTE, name: "A" };
    const B: Colonia = { ...NARVARTE, name: "B", lng: -99.161 };
    const C: Colonia = { ...NARVARTE, name: "C", lng: -99.159 };
    function cachedSetup(perColonia: Record<string, number>, cached: string[], crit = criteria, over: Partial<MissionDeps> = {}) {
      const searched: string[] = [];
      const store = memoryStore();
      const deps: MissionDeps = {
        store,
        source: {
          label: "con caché",
          maxColonias: 1,
          colonias: () => [A, B, C],
          cachedAmong: async (list) => list.map((c) => cached.includes(c.name)),
          search: async (c) => {
            searched.push(c.name);
            return Array.from({ length: perColonia[c.name] ?? 0 }, (_, i) => sample({ id: `${c.name}-${i}`, colonia: c.name }));
          },
        },
        routes: { label: "fijo", route: async (q) => (q.mode === "car" ? { minutes: carMinutes(q), freeFlowMinutes: 20 } : { minutes: 12 }) },
        pois: { label: "fijo", near: async (points) => points.map(() => [poi]) },
        zones: { zones: async () => zones },
        ...over,
      };
      const record = { missionId: "c1", anchors, criteria: crit };
      store.create(record);
      return { run: () => runMission(deps, record).then(() => store.events("c1")), searched };
    }

    it("si lo guardado alcanza, trae todo lo guardado de la zona y no busca colonias nuevas", async () => {
      const { run, searched } = cachedSetup({ A: 15, B: 15, C: 5 }, ["A", "B"]);
      const events = await run();
      expect(searched.sort()).toEqual(["A", "B"]);
      expect(ofType(events, "card_ready")).toHaveLength(30);
    });

    it("no busca colonias nuevas donde ya se vio que nada entra en el presupuesto", async () => {
      const archive: ListingArchive = {
        record: async () => {},
        priceFloor: async (list) => list.map((c) => (c.name === "B" ? { min: criteria.maxPrice + 5000, count: 10 } : null)),
      };
      const { run, searched } = cachedSetup({ A: 5, B: 5, C: 5 }, ["A"], criteria, { archive });
      const events = await run();
      expect(searched).toEqual(["A", "C"]);
      expect(ofType(events, "agent_status").some((e) => /B/.test(e.payload.note ?? "") && /presupuesto/.test(e.payload.note ?? ""))).toBe(true);
    });

    it("con pocos anuncios vistos, o si el archivo falla, la colonia sí se busca", async () => {
      const few: ListingArchive = { record: async () => {}, priceFloor: async (list) => list.map(() => ({ min: 1e6, count: 2 })) };
      expect((await (async () => { const s = cachedSetup({ A: 5, B: 5 }, ["A"], criteria, { archive: few }); await s.run(); return s.searched; })())).toEqual(["A", "B"]);
      const broken: ListingArchive = { record: async () => { throw new Error("x"); }, priceFloor: async () => { throw new Error("x"); } };
      const s2 = cachedSetup({ A: 5, B: 5 }, ["A"], criteria, { archive: broken, log: () => {} });
      await s2.run();
      expect(s2.searched).toEqual(["A", "B"]);
    });

    it("guarda en el archivo cada anuncio que encuentra, con su colonia", async () => {
      const saved: [string, string[]][] = [];
      const archive: ListingArchive = {
        record: async (items, colonia) => void saved.push([colonia.name, items.map((i) => i.listing.id)]),
        priceFloor: async (list) => list.map(() => null),
      };
      const { run } = cachedSetup({ A: 2, B: 1 }, ["A"], criteria, { archive });
      await run();
      expect(saved).toEqual([["A", ["A-0", "A-1"]], ["B", ["B-0"]]]);
    });

    it("si lo guardado no alcanza, busca además colonias nuevas hasta el tope", async () => {
      const { run, searched } = cachedSetup({ A: 5, B: 5, C: 5 }, ["A"]);
      await run();
      expect(searched).toEqual(["A", "B"]);
    });

    it("con buscar otras, busca colonias nuevas y no repite lo que ya vio", async () => {
      const seenOnes = Array.from({ length: 25 }, (_, i) => `A-${i}`);
      const { run, searched } = cachedSetup({ A: 25, B: 3 }, ["A"], { ...criteria, more: true, excludeListingIds: seenOnes });
      const events = await run();
      expect(searched).toEqual(["A", "B"]);
      const ids = ofType(events, "card_ready").map((e) => e.payload.card.listing.id);
      expect(ids.sort()).toEqual(["B-0", "B-1", "B-2"]);
    });
  });

  it("dos pedidos del mismo detalle a la vez leen la página una sola vez", async () => {
    const item = sample({ lat: 19.39 });
    const details = cardDetails();
    const { run } = setup([], { detailsOnDemand: true, details, source: { label: "x", colonias: () => [NARVARTE], search: async () => [item] } });
    const [ready] = ofType(await run(), "card_ready");
    let reads = 0;
    const deps = { source: { label: "x", colonias: () => [], search: async () => [], enrich: async (items: SourceListing[]) => {
      reads += 1;
      await new Promise((r) => setTimeout(r, 5));
      return items;
    } }, details };
    const [a, b] = await Promise.all([readCardDetail(deps, "m1", ready.payload.card.id), readCardDetail(deps, "m1", ready.payload.card.id)]);
    expect(reads).toBe(1);
    expect(a?.id).toBe(b?.id);
  });

  it("leer el detalle conserva la insignia de nuevo", async () => {
    const item = sample({ lat: 19.39 });
    const details = cardDetails();
    const { run } = setup([], { detailsOnDemand: true, details, source: { label: "x", colonias: () => [NARVARTE], search: async () => [item] } });
    const [ready] = ofType(await run(), "card_ready");
    const entry = details.get("m1", ready.payload.card.id)!;
    details.set("m1", ready.payload.card.id, { ...entry, card: { ...entry.card, isNew: true } });
    const deps = { source: { label: "x", colonias: () => [], search: async () => [], enrich: async (items: SourceListing[]) => items }, details };
    expect((await readCardDetail(deps, "m1", ready.payload.card.id))?.isNew).toBe(true);
  });

  it("no ofrece anuncios que alguien marcó como rentados", async () => {
    const libre = sample();
    const rentado = sample();
    const { run } = setup([libre, rentado], { rented: { among: async (ids) => new Set(ids.filter((id) => id === rentado.listing.id)), mark: async () => {} } });
    const ids = ofType(await run(), "card_ready").map((e) => e.payload.card.listing.id);
    expect(ids).toEqual([libre.listing.id]);
  });

  it("con detalle bajo demanda no lee páginas en la misión; las lee al pedir el detalle de una carta", async () => {
    const item = sample({ lat: 19.39 });
    const seen: string[][] = [];
    const details = cardDetails();
    const { run } = setup([], {
      detailsOnDemand: true,
      details,
      source: {
        label: "con detalle",
        colonias: () => [NARVARTE],
        search: async () => [item],
        enrich: async (items) => {
          seen.push(items.map((i) => i.listing.id));
          return items.map((i) => ({ ...i, listing: { ...i.listing, deposit: 12345 } }));
        },
      },
    });
    const events = await run();
    expect(seen).toEqual([]);
    const reader = ofType(events, "agent_status").filter((e) => e.agent === "reader" && e.payload.status === "done");
    expect(reader[0].payload.note).toMatch(/al abrir/);
    const [ready] = ofType(events, "card_ready");
    expect(ready.payload.card.listing.deposit).toBeUndefined();

    const deps = { source: { label: "x", colonias: () => [], search: async () => [], enrich: async (items: SourceListing[]) => {
      seen.push(items.map((i) => i.listing.id));
      return items.map((i) => ({ ...i, listing: { ...i.listing, deposit: 12345 } }));
    } }, details };
    const card = await readCardDetail(deps, "m1", ready.payload.card.id);
    expect(seen).toEqual([[item.listing.id]]);
    expect(card?.id).toBe(ready.payload.card.id);
    expect(card?.listing.deposit).toBe(12345);
    expect(card?.commutes).toEqual(ready.payload.card.commutes);
    expect(card?.safety).toEqual(ready.payload.card.safety);
    // La segunda vez ya está leída: no se vuelve a pagar.
    await readCardDetail(deps, "m1", ready.payload.card.id);
    expect(seen).toHaveLength(1);
    expect(await readCardDetail(deps, "m1", "c-otra")).toBeNull();
    expect(await readCardDetail(deps, "otra", ready.payload.card.id)).toBeNull();
  });

  it("el lector no gasta en anuncios que quedan fuera de tu tiempo máximo", async () => {
    const cerca = sample({ lat: 19.39 });
    const lejos = sample({ lat: 19.42 }); // 70 min en auto: fuera de zona
    const seen: string[][] = [];
    const { run } = setup([], {
      source: {
        label: "con detalle",
        colonias: () => [NARVARTE],
        search: async () => [cerca, lejos],
        enrich: async (items) => {
          seen.push(items.map((i) => i.listing.id));
          return items;
        },
      },
    });
    const events = await run();
    expect(seen).toEqual([[cerca.listing.id]]);
    expect(ofType(events, "listing_discarded").map((e) => e.payload.listingId)).toEqual([lejos.listing.id]);
  });

  it("si el lector mueve el anuncio de lugar, vuelve a medir sus trayectos", async () => {
    const item = sample({ lat: 19.39 });
    const { run } = setup([], {
      source: {
        label: "reubica",
        colonias: () => [NARVARTE],
        search: async () => [item],
        enrich: async (items) => items.map((i) => ({ ...i, listing: { ...i.listing, lat: 19.4 } })),
      },
    });
    const events = await run();
    const card = ofType(events, "card_ready")[0].payload.card;
    expect(card.listing.lat).toBe(19.4);
    expect(card.zone).toBe("blue"); // 40 min desde el nuevo punto
  });

  it("si falla volver a medir un anuncio movido, se queda donde estaba y lo descartado no reaparece", async () => {
    const sale = sample({ lat: 19.39 });
    const falla = sample({ lat: 19.39 });
    let calls = 0;
    const { run } = setup([], {
      source: {
        label: "reubica",
        colonias: () => [NARVARTE],
        search: async () => [sale, falla],
        enrich: async (items) =>
          items.map((i) => ({ ...i, listing: { ...i.listing, lat: i.listing.id === sale.listing.id ? 19.42 : 19.395 } })),
      },
      routes: {
        label: "falla al remedir",
        route: async (q) => {
          const home = q.to.lat === anchors[0].lat ? q.from : q.to;
          if (home.lat === 19.395 && ++calls > 0) throw new Error("ruta caída");
          return q.mode === "car" ? { minutes: Math.round(25 + (home.lat - 19.39) * 1500), freeFlowMinutes: 20 } : { minutes: 12 };
        },
      },
    });
    const events = await run();
    const cards = ofType(events, "card_ready").map((e) => e.payload.card);
    const discarded = ofType(events, "listing_discarded").map((e) => e.payload.listingId);
    expect(discarded).toEqual([sale.listing.id]);
    expect(cards.map((c) => c.listing.id)).toEqual([falla.listing.id]);
    expect(cards[0].listing.lat).toBe(19.39);
  });

  it("si el lector falla, la misión sigue con lo que ya traía el anuncio y lo dice", async () => {
    const { run } = setup([sample()], {
      source: {
        label: "detalle caído",
        colonias: () => [NARVARTE],
        search: async () => [sample()],
        enrich: async () => {
          throw new Error("ECONNRESET interno");
        },
      },
    });
    const events = await run();
    expect(ofType(events, "card_ready")).toHaveLength(1);
    const done = ofType(events, "agent_status").find((e) => e.agent === "reader" && e.payload.status === "done")!;
    expect(done.payload.note).toMatch(/no se pudo leer el detalle/i);
    expect(JSON.stringify(events)).not.toContain("ECONNRESET");
  });

  it("usa el verificador que se le conecte y descarta con su razón", async () => {
    const bad = sample({ title: "Reportado" });
    const good = sample();
    const { run } = setup([bad, good], {
      verifier: {
        label: "de prueba",
        verify: async (read) => ({
          unique: read,
          issues: new Map([[bad.listing.id, { status: "suspicious" as const, reason: "Reporte de fraude." }]]),
        }),
      },
    });
    const events = await run();
    expect(ofType(events, "listing_discarded").map((e) => e.payload)).toEqual([
      { listingId: bad.listing.id, title: "Reportado", status: "suspicious", reason: "Reporte de fraude." },
    ]);
    expect(ofType(events, "card_ready")).toHaveLength(1);
  });

  it("guardar el detalle de una misión ya olvidada no la revive ni echa a otra", () => {
    const details = cardDetails(1);
    const entry = { input: {} as never, card: { id: "c1" } as never, read: false };
    details.remember("m1", entry.input, entry.card);
    details.remember("m2", entry.input, entry.card);
    details.set("m1", "c1", { ...entry, read: true });
    expect(details.get("m1", "c1")).toBeUndefined();
    expect(details.get("m2", "c1")).toBeDefined();
  });

  describe("refresco de las colonias doradas", () => {
    const H = 3_600_000;
    const at = (name: string, lng: number): Colonia => ({ ...NARVARTE, name, lng });
    function refreshSetup(cols: Colonia[], ages: Record<string, number | null>, perColonia = 3) {
      const refreshed: string[] = [];
      const searched: string[] = [];
      const store = memoryStore();
      const deps: MissionDeps = {
        store,
        source: {
          label: "con edades",
          maxColonias: 2,
          colonias: () => cols,
          cachedAmong: async (list) => list.map((c) => (ages[c.name] ?? null) !== null),
          cachedAges: async (list) => list.map((c) => ages[c.name] ?? null),
          search: async (c, _crit, opts) => {
            (opts?.refresh ? refreshed : searched).push(c.name);
            const base = Array.from({ length: perColonia }, (_, i) => sample({ id: `${c.name}-${i}`, colonia: c.name }));
            return opts?.refresh ? [...base, sample({ id: `${c.name}-nuevo`, colonia: c.name })] : base;
          },
        },
        routes: { label: "fijo", route: async (q) => (q.mode === "car" ? { minutes: carMinutes(q), freeFlowMinutes: 20 } : { minutes: 12 }) },
        pois: { label: "fijo", near: async (points) => points.map(() => [poi]) },
        zones: { zones: async () => zones },
      };
      const record = { missionId: "r1", anchors, criteria };
      store.create(record);
      return { run: () => runMission(deps, record).then(() => store.events("r1")), refreshed, searched };
    }

    it("vuelve a buscar las doradas guardadas hace más de 24 h y marca como nuevo lo que no estaba", async () => {
      const { run, refreshed } = refreshSetup([at("A", -99.16), at("B", -99.161)], { A: 30 * H, B: 10 * H });
      const events = await run();
      expect(refreshed).toEqual(["A"]);
      const cards = ofType(events, "card_ready").map((e) => e.payload.card);
      expect(cards.find((c) => c.listing.id === "A-nuevo")?.isNew).toBe(true);
      expect(cards.filter((c) => c.isNew)).toHaveLength(1);
      const notes = ofType(events, "agent_status").map((e) => e.payload.note ?? "");
      expect(notes.some((n) => /novedades/.test(n))).toBe(true);
      expect(notes.some((n) => /1 anuncio nuevo/.test(n))).toBe(true);
    });

    it("refresca a lo más 5 colonias y nunca las azules", async () => {
      const gold = Array.from({ length: 7 }, (_, i) => at(`G${i}`, -99.16 + i * 0.0005));
      const blue = at("Azul", -99.135);
      const ages = Object.fromEntries([...gold, blue].map((c) => [c.name, 72 * H]));
      const { run, refreshed } = refreshSetup([...gold, blue], ages);
      await run();
      expect(refreshed).toHaveLength(5);
      expect(refreshed).not.toContain("Azul");
    });

    it("las doradas que no son de las primeras esperan 48 h", async () => {
      const gold = Array.from({ length: 6 }, (_, i) => at(`G${i}`, -99.16 + i * 0.0005));
      const ages = Object.fromEntries(gold.map((c) => [c.name, 30 * H]));
      const { run, refreshed } = refreshSetup(gold, ages);
      await run();
      expect(refreshed.sort()).toEqual(["G0", "G1", "G2", "G3", "G4"].slice(0, refreshed.length));
      expect(refreshed).not.toContain("G5");
    });

    it("la misión dice cuántas colonias de la zona exploró", async () => {
      const { run } = refreshSetup([at("A", -99.16), at("B", -99.161), at("C", -99.159)], { A: 1 * H, B: null, C: null }, 3);
      const events = await run();
      expect(ofType(events, "mission_started")[0]!.payload).toMatchObject({ zoneColonias: 3 });
      expect(ofType(events, "mission_done")[0]!.payload).toMatchObject({ colonias: 3 });
    });
  });
});
