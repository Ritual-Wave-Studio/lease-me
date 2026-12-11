// Transporte Streamable HTTP del conector, sin SSE: cada POST trae JSON-RPC y recibe JSON.
// Bearer obligatorio; sin tokens configurados no entra nadie.
import { timingSafeEqual } from "node:crypto";
import type { ServidorMcp } from "./servidor.ts";

export interface PeticionMcp {
  metodo: string;
  autorizacion: string | undefined;
  cuerpo: unknown;
}

export interface RespuestaMcp {
  estado: number;
  cabeceras: Record<string, string>;
  cuerpo: unknown;
}

function tokenValido(autorizacion: string | undefined, tokens: string[]): boolean {
  const m = /^Bearer\s+(.+)$/i.exec(autorizacion ?? "");
  if (!m) return false;
  const dado = Buffer.from(m[1].trim());
  return tokens.some((t) => {
    const esperado = Buffer.from(t);
    return t.length > 0 && esperado.length === dado.length && timingSafeEqual(esperado, dado);
  });
}

export async function atenderMcp(servidor: ServidorMcp, tokens: string[], p: PeticionMcp): Promise<RespuestaMcp> {
  if (!tokenValido(p.autorizacion, tokens)) {
    return {
      estado: 401,
      cabeceras: { "www-authenticate": 'Bearer realm="leaseme"' },
      cuerpo: { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Falta un token válido (Authorization: Bearer ...)" } },
    };
  }
  if (p.metodo === "DELETE") return { estado: 204, cabeceras: {}, cuerpo: null };
  if (p.metodo !== "POST") return { estado: 405, cabeceras: { allow: "POST, DELETE" }, cuerpo: null };

  const ctx = { usuario: "mcp" };
  const mensajes = Array.isArray(p.cuerpo) ? p.cuerpo : [p.cuerpo];
  const cabeceras: Record<string, string> = { "content-type": "application/json" };
  const respuestas: unknown[] = [];
  for (const m of mensajes) {
    const r = await servidor.manejar(m, ctx);
    if (!r) continue;
    if (r.sesion) cabeceras["mcp-session-id"] = r.sesion;
    respuestas.push(r.respuesta);
  }
  if (respuestas.length === 0) return { estado: 202, cabeceras: {}, cuerpo: null };
  return { estado: 200, cabeceras, cuerpo: Array.isArray(p.cuerpo) ? respuestas : respuestas[0] };
}

/** Handler con Request/Response estándar (Node 18+, Deno, workers). */
export function manejarHttp(servidor: ServidorMcp, tokens: string[]) {
  return async (req: Request): Promise<Response> => {
    let cuerpo: unknown = null;
    if (req.method === "POST") {
      try {
        cuerpo = await req.json();
      } catch {
        return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } }, { status: 400 });
      }
    }
    const r = await atenderMcp(servidor, tokens, { metodo: req.method, autorizacion: req.headers.get("authorization") ?? undefined, cuerpo });
    return new Response(r.cuerpo === null ? null : JSON.stringify(r.cuerpo), { status: r.estado, headers: r.cabeceras });
  };
}

/** Lo mínimo de Fastify que se usa: así el paquete no depende de Fastify. */
interface AppConRutas {
  route(opts: {
    method: string[];
    url: string;
    handler: (req: { method: string; headers: Record<string, string | string[] | undefined>; body?: unknown }, reply: {
      code(n: number): unknown; header(k: string, v: string): unknown; send(b?: unknown): unknown;
    }) => Promise<unknown>;
  }): unknown;
}

/** Monta POST/GET/DELETE /mcp en la app de Fastify de la API. */
export function montarMcp(app: AppConRutas, servidor: ServidorMcp, opts: { tokens: string[]; ruta?: string }): void {
  app.route({
    method: ["POST", "GET", "DELETE"],
    url: opts.ruta ?? "/mcp",
    handler: async (req, reply) => {
      const auth = req.headers.authorization;
      const r = await atenderMcp(servidor, opts.tokens, {
        metodo: req.method,
        autorizacion: Array.isArray(auth) ? auth[0] : auth,
        cuerpo: req.body ?? null,
      });
      reply.code(r.estado);
      for (const [k, v] of Object.entries(r.cabeceras)) reply.header(k, v);
      return reply.send(r.cuerpo === null ? undefined : r.cuerpo);
    },
  });
}
