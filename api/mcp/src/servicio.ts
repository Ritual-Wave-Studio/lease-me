// Lo que el conector necesita de la API de la misión. La API (Fastify) lo implementa con su
// store y su runner; el conector no depende de Fastify ni de cómo se guarda la misión.
import type { Anchor, Card, Criteria, MissionEvent, MissionResult } from "../../../shared/src/types.ts";
import type { CriterionId, DuelResult } from "../../../shared/src/duel.ts";

export type Pesos = Partial<Record<CriterionId, 1 | 2>>;

export interface ServicioMision {
  lanzar(anclas: Anchor[], ficha: Criteria, usuario: string): Promise<{ missionId: string }>;
  eventos(missionId: string, desdeSeq: number): Promise<MissionEvent[]>;
  resultado(missionId: string): Promise<MissionResult | null>;
  duelo(missionId: string, a: string, b: string, pesos: Pesos): Promise<DuelResult>;
  expediente(missionId: string): Promise<{ cards: Card[] }>;
  repetir(missionId: string): Promise<{ missionId: string }>;
}

/** Tope de gasto diario de la app (misiones y asistente). */
export interface GastoDiario {
  cargar(usd: number): Promise<number>;
  restante(): Promise<number>;
}
