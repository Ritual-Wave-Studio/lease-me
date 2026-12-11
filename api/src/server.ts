import { memoryStore } from "./adapters/memoryStore";
import { buildApp } from "./http/app";
import { authConfig, geoProviders, limitsConfig, listingAgents, mcpConfig, poiProvider, safetyProvider } from "./wiring";

// Arranque de la API. Aquí se elige qué adaptador va en cada puerto.
const env = process.env;
const stepMs = Number(env.MISSION_STEP_MS ?? 250);
const origins = (env.CORS_ORIGIN ?? "").split(",").map((o) => o.trim()).filter(Boolean);

const mcp = mcpConfig(env);
const requireUser = authConfig(env);
const safety = safetyProvider(env);
const limits = limitsConfig(env);

const app = buildApp({
  logger: true,
  store: memoryStore(),
  ...listingAgents(env),
  pois: poiProvider(env),
  ...(safety ? { safety } : {}),
  ...geoProviders(env),
  pace: stepMs > 0 ? () => new Promise((resolve) => setTimeout(resolve, stepMs)) : undefined,
  ...(origins.length > 0 ? { corsOrigin: origins } : {}),
  ...(mcp ? { mcp } : {}),
  ...(requireUser ? { requireUser } : {}),
  ...(limits ? { limits } : {}),
});

app.listen({ port: Number(env.PORT ?? 3000), host: env.HOST ?? "0.0.0.0" }).catch((error) => {
  app.log.error(error);
  process.exit(1);
});
