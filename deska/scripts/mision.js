#!/usr/bin/env node
// Imprime en JSON las cartas de una misión, listas para add_candidate del panel "Mis depas".
// Uso: npm run mision -w deska -- [--api URL --mission ID] [--top N]
import { parseArgs } from "node:util";
import { loadCandidates } from "../src/mision.js";

const { values } = parseArgs({
  options: { api: { type: "string" }, mission: { type: "string" }, top: { type: "string" } },
});
const list = await loadCandidates({
  api: values.api ?? process.env.LEASEME_API_URL,
  missionId: values.mission,
  top: values.top ? Number(values.top) : undefined,
});
process.stdout.write(`${JSON.stringify(list, null, 2)}\n`);
