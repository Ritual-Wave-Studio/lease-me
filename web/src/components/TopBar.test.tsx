import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { initialState, StoreProvider, type State } from "../state/store";
import { TopBar } from "./TopBar";

const renderBar = (initial: State = initialState) =>
  render(
    <StoreProvider initial={initial}>
      <TopBar />
    </StoreProvider>,
  );

describe("TopBar", () => {
  it("muestra los cinco pasos numerados y marca el actual", () => {
    renderBar();
    const steps = screen.getAllByRole("button", { name: /^[1-5] / });
    expect(steps.map((b) => b.textContent)).toEqual([
      "1 Lugares",
      "2 Ficha",
      "3 Misión",
      "4 Cartas",
      "5 Expediente",
    ]);
    expect(screen.getByRole("button", { name: "1 Lugares" })).toHaveAttribute("aria-current", "step");
    expect(screen.getByRole("button", { name: "2 Ficha" })).not.toHaveAttribute("aria-current");
  });

  it("no deja ir a Cartas ni a Expediente antes de que termine la misión", () => {
    renderBar();
    expect(screen.getByRole("button", { name: "4 Cartas" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "5 Expediente" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "3 Misión" })).toBeDisabled();
  });

  it("deja ir a Cartas si la misión falló pero ya había cartas", () => {
    const withCard = { ...initialState.mission, id: "demo", status: "error" as const, cards: [{ id: "c1" } as never] };
    renderBar({ ...initialState, mission: withCard });
    expect(screen.getByRole("button", { name: "4 Cartas" })).toBeEnabled();
  });

  it("no deja ir a Cartas si la misión falló sin cartas", () => {
    renderBar({ ...initialState, mission: { ...initialState.mission, id: "demo", status: "error" } });
    expect(screen.getByRole("button", { name: "4 Cartas" })).toBeDisabled();
  });

  it("deja ir a Cartas cuando la misión terminó", async () => {
    renderBar({ ...initialState, mission: { ...initialState.mission, id: "demo", status: "done" } });
    await userEvent.click(screen.getByRole("button", { name: "4 Cartas" }));
    expect(screen.getByRole("button", { name: "4 Cartas" })).toHaveAttribute("aria-current", "step");
  });

  it("cambia de idioma", async () => {
    renderBar();
    await userEvent.click(screen.getByRole("button", { name: "EN" }));
    expect(screen.getByRole("button", { name: "1 Places" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "ES" }));
    expect(screen.getByRole("button", { name: "1 Lugares" })).toBeInTheDocument();
  });
});
