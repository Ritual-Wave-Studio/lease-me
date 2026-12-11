import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = join(__dirname, "..");
const files = readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "package.json");

describe("fixtures anonimizados", () => {
  it("hay al menos un fixture que revisar", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)("%s no trae teléfonos, correos ni portales reales", (file) => {
    const text = readFileSync(join(dir, file), "utf8");
    expect(text).not.toMatch(/\b\d{2}[\s-]?\d{4}[\s-]?\d{4}\b/);
    expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    expect(text).not.toMatch(/inmuebles24|lamudi|vivanuncios|pincali|trovit/i);
    expect(text).not.toMatch(/"photos":\s*\[\s*"/);
    expect(text).not.toMatch(/"phone"/);
  });
});
