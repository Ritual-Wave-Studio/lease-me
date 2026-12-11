import { crearClienteJacobs } from "../../agents/src/jacobs.ts";
import type { ListingSource } from "../ports";
import { catalogSource } from "./catalogSource";
import { jacobsSource } from "./jacobsSource";

// Qué buscador de anuncios usa la API, según el entorno. Failsafe: si se pide Jacobs y
// falta su URL o su token, se queda el catálogo de muestra y se avisa en el log.

export interface Fuente {
  source: ListingSource;
  maxColonias?: number;
  timeoutMs?: number;
  aviso?: string;
}

const entero = (v: string | undefined, porOmision: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : porOmision;
};

export function elegirFuente(env: Record<string, string | undefined>, log?: (m: string) => void): Fuente {
  if (env.LISTING_SOURCE !== "jacobs") return { source: catalogSource() };
  const faltan = ["JACOBS_MCP_URL", "JACOBS_MCP_TOKEN"].filter((k) => !env[k]);
  if (faltan.length) {
    return { source: catalogSource(), aviso: `LISTING_SOURCE=jacobs pero falta ${faltan.join(" y ")}: se usa el catálogo de muestra.` };
  }
  const jacobs = crearClienteJacobs({ url: env.JACOBS_MCP_URL!, token: env.JACOBS_MCP_TOKEN! });
  return {
    source: jacobsSource({ jacobs, facebook: env.JACOBS_FACEBOOK !== "off", log }),
    maxColonias: entero(env.JACOBS_MAX_COLONIAS, 4),
    timeoutMs: entero(env.MISSION_TIMEOUT_MS, 240_000),
  };
}
