import type { Anchor, Card, Criteria, MissionEvent } from "@leaseme/shared";
import { describe, expect, it } from "vitest";
import demo from "../../fixtures/mission-demo.json";
import { COSTO_MISION_USD, ErrorDeclarado } from "../mcp/src/servidor.ts";
import { memoryStore } from "../src/adapters/memoryStore";
import { gastoDiario, servicioMision } from "../src/mcp/servicio";
import { anchors, criteria } from "./helpers";

const cards = demo.result.cards as unknown as Card[];
const base = { at: 0, agent: "curator" as const };

/** Un lanzador que no corre agentes: crea la misión y deja dos cartas de la misión grabada. */
function setup(opts: { busy?: boolean } = {}) {
  const store = memoryStore();
  const launched: { anchors: Anchor[]; criteria: Criteria }[] = [];
  let n = 0;
  const launch = (a: Anchor[], c: Criteria) => {
    if (opts.busy) return null;
    const missionId = `m${++n}`;
    launched.push({ anchors: a, criteria: c });
    store.create({ missionId, anchors: a, criteria: c });
    store.append({ ...base, missionId, seq: 1, type: "card_ready", payload: { card: cards[0] } });
    store.append({ ...base, missionId, seq: 2, type: "card_ready", payload: { card: cards[1] } });
    store.append({ ...base, missionId, seq: 3, type: "mission_done", payload: { cards: 2, discarded: 0 } } as MissionEvent);
    return missionId;
  };
  return { store, launched, launch };
}

async function codigo(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return e instanceof ErrorDeclarado ? e.codigo : "otro";
  }
  return "sin error";
}

describe("servicioMision", () => {
  it("lanza con las anclas y la ficha y devuelve el id", async () => {
    const { store, launched, launch } = setup();
    const servicio = servicioMision({ store, launch });
    expect(await servicio.lanzar(anchors, criteria, "mcp")).toEqual({ missionId: "m1" });
    expect(launched).toEqual([{ anchors, criteria }]);
  });

  it("con demasiadas misiones en curso no lanza y lo declara", async () => {
    const { store, launch } = setup({ busy: true });
    expect(await codigo(servicioMision({ store, launch }).lanzar(anchors, criteria, "mcp"))).toBe("servicio");
  });

  it("aparta el costo de la misión del tope diario solo si se lanzó", async () => {
    const gasto = gastoDiario({ topeUsd: 1 });
    await servicioMision({ ...setup(), gasto }).lanzar(anchors, criteria, "mcp");
    expect(await gasto.restante()).toBe(1 - COSTO_MISION_USD);
    await codigo(servicioMision({ ...setup({ busy: true }), gasto }).lanzar(anchors, criteria, "mcp"));
    expect(await gasto.restante()).toBe(1 - COSTO_MISION_USD);
  });

  it("dos lanzamientos a la vez no pasan el tope: el segundo es tope_diario y no lanza", async () => {
    const { store, launched, launch } = setup();
    const gasto = gastoDiario({ topeUsd: COSTO_MISION_USD });
    const servicio = servicioMision({ store, launch, gasto });
    const r = await Promise.all([codigo(servicio.lanzar(anchors, criteria, "mcp")), codigo(servicio.lanzar(anchors, criteria, "mcp"))]);
    expect(r.sort()).toEqual(["sin error", "tope_diario"]);
    expect(launched).toHaveLength(1);
    expect(await gasto.restante()).toBe(0);
  });

  it("valida anclas y ficha con las mismas reglas que la app", async () => {
    const { store, launched, launch } = setup();
    const servicio = servicioMision({ store, launch });
    expect(await codigo(servicio.lanzar(anchors, { ...criteria, idealMin: 50, maxMin: 40 }, "mcp"))).toBe("entrada");
    expect(launched).toHaveLength(0);
  });

  it("da los eventos después del número pedido", async () => {
    const { store, launch } = setup();
    const servicio = servicioMision({ store, launch });
    const { missionId } = await servicio.lanzar(anchors, criteria, "mcp");
    expect((await servicio.eventos(missionId, 1)).map((e) => e.seq)).toEqual([2, 3]);
  });

  it("una misión que no existe es no_existe, en eventos, duelo, expediente y repetir", async () => {
    const servicio = servicioMision(setup());
    expect(await codigo(servicio.eventos("nada", 0))).toBe("no_existe");
    expect(await codigo(servicio.duelo("nada", "a", "b", {}))).toBe("no_existe");
    expect(await codigo(servicio.expediente("nada"))).toBe("no_existe");
    expect(await codigo(servicio.repetir("nada"))).toBe("no_existe");
    expect(await servicio.resultado("nada")).toBeNull();
  });

  it("el resultado y el expediente traen las cartas de la misión", async () => {
    const servicio = servicioMision(setup());
    const { missionId } = await servicio.lanzar(anchors, criteria, "mcp");
    expect((await servicio.resultado(missionId))?.cards.map((c) => c.id).sort()).toEqual([cards[0].id, cards[1].id].sort());
    expect((await servicio.expediente(missionId)).cards).toHaveLength(2);
  });

  it("el duelo compara dos cartas con los pesos pedidos y una carta ajena es no_existe", async () => {
    const servicio = servicioMision(setup());
    const { missionId } = await servicio.lanzar(anchors, criteria, "mcp");
    const duelo = await servicio.duelo(missionId, cards[0].id, cards[1].id, { price: 2 });
    expect(duelo.rows.find((r) => r.id === "price")?.weight).toBe(2);
    expect(["a", "b", "tie"]).toContain(duelo.winner);
    expect(await codigo(servicio.duelo(missionId, cards[0].id, "otra", {}))).toBe("no_existe");
  });

  it("repetir lanza otra misión con las mismas anclas y ficha", async () => {
    const { store, launched, launch } = setup();
    const servicio = servicioMision({ store, launch });
    const { missionId } = await servicio.lanzar(anchors, criteria, "mcp");
    expect(await servicio.repetir(missionId)).toEqual({ missionId: "m2" });
    expect(launched[1]).toEqual({ anchors, criteria });
  });
});

describe("gastoDiario", () => {
  it("descuenta lo cargado y vuelve a empezar al cambiar el día", async () => {
    let ahora = new Date("2026-12-11T18:00:00Z");
    const gasto = gastoDiario({ topeUsd: 25, ahora: () => ahora });
    expect(await gasto.cargar(0.5)).toBe(24.5);
    expect(await gasto.restante()).toBe(24.5);
    ahora = new Date("2026-12-12T18:00:00Z");
    expect(await gasto.restante()).toBe(25);
  });

  it("el día se cuenta en hora de la Ciudad de México", async () => {
    // 11-dic 23:30 en CDMX ya es 12-dic en UTC: sigue siendo el mismo día de gasto.
    let ahora = new Date("2026-12-12T05:30:00Z");
    const gasto = gastoDiario({ topeUsd: 1, ahora: () => ahora });
    await gasto.cargar(0.5);
    ahora = new Date("2026-12-12T05:59:00Z");
    expect(await gasto.restante()).toBe(0.5);
    ahora = new Date("2026-12-12T06:01:00Z");
    expect(await gasto.restante()).toBe(1);
  });
});
