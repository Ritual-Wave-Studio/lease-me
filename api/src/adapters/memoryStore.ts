import type { Card, Discarded, MissionEvent, MissionResult } from "@leaseme/shared";
import type { MissionRecord, MissionStore } from "../ports";

interface Entry {
  record: MissionRecord;
  events: MissionEvent[];
  listeners: Set<(event: MissionEvent) => void>;
}

const isTerminal = (e: MissionEvent) => e.type === "mission_done" || e.type === "mission_error";

/** Misiones en memoria: se pierden al reiniciar. Guarda solo las más recientes. */
export function memoryStore(opts: { maxMissions?: number } = {}): MissionStore {
  const maxMissions = opts.maxMissions ?? 200;
  const missions = new Map<string, Entry>();

  const status = (entry: Entry): MissionResult["status"] => {
    const last = entry.events.find(isTerminal);
    return !last ? "running" : last.type === "mission_done" ? "done" : "error";
  };

  return {
    create(record) {
      missions.set(record.missionId, { record, events: [], listeners: new Set() });
      while (missions.size > maxMissions) missions.delete(missions.keys().next().value!);
    },
    has: (missionId) => missions.has(missionId),
    record: (missionId) => missions.get(missionId)?.record ?? null,
    append(event) {
      const entry = missions.get(event.missionId);
      if (!entry) return;
      entry.events.push(event);
      for (const listener of [...entry.listeners]) {
        try {
          listener(event);
        } catch {
          entry.listeners.delete(listener); // un cliente roto no detiene la misión
        }
      }
    },
    events: (missionId) => [...(missions.get(missionId)?.events ?? [])],
    result(missionId) {
      const entry = missions.get(missionId);
      if (!entry) return null;
      const cards: Card[] = [];
      const discarded: Discarded[] = [];
      for (const e of entry.events) {
        if (e.type === "card_ready") cards.push(e.payload.card);
        if (e.type === "listing_discarded") discarded.push(e.payload);
      }
      cards.sort((a, b) => b.match - a.match);
      return { missionId, status: status(entry), cards, discarded };
    },
    subscribe(missionId, listener) {
      const entry = missions.get(missionId);
      if (!entry) return () => {};
      entry.listeners.add(listener);
      return () => entry.listeners.delete(listener);
    },
    running: () => [...missions.values()].filter((entry) => status(entry) === "running").length,
  };
}
