import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY, addCandidate, markCandidate, addVisit, shortlist, removeCandidate } from "../panel/board.js";

const depa = {
  title: "Depa con terraza en la Roma",
  price: 15000,
  m2: 70,
  colonia: "Roma Norte",
  url: "https://ejemplo.mx/depa/1",
  match: 92,
  why: "A 18 min de la oficina en hora pico",
  commuteMin: 18,
  zone: "gold",
  trafficCostMin: 7,
};

test("agregar un candidato lo deja nuevo, con id y sin visita", () => {
  const { board, id } = addCandidate(EMPTY, depa);
  assert.equal(board.candidates.length, 1);
  assert.equal(board.candidates[0].id, id);
  assert.equal(board.candidates[0].status, "nuevo");
  assert.equal(board.candidates[0].visit, null);
  assert.equal(board.revision, 1);
});

test("el mismo anuncio (misma url) no se agrega dos veces: se actualiza", () => {
  const first = addCandidate(EMPTY, depa);
  const again = addCandidate(first.board, { ...depa, price: 14500 });
  assert.equal(again.board.candidates.length, 1);
  assert.equal(again.id, first.id);
  assert.equal(again.board.candidates[0].price, 14500);
});

test("marcar cambia el estado y no toca lo demás", () => {
  const { board, id } = addCandidate(EMPTY, depa);
  const next = markCandidate(board, id, "visitar");
  assert.equal(next.candidates[0].status, "visitar");
  assert.equal(next.candidates[0].title, depa.title);
  assert.equal(next.revision, 2);
});

test("marcar o agendar un id que no existe devuelve null", () => {
  assert.equal(markCandidate(EMPTY, "no", "me_gusta"), null);
  assert.equal(addVisit(EMPTY, "no", "2026-12-12T10:00"), null);
});

test("agendar visita guarda fecha y hora y lo pasa a visitar", () => {
  const { board, id } = addCandidate(EMPTY, depa);
  const next = addVisit(board, id, "2026-12-12T10:00");
  assert.equal(next.candidates[0].visit, "2026-12-12T10:00");
  assert.equal(next.candidates[0].status, "visitar");
});

test("la lista corta deja fuera los descartados y ordena por match", () => {
  let b = addCandidate(EMPTY, depa).board;
  const b2 = addCandidate(b, { ...depa, url: "https://ejemplo.mx/2", match: 97, title: "Otro" });
  const c = addCandidate(b2.board, { ...depa, url: "https://ejemplo.mx/3", match: 99, title: "Malo" });
  b = markCandidate(c.board, c.id, "descartado");
  const list = shortlist(b);
  assert.deepEqual(list.map((x) => x.title), ["Otro", depa.title]);
});

test("quitar un candidato lo saca del tablero", () => {
  const { board, id } = addCandidate(EMPTY, depa);
  assert.equal(removeCandidate(board, id).candidates.length, 0);
});

test("no muta el tablero anterior (se puede deshacer)", () => {
  const { board } = addCandidate(EMPTY, depa);
  assert.equal(EMPTY.candidates.length, 0);
  markCandidate(board, board.candidates[0].id, "me_gusta");
  assert.equal(board.candidates[0].status, "nuevo");
});

test("agendar visita a un descartado no lo revive", () => {
  const { board, id } = addCandidate(EMPTY, depa);
  const gone = markCandidate(board, id, "descartado");
  assert.equal(addVisit(gone, id, "2026-12-12T10:00"), null);
});

test("salir de visitar borra la visita agendada", () => {
  const { board, id } = addCandidate(EMPTY, depa);
  const visited = addVisit(board, id, "2026-12-12T10:00");
  const liked = markCandidate(visited, id, "me_gusta");
  assert.equal(liked.candidates[0].visit, null);
});

test("agendar sin fecha borra la visita y deja el estado", () => {
  const { board, id } = addCandidate(EMPTY, depa);
  const visited = addVisit(board, id, "2026-12-12T10:00");
  const cleared = addVisit(visited, id, null);
  assert.equal(cleared.candidates[0].visit, null);
  assert.equal(cleared.candidates[0].status, "visitar");
});
