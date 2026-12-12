import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { APP_HOST, appUrl } from "../app/url.js";

const manifest = JSON.parse(readFileSync(new URL("../app/panel.json", import.meta.url), "utf8"));
const agentPanel = JSON.parse(readFileSync(new URL("../panel/panel.json", import.meta.url), "utf8"));

test("el panel Leaseme cumple las reglas de Deska para mostrar la web", () => {
  assert.equal(manifest.schema, 1);
  assert.match(manifest.id, /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/);
  assert.notEqual(manifest.id, agentPanel.id, "debe ser otro paquete que Mis depas");
  assert.ok(manifest.name.length <= 40);
  assert.ok(manifest.description.length <= 140 && !/\n/.test(manifest.description));
  assert.ok(manifest.author.length <= 40);
  assert.ok(manifest.sdk >= 2, "embeds necesita sdk 2");
  assert.deepEqual(manifest.embeds, [APP_HOST]);
  assert.equal(manifest.signedInEmbeds, true, "para no pedir login en cada carga");
  assert.equal(manifest.agent, undefined, "un panel con embeds no puede tener agent");
  assert.ok(!manifest.permissions.includes("agent"));
  assert.ok(manifest.permissions.includes("open-url"));
  assert.equal(manifest.contributes.panel.entry, "index.html");
  const { width, height } = manifest.contributes.panel.size;
  assert.ok(width >= 900 && width <= 4000 && height >= 600 && height <= 4000);
});

test("el panel usa el dominio propio de Leaseme", () => {
  assert.equal(APP_HOST, "leaseme.ritualwavestudio.com");
});

test("appUrl apunta a la web por https en el host declarado y marca que viene de Deska", () => {
  const url = new URL(appUrl());
  assert.equal(url.protocol, "https:");
  assert.equal(url.host, APP_HOST);
  assert.equal(url.port, "");
  assert.equal(url.searchParams.get("desde"), "deska");
});

test("los dos paneles traen un ícono dentro del paquete", () => {
  for (const [dir, m] of [["app", manifest], ["panel", agentPanel]]) {
    assert.match(m.icon ?? "", /^[\w-]+\.svg$/, `${dir}: icon`);
    assert.ok(existsSync(new URL(`../${dir}/${m.icon}`, import.meta.url)), `${dir}/${m.icon} no existe`);
  }
});
