import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cardToCandidate } from "../src/candidato.js";

const manifest = JSON.parse(readFileSync(new URL("../panel/panel.json", import.meta.url), "utf8"));
const demo = JSON.parse(readFileSync(new URL("../../fixtures/mission-demo.json", import.meta.url), "utf8"));

// Reglas de Deska para los esquemas de las acciones (deska.dev/docs/panel-mcp).
function checkSchema(node, path, depth = 1) {
  assert.ok(depth <= 4, `${path}: más de 4 niveles`);
  if (node.type === "object") {
    const props = Object.entries(node.properties ?? {});
    assert.ok(props.length <= 32, `${path}: más de 32 propiedades`);
    for (const [name, child] of props) {
      assert.match(name, /^[A-Za-z][A-Za-z0-9_]{0,39}$/, `${path}.${name}`);
      checkSchema(child, `${path}.${name}`, depth + 1);
    }
    for (const r of node.required ?? []) assert.ok(node.properties[r], `${path}: required ${r} sin propiedad`);
  } else if (node.type === "string") {
    assert.ok(node.maxLength >= 1 && node.maxLength <= 4000, `${path}: maxLength`);
    for (const v of node.enum ?? []) assert.match(v, /^[A-Za-z0-9 ._-]{1,64}$/, `${path}: enum ${v}`);
  } else if (node.type === "array") {
    assert.ok(node.maxItems >= 1 && node.maxItems <= 100, `${path}: maxItems`);
    checkSchema(node.items, `${path}[]`, depth + 1);
  } else {
    assert.ok(["number", "integer", "boolean"].includes(node.type), `${path}: tipo ${node.type}`);
  }
}

/** Valida un valor contra el esquema como lo haría Deska antes de pasarlo al panel. */
function fits(node, value) {
  if (node.type === "object") {
    if (typeof value !== "object" || value === null) return false;
    for (const k of Object.keys(value)) if (!node.properties?.[k]) return false;
    for (const r of node.required ?? []) if (!(r in value)) return false;
    return Object.entries(value).every(([k, v]) => fits(node.properties[k], v));
  }
  if (node.type === "string") return typeof value === "string" && value.length <= node.maxLength && (!node.enum || node.enum.includes(value));
  if (node.type === "integer") return Number.isInteger(value) && (node.minimum ?? -Infinity) <= value && value <= (node.maximum ?? Infinity);
  if (node.type === "number") return typeof value === "number" && (node.minimum ?? -Infinity) <= value && value <= (node.maximum ?? Infinity);
  if (node.type === "boolean") return typeof value === "boolean";
  if (node.type === "array") return Array.isArray(value) && value.length <= node.maxItems && value.every((v) => fits(node.items, v));
  return false;
}

test("panel.json cumple las reglas de Deska para un panel con MCP", () => {
  assert.equal(manifest.schema, 1);
  assert.ok(manifest.sdk >= 8);
  assert.ok(manifest.permissions.includes("agent"));
  for (const p of ["network", "embeds", "signedInEmbeds"]) assert.equal(manifest[p], undefined, p);
  for (const p of ["account", "open-url"]) assert.ok(!manifest.permissions.includes(p), p);
  assert.ok(manifest.agent.summary.length <= 200);
  const actions = manifest.agent.actions;
  assert.ok(actions.length <= 16);
  for (const a of actions) {
    assert.match(a.name, /^[a-z][a-z0-9_]{0,39}$/);
    assert.ok(a.description.length >= 1 && a.description.length <= 300 && !/\n/.test(a.description));
    checkSchema(a.input, `${a.name}.input`);
    if (a.kind === "read") checkSchema(a.output, `${a.name}.output`);
    else assert.equal(a.output, undefined, `${a.name}: una escritura no lleva output`);
  }
  assert.deepEqual(actions.map((a) => a.name), ["add_candidate", "mark_candidate", "add_visit", "read_shortlist"]);
});

test("las cartas de la misión grabada caben en el esquema de add_candidate", () => {
  const input = manifest.agent.actions.find((a) => a.name === "add_candidate").input;
  for (const card of demo.result.cards) assert.ok(fits(input, cardToCandidate(card)), card.id);
});
