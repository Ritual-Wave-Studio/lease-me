import type { MissionEvent, MissionResult, Zones } from "@leaseme/shared";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { catalogSource } from "../src/adapters/catalogSource";
import { circleZones } from "../src/adapters/circleZones";
import { estimateRoutes } from "../src/adapters/estimateRoutes";
import { memoryStore } from "../src/adapters/memoryStore";
import { buildApp, type AppDeps } from "../src/http/app";
import { gastoDiario } from "../src/mcp/servicio";
import { cardDetails } from "../src/mission/detail";
import type { MissionStore } from "../src/ports";
import { anchors, criteria } from "./helpers";

let app: FastifyInstance | null = null;
afterEach(async () => {
  await app?.close();
  app = null;
});

async function start(over: Partial<AppDeps> = {}) {
  const store = over.store ?? memoryStore();
  app = buildApp({
    store,
    source: catalogSource(),
    routes: estimateRoutes(),
    pois: { label: "ninguno", near: async (points) => points.map(() => []) },
    zones: circleZones(),
    replayMaxGapMs: 0,
    ...over,
  });
  const base = await app.listen({ port: 0, host: "127.0.0.1" });
  const post = (path: string, body: unknown) =>
    fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { base, post, store };
}

/** Lee un SSE hasta que el servidor lo cierra. */
async function readStream(url: string, headers: Record<string, string> = {}) {
  const res = await fetch(url, { headers });
  const text = await res.text();
  const events = text
    .split("\n\n")
    .map((block) => block.split("\n").find((line) => line.startsWith("data: ")))
    .filter((line): line is string => Boolean(line))
    .map((line) => JSON.parse(line.slice(6)) as MissionEvent);
  return { res, events, text };
}

async function waitDone(base: string, id: string): Promise<MissionResult> {
  for (let i = 0; i < 200; i++) {
    const result = (await (await fetch(`${base}/missions/${id}`)).json()) as MissionResult;
    if (result.status !== "running") return result;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("la misión no terminó");
}

/** Ritmo con compuerta: la misión se detiene hasta que se abre. */
function gate() {
  let open: () => void = () => {};
  const opened = new Promise<void>((r) => (open = r));
  return { pace: () => opened, open };
}

describe("GET /health", () => {
  it("dice que está viva y qué fuentes usa", async () => {
    const { base } = await start();
    const body = await (await fetch(`${base}/health`)).json();
    expect(body).toEqual({ ok: true, source: "catálogo de muestra", routes: "estimación por distancia", pois: "ninguno" });
  });
});

describe("POST /zones", () => {
  it("devuelve las zonas de las anclas", async () => {
    const { post } = await start();
    const res = await post("/zones", { anchors, idealMin: 30, maxMin: 45 });
    expect(res.status).toBe(200);
    const zones = (await res.json()) as Zones;
    expect(zones.gold?.type).toBe("MultiPolygon");
    expect(zones.approximateAnchorIds).toEqual(["a1", "a2"]);
  });

  it.each([
    ["sin anclas", { anchors: [], idealMin: 30, maxMin: 45 }],
    ["máximo menor que el ideal", { anchors, idealMin: 45, maxMin: 30 }],
    ["máximo arriba del tope", { anchors, idealMin: 30, maxMin: 90 }],
    ["latitud imposible", { anchors: [{ ...anchors[0], lat: 190 }], idealMin: 30, maxMin: 45 }],
    ["medio desconocido", { anchors: [{ ...anchors[0], mode: "cohete" }], idealMin: 30, maxMin: 45 }],
    ["hora mal escrita", { anchors: [{ ...anchors[0], arriveAt: "9am" }], idealMin: 30, maxMin: 45 }],
    ["demasiadas anclas", { anchors: Array.from({ length: 9 }, () => anchors[0]), idealMin: 30, maxMin: 45 }],
  ])("rechaza %s con 400", async (_name, body) => {
    const { post } = await start();
    const res = await post("/zones", body);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toEqual(expect.any(String));
  });
});

describe("POST /missions", () => {
  it("lanza la misión y el resultado llega con cartas ordenadas", async () => {
    const { base, post } = await start();
    const res = await post("/missions", { anchors, criteria });
    expect(res.status).toBe(200);
    const { missionId } = (await res.json()) as { missionId: string };
    expect(missionId).toMatch(/^[\w-]{8,}$/);
    const result = await waitDone(base, missionId);
    expect(result.status).toBe("done");
    expect(result.cards.length).toBeGreaterThan(0);
    const matches = result.cards.map((c) => c.match);
    expect(matches).toEqual([...matches].sort((a, b) => b - a));
    for (const card of result.cards) {
      expect(card.listing.price + (card.listing.maintenance ?? 0)).toBeLessThanOrEqual(criteria.maxPrice);
    }
  });

  it.each([
    ["sin ficha", { anchors }],
    ["presupuesto negativo", { anchors, criteria: { ...criteria, maxPrice: -1 } }],
    ["chip con estado inventado", { anchors, criteria: { ...criteria, chips: { ...criteria.chips, parking: "quizá" } } }],
    ["ideal igual al máximo", { anchors, criteria: { ...criteria, idealMin: 45, maxMin: 45 } }],
    ["cuerpo que no es objeto", "hola"],
  ])("rechaza %s con 400", async (_name, body) => {
    const { post } = await start();
    expect((await post("/missions", body)).status).toBe(400);
  });

  it("no guarda campos que no son del contrato", async () => {
    const seen: unknown[] = [];
    const store = memoryStore();
    const spy: MissionStore = { ...store, create: (record) => (seen.push(record), store.create(record)) };
    const { post } = await start({ store: spy });
    await post("/missions", { anchors: [{ ...anchors[0], extra: "x" }], criteria: { ...criteria, admin: true } });
    expect(JSON.stringify(seen)).not.toMatch(/extra|admin/);
  });

  it("con la misma llave de idempotencia no lanza otra misión", async () => {
    const { base, post } = await start();
    const send = (key: string) =>
      fetch(`${base}/missions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body: JSON.stringify({ anchors, criteria }),
      }).then((r) => r.json() as Promise<{ missionId: string }>);
    const first = await send("k-1");
    expect((await send("k-1")).missionId).toBe(first.missionId);
    expect((await send("k-2")).missionId).not.toBe(first.missionId);
    expect((await (await post("/missions", { anchors, criteria })).json() as { missionId: string }).missionId).not.toBe(first.missionId);
  });

  it("con demasiadas misiones en curso responde 429", async () => {
    const g = gate();
    const { post } = await start({ pace: g.pace, maxRunning: 1 });
    expect((await post("/missions", { anchors, criteria })).status).toBe(200);
    const second = await post("/missions", { anchors, criteria });
    expect(second.status).toBe(429);
    g.open();
  });
});

describe("POST /missions/:id/cards/:cardId/detail", () => {
  it("lee la página del anuncio de esa carta y la devuelve completa; si no existe, 404", async () => {
    const catalog = catalogSource();
    const { base, post } = await start({
      detailsOnDemand: true,
      details: cardDetails(),
      source: { ...catalog, enrich: async (items) => items.map((i) => ({ ...i, listing: { ...i.listing, deposit: 777 } })) },
    });
    const { missionId } = (await (await post("/missions", { anchors, criteria })).json()) as { missionId: string };
    const result = await waitDone(base, missionId);
    const first = result.cards[0];
    expect(first.listing.deposit).not.toBe(777);
    const res = await post(`/missions/${missionId}/cards/${first.id}/detail`, {});
    expect(res.status).toBe(200);
    const { card } = (await res.json()) as { card: typeof first };
    expect(card.id).toBe(first.id);
    expect(card.listing.deposit).toBe(777);
    expect((await post(`/missions/${missionId}/cards/c-nope/detail`, {})).status).toBe(404);
  });
});

describe("GET /missions/:id", () => {
  it("una misión que no existe da 404", async () => {
    const { base } = await start();
    for (const path of ["/missions/nope", "/missions/nope/events", "/missions/nope/replay"]) {
      expect((await fetch(base + path)).status, path).toBe(404);
    }
  });
});

describe("GET /missions/:id/events", () => {
  it("entrega todos los eventos por SSE y cierra al terminar", async () => {
    const { base, post, store } = await start();
    const { missionId } = (await (await post("/missions", { anchors, criteria })).json()) as { missionId: string };
    await waitDone(base, missionId);
    const { res, events, text } = await readStream(`${base}/missions/${missionId}/events`);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(events).toEqual(store.events(missionId));
    expect(events.at(-1)!.type).toBe("mission_done");
    expect(text).toContain(`id: ${events.length}\n`);
  });

  it("si la misión sigue en curso, manda lo que hay y luego lo que va llegando, sin repetir", async () => {
    const g = gate();
    const { base, post } = await start({ pace: g.pace });
    const { missionId } = (await (await post("/missions", { anchors, criteria })).json()) as { missionId: string };
    const reading = readStream(`${base}/missions/${missionId}/events`);
    await new Promise((r) => setTimeout(r, 30));
    g.open();
    const { events } = await reading;
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
    expect(events.at(-1)!.type).toBe("mission_done");
  });

  it("lleva los encabezados de CORS para el front", async () => {
    const { base, post } = await start({ corsOrigin: ["https://front.example"] });
    const { missionId } = (await (await post("/missions", { anchors, criteria })).json()) as { missionId: string };
    await waitDone(base, missionId);
    const { res } = await readStream(`${base}/missions/${missionId}/events`, { Origin: "https://front.example" });
    expect(res.headers.get("access-control-allow-origin")).toBe("https://front.example");
    const preflight = await fetch(`${base}/missions`, {
      method: "OPTIONS",
      headers: { Origin: "https://front.example", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" },
    });
    expect(preflight.headers.get("access-control-allow-origin")).toBe("https://front.example");
    const other = await fetch(`${base}/health`, { headers: { Origin: "https://otro.example" } });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("cuando el cliente se va, deja de escuchar la misión", async () => {
    const g = gate();
    const inner = memoryStore();
    let listening = 0;
    const store: MissionStore = {
      ...inner,
      subscribe(id, listener) {
        listening += 1;
        const stop = inner.subscribe(id, listener);
        return () => {
          listening -= 1;
          stop();
        };
      },
    };
    const { base, post } = await start({ pace: g.pace, store });
    const { missionId } = (await (await post("/missions", { anchors, criteria })).json()) as { missionId: string };
    const controller = new AbortController();
    const res = await fetch(`${base}/missions/${missionId}/events`, { signal: controller.signal });
    expect(res.status).toBe(200);
    expect(listening).toBe(1);
    controller.abort();
    await new Promise((r) => setTimeout(r, 50));
    expect(listening).toBe(0);
    g.open();
  });
});

describe("GET /missions/:id/replay", () => {
  it("repite los mismos eventos de una misión terminada", async () => {
    const { base, post, store } = await start();
    const { missionId } = (await (await post("/missions", { anchors, criteria })).json()) as { missionId: string };
    await waitDone(base, missionId);
    const { events } = await readStream(`${base}/missions/${missionId}/replay`);
    expect(events).toEqual(store.events(missionId));
  });

  it("si la misión sigue en curso, repite lo que hay y continúa en vivo hasta el final", async () => {
    const g = gate();
    const { base, post } = await start({ pace: g.pace });
    const { missionId } = (await (await post("/missions", { anchors, criteria })).json()) as { missionId: string };
    const reading = readStream(`${base}/missions/${missionId}/replay`);
    await new Promise((r) => setTimeout(r, 30));
    g.open();
    const { events } = await reading;
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
    expect(events.at(-1)!.type).toBe("mission_done");
  });
});

describe("/mcp", () => {
  const TOKEN = "token-de-prueba";
  const rpc = (base: string, body: unknown, token: string | null = TOKEN) =>
    fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });

  it("sin tokens configurados no existe la ruta", async () => {
    const { base } = await start();
    expect((await rpc(base, { jsonrpc: "2.0", id: 1, method: "ping" })).status).toBe(404);
  });

  it("sin token válido responde 401", async () => {
    const { base } = await start({ mcp: { tokens: [TOKEN], gasto: gastoDiario({ topeUsd: 25 }) } });
    expect((await rpc(base, { jsonrpc: "2.0", id: 1, method: "ping" }, "otro")).status).toBe(401);
  });

  it("lanzar_mision corre la misma misión que la app y cartas trae su resultado", async () => {
    const { base, store } = await start({ mcp: { tokens: [TOKEN], gasto: gastoDiario({ topeUsd: 25 }) } });
    const init = await rpc(base, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    expect(init.status).toBe(200);
    const lanzar = await rpc(base, {
      jsonrpc: "2.0", id: 2, method: "tools/call",
      params: { name: "lanzar_mision", arguments: { anclas: anchors, ficha: criteria } },
    });
    const { result } = (await lanzar.json()) as { result: { structuredContent: { mission_id: string } } };
    const missionId = result.structuredContent.mission_id;
    expect(store.has(missionId)).toBe(true);
    await waitDone(base, missionId);
    const cartas = await rpc(base, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "cartas", arguments: { mission_id: missionId } } });
    const body = (await cartas.json()) as { result: { structuredContent: { estado: string; cartas: unknown[] } } };
    expect(body.result.structuredContent.estado).toBe("done");
    expect(body.result.structuredContent.cartas).toHaveLength(store.result(missionId)!.cards.length);
  });
});

describe("POST /missions con sesión obligatoria", () => {
  const verify = async (token: string) => token === "buena";
  const launch = (base: string, token?: string) =>
    fetch(`${base}/missions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ anchors, criteria }),
    });

  it("sin sesión responde 401 y no lanza", async () => {
    const { base, store } = await start({ requireUser: verify });
    expect((await launch(base)).status).toBe(401);
    expect((await launch(base, "mala")).status).toBe(401);
    expect(store.running()).toBe(0);
  });

  it("con una sesión válida lanza la misión", async () => {
    const { base } = await start({ requireUser: verify });
    const res = await launch(base, "buena");
    expect(res.status).toBe(200);
    expect(((await res.json()) as { missionId: string }).missionId).toBeTruthy();
  });

  it("si revisar la sesión falla responde 401, no 500", async () => {
    const { base } = await start({ requireUser: async () => { throw new Error("Supabase caído"); } });
    expect((await launch(base, "buena")).status).toBe(401);
  });

  it("la misma Idempotency-Key de dos personas no comparte misión", async () => {
    const { base } = await start({ requireUser: async (t: string) => t === "ana" || t === "beto" });
    const send = (token: string) =>
      fetch(`${base}/missions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "Idempotency-Key": "k1" },
        body: JSON.stringify({ anchors, criteria }),
      }).then((r) => r.json() as Promise<{ missionId: string }>);
    const a = await send("ana");
    const b = await send("beto");
    expect(b.missionId).not.toBe(a.missionId);
    expect((await send("ana")).missionId).toBe(a.missionId);
  });

  it("CORS deja pasar la cabecera Authorization", async () => {
    const { base } = await start({ requireUser: verify });
    const res = await fetch(`${base}/missions`, {
      method: "OPTIONS",
      headers: { Origin: "https://web.test", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,content-type" },
    });
    expect(res.headers.get("access-control-allow-headers")?.toLowerCase()).toContain("authorization");
  });
});

describe("POST /missions con topes diarios", () => {
  const jwt = (sub: string) => `h.${Buffer.from(JSON.stringify({ sub })).toString("base64url")}.s`;
  const launch = (base: string, token?: string, key?: string) =>
    fetch(`${base}/missions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      body: JSON.stringify({ anchors, criteria }),
    });

  it("cada usuario tiene sus misiones del día y hay un tope para todos", async () => {
    const { base } = await start({ requireUser: async (t) => t.startsWith("h."), limits: { perUser: 2, perDay: 3 } });
    expect((await launch(base, jwt("ana"))).status).toBe(200);
    expect((await launch(base, jwt("ana"))).status).toBe(200);
    const third = await launch(base, jwt("ana"));
    expect(third.status).toBe(429);
    expect(((await third.json()) as { error: string }).error).toMatch(/hoy/);
    expect((await launch(base, jwt("beto"))).status).toBe(200);
    const global = await launch(base, jwt("caro"));
    expect(global.status).toBe(429);
    expect(((await global.json()) as { error: string }).error).toMatch(/hoy/);
  });

  it("un reintento con la misma llave no gasta otra misión", async () => {
    const { base } = await start({ requireUser: async (t) => t.startsWith("h."), limits: { perUser: 1, perDay: 10 } });
    expect((await launch(base, jwt("ana"), "k1")).status).toBe(200);
    expect((await launch(base, jwt("ana"), "k1")).status).toBe(200);
    expect((await launch(base, jwt("ana"), "k2")).status).toBe(429);
  });

  it("detrás del proxy de Railway cuenta por la IP real (X-Forwarded-For)", async () => {
    const { base } = await start({ limits: { perUser: 1, perDay: 10 } });
    const from = (ip: string) =>
      fetch(`${base}/missions`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": ip }, body: JSON.stringify({ anchors, criteria }) });
    expect((await from("1.1.1.1")).status).toBe(200);
    expect((await from("2.2.2.2")).status).toBe(200);
    expect((await from("1.1.1.1")).status).toBe(429);
  });

  it("sin sesión obligatoria cuenta por dirección IP", async () => {
    const { base } = await start({ limits: { perUser: 1, perDay: 10 } });
    expect((await launch(base)).status).toBe(200);
    expect((await launch(base)).status).toBe(429);
  });
});

describe("POST /listings/:id/rented", () => {
  it("marca el anuncio como rentado", async () => {
    const marked: string[] = [];
    const { post } = await start({ rented: { among: async () => new Set(), mark: async (id) => void marked.push(id) } });
    expect((await post("/listings/abc/rented", {})).status).toBe(204);
    expect(marked).toEqual(["abc"]);
  });

  it("con sesión obligatoria, sin sesión responde 401", async () => {
    const { post } = await start({ requireUser: async () => false, rented: { among: async () => new Set(), mark: async () => {} } });
    expect((await post("/listings/abc/rented", {})).status).toBe(401);
  });

  it("sin almacén de rentados, 404", async () => {
    const { post } = await start();
    expect((await post("/listings/abc/rented", {})).status).toBe(404);
  });
});
