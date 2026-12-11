import { describe, expect, it } from "vitest";
import { listingAgents } from "../src/wiring";

describe("listingAgents", () => {
  it("sin datos de Jacobs usa el catálogo de muestra y el verificador local", () => {
    const w = listingAgents({});
    expect(w.source.label).toMatch(/muestra/i);
    expect(w.verifier).toBeUndefined();
    expect(w.timeoutMs).toBe(120_000);
  });

  it("con URL y token de Jacobs usa los agentes, con más plazo y las mismas colonias", () => {
    const w = listingAgents({ JACOBS_MCP_URL: "https://example.com/mcp", JACOBS_MCP_TOKEN: "t" });
    expect(w.source.label).toMatch(/Jacobs/);
    expect(w.verifier?.label).toMatch(/Jacobs/);
    expect(w.timeoutMs).toBe(300_000);
    expect(w.source.colonias()).toEqual(listingAgents({}).source.colonias());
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
});
