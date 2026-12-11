import { randomUUID } from "node:crypto";
import type { OutgoingHttpHeaders } from "node:http";
import cors from "@fastify/cors";
import type { MissionEvent } from "@leaseme/shared";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { crearServidorMcp } from "../../mcp/src/servidor.ts";
import { montarMcp } from "../../mcp/src/montar.ts";
import { gastoDiario } from "../mcp/gasto";
import { servicioMision } from "../mcp/servicio";
import { runMission, type MissionDeps } from "../mission/runner";
import type { MissionRecord } from "../ports";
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
  mcp?: { tokens: string[]; topeDiarioUsd: number };
}

const HEARTBEAT_MS = 15_000;
const isTerminal = (e: MissionEvent) => e.type === "mission_done" || e.type === "mission_error";
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** La API de Lease.me: zonas, misiones, eventos en vivo y repetición. */
export function buildApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({ logger: deps.logger ?? false, bodyLimit: 64 * 1024 });
  const { store } = deps;
  const maxRunning = deps.maxRunning ?? 10;
  const replayMaxGapMs = deps.replayMaxGapMs ?? 1500;
  const missionDeps: MissionDeps = { ...deps, log: deps.log ?? ((error) => app.log.error(error)) };

  app.register(cors, { origin: deps.corsOrigin ?? true, methods: ["GET", "POST", "OPTIONS"], allowedHeaders: ["Content-Type", "Idempotency-Key"] });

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

  // Un reintento con la misma llave (cabecera Idempotency-Key) devuelve la misión ya lanzada.
  const launched = new Map<string, string>();

  // Anclas y ficha de cada misión, para poder repetirla. Solo las más recientes.
  const records = new Map<string, MissionRecord>();

  /** Arranca una misión. Devuelve null si ya hay demasiadas en curso. */
  function launch(anchors: MissionRecord["anchors"], criteria: MissionRecord["criteria"]) {
    if (store.running() >= maxRunning) return null;
    const record: MissionRecord = { missionId: randomUUID(), anchors, criteria };
    store.create(record);
    records.set(record.missionId, record);
    if (records.size > 500) records.delete(records.keys().next().value!);
    void runMission(missionDeps, record); // nunca lanza: los fallos terminan como evento de error
    return { missionId: record.missionId };
  }

  app.post("/missions", async (request, reply) => {
    const header = request.headers["idempotency-key"];
    const key = typeof header === "string" && header.length > 0 && header.length <= 100 ? header : null;
    const known = key ? launched.get(key) : undefined;
    if (known && store.has(known)) return { missionId: known };
    const body = parseBody(request.body);
    const started = launch(parseAnchors(body.anchors), parseCriteria(body.criteria));
    if (!started) {
      return reply.code(429).send({ error: "Hay demasiadas misiones en curso. Intenta en un momento." });
    }
    if (key) {
      launched.set(key, started.missionId);
      if (launched.size > 500) launched.delete(launched.keys().next().value!);
    }
    return started;
  });

  const tokens = (deps.mcp?.tokens ?? []).filter((t) => t.length > 0);
  if (deps.mcp && tokens.length > 0) {
    const gasto = gastoDiario(deps.mcp.topeDiarioUsd);
    const servicio = servicioMision(store, launch, (id) => records.get(id), gasto);
    montarMcp(app, crearServidorMcp(servicio, gasto), { tokens });
  }

  app.get("/missions/:id", async (request: FastifyRequest<{ Params: { id: string } }>, reply) => {
    const result = store.result(request.params.id);
    return result ?? reply.code(404).send({ error: "No existe esa misión" });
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
