import { avalFact, duel, type Anchor, type Criteria } from "@leaseme/shared";
import { COSTO_MISION_USD, ErrorDeclarado } from "../../mcp/src/servidor.ts";
import type { GastoDiario, ServicioMision } from "../../mcp/src/servicio.ts";
import type { MissionRecord, MissionStore } from "../ports";

/** Lanza una misión igual que POST /missions. Devuelve null si ya hay demasiadas en curso. */
export type Lanzador = (anchors: Anchor[], criteria: Criteria) => { missionId: string } | null;

/** El conector MCP sobre el store y el lanzador de la API. */
export function servicioMision(
  store: MissionStore,
  lanzador: Lanzador,
  registro: (missionId: string) => MissionRecord | undefined,
  gasto: GastoDiario,
): ServicioMision {
  const lanzar = async (anchors: Anchor[], criteria: Criteria) => {
    const r = lanzador(anchors, criteria);
    if (!r) throw new ErrorDeclarado("servicio", "Hay demasiadas misiones en curso. Intenta en un momento.");
    await gasto.cargar(COSTO_MISION_USD);
    return r;
  };
  const resultado = (missionId: string) => {
    const r = store.result(missionId);
    if (!r) throw new ErrorDeclarado("no_existe", `No hay una misión ${missionId}.`);
    return r;
  };

  return {
    lanzar: (anclas, ficha) => lanzar(anclas, ficha),
    async eventos(missionId, desdeSeq) {
      if (!store.has(missionId)) throw new ErrorDeclarado("no_existe", `No hay una misión ${missionId}.`);
      return store.events(missionId).filter((e) => e.seq > desdeSeq);
    },
    resultado: async (missionId) => store.result(missionId),
    async duelo(missionId, a, b, pesos) {
      const { cards } = resultado(missionId);
      const ca = cards.find((c) => c.id === a);
      const cb = cards.find((c) => c.id === b);
      if (!ca || !cb) throw new ErrorDeclarado("no_existe", `La misión ${missionId} no tiene la carta ${!ca ? a : b}.`);
      return duel(ca, cb, pesos, { a: avalFact(ca), b: avalFact(cb) });
    },
    expediente: async (missionId) => ({ cards: resultado(missionId).cards }),
    async repetir(missionId) {
      const r = registro(missionId);
      if (!r) throw new ErrorDeclarado("no_existe", `No hay una misión ${missionId} que repetir.`);
      return lanzar(r.anchors, r.criteria);
    },
  };
}
