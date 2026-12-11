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

test("dos Recargar seguidos no dejan dos copias de la app", async () => {
  const deska = fakeDeska({
    embed: {
      attach: async (el, url) => {
        await new Promise((r) => setTimeout(r, 5));
        deska.calls.push(["attach", url]);
        return { remove: async () => deska.calls.push(["remove"]) };
      },
    },
  });
  const show = createShow({ deska, slot: {}, url: "u", say: () => {} });
  await Promise.all([show(), show()]);
  assert.deepEqual(deska.calls.map((c) => c[0]), ["attach", "remove", "attach"]);
});

test("Recargar sin Deska listo dice que no hay conexión y no llama a attach", async () => {
  const deska = fakeDeska({ ready: async () => { throw new Error("x"); } });
  const said = [];
  await createShow({ deska, slot: {}, url: "u", say: (t) => said.push(t) })();
  assert.deepEqual(deska.calls, []);
  assert.match(said.at(-1), /No se pudo conectar con Deska/);
});

test("si quitar la copia anterior falla, la sigue intentando quitar después", async () => {
  let fail = true;
  const deska = fakeDeska();
  deska.embed.attach = async () => {
    deska.calls.push(["attach"]);
    return { remove: async () => { deska.calls.push(["remove"]); if (fail) { fail = false; throw new Error("x"); } } };
  };
  const show = createShow({ deska, slot: {}, url: "u", say: () => {} });
  await show(); // attach
  await show(); // remove falla
  await show(); // remove de nuevo y attach
  assert.deepEqual(deska.calls.map((c) => c[0]), ["attach", "remove", "remove", "attach"]);
});
