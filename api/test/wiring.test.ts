import { describe, expect, it } from "vitest";
import { authConfig, limitsConfig, geoProviders, listingAgents, mcpConfig, poiProvider, safetyProvider } from "../src/wiring";

describe("listingAgents", () => {
  it("sin datos de Jacobs usa el catálogo de muestra y el verificador local", () => {
    const w = listingAgents({});
    expect(w.source.label).toMatch(/muestra/i);
    expect(w.verifier).toBeUndefined();
    expect(w.timeoutMs).toBe(120_000);
  });

  it("con URL y token de Jacobs usa los agentes, con más plazo, las colonias de toda la CDMX y 10 por misión", () => {
    const w = listingAgents({ JACOBS_MCP_URL: "https://example.com/mcp", JACOBS_MCP_TOKEN: "t" });
    expect(w.source.label).toMatch(/Jacobs/);
    expect(w.verifier?.label).toMatch(/Jacobs/);
    expect(w.timeoutMs).toBe(480_000);
    expect(w.source.colonias().length).toBeGreaterThan(1000);
    expect(w.source.maxColonias).toBe(10);
    const names = w.source.colonias().map((c) => c.name);
    for (const c of listingAgents({}).source.colonias()) expect(names).toContain(c.name);
  });

  it("las lecturas de anuncio duran 21 días; LISTINGS_READ_DAYS lo cambia", () => {
    const base = { JACOBS_MCP_URL: "https://example.com/mcp", JACOBS_MCP_TOKEN: "t" };
    expect(listingAgents(base).source.label).toMatch(/lecturas 21 días/);
    expect(listingAgents({ ...base, LISTINGS_READ_DAYS: "30" }).source.label).toMatch(/lecturas 30 días/);
  });

  it("con SUPABASE_URL y SUPABASE_SERVICE_KEY el caché vive en Supabase; si no, en memoria", () => {
    const base = { JACOBS_MCP_URL: "https://example.com/mcp", JACOBS_MCP_TOKEN: "t" };
    expect(listingAgents(base).source.label).toMatch(/en memoria/);
    const persisted = listingAgents({ ...base, SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_KEY: "sk" });
    expect(persisted.source.label).toMatch(/caché de 4 días en Supabase/);
  });

  it("con Jacobs guarda cada anuncio en el archivo por colonia; con la muestra no", () => {
    expect(listingAgents({}).archive).toBeUndefined();
    expect(listingAgents({ JACOBS_MCP_URL: "https://example.com/mcp", JACOBS_MCP_TOKEN: "t" }).archive).toBeDefined();
  });

  it("siempre hay dónde marcar anuncios rentados, también con la muestra", async () => {
    const r = listingAgents({}).rented!;
    await r.mark("x");
    expect([...(await r.among(["x", "y"]))]).toEqual(["x"]);
    expect(listingAgents({ JACOBS_MCP_URL: "https://example.com/mcp", JACOBS_MCP_TOKEN: "t" }).rented).toBeDefined();
  });

  it("con Jacobs lee la página de cada anuncio al abrir la carta, salvo DETAILS=mission", () => {
    const base = { JACOBS_MCP_URL: "https://example.com/mcp", JACOBS_MCP_TOKEN: "t" };
    const w = listingAgents(base);
    expect(w.detailsOnDemand).toBe(true);
    expect(w.details).toBeDefined();
    expect(listingAgents({ ...base, DETAILS: "mission" }).detailsOnDemand).toBe(false);
    expect(listingAgents({}).detailsOnDemand).toBeFalsy();
  });
  it("con Jacobs busca en todas las colonias; con AVOID_HIGH_CRIME=1 salta las de incidencia alta", () => {
    const base = { JACOBS_MCP_URL: "https://example.com/mcp", JACOBS_MCP_TOKEN: "t" };
    const todas = listingAgents(base).source.colonias().length;
    const sin = listingAgents({ ...base, AVOID_HIGH_CRIME: "1" }).source.colonias().length;
    expect(todas).toBeGreaterThan(sin + 100);
  });

  it("con solo la URL o solo el token se queda en la muestra", () => {
    expect(listingAgents({ JACOBS_MCP_URL: "https://example.com/mcp" }).source.label).toMatch(/muestra/i);
    expect(listingAgents({ JACOBS_MCP_TOKEN: "t" }).source.label).toMatch(/muestra/i);
  });

  it("respeta el plazo que se le pida", () => {
    expect(listingAgents({ MISSION_TIMEOUT_MS: "45000" }).timeoutMs).toBe(45_000);
  });
  it("con Jacobs ubica por dirección, salvo que se apague con GEOCODER=none", () => {
    const base = { JACOBS_MCP_URL: "https://example.com/mcp", JACOBS_MCP_TOKEN: "t" };
    expect(listingAgents(base).source.label).toMatch(/por dirección/);
    expect(listingAgents({ ...base, GEOCODER: "none" }).source.label).not.toMatch(/por dirección/);
  });
  it("con Jacobs reutiliza búsquedas por 4 días; LISTINGS_CACHE_DAYS lo cambia y 0 lo apaga", () => {
    const base = { JACOBS_MCP_URL: "https://example.com/mcp", JACOBS_MCP_TOKEN: "t" };
    expect(listingAgents(base).source.label).toMatch(/caché de 4 días/);
    expect(listingAgents({ ...base, LISTINGS_CACHE_DAYS: "1" }).source.label).toMatch(/caché de 1 día\b/);
    expect(listingAgents({ ...base, LISTINGS_CACHE_DAYS: "0" }).source.label).not.toMatch(/caché/);
    // Una variable vacía o mal escrita no apaga el caché: se queda en 4 días.
    expect(listingAgents({ ...base, LISTINGS_CACHE_DAYS: "" }).source.label).toMatch(/caché de 4 días/);
    expect(listingAgents({ ...base, LISTINGS_CACHE_DAYS: "abc" }).source.label).toMatch(/caché de 4 días/);
    // Con caché la misión sabe qué colonias ya están guardadas; sin él, no.
    expect(listingAgents(base).source.cachedAmong).toBeDefined();
    expect(listingAgents({ ...base, LISTINGS_CACHE_DAYS: "0" }).source.cachedAmong).toBeUndefined();
  });
});

describe("mcpConfig", () => {
  it("sin LEASEME_MCP_TOKENS no hay conector", () => {
    expect(mcpConfig({})).toBeUndefined();
    expect(mcpConfig({ LEASEME_MCP_TOKENS: " , " })).toBeUndefined();
  });

  it("toma los tokens separados por coma y un tope diario de 25 USD si no se dice otro", async () => {
    const c = mcpConfig({ LEASEME_MCP_TOKENS: "uno, dos" });
    expect(c?.tokens).toEqual(["uno", "dos"]);
    expect(await c?.gasto.restante()).toBe(25);
    expect(await mcpConfig({ LEASEME_MCP_TOKENS: "x", LEASEME_TOPE_DIARIO_USD: "5" })?.gasto.restante()).toBe(5);
  });
});

describe("authConfig", () => {
  it("sin SUPABASE_URL y SUPABASE_KEY las misiones no piden sesión", () => {
    expect(authConfig({})).toBeUndefined();
    expect(authConfig({ SUPABASE_URL: "https://x" })).toBeUndefined();
  });

  it("con las dos, verifica la sesión con Supabase", () => {
    expect(typeof authConfig({ SUPABASE_URL: "https://x", SUPABASE_KEY: "k" })).toBe("function");
  });
});

describe("geoProviders", () => {
  it("sin MAPBOX_TOKEN estima trayectos y usa círculos", () => {
    const g = geoProviders({});
    expect(g.routes.label).toMatch(/estimación/);
  });

  it("con MAPBOX_TOKEN mide con Mapbox", () => {
    expect(geoProviders({ MAPBOX_TOKEN: "sk.x" }).routes.label).toMatch(/Mapbox/);
  });
});

describe("poiProvider", () => {
  it("sin MAPBOX_TOKEN usa el archivo de lugares de Overture, sin costo por consulta", () => {
    expect(poiProvider({}).label).toMatch(/Overture/);
    expect(poiProvider({}).label).not.toMatch(/Mapbox/);
  });

  it("con MAPBOX_TOKEN usa el archivo y Mapbox solo para transporte", () => {
    expect(poiProvider({ MAPBOX_TOKEN: "pk.x" }).label).toMatch(/Overture.*transporte: Mapbox/);
  });

  it("POIS=mapbox vuelve a pedir todo a Mapbox", () => {
    expect(poiProvider({ POIS: "mapbox", MAPBOX_TOKEN: "pk.x" }).label).toBe("Mapbox");
  });

  it("POIS=none apaga los lugares", () => {
    expect(poiProvider({ POIS: "none", MAPBOX_TOKEN: "pk.x" }).label).toMatch(/sin servicio/);
  });
});

describe("safetyProvider", () => {
  it("por omisión usa los datos de la Fiscalía incluidos en el repo", () => {
    expect(safetyProvider({})?.label).toMatch(/Fiscalía/);
  });

  it("SAFETY=none lo apaga", () => {
    expect(safetyProvider({ SAFETY: "none" })).toBeUndefined();
  });
});

describe("limitsConfig", () => {
  it("por omisión 5 búsquedas por usuario y 50 en total al día; se cambian por variable", () => {
    expect(limitsConfig({})).toEqual({ perUser: 5, perDay: 50 });
    expect(limitsConfig({ MISSIONS_PER_USER_DAY: "2", MISSIONS_PER_DAY: "9" })).toEqual({ perUser: 2, perDay: 9 });
  });
  it("con 0 en ambas no hay topes", () => {
    expect(limitsConfig({ MISSIONS_PER_USER_DAY: "0", MISSIONS_PER_DAY: "0" })).toBeUndefined();
  });
});
