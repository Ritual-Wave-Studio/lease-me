// Lo que el conector MCP (api/mcp) necesita de la API: las mismas misiones que usa la app,
// sobre el mismo almacén y el mismo lanzador, y un tope de gasto diario.
import { avalFact, duel, type Anchor, type Card, type Criteria } from "@leaseme/shared";
import { COSTO_MISION_USD, ErrorDeclarado } from "../../mcp/src/servidor.ts";
import type { GastoDiario, ServicioMision } from "../../mcp/src/servicio.ts";
import { InvalidRequest, parseAnchors, parseCriteria } from "../http/validate";
import type { MissionStore } from "../ports";

/** Lanza una misión y devuelve su id, o nulo si hay demasiadas en curso. */
export type Lanzador = (anchors: Anchor[], criteria: Criteria) => string | null;

export function servicioMision(deps: { store: MissionStore; launch: Lanzador; gasto?: GastoDiario }): ServicioMision {
  const { store } = deps;

  const existe = (missionId: string) => {
    if (!store.has(missionId)) throw new ErrorDeclarado("no_existe", `No hay una misión ${missionId}.`);
  };
  const cartas = (missionId: string): Card[] => {
    existe(missionId);
    return store.result(missionId)?.cards ?? [];
  };
  const lanzar = async (anchors: Anchor[], criteria: Criteria) => {
    // Mismas reglas que POST /missions (por ejemplo, el trayecto máximo mayor que el ideal).
    try {
      anchors = parseAnchors(anchors);
      criteria = parseCriteria(criteria);
    } catch (e) {
      if (e instanceof InvalidRequest) throw new ErrorDeclarado("entrada", e.message);
      throw e;
    }
    // Se aparta el costo antes de lanzar: dos lanzamientos a la vez no pueden pasar juntos el tope.
    const { gasto } = deps;
    if (gasto && (await gasto.cargar(COSTO_MISION_USD)) < 0) {
      const restante = await gasto.cargar(-COSTO_MISION_USD);
      throw new ErrorDeclarado("tope_diario", `Se alcanzó el tope de gasto de hoy (quedan $${restante.toFixed(2)} USD). Vuelve mañana.`);
    }
    const missionId = deps.launch(anchors, criteria);
    if (!missionId) {
      await gasto?.cargar(-COSTO_MISION_USD);
      throw new ErrorDeclarado("servicio", "Hay demasiadas misiones en curso. Intenta en un momento.");
    }
    return { missionId };
  };

  return {
    lanzar: (anchors, criteria) => lanzar(anchors, criteria),
    async eventos(missionId, desdeSeq) {
      existe(missionId);
      return store.events(missionId).filter((e) => e.seq > desdeSeq);
    },
    async resultado(missionId) {
      return store.result(missionId);
    },
    async duelo(missionId, a, b, pesos) {
      const todas = cartas(missionId);
      const ca = todas.find((c) => c.id === a);
      const cb = todas.find((c) => c.id === b);
      if (!ca || !cb) throw new ErrorDeclarado("no_existe", `La misión ${missionId} no tiene la carta ${!ca ? a : b}.`);
      return duel(ca, cb, pesos, { a: avalFact(ca), b: avalFact(cb) });
    },
    async expediente(missionId) {
      return { cards: cartas(missionId) };
    },
    async repetir(missionId) {
      const record = store.record(missionId);
      if (!record) throw new ErrorDeclarado("no_existe", `No hay una misión ${missionId}.`);
      return lanzar(record.anchors, record.criteria);
    },
  };
}

const diaCdmx = (fecha: Date) => fecha.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });

/** Tope de gasto diario en memoria. El día se cuenta en hora de la Ciudad de México. */
export function gastoDiario(opts: { topeUsd: number; ahora?: () => Date }): GastoDiario {
  const ahora = opts.ahora ?? (() => new Date());
  let dia = "";
  let gastado = 0;
  const alDia = () => {
    const hoy = diaCdmx(ahora());
    if (hoy !== dia) {
      dia = hoy;
      gastado = 0;
    }
  };
  return {
    async cargar(usd) {
      alDia();
      gastado += usd;
      return opts.topeUsd - gastado;
    },
    async restante() {
      alDia();
      return opts.topeUsd - gastado;
    },
  };
}
