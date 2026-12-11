// Explorador: una llamada a Jacobs por par (colonia, portal), en tandas, con eventos del
// front (agent_status / listing_found), tope de 6 colonias, plazo por portal, Trovit si
// llegan < 10, alto ante el tope diario y cortacircuitos si Jacobs cae.
import { test } from "node:test";
import assert from "node:assert/strict";
import { explorar, PLAZO_S } from "../src/explorador.ts";
import type { ClienteJacobs } from "../src/jacobs.ts";

function anuncio(source: string, id: string, colonia = "Roma Norte") {
  return { source, sourceId: id, url: `https://x/${id}`, title: `Depto ${id}`, price: 20000, maintenance: null, deposit: null,
    m2: 60, beds: 2, baths: 1, parking: null, colonia, alcaldia: null, street: null, description: null, phone: null,
    publisher: null, publishedAt: null, petsAllowed: null, furnished: null, requiresAval: null, evidence: [] } as any;
}
function ok(anuncios: any[], estado = "ok") {
  return { anuncios, parcial: false, citas_descartadas: 0, url_listado: null, costo_usd: 0.01, provider_status: { x: { estado, costo_usd: 0 } } };
}
function jacobsFalso(responder: (i: any) => any): ClienteJacobs & { llamadas: any[] } {
  const llamadas: any[] = [];
  return {
    llamadas,
    async buscarAnuncios(i) { llamadas.push(i); return responder(i); },
    async leerAnuncio() { throw new Error("no"); },
    async senalesDeRiesgo() { throw new Error("no"); },
  } as any;
}
const COL = { nombre: "Roma Norte", alcaldia: "Cuauhtémoc", centro: { lat: 19.4, lng: -99.16 } };
const F = { max_price: 40000 };

test("una llamada por par colonia-portal, con facebook si hay centro", async () => {
  const j = jacobsFalso((i) => ok([anuncio(i.portal, i.portal + i.colonia)]));
  const r = await explorar([COL, { ...COL, nombre: "Condesa" }], { jacobs: j, emitir: () => {}, facebook: true, filtros: F });
  assert.equal(j.llamadas.length, 12); // 3 portales + Facebook por colonia, y Lamudi y Trovit porque llegaron menos de 10
  assert.equal(r.anuncios.length, 12);
});

test("sin facebook o sin centro, facebook se omite y se declara", async () => {
  const j = jacobsFalso((i) => ok([anuncio(i.portal, i.portal)]));
  const r = await explorar([{ nombre: "Roma Norte", alcaldia: "Cuauhtémoc" }], { jacobs: j, emitir: () => {}, facebook: true, filtros: F });
  assert.ok(!j.llamadas.some((l) => l.portal === "facebook"));
  assert.ok(r.estados.some((e) => e.portal === "facebook" && e.estado === "omitido"));
});

test("más de 6 colonias se recortan a 6", async () => {
  const j = jacobsFalso((i) => ok(Array.from({ length: 3 }, (_, k) => anuncio(i.portal, `${i.portal}${i.colonia}${k}`))));
  const cols = Array.from({ length: 8 }, (_, k) => ({ nombre: `Col ${k}`, alcaldia: "A" }));
  await explorar(cols, { jacobs: j, emitir: () => {}, facebook: false, filtros: F });
  assert.equal(new Set(j.llamadas.map((l) => l.colonia)).size, 6);
});

test("plazo por portal: Lamudi 40 s, Pincali y Trovit 30 s, el resto 25 s", async () => {
  const j = jacobsFalso((i) => ok([anuncio(i.portal, i.portal + "1"), anuncio(i.portal, i.portal + "2"), anuncio(i.portal, i.portal + "3")]));
  await explorar([COL], { jacobs: j, emitir: () => {}, facebook: false, filtros: F });
  const plazo = Object.fromEntries(j.llamadas.map((l) => [l.portal, l.plazo_s]));
  assert.deepEqual(plazo, { inmuebles24: 25, lamudi: 40, vivanuncios: 25, pincali: 30, trovit: 30 });
  assert.equal(PLAZO_S.lamudi, 40);
});

test("eventos: listing_found por anuncio y agent_status con nota por portal", async () => {
  const ev: any[] = [];
  const j = jacobsFalso((i) => i.portal === "pincali" ? { ...ok([]), provider_status: { pincali: { estado: "bloqueado", motivo: "captcha", costo_usd: 0 } } } : ok([anuncio(i.portal, i.portal)]));
  await explorar([COL], { jacobs: j, emitir: (type, payload) => ev.push({ type, payload }), facebook: false, filtros: F });
  const encontrados = ev.filter((e) => e.type === "listing_found");
  assert.equal(encontrados.length, 4); // 2 portales con anuncios + Lamudi y Trovit (llegaron menos de 10)
  assert.deepEqual(encontrados[0].payload, { listingId: "inmuebles24:inmuebles24", source: "inmuebles24", title: "Depto inmuebles24" });
  assert.ok(ev.some((e) => e.type === "agent_status" && /pincali · Roma Norte: bloqueado \(captcha\)/.test(e.payload.note)));
  assert.deepEqual(ev[ev.length - 1], { type: "agent_status", payload: { status: "done", count: 4, note: "4 anuncios de 5 consultas" } });
});

test("menos de 10 anuncios activa trovit y lo dice", async () => {
  const ev: any[] = [];
  const j = jacobsFalso((i) => ok([anuncio(i.portal, i.portal)]));
  await explorar([COL], { jacobs: j, emitir: (type, payload) => ev.push({ type, payload }), facebook: false, filtros: F });
  assert.ok(j.llamadas.some((l) => l.portal === "trovit"));
  assert.ok(ev.some((e) => e.type === "agent_status" && /Trovit/.test(e.payload.note ?? "")));
});

test("tope diario: deja de lanzar llamadas y lo dice", async () => {
  const ev: any[] = [];
  const j = jacobsFalso(() => ({ error: { codigo: "tope_diario", motivo: "se alcanzó", costo_usd: 0 } }));
  const r = await explorar([COL, { ...COL, nombre: "Condesa" }], { jacobs: j, emitir: (type, payload) => ev.push({ type, payload }), facebook: false, filtros: F });
  assert.equal(j.llamadas.length, 4); // solo la primera tanda
  assert.equal(r.topeDiario, true);
  assert.ok(ev.some((e) => /tope diario/.test(e.payload.note ?? "")));
});

test("cortacircuitos: tras 3 fallos de proveedor seguidos no se llama más a Jacobs", async () => {
  const j = jacobsFalso(() => ({ error: { codigo: "proveedor", motivo: "plazo vencido", costo_usd: 0 } }));
  const r = await explorar([COL, { ...COL, nombre: "Condesa" }, { ...COL, nombre: "Juárez" }], { jacobs: j, emitir: () => {}, facebook: false, filtros: F, concurrencia: 1 });
  assert.equal(j.llamadas.length, 3);
  assert.equal(r.jacobsCaido, true);
});

test("sin duplicados por portal y sourceId", async () => {
  const j = jacobsFalso((i) => ok([anuncio("inmuebles24", "1"), anuncio("inmuebles24", "1")]));
  const r = await explorar([COL], { jacobs: j, emitir: () => {}, facebook: false, filtros: F });
  assert.equal(r.anuncios.filter((a) => a.sourceId === "1").length, 1);
});

test("Lamudi (la ruta cara) es reserva: con 10 anuncios o más de los otros portales no se le llama", async () => {
  const j = jacobsFalso((i) => ok(Array.from({ length: 4 }, (_, k) => anuncio(i.portal, `${i.portal}${k}`))));
  await explorar([COL], { jacobs: j, emitir: () => {}, facebook: false, filtros: F });
  assert.deepEqual(j.llamadas.map((l) => l.portal).sort(), ["inmuebles24", "pincali", "vivanuncios"]);
});

test("con menos de 10 anuncios se suman Lamudi y Trovit", async () => {
  const j = jacobsFalso((i) => ok([anuncio(i.portal, i.portal)]));
  await explorar([COL], { jacobs: j, emitir: () => {}, facebook: false, filtros: F });
  assert.deepEqual(j.llamadas.map((l) => l.portal).sort(), ["inmuebles24", "lamudi", "pincali", "trovit", "vivanuncios"]);
});
