// Cliente de Jacobs: MCP sobre HTTP (Streamable HTTP) con fetch, sin el SDK completo.
// initialize -> notifications/initialized -> tools/call, reusando la sesión. Toda salida
// se valida contra contrato-jacobs.ts. Nunca lanza: red caída, plazo vencido o respuesta
// fuera de contrato vuelven como JacobsError declarado.
import type { z } from "zod";
import {
  BuscarAnunciosOut, JacobsError, LeerAnuncioOut, SenalesRiesgoOut,
  type BuscarAnunciosIn, type LeerAnuncioIn, type SenalesRiesgoIn,
} from "./contrato-jacobs.ts";

type Fetch = (url: string, init: any) => Promise<Response>;

export interface ClienteJacobs {
  buscarAnuncios(i: BuscarAnunciosIn): Promise<BuscarAnunciosOut | JacobsError>;
  leerAnuncio(i: LeerAnuncioIn): Promise<LeerAnuncioOut | JacobsError>;
  senalesDeRiesgo(i: SenalesRiesgoIn): Promise<SenalesRiesgoOut | JacobsError>;
}

const PROTOCOLO = "2025-06-18";

function error(motivo: string): JacobsError {
  return { error: { codigo: "proveedor", motivo, costo_usd: 0 } };
}

async function leerJsonRpc(r: Response): Promise<any> {
  const tipo = r.headers.get("content-type") ?? "";
  const texto = await r.text();
  if (!tipo.includes("text/event-stream")) return JSON.parse(texto);
  // SSE: la última línea `data:` trae el mensaje JSON-RPC.
  const datos = texto.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim());
  return JSON.parse(datos[datos.length - 1] ?? "{}");
}

export function crearClienteJacobs(opts: { url: string; token: string; plazoMs?: number; fetch?: Fetch }): ClienteJacobs {
  const f: Fetch = opts.fetch ?? ((u, i) => fetch(u, i));
  const plazoMs = opts.plazoMs ?? 50_000;
  let sesion: string | null = null;
  let siguienteId = 1;

  function cabeceras(): Record<string, string> {
    const h: Record<string, string> = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${opts.token}`,
    };
    if (sesion) {
      h["mcp-session-id"] = sesion;
      h["mcp-protocol-version"] = PROTOCOLO;
    }
    return h;
  }

  async function enviar(cuerpo: object, signal: AbortSignal): Promise<Response> {
    return f(opts.url, { method: "POST", headers: cabeceras(), body: JSON.stringify(cuerpo), signal });
  }

  async function iniciar(signal: AbortSignal): Promise<void> {
    const r = await enviar({
      jsonrpc: "2.0", id: siguienteId++, method: "initialize",
      params: { protocolVersion: PROTOCOLO, capabilities: {}, clientInfo: { name: "leaseme-agents", version: "0.1" } },
    }, signal);
    if (!r.ok) throw new Error(`initialize: HTTP ${r.status}`);
    sesion = r.headers.get("mcp-session-id");
    await leerJsonRpc(r);
    await enviar({ jsonrpc: "2.0", method: "notifications/initialized" }, signal);
  }

  async function llamar<T extends z.ZodTypeAny>(tool: string, args: object, esquema: T): Promise<z.infer<T> | JacobsError> {
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), plazoMs);
    try {
      if (!sesion) await iniciar(control.signal);
      const r = await enviar({ jsonrpc: "2.0", id: siguienteId++, method: "tools/call", params: { name: tool, arguments: args } }, control.signal);
      if (r.status === 404) sesion = null; // sesión vencida en el servidor: la próxima llamada reinicia
      if (!r.ok) return error(`${tool}: HTTP ${r.status}`);
      const msg = await leerJsonRpc(r);
      if (msg.error) return error(`${tool}: ${msg.error.message ?? "error JSON-RPC"}`);
      const res = msg.result ?? {};
      const datos = res.structuredContent ?? (res.content?.[0]?.text ? JSON.parse(res.content[0].text) : undefined);
      const declarado = JacobsError.safeParse(datos);
      if (declarado.success) return declarado.data;
      const ok = esquema.safeParse(datos);
      return ok.success ? ok.data : error(`${tool}: respuesta fuera de contrato`);
    } catch (e: any) {
      if (control.signal.aborted || e?.name === "AbortError") return error("plazo vencido");
      return error(`${tool}: ${e?.message ?? String(e)}`);
    } finally {
      clearTimeout(reloj);
    }
  }

  return {
    buscarAnuncios: (i) => llamar("buscar_anuncios", i, BuscarAnunciosOut),
    leerAnuncio: (i) => llamar("leer_anuncio", i, LeerAnuncioOut),
    senalesDeRiesgo: (i) => llamar("senales_de_riesgo", i, SenalesRiesgoOut),
  };
}
