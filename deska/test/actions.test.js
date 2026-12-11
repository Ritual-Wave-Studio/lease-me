import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY } from "../panel/board.js";
import { handleAction } from "../panel/actions.js";

const depa = { title: "Depa", price: 15000, m2: 70, colonia: "Roma Norte", url: "https://e.mx/1", match: 90, why: "cerca", commuteMin: 20, zone: "gold", trafficCostMin: 5 };

test("add_candidate responde ok con la revisión nueva", () => {
  const { board, result } = handleAction(EMPTY, "add_candidate", depa);
  assert.deepEqual(result, { ok: true, revision: "1" });
  assert.equal(board.candidates.length, 1);
});

test("mark_candidate con un id que no existe responde not_found y no cambia nada", () => {
  const { board, result } = handleAction(EMPTY, "mark_candidate", { id: "zz", status: "me_gusta" });
  assert.deepEqual(result, { ok: false, error: "not_found" });
  assert.equal(board, EMPTY);
});

test("add_visit agenda y read_shortlist devuelve lo que el agente necesita", () => {
  const added = handleAction(EMPTY, "add_candidate", depa);
  const id = added.board.candidates[0].id;
  const visited = handleAction(added.board, "add_visit", { id, at: "2026-12-12T10:00" });
  const { result } = handleAction(visited.board, "read_shortlist", {});
  assert.deepEqual(result.candidates, [
    { id, title: "Depa", price: 15000, colonia: "Roma Norte", url: "https://e.mx/1", match: 90, status: "visitar", visit: "2026-12-12T10:00", commuteMin: 20, zone: "gold" },
  ]);
});

test("read_shortlist sin visita no manda el campo visit", () => {
  const added = handleAction(EMPTY, "add_candidate", depa);
  const { result } = handleAction(added.board, "read_shortlist", {});
  assert.equal("visit" in result.candidates[0], false);
});

test("una acción desconocida responde invalid", () => {
  assert.deepEqual(handleAction(EMPTY, "borrar_todo", {}).result, { ok: false, error: "invalid" });
});

test("read_shortlist dice cuántos hay en total aunque mande solo 50", () => {
  let b = EMPTY;
  for (let i = 0; i < 55; i++) b = handleAction(b, "add_candidate", { ...depa, url: `https://e.mx/${i}` }).board;
  const { result } = handleAction(b, "read_shortlist", {});
  assert.equal(result.candidates.length, 50);
  assert.equal(result.total, 55);
});
