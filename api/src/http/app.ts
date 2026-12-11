import { randomUUID } from "node:crypto";
import type { OutgoingHttpHeaders } from "node:http";
import cors from "@fastify/cors";
import type { MissionEvent } from "@leaseme/shared";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { runMission, type MissionDeps } from "../mission/runner";
import { InvalidRequest, parseAnchors, parseBody, parseCriteria, parseMinutes } from "./validate";

export interface AppDeps extends MissionDeps {
  /** Orígenes permitidos. Sin lista, cualquiera. */
  corsOrigin?: string[];
  /** Misiones que pueden correr a la vez. */
  maxRunning?: number;
  /** En /replay, la espera más larga entre dos eventos. */
  replayMaxGapMs?: number;
  logger?: boolean;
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

  app.post("/missions", async (request, reply) => {
    const header = request.headers["idempotency-key"];
    const key = typeof header === "string" && header.length > 0 && header.length <= 100 ? header : null;
    const known = key ? launched.get(key) : undefined;
    if (known && store.has(known)) return { missionId: known };
    const body = parseBody(request.body);
    const record = {
      missionId: randomUUID(),
      anchors: parseAnchors(body.anchors),
      criteria: parseCriteria(body.criteria),
    };
    if (store.running() >= maxRunning) {
      return reply.code(429).send({ error: "Hay demasiadas misiones en curso. Intenta en un momento." });
    }
    store.create(record);
    if (key) {
      launched.set(key, record.missionId);
      if (launched.size > 500) launched.delete(launched.keys().next().value!);
    }
    void runMission(missionDeps, record); // nunca lanza: los fallos terminan como evento de error
    return { missionId: record.missionId };
  });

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
