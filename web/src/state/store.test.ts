import { describe, expect, it } from "vitest";
import demo from "@leaseme/fixtures";
import type { Card, MissionEvent } from "@leaseme/shared";
import { initialState, reducer, type State } from "./store";

const events = demo.events as MissionEvent[];
const eventOf = <T extends MissionEvent["type"]>(type: T) =>
  events.find((e) => e.type === type) as Extract<MissionEvent, { type: T }>;
const play = (state: State, list: MissionEvent[]) =>
  list.reduce((s, event) => reducer(s, { type: "missionEvent", event }), state);

describe("reducer", () => {
  it("un mission_error repetido tras reintentar vuelve a marcar el error", () => {
    const error = { missionId: "m", seq: 9, at: 1, agent: "orchestrator", type: "mission_error", payload: { message: "Sin cuota" } } as MissionEvent;
    let s = play({ ...initialState, mission: { ...initialState.mission, id: "m", status: "running" } }, [error]);
    s = reducer(s, { type: "setMissionStatus", status: "running" });
    s = play(s, [error]);
    expect(s.mission).toMatchObject({ status: "error", error: "Sin cuota" });
    expect(s.mission.events).toHaveLength(1);
  });

  it("un mission_done repetido deja la misión terminada sin duplicar eventos", () => {
    const done = { missionId: "m", seq: 3, at: 1, agent: "orchestrator", type: "mission_done", payload: { cards: 0, discarded: 0 } } as MissionEvent;
    let s = play({ ...initialState, mission: { ...initialState.mission, id: "m", status: "running" } }, [done]);
    s = reducer(s, { type: "setMissionStatus", status: "running" });
    s = play(s, [done]);
    expect(s.mission.status).toBe("done");
    expect(s.mission.events).toHaveLength(1);
  });

  it("empieza en Lugares, en español, con 30 y 45 minutos", () => {
    expect(initialState.step).toBe("lugares");
    expect(initialState.lang).toBe("es");
    expect(initialState.criteria.idealMin).toBe(30);
    expect(initialState.criteria.maxMin).toBe(45);
  });

  it("cicla un chip: apagado, me gustaría, indispensable, apagado", () => {
    let s = reducer(initialState, { type: "cycleChip", chip: "parking" });
    expect(s.criteria.chips.parking).toBe("nice");
    s = reducer(s, { type: "cycleChip", chip: "parking" });
    expect(s.criteria.chips.parking).toBe("must");
    s = reducer(s, { type: "cycleChip", chip: "parking" });
    expect(s.criteria.chips.parking).toBe("off");
  });

  it("mantiene el máximo arriba del ideal", () => {
    const s = reducer(initialState, { type: "setCriteria", patch: { idealMin: 40, maxMin: 35 } });
    expect(s.criteria.maxMin).toBe(45);
  });

  it("deja subir el máximo hasta 2 horas y ahí lo topa", () => {
    expect(reducer(initialState, { type: "setCriteria", patch: { maxMin: 90 } }).criteria.maxMin).toBe(90);
    expect(reducer(initialState, { type: "setCriteria", patch: { maxMin: 150 } }).criteria.maxMin).toBe(120);
  });

  it("sube el máximo cuando el ideal lo alcanza", () => {
    const s = reducer(initialState, { type: "setCriteria", patch: { idealMin: 45 } });
    expect(s.criteria.maxMin).toBe(50);
  });

  it("agrega, edita y quita anclas", () => {
    const anchor = demo.anchors[0] as State["anchors"][number];
    let s = reducer(initialState, { type: "addAnchor", anchor });
    expect(s.anchors).toEqual([anchor]);
    s = reducer(s, { type: "updateAnchor", anchor: { ...anchor, label: "Oficina" } });
    expect(s.anchors[0].label).toBe("Oficina");
    s = reducer(s, { type: "removeAnchor", id: anchor.id });
    expect(s.anchors).toEqual([]);
  });

  it("al iniciar la misión guarda el id y queda corriendo", () => {
    const s = reducer(initialState, { type: "missionStarted", id: "m1" });
    expect(s.mission.id).toBe("m1");
    expect(s.mission.status).toBe("running");
  });

  it("junta cartas y descartados conforme llegan los eventos y termina en done", () => {
    const s = play(reducer(initialState, { type: "missionStarted", id: "demo" }), events);
    expect(s.mission.cards).toHaveLength(6);
    expect(s.mission.discarded).toHaveLength(4);
    expect(s.mission.status).toBe("done");
    expect(s.mission.events).toHaveLength(events.length);
  });

  it("ignora un evento repetido", () => {
    const started = reducer(initialState, { type: "missionStarted", id: "demo" });
    const s = play(started, [...events, ...events]);
    expect(s.mission.cards).toHaveLength(6);
    expect(s.mission.events).toHaveLength(events.length);
  });

  it("un error de misión conserva las cartas que ya llegaron", () => {
    const firstCard = eventOf("card_ready");
    const error: MissionEvent = {
      missionId: "demo",
      seq: 999,
      at: 31000,
      agent: "curator",
      type: "mission_error",
      payload: { message: "Se cayó el servicio de trayectos" },
    };
    const s = play(reducer(initialState, { type: "missionStarted", id: "demo" }), [firstCard, error]);
    expect(s.mission.status).toBe("error");
    expect(s.mission.error).toBe("Se cayó el servicio de trayectos");
    expect(s.mission.cards).toHaveLength(1);
  });

  it("me gusta y descartar se excluyen entre sí", () => {
    let s = reducer(initialState, { type: "like", cardId: "c1" });
    expect(s.liked).toEqual(["c1"]);
    s = reducer(s, { type: "dismiss", cardId: "c1" });
    expect(s.liked).toEqual([]);
    expect(s.dismissed).toEqual(["c1"]);
    s = reducer(s, { type: "like", cardId: "c1" });
    expect(s.liked).toEqual(["c1"]);
    expect(s.dismissed).toEqual([]);
  });

  it("un segundo me gusta lo quita", () => {
    const s = reducer(reducer(initialState, { type: "like", cardId: "c1" }), { type: "like", cardId: "c1" });
    expect(s.liked).toEqual([]);
  });

  it("reiniciar la misión conserva anclas, ficha e id", () => {
    const anchor = demo.anchors[0] as State["anchors"][number];
    let s = reducer(initialState, { type: "addAnchor", anchor });
    s = play(reducer(s, { type: "missionStarted", id: "demo" }), events);
    s = reducer(s, { type: "like", cardId: (demo.result.cards[0] as Card).id });
    s = reducer(s, { type: "missionReset" });
    expect(s.mission.cards).toEqual([]);
    expect(s.mission.events).toEqual([]);
    expect(s.mission.status).toBe("running");
    expect(s.mission.id).toBe("demo");
    expect(s.liked).toEqual([]);
    expect(s.anchors).toEqual([anchor]);
  });

  it("cambia de paso y de idioma", () => {
    let s = reducer(initialState, { type: "go", step: "ficha" });
    expect(s.step).toBe("ficha");
    s = reducer(s, { type: "setLang", lang: "en" });
    expect(s.lang).toBe("en");
  });
});
