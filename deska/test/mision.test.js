import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadCandidates } from "../src/mision.js";

const demo = JSON.parse(readFileSync(new URL("../../fixtures/mission-demo.json", import.meta.url), "utf8"));

test("sin API usa la misión grabada y da una entrada por carta", async () => {
  const list = await loadCandidates({});
  assert.equal(list.length, demo.result.cards.length);
  assert.deepEqual(new Set(list.map((c) => c.url)), new Set(demo.result.cards.map((c) => c.listing.url)));
});

test("con API lee el resultado de esa misión", async () => {
  const calls = [];
  const fetchMock = async (url) => {
    calls.push(url);
    return new Response(JSON.stringify({ ...demo.result, cards: demo.result.cards.slice(0, 2) }), { status: 200 });
  };
  const list = await loadCandidates({ api: "https://api.test/", missionId: "m1", fetch: fetchMock });
  assert.deepEqual(calls, ["https://api.test/missions/m1"]);
  assert.equal(list.length, 2);
});

test("si la API responde error lo dice claro", async () => {
  const fetchMock = async () => new Response("{}", { status: 404 });
  await assert.rejects(loadCandidates({ api: "https://api.test", missionId: "x", fetch: fetchMock }), /404/);
});

test("con --top da solo las mejores cartas por match", async () => {
  const list = await loadCandidates({ top: 3 });
  assert.equal(list.length, 3);
  assert.ok(list[0].match >= list[1].match && list[1].match >= list[2].match);
});

test("si la API no trae cartas lo dice claro", async () => {
  const fetchMock = async () => new Response(JSON.stringify({ status: "running" }), { status: 200 });
  await assert.rejects(loadCandidates({ api: "https://api.test", missionId: "x", fetch: fetchMock }), /no trae cartas/);
});

test("deja fuera las cartas cuya url no cabe en el panel", async () => {
  const long = { ...demo.result.cards[0], listing: { ...demo.result.cards[0].listing, url: `https://e.mx/${"a".repeat(2100)}` } };
  const fetchMock = async () => new Response(JSON.stringify({ cards: [long, demo.result.cards[1]] }), { status: 200 });
  const list = await loadCandidates({ api: "https://api.test", missionId: "x", fetch: fetchMock });
  assert.equal(list.length, 1);
});
