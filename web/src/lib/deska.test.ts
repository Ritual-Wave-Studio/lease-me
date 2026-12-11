import { describe, expect, it } from "vitest";
import { isDeska, misDepasPrompt } from "./deska";

describe("isDeska", () => {
  it("reconoce la marca que pone el panel de Deska", () => {
    expect(isDeska("?desde=deska")).toBe(true);
    expect(isDeska("?x=1&desde=deska")).toBe(true);
  });
  it("no se activa fuera de Deska", () => {
    expect(isDeska("")).toBe(false);
    expect(isDeska("?desde=otra")).toBe(false);
  });
});

describe("misDepasPrompt", () => {
  it("arma el pedido para un agente con la API y la misión", () => {
    const text = misDepasPrompt({ apiUrl: "https://api.example.com/", missionId: "m_123", top: 5 });
    expect(text).toContain("npm run mision -w deska -- --api https://api.example.com --mission m_123 --top 5");
    expect(text).toContain("add_candidate");
    expect(text).toContain("Mis depas");
  });
  it("no deja pasar caracteres que rompan el comando", () => {
    const text = misDepasPrompt({ apiUrl: "https://api.example.com", missionId: "m;rm -rf /", top: 5 });
    expect(text).not.toContain(";");
    expect(text).toContain("--mission mrm-rf");
  });
  it("no arma pedido si la API no es una dirección completa", () => {
    expect(misDepasPrompt({ apiUrl: "/api", missionId: "m1", top: 5 })).toBeNull();
  });
  it("no arma pedido si el id de la misión queda vacío", () => {
    expect(misDepasPrompt({ apiUrl: "https://api.example.com", missionId: ";;", top: 5 })).toBeNull();
  });
});
