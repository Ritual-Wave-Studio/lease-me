import { circleZones } from "./adapters/circleZones";
import { estimateRoutes } from "./adapters/estimateRoutes";
import { memoryStore } from "./adapters/memoryStore";
import { overpassPois } from "./adapters/overpassPois";
import { buildApp } from "./http/app";
import type { PoiProvider } from "./ports";
import { listingAgents } from "./wiring";

// Arranque de la API. Aquí se elige qué adaptador va en cada puerto.
const env = process.env;
const stepMs = Number(env.MISSION_STEP_MS ?? 250);
const origins = (env.CORS_ORIGIN ?? "").split(",").map((o) => o.trim()).filter(Boolean);
// Conector MCP: tokens separados por coma. Sin tokens no se monta /mcp.
const mcpTokens = (env.LEASEME_MCP_TOKENS ?? "").split(",").map((t) => t.trim()).filter(Boolean);
const topeDiarioUsd = Number(env.LEASEME_TOPE_DIARIO_USD ?? 10);

const noPois: PoiProvider = { label: "sin servicio de lugares", near: async (points) => points.map(() => []) };

const app = buildApp({
  logger: true,
  store: memoryStore(),
  ...listingAgents(env),
  routes: estimateRoutes(),
  pois: env.POIS === "none" ? noPois : overpassPois(),
  zones: circleZones(),
  pace: stepMs > 0 ? () => new Promise((resolve) => setTimeout(resolve, stepMs)) : undefined,
  ...(origins.length > 0 ? { corsOrigin: origins } : {}),
  ...(mcpTokens.length > 0 ? { mcp: { tokens: mcpTokens, topeDiarioUsd } } : {}),
});

app.listen({ port: Number(env.PORT ?? 3000), host: env.HOST ?? "0.0.0.0" }).catch((error) => {
  app.log.error(error);
  process.exit(1);
});
