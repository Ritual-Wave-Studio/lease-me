// Explorador: sale a buscar anuncios con Jacobs. Una llamada por par (colonia, portal), en
// tandas; cada respuesta se vuelve evento del front en cuanto llega. Decide: qué portales
// (Facebook solo con centro), cuánto esperar a cada uno, cuándo sumar Lamudi y Trovit (< 10
// anuncios) y cuándo parar (tope diario, o Jacobs caído 3 veces seguidas: cortacircuitos).
import type { BuscarAnunciosOut, Filtros, JacobsAnuncio, JacobsError, Portal } from "./contrato-jacobs.ts";
import type { ClienteJacobs } from "./jacobs.ts";

export const MAX_COLONIAS = 6;
export const PORTALES_BASE: Portal[] = ["inmuebles24", "vivanuncios", "pincali"];
/** Se suman solo si los portales base traen pocos: Lamudi va por una ruta ~6 veces más cara y Trovit repite. */
export const PORTALES_RESERVA: Portal[] = ["lamudi", "trovit"];
/** Plazo por portal en segundos (medido el 10-dic: Lamudi ~22 s por la ruta enrutada). */
export const PLAZO_S: Record<Portal, number> = { inmuebles24: 25, lamudi: 40, vivanuncios: 25, pincali: 30, trovit: 30, facebook: 15 };
export const MINIMO_ANTES_DE_TROVIT = 10;
export const FALLOS_PARA_CORTAR = 3;

export interface ColoniaPlan { nombre: string; alcaldia?: string; centro?: { lat: number; lng: number } }
export type EmitirExplorador = (type: "agent_status" | "listing_found", payload: any) => void;
export interface EstadoConsulta { colonia: string; portal: Portal; estado: string; motivo?: string; costoUsd: number }
export interface ResultadoExploracion {
  anuncios: JacobsAnuncio[];
  estados: EstadoConsulta[];
  costoUsd: number;
  topeDiario: boolean;
  jacobsCaido: boolean;
}

interface Tarea { colonia: ColoniaPlan; portal: Portal }

export async function explorar(
  colonias: ColoniaPlan[],
  deps: { jacobs: ClienteJacobs; emitir: EmitirExplorador; facebook: boolean; filtros: Filtros; concurrencia?: number; maxPorPortal?: number },
): Promise<ResultadoExploracion> {
  const plan = colonias.slice(0, MAX_COLONIAS);
  const concurrencia = deps.concurrencia ?? 4;
  const r: ResultadoExploracion = { anuncios: [], estados: [], costoUsd: 0, topeDiario: false, jacobsCaido: false };
  const vistos = new Set<string>();
  let consultas = 0;
  let fallosSeguidos = 0;

  const tareas: Tarea[] = [];
  for (const c of plan) {
    for (const portal of PORTALES_BASE) tareas.push({ colonia: c, portal });
    if (deps.facebook && c.centro) tareas.push({ colonia: c, portal: "facebook" });
    else r.estados.push({ colonia: c.nombre, portal: "facebook", estado: "omitido", motivo: deps.facebook ? "la colonia no trae centro" : "Facebook apagado", costoUsd: 0 });
  }

  deps.emitir("agent_status", { status: "working", count: 0, note: `Buscando en ${plan.length} colonias` });

  const parar = () => r.topeDiario || r.jacobsCaido;

  async function una(t: Tarea): Promise<void> {
    consultas++;
    const out: BuscarAnunciosOut | JacobsError = await deps.jacobs.buscarAnuncios({
      colonia: t.colonia.nombre, alcaldia: t.colonia.alcaldia ?? null, portal: t.portal, filtros: deps.filtros,
      centro: t.portal === "facebook" ? t.colonia.centro ?? null : null, max: deps.maxPorPortal ?? 15, plazo_s: PLAZO_S[t.portal],
    });
    const quien = `${t.portal} · ${t.colonia.nombre}`;
    if ("error" in out) {
      r.costoUsd += out.error.costo_usd;
      r.estados.push({ colonia: t.colonia.nombre, portal: t.portal, estado: out.error.codigo, motivo: out.error.motivo, costoUsd: out.error.costo_usd });
      if (out.error.codigo === "tope_diario") {
        r.topeDiario = true;
        deps.emitir("agent_status", { status: "working", count: r.anuncios.length, note: "Se alcanzó el tope diario: no se buscan más portales" });
        return;
      }
      if (out.error.codigo === "proveedor" && ++fallosSeguidos >= FALLOS_PARA_CORTAR && !r.jacobsCaido) {
        r.jacobsCaido = true;
        deps.emitir("agent_status", { status: "working", count: r.anuncios.length, note: "El investigador no responde: se detiene la búsqueda" });
        return;
      }
      deps.emitir("agent_status", { status: "working", count: r.anuncios.length, note: `${quien}: ${out.error.codigo} (${out.error.motivo})` });
      return;
    }
    fallosSeguidos = 0;
    r.costoUsd += out.costo_usd;
    const propio = out.provider_status[t.portal];
    const estado = propio && propio.estado !== "ok" ? propio.estado : out.parcial ? "parcial" : "ok";
    r.estados.push({ colonia: t.colonia.nombre, portal: t.portal, estado, motivo: propio?.motivo, costoUsd: out.costo_usd });
    let nuevos = 0;
    for (const a of out.anuncios) {
      const id = `${a.source}:${a.sourceId}`;
      if (vistos.has(id)) continue;
      vistos.add(id);
      r.anuncios.push(a);
      nuevos++;
      deps.emitir("listing_found", { listingId: id, source: a.source, title: a.title ?? `${a.source} · ${t.colonia.nombre}` });
    }
    const nota = propio && propio.estado !== "ok" && !out.anuncios.length
      ? `${quien}: ${propio.estado}${propio.motivo ? ` (${propio.motivo})` : ""}`
      : `${quien}: ${nuevos} anuncios${out.parcial ? " (parcial)" : ""}`;
    deps.emitir("agent_status", { status: "working", count: r.anuncios.length, note: nota });
  }

  async function correr(lista: Tarea[]): Promise<void> {
    for (let i = 0; i < lista.length && !parar(); i += concurrencia) {
      await Promise.all(lista.slice(i, i + concurrencia).map(una));
    }
  }

  await correr(tareas);
  if (!parar() && r.anuncios.length < MINIMO_ANTES_DE_TROVIT) {
    deps.emitir("agent_status", { status: "working", count: r.anuncios.length, note: `Llegaron ${r.anuncios.length} anuncios: se suman Lamudi y Trovit` });
    await correr(plan.flatMap((c) => PORTALES_RESERVA.map((portal) => ({ colonia: c, portal }))));
  }
  deps.emitir("agent_status", { status: "done", count: r.anuncios.length, note: `${r.anuncios.length} anuncios de ${consultas} consultas` });
  return r;
}
