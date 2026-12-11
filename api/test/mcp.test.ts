import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { catalogSource } from "../src/adapters/catalogSource";
import { circleZones } from "../src/adapters/circleZones";
import { estimateRoutes } from "../src/adapters/estimateRoutes";
import { memoryStore } from "../src/adapters/memoryStore";
import { buildApp, type AppDeps } from "../src/http/app";
import { gastoDiario } from "../src/mcp/gasto";
import { anchors, criteria } from "./helpers";

const TOKEN = "token-de-prueba-123";

let app: FastifyInstance | null = null;
afterEach(async () => {
  await app?.close();
  app = null;
});

async function start(over: Partial<AppDeps> = {}) {
  app = buildApp({
    store: memoryStore(),
    source: catalogSource(),
    routes: estimateRoutes(),
    pois: { label: "ninguno", near: async (points) => points.map(() => []) },
    zones: circleZones(),
    replayMaxGapMs: 0,
    mcp: { tokens: [TOKEN], topeDiarioUsd: 10 },
    ...over,
  });
  const base = await app.listen({ port: 0, host: "127.0.0.1" });
  let id = 0;
  const rpc = async (method: string, params?: unknown, token: string | null = TOKEN) => {
    const res = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    });
    return { status: res.status, body: res.status === 200 ? await res.json() : null };
  };
  const tool = async (name: string, args: unknown) => (await rpc("tools/call", { name, arguments: args })).body.result;
  return { base, rpc, tool };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Pide estado_mision hasta que la misión termina. */
async function hastaTerminar(tool: (n: string, a: unknown) => Promise<any>, missionId: string) {
  for (let i = 0; i < 200; i++) {
    const r = await tool("estado_mision", { mission_id: missionId });
    if (r.structuredContent.terminada) return r;
    await sleep(25);
  }
  throw new Error("la misión no terminó");
}

describe("conector MCP montado en la API", () => {
  it("sin tokens configurados no monta /mcp", async () => {
    const { base } = await start({ mcp: undefined });
    const res = await fetch(`${base}/mcp`, { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } });
    expect(res.status).toBe(404);
  });

  it("sin bearer responde 401", async () => {
    const { rpc } = await start();
    expect((await rpc("tools/list", undefined, null)).status).toBe(401);
    expect((await rpc("tools/list", undefined, "otro")).status).toBe(401);
  });

  it("lista las siete tools", async () => {
    const { rpc } = await start();
    const { body } = await rpc("tools/list");
    expect(body.result.tools.map((t: { name: string }) => t.name).sort()).toEqual(
      ["cartas", "carta", "duelo", "estado_mision", "expediente", "lanzar_mision", "repetir_mision"].sort(),
    );
  });

  it("lanza una misión real, la sigue y trae sus cartas", async () => {
    const { tool } = await start();
    const lanzada = await tool("lanzar_mision", { anclas: anchors, ficha: criteria });
    expect(lanzada.isError).toBeUndefined();
    const missionId = lanzada.structuredContent.mission_id as string;

    const fin = await hastaTerminar(tool, missionId);
    expect(fin.structuredContent.eventos.at(-1).type).toBe("mission_done");

    const tarde = await tool("estado_mision", { mission_id: missionId, desde_seq: fin.structuredContent.ultimo_seq });
    expect(tarde.structuredContent.eventos).toEqual([]);

    const cartas = await tool("cartas", { mission_id: missionId });
    expect(cartas.structuredContent.estado).toBe("done");
    expect(cartas.structuredContent.cartas.length).toBeGreaterThan(1);

    const [a, b] = cartas.structuredContent.cartas;
    const duelo = await tool("duelo", { mission_id: missionId, a: a.card_id, b: b.card_id, pesos: { price: 2 } });
    expect(duelo.isError).toBeUndefined();
    expect(duelo.structuredContent.duelo.rows.find((r: { id: string }) => r.id === "price").weight).toBe(2);

    const expediente = await tool("expediente", { mission_id: missionId });
    expect(expediente.structuredContent.cartas.length).toBe(cartas.structuredContent.cartas.length);
  });

  it("repetir_mision lanza otra misión con las mismas anclas y ficha", async () => {
    const { tool } = await start();
    const primera = (await tool("lanzar_mision", { anclas: anchors, ficha: criteria })).structuredContent.mission_id;
    const otra = await tool("repetir_mision", { mission_id: primera });
    expect(otra.isError).toBeUndefined();
    expect(otra.structuredContent.mission_id).not.toBe(primera);
    await hastaTerminar(tool, otra.structuredContent.mission_id);
  });

  it("una misión o una carta que no existe es un error declarado", async () => {
    const { tool } = await start();
    const r = await tool("cartas", { mission_id: "no-existe" });
    expect(r.structuredContent.error.codigo).toBe("no_existe");
    const rep = await tool("repetir_mision", { mission_id: "no-existe" });
    expect(rep.structuredContent.error.codigo).toBe("no_existe");

    const id = (await tool("lanzar_mision", { anclas: anchors, ficha: criteria })).structuredContent.mission_id;
    await hastaTerminar(tool, id);
    const d = await tool("duelo", { mission_id: id, a: "x", b: "y" });
    expect(d.structuredContent.error.codigo).toBe("no_existe");
  });

  it("cada misión lanzada por el conector se carga al tope diario", async () => {
    const { tool } = await start({ mcp: { tokens: [TOKEN], topeDiarioUsd: 0.5 } });
    const primera = await tool("lanzar_mision", { anclas: anchors, ficha: criteria });
    expect(primera.isError).toBeUndefined();
    const segunda = await tool("lanzar_mision", { anclas: anchors, ficha: criteria });
    expect(segunda.structuredContent.error.codigo).toBe("tope_diario");
  });
});

describe("gastoDiario", () => {
  it("se reinicia al cambiar el día en Ciudad de México", async () => {
    let ahora = Date.parse("2026-12-11T05:30:00Z"); // 23:30 del 10-dic en CDMX
    const gasto = gastoDiario(1, () => ahora);
    await gasto.cargar(0.75);
    expect(await gasto.restante()).toBeCloseTo(0.25);
    ahora = Date.parse("2026-12-11T06:30:00Z"); // 00:30 del 11-dic en CDMX
    expect(await gasto.restante()).toBe(1);
  });
});
