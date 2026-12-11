// Modelos vía OpenRouter con failsafe: [primario, Gemini 3.8 Flash] en OpenRouter y, si
// OpenRouter cae, Anthropic directo. Sin red: fetch falso.
import { test } from "node:test";
import assert from "node:assert/strict";
import { crearModelo, ModeloError } from "../src/modelo.ts";

const HERR = [{ nombre: "cartas", descripcion: "Cartas de la misión", parametros: { type: "object", properties: {} } }];

function respOR(msg: any, cost = 0.0012) {
  return new Response(JSON.stringify({ choices: [{ message: msg }], usage: { prompt_tokens: 100, completion_tokens: 20, cost } }),
    { headers: { "content-type": "application/json" } });
}

test("OpenRouter: texto, costo de usage.cost y modelos con respaldo", async () => {
  const pedidos: any[] = [];
  const f = async (url: string, init: any) => { pedidos.push({ url, cuerpo: JSON.parse(init.body), h: init.headers }); return respOR({ content: "hola" }); };
  const m = crearModelo({ openrouterKey: "OR", modelo: "anthropic/claude-haiku-5.5", fetch: f });
  const r = await m.completar([{ role: "user", content: "hi" }]);
  assert.equal(r.texto, "hola"); assert.equal(r.costoUsd, 0.0012); assert.equal(r.proveedor, "openrouter");
  assert.deepEqual(pedidos[0].cuerpo.models, ["anthropic/claude-haiku-5.5", "google/gemini-3.8-flash"]);
  assert.deepEqual(pedidos[0].cuerpo.usage, { include: true });
  assert.equal(pedidos[0].h.authorization, "Bearer OR");
});

test("OpenRouter: llamadas a herramientas", async () => {
  const f = async () => respOR({ content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "cartas", arguments: "{\"mission_id\":\"m1\"}" } }] });
  const r = await crearModelo({ openrouterKey: "OR", modelo: "x", fetch: f }).completar([{ role: "user", content: "?" }], HERR);
  assert.deepEqual(r.llamadas, [{ id: "c1", nombre: "cartas", args: { mission_id: "m1" } }]);
});

test("OpenRouter caído: cae a Anthropic directo con el modelo traducido", async () => {
  const urls: string[] = []; let cuerpoA: any;
  const f = async (url: string, init: any) => {
    urls.push(url);
    if (url.includes("openrouter")) return new Response("caido", { status: 503 });
    cuerpoA = JSON.parse(init.body);
    return new Response(JSON.stringify({ content: [{ type: "text", text: "desde anthropic" }], usage: { input_tokens: 1000, output_tokens: 100 } }), { headers: { "content-type": "application/json" } });
  };
  const r = await crearModelo({ openrouterKey: "OR", anthropicKey: "AK", modelo: "anthropic/claude-haiku-5.5", fetch: f })
    .completar([{ role: "system", content: "sé breve" }, { role: "user", content: "hi" }]);
  assert.equal(r.texto, "desde anthropic"); assert.equal(r.proveedor, "anthropic");
  assert.equal(cuerpoA.model, "claude-haiku-5-5"); assert.equal(cuerpoA.system, "sé breve");
  assert.equal(r.costoUsd, (1000 * 0.1 + 100 * 0.5) / 1_000_000);
  assert.ok(urls[0].includes("openrouter") && urls[1].includes("anthropic"));
});

test("Anthropic con herramientas: tool_use se vuelve llamada", async () => {
  const f = async (url: string, init: any) => {
    if (url.includes("openrouter")) throw new TypeError("fetch failed");
    const c = JSON.parse(init.body);
    assert.equal(c.tools[0].name, "cartas"); assert.ok(c.tools[0].input_schema);
    return new Response(JSON.stringify({ content: [{ type: "tool_use", id: "t1", name: "cartas", input: { mission_id: "m1" } }], usage: { input_tokens: 10, output_tokens: 5 } }), { headers: { "content-type": "application/json" } });
  };
  const r = await crearModelo({ openrouterKey: "OR", anthropicKey: "AK", modelo: "anthropic/claude-sonnet-5.5", fetch: f }).completar([{ role: "user", content: "?" }], HERR);
  assert.deepEqual(r.llamadas, [{ id: "t1", nombre: "cartas", args: { mission_id: "m1" } }]);
});

test("todo caído: ModeloError con los dos motivos", async () => {
  const f = async (url: string) => new Response("no", { status: url.includes("openrouter") ? 500 : 529 });
  await assert.rejects(crearModelo({ openrouterKey: "OR", anthropicKey: "AK", modelo: "x", fetch: f }).completar([{ role: "user", content: "?" }]),
    (e: any) => e instanceof ModeloError && /openrouter: HTTP 500/.test(e.message) && /anthropic: HTTP 529/.test(e.message));
});

test("sin llave de Anthropic, el fallo de OpenRouter es ModeloError", async () => {
  const f = async () => new Response("no", { status: 500 });
  await assert.rejects(crearModelo({ openrouterKey: "OR", modelo: "x", fetch: f }).completar([{ role: "user", content: "?" }]), ModeloError);
});
