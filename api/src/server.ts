import { circleZones } from "./adapters/circleZones";
import { estimateRoutes } from "./adapters/estimateRoutes";
import { elegirFuente } from "./adapters/fuente";
import { memoryStore } from "./adapters/memoryStore";
import { overpassPois } from "./adapters/overpassPois";
import { buildApp } from "./http/app";
import type { PoiProvider } from "./ports";

// Arranque de la API. Aquí se elige qué adaptador va en cada puerto.
const env = process.env;
const stepMs = Number(env.MISSION_STEP_MS ?? 250);
const origins = (env.CORS_ORIGIN ?? "").split(",").map((o) => o.trim()).filter(Boolean);

// Anuncios: catálogo de muestra, o Jacobs con LISTING_SOURCE=jacobs (+ JACOBS_MCP_URL y JACOBS_MCP_TOKEN).
const fuente = elegirFuente(env, (m) => console.warn(m));
if (fuente.aviso) console.warn(fuente.aviso);

const noPois: PoiProvider = { label: "sin servicio de lugares", near: async (points) => points.map(() => []) };

const app = buildApp({
  logger: true,
  store: memoryStore(),
  source: fuente.source,
  ...(fuente.maxColonias ? { maxColonias: fuente.maxColonias } : {}),
  ...(fuente.timeoutMs ? { timeoutMs: fuente.timeoutMs } : {}),
  routes: estimateRoutes(),
  pois: env.POIS === "none" ? noPois : overpassPois(),
  zones: circleZones(),
  pace: stepMs > 0 ? () => new Promise((resolve) => setTimeout(resolve, stepMs)) : undefined,
  ...(origins.length > 0 ? { corsOrigin: origins } : {}),
});

app.listen({ port: Number(env.PORT ?? 3000), host: env.HOST ?? "0.0.0.0" }).catch((error) => {
  app.log.error(error);
  process.exit(1);
});
