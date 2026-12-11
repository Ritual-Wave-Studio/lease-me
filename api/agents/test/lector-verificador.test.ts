import { test } from "node:test";
import assert from "node:assert/strict";
import { completar, CAMPOS_DETALLE } from "../src/lector.ts";
import { verificar } from "../src/verificador.ts";

function a(over: any = {}) {
  return { source: "inmuebles24", sourceId: "1", url: "https://x/1", title: "Depto", price: 20000, maintenance: null, deposit: null,
    m2: 60, beds: 2, baths: 1, parking: null, colonia: "Roma Norte", alcaldia: null, street: null, description: null,
    phone: null, publisher: null, publishedAt: null, petsAllowed: null, furnished: null, requiresAval: null,
    evidence: [{ field: "price", value: "20000", quote: "MN 20,000", apiSource: "inmuebles24" }], ...over } as any;
}
function jacobs(over: any = {}) {
  const llamadas: any[] = [];
  return { llamadas, buscarAnuncios: async () => ({}),
    leerAnuncio: async (i: any) => { llamadas.push(["leer", i]); return over.leer ? over.leer(i) : { error: { codigo: "proveedor", motivo: "x", costo_usd: 0 } }; },
    senalesDeRiesgo: async (i: any) => { llamadas.push(["senales", i]); return over.senales ? over.senales(i) : { senales: [], provider_status: {}, costo_usd: 0 }; } } as any;
}

// --- Lector
test("sin campos faltantes no llama a leer_anuncio", async () => {
  const full = a({ deposit: 20000, maintenance: 1000, petsAllowed: true, requiresAval: false, phone: "55" });
  const j = jacobs();
  const r = await completar(full, { jacobs: j, emitir: () => {} });
  assert.equal(j.llamadas.length, 0); assert.deepEqual(r.porConfirmar, []);
});

test("el detalle rellena lo nulo y no pisa un valor con evidencia", async () => {
  const j = jacobs({ leer: () => ({ anuncio: a({ price: 99999, deposit: 20000, petsAllowed: true,
    evidence: [{ field: "deposit", value: "20000", quote: "Depósito 20,000", apiSource: "inmuebles24" }] }),
    parcial: false, citas_descartadas: 0, provider_status: {}, costo_usd: 0.01 }) });
  const r = await completar(a(), { jacobs: j, emitir: () => {} });
  assert.equal(r.anuncio.price, 20000);              // ya tenía cita: no se pisa
  assert.equal(r.anuncio.deposit, 20000);            // venía nulo: se rellena
  assert.ok(r.anuncio.evidence.some((e: any) => e.field === "deposit"));
  assert.deepEqual(r.porConfirmar.sort(), ["maintenance", "phone", "requiresAval"].sort());
});

test("si leer falla, el anuncio sigue con sus campos por confirmar", async () => {
  const r = await completar(a(), { jacobs: jacobs(), emitir: () => {} });
  assert.equal(r.anuncio.price, 20000); assert.deepEqual(r.porConfirmar.sort(), [...CAMPOS_DETALLE].sort());
  assert.equal(r.estado, "sin_detalle");
});

test("facebook no se lee (ya viene completo)", async () => {
  const j = jacobs();
  await completar(a({ source: "facebook" }), { jacobs: j, emitir: () => {} });
  assert.equal(j.llamadas.length, 0);
});

// --- Verificador
test("duplicado entre portales: se queda el de mayor prioridad", async () => {
  const d = "Hermoso depto con balcon y vista al parque en Roma Norte";
  const r = await verificar([a({ source: "lamudi", sourceId: "L", description: d }), a({ sourceId: "I", description: d })], { "Roma Norte": 20000 }, { jacobs: jacobs(), emitir: () => {} });
  assert.equal(r.checks.get("inmuebles24:I")!.status, "ok");
  assert.equal(r.checks.get("lamudi:L")!.status, "duplicate");
  assert.equal(r.descartados[0].status, "duplicate");
});

test("el mismo depa publicado dos veces en el mismo portal es duplicado", async () => {
  const d = "Hermoso depto con balcon y vista al parque en Roma Norte";
  const r = await verificar([a({ sourceId: "A", description: d }), a({ sourceId: "B", description: d })], { "Roma Norte": 20000 }, { jacobs: jacobs(), emitir: () => {} });
  assert.equal(r.checks.get("inmuebles24:A")!.status, "ok");
  assert.equal(r.checks.get("inmuebles24:B")!.status, "duplicate");
});

test("sin colonia no se puede decir que dos anuncios sean el mismo", async () => {
  const r = await verificar([a({ sourceId: "A", colonia: null, title: "Departamento en renta" }), a({ sourceId: "B", colonia: null, title: "Departamento en renta" })], {}, { jacobs: jacobs(), emitir: () => {} });
  assert.equal(r.checks.get("inmuebles24:B")!.status, "ok");
});

test("precio muy abajo de la mediana es sospechoso", async () => {
  const r = await verificar([a({ price: 10000 })], { "Roma Norte": 20000 }, { jacobs: jacobs(), emitir: () => {} });
  assert.equal(r.checks.get("inmuebles24:1")!.status, "suspicious");
  assert.match(r.checks.get("inmuebles24:1")!.reasons[0], /mediana/);
});

test("frase de riesgo en la descripción es sospechosa y se cita", async () => {
  const r = await verificar([a({ description: "Solo por WhatsApp, deposito antes de ver" })], {}, { jacobs: jacobs(), emitir: () => {} });
  const c = r.checks.get("inmuebles24:1")!;
  assert.equal(c.status, "suspicious"); assert.ok(c.reasons.some((x) => /depósito antes de ver|deposito antes de ver/i.test(x)));
});

test("reporte de fraude de Jacobs vuelve sospechoso al anuncio", async () => {
  const j = jacobs({ senales: () => ({ senales: [{ tipo: "reporte_fraude", detalle: "teléfono 55", url: "https://foro", quote: "el 55 es fraude" }], provider_status: {}, costo_usd: 0 }) });
  const r = await verificar([a({ phone: "55 1234 5678" })], {}, { jacobs: j, emitir: () => {} });
  assert.equal(r.checks.get("inmuebles24:1")!.status, "suspicious");
});

test("señales caídas: queda ok con razón «sin verificar señales», nunca «limpio» callado", async () => {
  const j = jacobs({ senales: () => ({ error: { codigo: "proveedor", motivo: "caído", costo_usd: 0 } }) });
  const r = await verificar([a({ phone: "55 1234 5678" })], {}, { jacobs: j, emitir: () => {} });
  const c = r.checks.get("inmuebles24:1")!;
  assert.equal(c.status, "ok"); assert.deepEqual(c.reasons, ["sin verificar señales"]);
});

test("los descartados salen como listing_discarded", async () => {
  const ev: any[] = [];
  await verificar([a({ price: 5000 })], { "Roma Norte": 20000 }, { jacobs: jacobs(), emitir: (t, p) => ev.push({ t, p }) });
  const d = ev.find((e) => e.t === "listing_discarded");
  assert.deepEqual(d.p, { listingId: "inmuebles24:1", title: "Depto", status: "suspicious", reason: d.p.reason });
});
