import { circleZones } from "./adapters/circleZones";
import { estimateRoutes } from "./adapters/estimateRoutes";
import { memoryStore } from "./adapters/memoryStore";
import { overpassPois } from "./adapters/overpassPois";
import { buildApp } from "./http/app";
import type { PoiProvider } from "./ports";
import { authConfig, listingAgents, mcpConfig } from "./wiring";

// Arranque de la API. Aquí se elige qué adaptador va en cada puerto.
const env = process.env;
const stepMs = Number(env.MISSION_STEP_MS ?? 250);
const origins = (env.CORS_ORIGIN ?? "").split(",").map((o) => o.trim()).filter(Boolean);

const noPois: PoiProvider = { label: "sin servicio de lugares", near: async (points) => points.map(() => []) };

const mcp = mcpConfig(env);
const requireUser = authConfig(env);

const app = buildApp({
  logger: true,
  store: memoryStore(),
  ...listingAgents(env),
  routes: estimateRoutes(),
  pois: env.POIS === "none" ? noPois : overpassPois(),
  zones: circleZones(),
  pace: stepMs > 0 ? () => new Promise((resolve) => setTimeout(resolve, stepMs)) : undefined,
  ...(origins.length > 0 ? { corsOrigin: origins } : {}),
  ...(mcp ? { mcp } : {}),
  ...(requireUser ? { requireUser } : {}),
});

app.listen({ port: Number(env.PORT ?? 3000), host: env.HOST ?? "0.0.0.0" }).catch((error) => {
  app.log.error(error);
  process.exit(1);
});
