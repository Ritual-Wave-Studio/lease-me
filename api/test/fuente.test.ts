import { describe, expect, it } from "vitest";
import { elegirFuente } from "../src/adapters/fuente";

describe("elegirFuente", () => {
  it("sin configurar usa el catálogo de muestra", () => {
    const f = elegirFuente({});
    expect(f.source.label).not.toMatch(/Jacobs/);
    expect(f.maxColonias).toBeUndefined();
  });

  it("con LISTING_SOURCE=jacobs, URL y token usa Jacobs con tope de colonias y plazo largo", () => {
    const f = elegirFuente({ LISTING_SOURCE: "jacobs", JACOBS_MCP_URL: "https://x/mcp", JACOBS_MCP_TOKEN: "t" });
    expect(f.source.label).toMatch(/Jacobs/);
    expect(f.maxColonias).toBe(4);
    expect(f.timeoutMs).toBe(240_000);
    expect(f.aviso).toBeUndefined();
  });

  it("pide Jacobs pero falta el token: cae al catálogo y lo avisa", () => {
    const f = elegirFuente({ LISTING_SOURCE: "jacobs", JACOBS_MCP_URL: "https://x/mcp" });
    expect(f.source.label).not.toMatch(/Jacobs/);
    expect(f.aviso).toMatch(/JACOBS_MCP_TOKEN/);
  });

  it("respeta JACOBS_MAX_COLONIAS y MISSION_TIMEOUT_MS", () => {
    const f = elegirFuente({
      LISTING_SOURCE: "jacobs", JACOBS_MCP_URL: "https://x/mcp", JACOBS_MCP_TOKEN: "t",
      JACOBS_MAX_COLONIAS: "2", MISSION_TIMEOUT_MS: "90000",
    });
    expect(f.maxColonias).toBe(2);
    expect(f.timeoutMs).toBe(90_000);
  });
});
