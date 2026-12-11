// Contrato con Jacobs y su cliente MCP. Sin red: fetch falso que habla MCP (Streamable HTTP).
import { test } from "node:test";
import assert from "node:assert/strict";
import { BuscarAnunciosOut, JacobsError } from "../src/contrato-jacobs.ts";
import { crearClienteJacobs } from "../src/jacobs.ts";

const ANUNCIO = {
  source: "inmuebles24", sourceId: "1", url: "https://www.inmuebles24.com/x-1.html",
  title: null, price: 36500, maintenance: null, deposit: null, m2: 100, beds: 3, baths: null, parking: null,
  colonia: "Roma", alcaldia: null, street: null, description: null, phone: null, publisher: null,
  publishedAt: null, petsAllowed: null, furnished: null, requiresAval: null,
  evidence: [{ field: "price", value: "36500", quote: "MN 36,500", apiSource: "inmuebles24" }],
};
const SALIDA = {
  anuncios: [ANUNCIO], parcial: false, citas_descartadas: 0, url_listado: "https://www.inmuebles24.com/l.html",
  costo_usd: 0.004, costo_modelo_usd: 0.003, costo_directo_usd: 0,
  provider_status: { linkup: { estado: "ok", costo_usd: 0.001 } },
};

test("el contrato acepta una salida real de buscar_anuncios", () => {
  assert.equal(BuscarAnunciosOut.parse(SALIDA).anuncios[0].price, 36500);
});

test("el contrato rechaza un anuncio sin evidence", () => {
  const { evidence, ...sin } = ANUNCIO;
  assert.throws(() => BuscarAnunciosOut.parse({ ...SALIDA, anuncios: [sin] }));
});

test("el contrato acepta el error declarado", () => {
  assert.equal(JacobsError.parse({ error: { codigo: "tope_diario", motivo: "x", costo_usd: 0 } }).error.codigo, "tope_diario");
});

/** fetch falso: initialize (con sesión) -> initialized -> tools/call. `responder` decide el resultado. */
function fetchFalso(responder: (nombre: string, args: any) => any, opts: { sse?: boolean; demora?: number } = {}) {
  const pedidos: any[] = [];
  const f = async (_url: string, init: any) => {
    const cuerpo = JSON.parse(init.body);
    pedidos.push({ cuerpo, headers: init.headers });
    if (opts.demora) await new Promise((r) => setTimeout(r, opts.demora));
    if (init.signal?.aborted) throw new DOMException("abortado", "AbortError");
    if (cuerpo.method === "initialize") {
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: cuerpo.id, result: { protocolVersion: "2025-06-18", capabilities: {}, serverInfo: { name: "jacobs" } } }),
        { headers: { "content-type": "application/json", "mcp-session-id": "S1" } });
    }
    if (cuerpo.method === "notifications/initialized") return new Response(null, { status: 202 });
    const r = { jsonrpc: "2.0", id: cuerpo.id, result: { content: [], structuredContent: responder(cuerpo.params.name, cuerpo.params.arguments), isError: false } };
    if (opts.sse) return new Response(`event: message\ndata: ${JSON.stringify(r)}\n\n`, { headers: { "content-type": "text/event-stream" } });
    return new Response(JSON.stringify(r), { headers: { "content-type": "application/json" } });
  };
  return { f, pedidos };
}

test("el cliente inicializa, manda el token y la sesión, y valida la salida", async () => {
  const { f, pedidos } = fetchFalso(() => SALIDA);
  const j = crearClienteJacobs({ url: "https://jacobs/mcp", token: "T", fetch: f });
  const out = await j.buscarAnuncios({ colonia: "Roma Norte", portal: "inmuebles24", filtros: { max_price: 40000 } });
  assert.ok(!("error" in out) && out.anuncios.length === 1);
  assert.deepEqual(pedidos.map((p) => p.cuerpo.method), ["initialize", "notifications/initialized", "tools/call"]);
  assert.equal(pedidos[2].headers.authorization, "Bearer T");
  assert.equal(pedidos[2].headers["mcp-session-id"], "S1");
  assert.equal(pedidos[2].cuerpo.params.name, "buscar_anuncios");
});

test("el cliente lee respuestas SSE", async () => {
  const { f } = fetchFalso(() => SALIDA, { sse: true });
  const out = await crearClienteJacobs({ url: "u", token: "T", fetch: f }).buscarAnuncios({ colonia: "x", portal: "lamudi", filtros: { max_price: 1 } });
  assert.ok(!("error" in out));
});

test("la sesión se reusa entre llamadas", async () => {
  const { f, pedidos } = fetchFalso(() => SALIDA);
  const j = crearClienteJacobs({ url: "u", token: "T", fetch: f });
  await j.buscarAnuncios({ colonia: "x", portal: "lamudi", filtros: { max_price: 1 } });
  await j.buscarAnuncios({ colonia: "y", portal: "lamudi", filtros: { max_price: 1 } });
  assert.equal(pedidos.filter((p) => p.cuerpo.method === "initialize").length, 1);
});

test("respuesta fuera de contrato es error declarado", async () => {
  const { f } = fetchFalso(() => ({ anuncios: [{ source: "x" }] }));
  const out = await crearClienteJacobs({ url: "u", token: "T", fetch: f }).buscarAnuncios({ colonia: "x", portal: "lamudi", filtros: { max_price: 1 } });
  assert.ok("error" in out && out.error.codigo === "proveedor" && out.error.motivo.includes("fuera de contrato"));
});

test("el error declarado de Jacobs pasa tal cual", async () => {
  const { f } = fetchFalso(() => ({ error: { codigo: "tope_diario", motivo: "se alcanzo", costo_usd: 0 } }));
  const out = await crearClienteJacobs({ url: "u", token: "T", fetch: f }).buscarAnuncios({ colonia: "x", portal: "lamudi", filtros: { max_price: 1 } });
  assert.ok("error" in out && out.error.codigo === "tope_diario");
});

test("plazo vencido es error declarado, no excepción", async () => {
  const { f } = fetchFalso(() => SALIDA, { demora: 200 });
  const out = await crearClienteJacobs({ url: "u", token: "T", fetch: f, plazoMs: 50 }).buscarAnuncios({ colonia: "x", portal: "lamudi", filtros: { max_price: 1 } });
  assert.ok("error" in out && out.error.motivo === "plazo vencido");
});

test("red caída es error declarado", async () => {
  const f = async () => { throw new TypeError("fetch failed"); };
  const out = await crearClienteJacobs({ url: "u", token: "T", fetch: f as any }).senalesDeRiesgo({ title: "Depto" });
  assert.ok("error" in out && out.error.codigo === "proveedor");
});
