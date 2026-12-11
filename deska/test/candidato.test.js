import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cardToCandidate } from "../src/candidato.js";

const demo = JSON.parse(readFileSync(new URL("../../fixtures/mission-demo.json", import.meta.url), "utf8"));
const card = demo.result.cards[0];

test("una carta de la misión se vuelve la entrada de add_candidate", () => {
  const c = cardToCandidate(card);
  assert.equal(c.title, card.listing.title);
  assert.equal(c.price, card.listing.price);
  assert.equal(c.colonia, card.listing.colonia);
  assert.equal(c.url, card.listing.url);
  assert.equal(c.match, card.match);
  assert.equal(c.zone, card.zone);
});

test("el trayecto es el peor de ida y el costo del tráfico es en auto contra sin tráfico", () => {
  const c = cardToCandidate({
    ...card,
    commutes: [
      { anchorId: "a", mode: "car", direction: "to", departAt: "08:20", minutes: 40, freeFlowMinutes: 25 },
      { anchorId: "b", mode: "transit", direction: "to", departAt: "08:30", minutes: 30 },
      { anchorId: "a", mode: "car", direction: "from", departAt: "18:00", minutes: 50, freeFlowMinutes: 25 },
    ],
  });
  assert.equal(c.commuteMin, 40);
  assert.equal(c.trafficCostMin, 25);
});

test("sin trayectos en auto el costo del tráfico es 0 y el texto cabe en el esquema", () => {
  const c = cardToCandidate({ ...card, commutes: [], why: "x".repeat(900) });
  assert.equal(c.trafficCostMin, 0);
  assert.equal(c.commuteMin, 0);
  assert.ok(c.why.length <= 300);
});

test("la url nunca se recorta: un enlace cortado no sirve", () => {
  const url = `https://e.mx/${"a".repeat(1500)}`;
  assert.equal(cardToCandidate({ ...card, listing: { ...card.listing, url } }).url, url);
});
