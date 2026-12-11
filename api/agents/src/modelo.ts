// Modelos de los agentes de Leaseme. Todo pasa por OpenRouter (una llave, costo por
// llamada) con respaldo de modelo [primario, Gemini 3.8 Flash]; si OpenRouter cae, el
// failsafe es Anthropic directo. Si los dos caen, ModeloError con los dos motivos: el
// agente que llamó lo declara, nunca inventa.

type Fetch = (url: string, init: any) => Promise<Response>;

export interface Mensaje {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
}
export interface Herramienta { nombre: string; descripcion: string; parametros: object }
export interface Llamada { id: string; nombre: string; args: any }
export interface Respuesta { texto: string; llamadas: Llamada[]; costoUsd: number; proveedor: "openrouter" | "anthropic"; modelo: string }
export interface Modelo { completar(mensajes: Mensaje[], herramientas?: Herramienta[]): Promise<Respuesta> }

export class ModeloError extends Error {}

export const RESPALDO_OPENROUTER = "google/gemini-3.8-flash";

// $ por millón de tokens (entrada, salida), OpenRouter 10-dic-2026. Para estimar en Anthropic directo.
const PRECIOS: Record<string, [number, number]> = {
  "claude-haiku-5-5": [0.1, 0.5],
  "claude-sonnet-5-5": [2, 10],
};
const PRECIO_DESCONOCIDO: [number, number] = [8, 40];

/** anthropic/claude-haiku-5.5 -> claude-haiku-5-5; otro proveedor -> Haiku (el más barato). */
export function modeloAnthropic(modelo: string): string {
  const m = /^anthropic\/(claude-[a-z]+)-(\d+)\.(\d+)$/.exec(modelo);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : "claude-haiku-5-5";
}

function aAnthropic(mensajes: Mensaje[]) {
  const system = mensajes.filter((m) => m.role === "system").map((m) => m.content).join("\n\n") || undefined;
  const messages: any[] = [];
  for (const m of mensajes) {
    if (m.role === "system") continue;
    if (m.role === "tool") {
      messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: m.tool_call_id, content: m.content ?? "" }] });
    } else if (m.role === "assistant" && m.tool_calls?.length) {
      const bloques: any[] = m.content ? [{ type: "text", text: m.content }] : [];
      for (const c of m.tool_calls) bloques.push({ type: "tool_use", id: c.id, name: c.function.name, input: JSON.parse(c.function.arguments || "{}") });
      messages.push({ role: "assistant", content: bloques });
    } else {
      messages.push({ role: m.role, content: m.content ?? "" });
    }
  }
  return { system, messages };
}

export function crearModelo(opts: {
  openrouterKey: string; anthropicKey?: string; modelo: string; respaldo?: string; maxTokens?: number; fetch?: Fetch;
}): Modelo {
  const f: Fetch = opts.fetch ?? ((u, i) => fetch(u, i));
  const respaldo = opts.respaldo ?? RESPALDO_OPENROUTER;
  const maxTokens = opts.maxTokens ?? 2000;

  async function porOpenRouter(mensajes: Mensaje[], herramientas?: Herramienta[]): Promise<Respuesta> {
    const cuerpo: any = { model: opts.modelo, models: [opts.modelo, respaldo], messages: mensajes, max_tokens: maxTokens, usage: { include: true } };
    if (herramientas?.length) {
      cuerpo.tools = herramientas.map((h) => ({ type: "function", function: { name: h.nombre, description: h.descripcion, parameters: h.parametros } }));
    }
    const r = await f("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${opts.openrouterKey}` }, body: JSON.stringify(cuerpo),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d: any = await r.json();
    const msg = d.choices?.[0]?.message ?? {};
    return {
      texto: msg.content ?? "",
      llamadas: (msg.tool_calls ?? []).map((c: any) => ({ id: c.id, nombre: c.function.name, args: JSON.parse(c.function.arguments || "{}") })),
      costoUsd: Number(d.usage?.cost ?? 0),
      proveedor: "openrouter",
      modelo: d.model ?? opts.modelo,
    };
  }

  async function porAnthropic(mensajes: Mensaje[], herramientas?: Herramienta[]): Promise<Respuesta> {
    const modelo = modeloAnthropic(opts.modelo);
    const { system, messages } = aAnthropic(mensajes);
    const cuerpo: any = { model: modelo, max_tokens: maxTokens, messages };
    if (system) cuerpo.system = system;
    if (herramientas?.length) cuerpo.tools = herramientas.map((h) => ({ name: h.nombre, description: h.descripcion, input_schema: h.parametros }));
    const r = await f("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": opts.anthropicKey!, "anthropic-version": "2023-06-01" },
      body: JSON.stringify(cuerpo),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d: any = await r.json();
    const bloques: any[] = d.content ?? [];
    const [pin, pout] = PRECIOS[modelo] ?? PRECIO_DESCONOCIDO;
    const u = d.usage ?? {};
    return {
      texto: bloques.filter((b) => b.type === "text").map((b) => b.text).join(""),
      llamadas: bloques.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, nombre: b.name, args: b.input ?? {} })),
      costoUsd: ((u.input_tokens ?? 0) * pin + (u.output_tokens ?? 0) * pout) / 1_000_000,
      proveedor: "anthropic",
      modelo,
    };
  }

  return {
    async completar(mensajes, herramientas) {
      let motivoOR: string;
      try {
        return await porOpenRouter(mensajes, herramientas);
      } catch (e: any) {
        motivoOR = `openrouter: ${e?.message ?? e}`;
      }
      if (!opts.anthropicKey) throw new ModeloError(`${motivoOR}; anthropic: sin llave`);
      try {
        return await porAnthropic(mensajes, herramientas);
      } catch (e: any) {
        throw new ModeloError(`${motivoOR}; anthropic: ${e?.message ?? e}`);
      }
    },
  };
}
