import { test } from "node:test";
import assert from "node:assert/strict";
import { createShow, start } from "../app/start.js";

const fakeDeska = (over = {}) => {
  const calls = [];
  return {
    calls,
    ready: async () => ({}),
    embed: { attach: async (el, url) => (calls.push(["attach", url]), { remove: async () => calls.push(["remove"]) }) },
    ...over,
  };
};

test("start muestra la app cuando Deska está listo", async () => {
  const deska = fakeDeska();
  const said = [];
  await start({ deska, slot: {}, url: "https://x.example/", say: (t) => said.push(t) });
  assert.deepEqual(deska.calls, [["attach", "https://x.example/"]]);
  assert.equal(said.at(-1), "");
});

test("start avisa si deska.ready() falla y no intenta mostrar la app", async () => {
  const deska = fakeDeska({ ready: async () => { throw new Error("sin puente"); } });
  const said = [];
  await start({ deska, slot: {}, url: "https://x.example/", say: (t) => said.push(t) });
  assert.deepEqual(deska.calls, []);
  assert.match(said.at(-1), /No se pudo conectar con Deska/);
});

test("show quita la app anterior antes de volver a mostrarla", async () => {
  const deska = fakeDeska();
  const show = createShow({ deska, slot: {}, url: "https://x.example/", say: () => {} });
  await show();
  await show();
  assert.deepEqual(deska.calls.map((c) => c[0]), ["attach", "remove", "attach"]);
});

test("show explica cuando Deska no deja mostrar el sitio", async () => {
  const deska = fakeDeska({ embed: { attach: async () => { throw Object.assign(new Error(), { code: "permission_denied" }); } } });
  const said = [];
  await createShow({ deska, slot: {}, url: "https://x.example/", say: (t) => said.push(t) })();
  assert.match(said.at(-1), /Ábrela en el navegador/);
});
