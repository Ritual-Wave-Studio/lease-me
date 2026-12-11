// Verificador: decide qué anuncio es duplicado o sospechoso, con razón citada.
// Reglas, en orden: (1) duplicado entre portales o republicado en el mismo (misma colonia y precio, m² a ±2,
// descripción o título muy parecidos) — se queda el portal de mayor prioridad;
// (2) precio < 60 % de la mediana; (3) frase de riesgo en la descripción;
// (4) reporte de fraude que trae Jacobs (solo anuncios con teléfono). Si las señales
// fallan, el anuncio queda ok con la razón «sin verificar señales»: nunca «limpio» callado.
import type { JacobsAnuncio } from "./contrato-jacobs.ts";
import type { ClienteJacobs } from "./jacobs.ts";

export const PRIORIDAD = ["inmuebles24", "lamudi", "vivanuncios", "pincali", "facebook", "trovit"];
export const FRASES_RIESGO = [
  "deposito antes de ver", "western union", "estoy fuera del pais", "solo por whatsapp", "sin visita",
  "transferencia para apartar", "pago por adelantado",
];
export const UMBRAL_MEDIANA = 0.6;
export const MAX_SENALES = 10;

export interface Check { status: "ok" | "suspicious" | "duplicate"; reasons: string[] }
export interface Descartado { listingId: string; title: string; status: "suspicious" | "duplicate"; reason: string }
export type EmitirVerificador = (type: "agent_status" | "listing_discarded", payload: any) => void;

const id = (a: JacobsAnuncio) => `${a.source}:${a.sourceId}`;
const norm = (s: string | null | undefined) =>
  (s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
function jaccard(a: string, b: string): number {
  const x = new Set(norm(a).split(" ").filter(Boolean));
  const y = new Set(norm(b).split(" ").filter(Boolean));
  if (!x.size || !y.size) return 0;
  let inter = 0;
  for (const w of x) if (y.has(w)) inter++;
  return inter / (x.size + y.size - inter);
}
const rango = (a: JacobsAnuncio) => { const i = PRIORIDAD.indexOf(a.source); return i < 0 ? 99 : i; };

function esDuplicado(a: JacobsAnuncio, b: JacobsAnuncio): boolean {
  if (id(a) === id(b) || !norm(a.colonia) || norm(a.colonia) !== norm(b.colonia) || a.price === null || a.price !== b.price) return false;
  if (a.m2 !== null && b.m2 !== null && Math.abs(a.m2 - b.m2) > 2) return false;
  const textoA = a.description ?? a.title ?? "";
  const textoB = b.description ?? b.title ?? "";
  return jaccard(textoA, textoB) >= 0.8;
}

export async function verificar(
  anuncios: JacobsAnuncio[],
  medianaPorColonia: Record<string, number | null>,
  deps: { jacobs: ClienteJacobs; emitir: EmitirVerificador },
): Promise<{ checks: Map<string, Check>; descartados: Descartado[]; costoUsd: number }> {
  const checks = new Map<string, Check>();
  const descartados: Descartado[] = [];
  let costoUsd = 0;
  const descartar = (a: JacobsAnuncio, status: "suspicious" | "duplicate", reason: string) => {
    const c = checks.get(id(a))!;
    c.status = status;
    c.reasons.push(reason);
    const d = { listingId: id(a), title: a.title ?? id(a), status, reason };
    descartados.push(d);
    deps.emitir("listing_discarded", d);
  };
  for (const a of anuncios) checks.set(id(a), { status: "ok", reasons: [] });

  const ordenados = [...anuncios].sort((x, y) => rango(x) - rango(y));
  for (let i = 0; i < ordenados.length; i++) {
    for (let j = 0; j < i; j++) {
      if (checks.get(id(ordenados[j]))!.status !== "duplicate" && esDuplicado(ordenados[i], ordenados[j])) {
        descartar(ordenados[i], "duplicate", `duplicado de ${id(ordenados[j])}`);
        break;
      }
    }
  }

  const vivos = () => anuncios.filter((a) => checks.get(id(a))!.status === "ok");
  for (const a of vivos()) {
    const med = medianaPorColonia[a.colonia ?? ""];
    if (a.price !== null && med && a.price < UMBRAL_MEDIANA * med) {
      descartar(a, "suspicious", `precio muy abajo de la mediana de la colonia ($${a.price} contra $${med})`);
      continue;
    }
    const d = norm(a.description);
    const frase = FRASES_RIESGO.find((f) => d.includes(f));
    if (frase) descartar(a, "suspicious", `frase de riesgo en el anuncio: «${frase}»`);
  }

  const conTelefono = vivos().filter((a) => a.phone).slice(0, MAX_SENALES);
  await Promise.all(conTelefono.map(async (a) => {
    const out = await deps.jacobs.senalesDeRiesgo({ title: a.title ?? "departamento en renta", phone: a.phone, url_propia: a.url });
    if ("error" in out) {
      checks.get(id(a))!.reasons.push("sin verificar señales");
      costoUsd += out.error.costo_usd;
      return;
    }
    costoUsd += out.costo_usd;
    const fraude = out.senales.find((s) => s.tipo === "reporte_fraude");
    if (fraude) descartar(a, "suspicious", `reporte de fraude: «${fraude.quote.slice(0, 120)}» (${fraude.url})`);
  }));
  deps.emitir("agent_status", { status: "done", count: vivos().length, note: `${descartados.length} descartados de ${anuncios.length}` });
  return { checks, descartados, costoUsd };
}
