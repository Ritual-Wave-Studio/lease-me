// Lee las cartas de una misión de Leaseme (la API o la misión grabada) como entradas de add_candidate.
import { readFileSync } from "node:fs";
import { cardToCandidate } from "./candidato.js";

const DEMO = new URL("../../fixtures/mission-demo.json", import.meta.url);

export async function loadCandidates({ api, missionId, top, fetch: doFetch = fetch } = {}) {
  let cards;
  if (api && missionId) {
    const res = await doFetch(`${api.replace(/\/+$/, "")}/missions/${encodeURIComponent(missionId)}`);
    if (!res.ok) throw new Error(`La API respondió ${res.status}`);
    cards = (await res.json()).cards;
  } else {
    cards = JSON.parse(readFileSync(DEMO, "utf8")).result.cards;
  }
  const list = cards.map(cardToCandidate).toSorted((a, b) => b.match - a.match);
  return top ? list.slice(0, top) : list;
}
