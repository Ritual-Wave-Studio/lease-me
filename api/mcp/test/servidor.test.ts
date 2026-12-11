// Conector MCP de Leaseme. Sin red: servicio en memoria con una misión fija.
import { test } from "node:test";
import assert from "node:assert/strict";
import { crearServidorMcp, COSTO_MISION_USD } from "../src/servidor.ts";
import { atenderMcp, manejarHttp } from "../src/montar.ts";
import type { GastoDiario, ServicioMision } from "../src/servicio.ts";

const CARTA = {
  id: "c1",
  listing: { id: "inmuebles24:1", source: "inmuebles24", title: "Depa en Roma", price: 18000, colonia: "Roma Sur", url: "https://x/1" },
  zone: "gold", match: 82, pending: ["no_aval"], why: "Cerca de tu trabajo", evidence: [], questions: [],
} as any;

function servicioFalso() {
  const llamadas: Record<string, unknown[][]> = {};
  const anota = (n: string, a: unknown[]) => ((llamadas[n] ??= []).push(a));
  const servicio: ServicioMision = {
    async lanzar(...a) { anota("lanzar", a); return { missionId: "m1" }; },
    async eventos(...a) { anota("eventos", a); return [{ missionId: "m1", seq: 1, at: 0, agent: "orchestrator", type: "mission_started", payload: { colonias: ["Roma Sur"] } }] as any; },
    async resultado(id) { anota("resultado", [id]); return id === "m1" ? { missionId: "m1", status: "done", cards: [CARTA], discarded: [] } : null; },
    async duelo(...a) { anota("duelo", a); return { rows: [], score: [1, 0], winner: "a" } as any; },
    async expediente(id) { anota("expediente", [id]); return { cards: [CARTA] }; },
    async repetir(...a) { anota("repetir", a); return { missionId: "m2" }; },
  };
  return { servicio, llamadas };
}

const gasto = (restante: number): GastoDiario => ({ async cargar() { return restante; }, async restante() { return restante; } });

const ANCLA = { id: "a1", label: "Trabajo", kind: "work", lat: 19.42, lng: -99.16, arriveAt: "09:00", mode: "car" };
const FICHA = {
  maxPrice: 20000, beds: 1, baths: 1, minM2: 0, idealMin: 20, maxMin: 40,
  chips: { pet_small: "nice", pet_large: "off", furnished: "off", parking: "off", terrace: "off", elevator: "off", no_aval: "off" },
};

const TOKEN = "secreto-de-prueba";
const rpc = (method: string, params?: unknown) => ({ jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) });

async function llamar(servidor: ReturnType<typeof crearServidorMcp>, nombre: string, args: unknown) {
  const r = await atenderMcp(servidor, [TOKEN], { metodo: "POST", autorizacion: `Bearer ${TOKEN}`, cuerpo: rpc("tools/call", { name: nombre, arguments: args }) });
  return (r.cuerpo as any).result;
}

test("lista las 7 tools", async () => {
  const servidor = crearServidorMcp(servicioFalso().servicio, gasto(10));
  const r = await atenderMcp(servidor, [TOKEN], { metodo: "POST", autorizacion: `Bearer ${TOKEN}`, cuerpo: rpc("tools/list") });
  const nombres = (r.cuerpo as any).result.tools.map((t: any) => t.name).sort();
  assert.deepEqual(nombres, ["carta", "cartas", "duelo", "estado_mision", "expediente", "lanzar_mision", "repetir_mision"]);
  for (const t of (r.cuerpo as any).result.tools) {
    assert.equal(t.inputSchema.type, "object");
    assert.ok(t.description.length > 20, t.name);
  }
});

test("ninguna tool se llama mensaje, enviar o reservar (guardián de alcance)", () => {
  const servidor = crearServidorMcp(servicioFalso().servicio, gasto(10));
  for (const t of servidor.herramientas) assert.doesNotMatch(t.name, /mensaje|enviar|reservar|pagar/);
});

test("initialize responde con la versión pedida y las capacidades de tools", async () => {
  const servidor = crearServidorMcp(servicioFalso().servicio, gasto(10));
  const r = await atenderMcp(servidor, [TOKEN], {
    metodo: "POST", autorizacion: `Bearer ${TOKEN}`,
    cuerpo: rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } }),
  });
  const res = (r.cuerpo as any).result;
  assert.equal(res.protocolVersion, "2025-06-18");
  assert.ok(res.capabilities.tools);
  assert.equal(res.serverInfo.name, "leaseme");
  assert.ok(r.cabeceras["mcp-session-id"]);
});

test("una notificación responde 202 sin cuerpo", async () => {
  const servidor = crearServidorMcp(servicioFalso().servicio, gasto(10));
  const r = await atenderMcp(servidor, [TOKEN], { metodo: "POST", autorizacion: `Bearer ${TOKEN}`, cuerpo: { jsonrpc: "2.0", method: "notifications/initialized" } });
  assert.equal(r.estado, 202);
  assert.equal(r.cuerpo, null);
});

test("lanzar_mision lanza con las anclas y la ficha", async () => {
  const { servicio, llamadas } = servicioFalso();
  const res = await llamar(crearServidorMcp(servicio, gasto(10)), "lanzar_mision", { anclas: [ANCLA], ficha: FICHA });
  assert.equal(res.isError, undefined);
  assert.equal(res.structuredContent.mission_id, "m1");
  assert.deepEqual(llamadas.lanzar[0].slice(0, 2), [[ANCLA], FICHA]);
});

test("lanzar_mision con gasto agotado devuelve tope_diario y no llama a servicio.lanzar", async () => {
  const { servicio, llamadas } = servicioFalso();
  const res = await llamar(crearServidorMcp(servicio, gasto(COSTO_MISION_USD / 2)), "lanzar_mision", { anclas: [ANCLA], ficha: FICHA });
  assert.equal(res.isError, true);
  assert.equal(res.structuredContent.error.codigo, "tope_diario");
  assert.equal(llamadas.lanzar, undefined);
});

test("lanzar_mision con la ficha mal formada devuelve error de entrada", async () => {
  const { servicio, llamadas } = servicioFalso();
  const res = await llamar(crearServidorMcp(servicio, gasto(10)), "lanzar_mision", { anclas: [ANCLA], ficha: { maxPrice: "mucho" } });
  assert.equal(res.isError, true);
  assert.equal(res.structuredContent.error.codigo, "entrada");
  assert.equal(llamadas.lanzar, undefined);
});

test("cartas devuelve las cards de la misión en resumen", async () => {
  const res = await llamar(crearServidorMcp(servicioFalso().servicio, gasto(10)), "cartas", { mission_id: "m1" });
  const c = res.structuredContent.cartas[0];
  assert.equal(res.structuredContent.estado, "done");
  assert.deepEqual([c.card_id, c.titulo, c.precio, c.match, c.url], ["c1", "Depa en Roma", 18000, 82, "https://x/1"]);
  assert.ok(res.content[0].text.includes("Depa en Roma"));
});

test("cartas de una misión que no existe devuelve no_existe", async () => {
  const res = await llamar(crearServidorMcp(servicioFalso().servicio, gasto(10)), "cartas", { mission_id: "nada" });
  assert.equal(res.isError, true);
  assert.equal(res.structuredContent.error.codigo, "no_existe");
});

test("carta devuelve la carta completa con su evidencia", async () => {
  const res = await llamar(crearServidorMcp(servicioFalso().servicio, gasto(10)), "carta", { mission_id: "m1", card_id: "c1" });
  assert.equal(res.structuredContent.carta.id, "c1");
  assert.ok(Array.isArray(res.structuredContent.carta.evidence));
});

test("duelo pasa los pesos tal cual", async () => {
  const { servicio, llamadas } = servicioFalso();
  const pesos = { price: 2, commute: 1 };
  await llamar(crearServidorMcp(servicio, gasto(10)), "duelo", { mission_id: "m1", a: "c1", b: "c2", pesos });
  assert.deepEqual(llamadas.duelo[0], ["m1", "c1", "c2", pesos]);
});

test("estado_mision pasa desde_seq y devuelve los eventos", async () => {
  const { servicio, llamadas } = servicioFalso();
  const res = await llamar(crearServidorMcp(servicio, gasto(10)), "estado_mision", { mission_id: "m1", desde_seq: 3 });
  assert.deepEqual(llamadas.eventos[0], ["m1", 3]);
  assert.equal(res.structuredContent.eventos.length, 1);
});

test("si el servicio falla, la tool devuelve un error declarado y no rompe el servidor", async () => {
  const { servicio } = servicioFalso();
  servicio.expediente = async () => { throw new Error("se cayó la base"); };
  const res = await llamar(crearServidorMcp(servicio, gasto(10)), "expediente", { mission_id: "m1" });
  assert.equal(res.isError, true);
  assert.equal(res.structuredContent.error.codigo, "servicio");
  // El detalle interno no sale al cliente (Kerckhoffs EA-169).
  assert.doesNotMatch(JSON.stringify(res), /se cayó la base/);
});

test("una tool desconocida responde error JSON-RPC", async () => {
  const servidor = crearServidorMcp(servicioFalso().servicio, gasto(10));
  const r = await atenderMcp(servidor, [TOKEN], { metodo: "POST", autorizacion: `Bearer ${TOKEN}`, cuerpo: rpc("tools/call", { name: "reservar", arguments: {} }) });
  assert.equal((r.cuerpo as any).error.code, -32602);
});

test("sin token responde 401", async () => {
  const servidor = crearServidorMcp(servicioFalso().servicio, gasto(10));
  const r = await atenderMcp(servidor, [TOKEN], { metodo: "POST", autorizacion: undefined, cuerpo: rpc("tools/list") });
  assert.equal(r.estado, 401);
  assert.match(r.cabeceras["www-authenticate"], /Bearer/);
  const r2 = await atenderMcp(servidor, [TOKEN], { metodo: "POST", autorizacion: "Bearer otro", cuerpo: rpc("tools/list") });
  assert.equal(r2.estado, 401);
});

test("sin tokens configurados nadie entra", async () => {
  const servidor = crearServidorMcp(servicioFalso().servicio, gasto(10));
  const r = await atenderMcp(servidor, [], { metodo: "POST", autorizacion: "Bearer ", cuerpo: rpc("tools/list") });
  assert.equal(r.estado, 401);
});

test("GET responde 405: este servidor no abre flujo SSE", async () => {
  const servidor = crearServidorMcp(servicioFalso().servicio, gasto(10));
  const r = await atenderMcp(servidor, [TOKEN], { metodo: "GET", autorizacion: `Bearer ${TOKEN}`, cuerpo: null });
  assert.equal(r.estado, 405);
});

test("manejarHttp habla Request/Response estándar", async () => {
  const servidor = crearServidorMcp(servicioFalso().servicio, gasto(10));
  const res = await manejarHttp(servidor, [TOKEN])(new Request("http://x/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify(rpc("tools/list")),
  }));
  assert.equal(res.status, 200);
  assert.equal((await res.json()).result.tools.length, 7);
});

test("el log de un error interno no guarda su mensaje ni su stack (Kerckhoffs EA-169)", async () => {
  const { servicio } = servicioFalso();
  servicio.expediente = async () => { throw new Error("postgres://usuario:clave@db/leaseme"); };
  const original = console.error;
  const log: string[] = [];
  console.error = (...a: unknown[]) => { log.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : String(x))).join(" ")); };
  try {
    await llamar(crearServidorMcp(servicio, gasto(10)), "expediente", { mission_id: "m1" });
  } finally {
    console.error = original;
  }
  assert.equal(log.length, 1);
  assert.doesNotMatch(log[0], /clave|postgres:/);
  assert.match(log[0], /expediente/);
});
