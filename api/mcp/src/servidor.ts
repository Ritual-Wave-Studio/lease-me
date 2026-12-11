// Conector MCP de Leaseme: las mismas acciones que la app (lanzar una misión, ver cartas,
// comparar dos en duelo, abrir el expediente) para Claude, ChatGPT o Deska.
// Alcance cerrado: no envía mensajes, no reserva, no paga. Todo error sale declarado.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { GastoDiario, ServicioMision } from "./servicio.ts";

/** Lo que se aparta del tope diario antes de lanzar una misión (Jacobs + modelos). */
export const COSTO_MISION_USD = 0.5;
export const VERSIONES = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;

const ChipState = z.enum(["off", "nice", "must"]);
const Ancla = z.object({
  id: z.string().min(1),
  label: z.string().min(1).describe("Nombre del lugar, p. ej. Trabajo"),
  kind: z.string().describe("Tipo de lugar: work, school, gym, family, other"),
  lat: z.number().min(19.0).max(19.8),
  lng: z.number().min(-99.5).max(-98.8),
  arriveAt: z.string().regex(/^\d{2}:\d{2}$/).describe("Hora de llegada, HH:MM"),
  mode: z.enum(["car", "transit", "bike", "walk"]),
});
const Ficha = z.object({
  maxPrice: z.number().positive().describe("Renta máxima en MXN al mes"),
  beds: z.number().int().min(0),
  baths: z.number().int().min(0),
  minM2: z.number().min(0),
  idealMin: z.number().positive().describe("Trayecto ideal en minutos"),
  maxMin: z.number().positive().describe("Trayecto máximo en minutos"),
  chips: z.object({
    pet_small: ChipState, pet_large: ChipState, furnished: ChipState, parking: ChipState,
    terrace: ChipState, elevator: ChipState, no_aval: ChipState,
  }),
});
const Mision = z.object({ mission_id: z.string().min(1) });
const Criterio = z.enum(["price", "commute", "traffic", "nearby", "m2", "pending", "no_aval", "entry"]);

type Salida = { content: { type: "text"; text: string }[]; structuredContent: Record<string, unknown>; isError?: true };

export class ErrorDeclarado extends Error {
  codigo: "entrada" | "no_existe" | "tope_diario" | "servicio";
  constructor(codigo: ErrorDeclarado["codigo"], motivo: string) {
    super(motivo);
    this.codigo = codigo;
  }
}

export interface Herramienta {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean; openWorldHint: boolean; destructiveHint: false };
  correr(args: unknown, ctx: { usuario: string }): Promise<Salida>;
}

const ok = (texto: string, datos: Record<string, unknown>): Salida => ({ content: [{ type: "text", text: texto }], structuredContent: datos });
const mal = (e: ErrorDeclarado): Salida => ({
  content: [{ type: "text", text: `Error (${e.codigo}): ${e.message}` }],
  structuredContent: { error: { codigo: e.codigo, motivo: e.message } },
  isError: true,
});

function herramienta<S extends z.ZodType>(
  name: string, title: string, description: string, schema: S, soloLectura: boolean,
  fn: (args: z.infer<S>, ctx: { usuario: string }) => Promise<Salida>,
): Herramienta {
  const { $schema: _, ...inputSchema } = z.toJSONSchema(schema) as Record<string, unknown>;
  return {
    name, title, description, inputSchema,
    annotations: { readOnlyHint: soloLectura, openWorldHint: !soloLectura, destructiveHint: false },
    async correr(args, ctx) {
      const p = schema.safeParse(args ?? {});
      if (!p.success) return mal(new ErrorDeclarado("entrada", z.prettifyError(p.error)));
      try {
        return await fn(p.data, ctx);
      } catch (e) {
        if (e instanceof ErrorDeclarado) return mal(e);
        // Ni el cliente ni el log reciben el mensaje o el stack: pueden traer cadenas de conexión.
        // Solo el tipo de error y la tool; el detalle se busca en el log del servicio que falló.
        const tipo = e instanceof Error ? e.constructor.name : typeof e;
        console.error(`[mcp] ${name}: fallo del servicio (${tipo})`);
        return mal(new ErrorDeclarado("servicio", "El servicio de la misión falló. Intenta de nuevo en un momento."));
      }
    },
  };
}

const pesos = (n: number) => `$${n.toLocaleString("es-MX")}`;

export function crearServidorMcp(servicio: ServicioMision, gasto: GastoDiario) {
  async function reservar() {
    const restante = await gasto.restante();
    if (restante < COSTO_MISION_USD) {
      throw new ErrorDeclarado("tope_diario", `Se alcanzó el tope de gasto de hoy (quedan $${restante.toFixed(2)} USD). Vuelve mañana.`);
    }
  }
  async function resultado(id: string) {
    const r = await servicio.resultado(id);
    if (!r) throw new ErrorDeclarado("no_existe", `No hay una misión ${id}.`);
    return r;
  }

  const herramientas: Herramienta[] = [
    herramienta("lanzar_mision", "Lanzar misión",
      "Lanza una búsqueda de departamento en renta en CDMX. Los agentes buscan en portales reales, leen cada anuncio, lo verifican y arman cartas con cita por dato. Tarda 1 a 4 minutos: sigue el avance con estado_mision y luego pide cartas.",
      z.object({ anclas: z.array(Ancla).min(1).max(4).describe("Lugares a los que la persona va seguido"), ficha: Ficha }), false,
      async ({ anclas, ficha }, ctx) => {
        await reservar();
        const { missionId } = await servicio.lanzar(anclas, ficha, ctx.usuario);
        return ok(`Misión ${missionId} lanzada. Consulta estado_mision para seguirla.`, { mission_id: missionId });
      }),
    herramienta("estado_mision", "Estado de la misión",
      "Eventos de la misión (qué hace cada agente, anuncios encontrados y descartados) a partir de desde_seq. Cuando llega mission_done, pide cartas.",
      Mision.extend({ desde_seq: z.number().int().min(0).default(0) }), true,
      async ({ mission_id, desde_seq }) => {
        const eventos = await servicio.eventos(mission_id, desde_seq);
        const terminada = eventos.some((e) => e.type === "mission_done" || e.type === "mission_error");
        const notas = eventos.flatMap((e) => (e.type === "agent_status" && e.payload.note ? [`${e.agent}: ${e.payload.note}`] : []));
        return ok(notas.join("\n") || `${eventos.length} eventos nuevos.`, {
          eventos, terminada, ultimo_seq: eventos.at(-1)?.seq ?? desde_seq,
        });
      }),
    herramienta("cartas", "Cartas de la misión",
      "Resumen de las cartas (departamentos que pasaron todos los filtros) y de los descartados con su motivo.",
      Mision, true,
      async ({ mission_id }) => {
        const r = await resultado(mission_id);
        const cartas = r.cards.map((c) => ({
          card_id: c.id, titulo: c.listing.title, precio: c.listing.price, colonia: c.listing.colonia,
          zona: c.zone, match: c.match, por_confirmar: c.pending, porque: c.why, url: c.listing.url, fuente: c.listing.source,
        }));
        const texto = cartas.length
          ? cartas.map((c, i) => `${i + 1}. ${c.titulo} · ${pesos(c.precio)} · ${c.colonia} · match ${c.match} (${c.card_id})`).join("\n")
          : r.status === "running" ? "La misión sigue corriendo." : "La misión no encontró cartas.";
        return ok(texto, { estado: r.status, cartas, descartados: r.discarded });
      }),
    herramienta("carta", "Carta completa",
      "Una carta con todo: anuncio, evidencia (cada dato con su cita), verificación, trayectos, lugares cerca, costo de entrada y el mensaje sugerido al arrendador.",
      Mision.extend({ card_id: z.string().min(1) }), true,
      async ({ mission_id, card_id }) => {
        const carta = (await resultado(mission_id)).cards.find((c) => c.id === card_id);
        if (!carta) throw new ErrorDeclarado("no_existe", `La misión ${mission_id} no tiene la carta ${card_id}.`);
        return ok(`${carta.listing.title} · ${pesos(carta.listing.price)} · ${carta.why}`, { carta });
      }),
    herramienta("duelo", "Duelo entre dos cartas",
      "Compara dos cartas criterio por criterio. pesos marca qué importa doble (2) o normal (1).",
      Mision.extend({ a: z.string().min(1), b: z.string().min(1), pesos: z.partialRecord(Criterio, z.union([z.literal(1), z.literal(2)])).default({}) }), true,
      async ({ mission_id, a, b, pesos: p }) => {
        const duelo = await servicio.duelo(mission_id, a, b, p);
        const gana = duelo.winner === "tie" ? "empate" : `gana ${duelo.winner === "a" ? a : b}`;
        return ok(`${duelo.score[0]}–${duelo.score[1]}: ${gana}.`, { duelo });
      }),
    herramienta("expediente", "Expediente",
      "Las cartas guardadas de la misión, listas para decidir y contactar (el contacto lo hace la persona, no el conector).",
      Mision, true,
      async ({ mission_id }) => {
        const { cards } = await servicio.expediente(mission_id);
        return ok(`${cards.length} cartas en el expediente.`, { cartas: cards });
      }),
    herramienta("repetir_mision", "Repetir misión",
      "Vuelve a correr la misión con las mismas anclas y ficha, para ver anuncios nuevos.",
      Mision, false,
      async ({ mission_id }) => {
        await reservar();
        const { missionId } = await servicio.repetir(mission_id);
        return ok(`Misión ${missionId} lanzada de nuevo.`, { mission_id: missionId });
      }),
  ];

  const porNombre = new Map(herramientas.map((h) => [h.name, h]));

  /** Atiende un mensaje JSON-RPC. Devuelve null para notificaciones. */
  async function manejar(msg: any, ctx: { usuario: string }): Promise<{ respuesta: unknown; sesion?: string } | null> {
    if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
      return { respuesta: { jsonrpc: "2.0", id: msg?.id ?? null, error: { code: -32600, message: "Petición JSON-RPC inválida" } } };
    }
    if (msg.id === undefined || msg.id === null) return null; // notificación
    const responde = (result: unknown) => ({ respuesta: { jsonrpc: "2.0", id: msg.id, result } });
    const falla = (code: number, message: string) => ({ respuesta: { jsonrpc: "2.0", id: msg.id, error: { code, message } } });
    switch (msg.method) {
      case "initialize": {
        const pedida = msg.params?.protocolVersion;
        return {
          ...responde({
            protocolVersion: VERSIONES.includes(pedida) ? pedida : VERSIONES[0],
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: "leaseme", title: "Leaseme", version: "0.1.0" },
            instructions:
              "Leaseme busca departamentos en renta en CDMX con agentes que citan cada dato. Flujo: lanzar_mision → estado_mision hasta terminada → cartas → carta / duelo → expediente. No envía mensajes ni reserva.",
          }),
          sesion: randomUUID(),
        };
      }
      case "ping":
        return responde({});
      case "tools/list":
        return responde({ tools: herramientas.map(({ correr: _, ...h }) => h) });
      case "tools/call": {
        const h = porNombre.get(msg.params?.name);
        if (!h) return falla(-32602, `No existe la tool ${String(msg.params?.name)}`);
        return responde(await h.correr(msg.params?.arguments, ctx));
      }
      default:
        return falla(-32601, `Método no soportado: ${msg.method}`);
    }
  }

  return { herramientas, manejar };
}

export type ServidorMcp = ReturnType<typeof crearServidorMcp>;
