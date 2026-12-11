import { randomUUID } from "node:crypto";
import type { OutgoingHttpHeaders } from "node:http";
import cors from "@fastify/cors";
import type { MissionEvent } from "@leaseme/shared";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { montarMcp } from "../../mcp/src/montar.ts";
import { crearServidorMcp } from "../../mcp/src/servidor.ts";
import type { GastoDiario } from "../../mcp/src/servicio.ts";
import { servicioMision } from "../mcp/servicio";
import { readCardDetail } from "../mission/detail";
import { runMission, type MissionDeps } from "../mission/runner";
import type { MissionRecord } from "../ports";
import { dailyLimits, subject } from "./limits";
import { InvalidRequest, parseAnchors, parseBody, parseCriteria, parseMinutes } from "./validate";

export interface AppDeps extends MissionDeps {
  /** Orígenes permitidos. Sin lista, cualquiera. */
  corsOrigin?: string[];
  /** Misiones que pueden correr a la vez. */
  maxRunning?: number;
  /** En /replay, la espera más larga entre dos eventos. */
  replayMaxGapMs?: number;
  logger?: boolean;
  /** Conector MCP en /mcp. Sin tokens no se monta. */
  mcp?: { tokens: string[]; gasto: GastoDiario };
  /** Si está, lanzar una misión pide una sesión válida (Authorization: Bearer). */
  requireUser?: (token: string) => Promise<boolean>;
  /** Misiones por usuario al día y en total al día. Sin esto, sin topes. */
  limits?: { perUser: number; perDay: number };
}

const HEARTBEAT_MS = 15_000;
const isTerminal = (e: MissionEvent) => e.type === "mission_done" || e.type === "mission_error";
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** La API de Lease.me: zonas, misiones, eventos en vivo y repetición. */
export function buildApp(deps: AppDeps): FastifyInstance {
  // En Railway todo llega por su proxy interno: se confía solo en direcciones privadas y se toma la IP que él agrega.
  const app = Fastify({ logger: deps.logger ?? false, bodyLimit: 64 * 1024, trustProxy: "127.0.0.1/8,::1/128,10.0.0.0/8,100.64.0.0/10,172.16.0.0/12,192.168.0.0/16,fd00::/8" });
  const { store } = deps;
  const maxRunning = deps.maxRunning ?? 10;
  const replayMaxGapMs = deps.replayMaxGapMs ?? 1500;
  const missionDeps: MissionDeps = { ...deps, log: deps.log ?? ((error) => app.log.error(error)) };

  app.register(cors, { origin: deps.corsOrigin ?? true, methods: ["GET", "POST", "OPTIONS"], allowedHeaders: ["Content-Type", "Idempotency-Key", "Authorization"] });

  app.setErrorHandler((error, _request, reply) => {
    const status = (error as { statusCode?: number }).statusCode;
    if (error instanceof InvalidRequest || (status !== undefined && status >= 400 && status < 500)) {
      const message = error instanceof InvalidRequest ? error.message : "La petición no es válida";
      return reply.code(error instanceof InvalidRequest ? 400 : status!).send({ error: message });
    }
    app.log.error(error);
    return reply.code(500).send({ error: "Algo falló en el servidor" });
  });

  app.get("/health", async () => ({
    ok: true,
    source: deps.source.label,
    routes: deps.routes.label,
    pois: deps.pois.label,
  }));

  app.post("/zones", async (request) => {
    const body = parseBody(request.body);
    const { idealMin, maxMin } = parseMinutes(body.idealMin, body.maxMin);
    return deps.zones.zones(parseAnchors(body.anchors), idealMin, maxMin);
  });

  /** Lanza una misión (la app y el conector MCP usan esta misma). Nulo si hay demasiadas en curso. */
  const launch = (anchors: MissionRecord["anchors"], criteria: MissionRecord["criteria"]): string | null => {
    if (store.running() >= maxRunning) return null;
    const record: MissionRecord = { missionId: randomUUID(), anchors, criteria };
    store.create(record);
    void runMission(missionDeps, record); // nunca lanza: los fallos terminan como evento de error
    return record.missionId;
  };

  if (deps.mcp && deps.mcp.tokens.length > 0) {
    const servidor = crearServidorMcp(servicioMision({ store, launch, gasto: deps.mcp.gasto }), deps.mcp.gasto);
    montarMcp(app, servidor, { tokens: deps.mcp.tokens });
  }

  // Un reintento con la misma llave (cabecera Idempotency-Key) devuelve la misión ya lanzada.
  const launched = new Map<string, string>();
  const limits = deps.limits ? dailyLimits(deps.limits) : null;

  app.post("/missions", async (request, reply) => {
    let user = "";
    if (deps.requireUser) {
      const m = /^Bearer\s+(.+)$/i.exec(request.headers.authorization ?? "");
      user = m ? m[1].trim() : "";
      const ok = user ? await deps.requireUser(user).catch(() => false) : false;
      if (!ok) return reply.code(401).send({ error: "Inicia sesión para lanzar una misión." });
    }
    const header = request.headers["idempotency-key"];
    // La llave es de cada sesión: dos personas con la misma llave no comparten misión.
    const key = typeof header === "string" && header.length > 0 && header.length <= 100 ? `${user}\n${header}` : null;
    const known = key ? launched.get(key) : undefined;
    if (known && store.has(known)) return { missionId: known };
    const body = parseBody(request.body);
    const criteriaIn = parseCriteria(body.criteria);
    const anchorsIn = parseAnchors(body.anchors);
    // Con sesión cuenta por usuario; sin ella, por dirección IP.
    const who = (user && subject(user)) || user || `ip:${request.ip}`;
    if (limits) {
      const taken = limits.take(who);
      if (taken !== "ok") {
        const error =
          taken === "user"
            ? `Ya usaste tus ${deps.limits!.perUser} búsquedas de hoy. Vuelve mañana.`
            : "Se alcanzó el límite de búsquedas de hoy para todos. Vuelve mañana.";
        return reply.code(429).send({ error });
      }
    }
    const missionId = launch(anchorsIn, criteriaIn);
    if (!missionId) {
      limits?.give(who); // no arrancó: no cuenta como búsqueda del día
      return reply.code(429).send({ error: "Hay demasiadas misiones en curso. Intenta en un momento." });
    }
    if (key) {
      launched.set(key, missionId);
      if (launched.size > 500) launched.delete(launched.keys().next().value!);
    }
    return { missionId };
  });

  app.get("/missions/:id", async (request: FastifyRequest<{ Params: { id: string } }>, reply) => {
    const result = store.result(request.params.id);
    return result ?? reply.code(404).send({ error: "No existe esa misión" });
  });

  /** Completa una carta con la página de su anuncio. Cuesta, así que pide sesión igual que lanzar. */
  app.post(
    "/missions/:id/cards/:cardId/detail",
    async (request: FastifyRequest<{ Params: { id: string; cardId: string } }>, reply) => {
      if (deps.requireUser) {
        const m = /^Bearer\s+(.+)$/i.exec(request.headers.authorization ?? "");
        const ok = m ? await deps.requireUser(m[1].trim()).catch(() => false) : false;
        if (!ok) return reply.code(401).send({ error: "Inicia sesión para ver el detalle." });
      }
      const card = await readCardDetail(missionDeps, request.params.id, request.params.cardId);
      return card ? { card } : reply.code(404).send({ error: "No existe esa carta" });
    },
  );

  /** "Ya se rentó": el anuncio deja de ofrecerse a todos. */
  app.post("/listings/:id/rented", async (request: FastifyRequest<{ Params: { id: string } }>, reply) => {
    if (!deps.rented) return reply.code(404).send({ error: "No disponible" });
    if (deps.requireUser) {
      const m = /^Bearer\s+(.+)$/i.exec(request.headers.authorization ?? "");
      const ok = m ? await deps.requireUser(m[1].trim()).catch(() => false) : false;
      if (!ok) return reply.code(401).send({ error: "Inicia sesión para marcarlo." });
    }
    const id = request.params.id;
    if (id.length === 0 || id.length > 200) return reply.code(400).send({ error: "Id no válido" });
    await deps.rented.mark(id);
    return reply.code(204).send();
  });

  /** Abre un SSE. Devuelve cómo escribir un evento y cómo saber si el cliente sigue ahí. */
  function openStream(reply: FastifyReply) {
    const raw = reply.raw;
    let open = true;
    const cleanups: (() => void)[] = [];
    const close = () => {
      if (!open) return;
      open = false;
      for (const cleanup of cleanups) cleanup();
      if (!raw.writableEnded) raw.end();
    };
    reply.hijack();
    // Al secuestrar la respuesta, los encabezados que puso CORS hay que escribirlos a mano.
    raw.writeHead(200, {
      ...(reply.getHeaders() as OutgoingHttpHeaders),
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    raw.write(": ok\n\n"); // manda los encabezados ya, aunque todavía no haya eventos
    const heartbeat = setInterval(() => open && raw.write(": ping\n\n"), HEARTBEAT_MS);
    cleanups.push(() => clearInterval(heartbeat));
    raw.on("close", close); // el cliente se fue
    raw.on("error", close);

    let lastSeq = 0;
    const send = (event: MissionEvent) => {
      if (!open || event.seq <= lastSeq) return;
      lastSeq = event.seq;
      raw.write(`id: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`);
      if (isTerminal(event)) close();
    };
    /** Manda lo guardado que falte y sigue en vivo hasta el final. */
    const follow = (missionId: string) => {
      for (const event of store.events(missionId)) send(event);
      if (open) cleanups.push(store.subscribe(missionId, send));
    };
    return { send, follow, isOpen: () => open };
  }

  type MissionRequest = FastifyRequest<{ Params: { id: string } }>;

  app.get("/missions/:id/events", (request: MissionRequest, reply) => {
    const { id } = request.params;
    if (!store.has(id)) return reply.code(404).send({ error: "No existe esa misión" });
    openStream(reply).follow(id);
  });

  app.get("/missions/:id/replay", async (request: MissionRequest, reply) => {
    const { id } = request.params;
    if (!store.has(id)) return reply.code(404).send({ error: "No existe esa misión" });
    const stream = openStream(reply);
    let previousAt = 0;
    for (const event of store.events(id)) {
      const gap = Math.min(replayMaxGapMs, Math.max(0, event.at - previousAt));
      if (gap > 0) await sleep(gap);
      if (!stream.isOpen()) return;
      previousAt = event.at;
      stream.send(event);
    }
    stream.follow(id);
  });

  return app;
}
