// Lector: completa lo que la tarjeta del listado no trae (depósito, mantenimiento,
// mascotas, aval, teléfono) leyendo el detalle con Jacobs. Solo rellena lo nulo: un dato
// que ya tiene cita no se pisa. Si Jacobs falla, el anuncio sigue y lo que falta queda
// «por confirmar» (va como pregunta en el mensaje al arrendador).
import type { JacobsAnuncio } from "./contrato-jacobs.ts";
import type { ClienteJacobs } from "./jacobs.ts";

export const CAMPOS_DETALLE = ["deposit", "maintenance", "petsAllowed", "requiresAval", "phone"] as const;
type Campo = (typeof CAMPOS_DETALLE)[number];
export type EmitirLector = (type: "agent_status", payload: any) => void;

export interface Lectura { anuncio: JacobsAnuncio; porConfirmar: Campo[]; estado: "completo" | "con_detalle" | "sin_detalle"; costoUsd: number }

const faltantes = (a: JacobsAnuncio): Campo[] => CAMPOS_DETALLE.filter((c) => a[c] === null || a[c] === undefined);

export async function completar(anuncio: JacobsAnuncio, deps: { jacobs: ClienteJacobs; emitir: EmitirLector }): Promise<Lectura> {
  const antes = faltantes(anuncio);
  if (!antes.length) return { anuncio, porConfirmar: [], estado: "completo", costoUsd: 0 };
  if (anuncio.source === "facebook") return { anuncio, porConfirmar: antes, estado: "completo", costoUsd: 0 };

  const out = await deps.jacobs.leerAnuncio({ url: anuncio.url, portal: anuncio.source });
  if ("error" in out || !out.anuncio) {
    deps.emitir("agent_status", { status: "working", count: 0, note: `No se pudo leer el detalle de ${anuncio.source}: quedan datos por confirmar` });
    return { anuncio, porConfirmar: antes, estado: "sin_detalle", costoUsd: "error" in out ? out.error.costo_usd : out.costo_usd };
  }
  const det = out.anuncio;
  const mezclado: any = { ...anuncio, evidence: [...anuncio.evidence] };
  const conCita = new Set(anuncio.evidence.filter((e) => e.value !== "no_dice").map((e) => e.field));
  for (const [k, v] of Object.entries(det)) {
    if (k === "evidence" || v === null || v === undefined) continue;
    if (mezclado[k] === null || mezclado[k] === undefined) {
      if (conCita.has(k)) continue;
      mezclado[k] = v;
      mezclado.evidence.push(...det.evidence.filter((e) => e.field === k && e.value !== "no_dice"));
    }
  }
  return { anuncio: mezclado, porConfirmar: faltantes(mezclado), estado: "con_detalle", costoUsd: out.costo_usd };
}
