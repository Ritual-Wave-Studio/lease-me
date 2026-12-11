import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

vi.mock("./components/MapView", () => ({
  MapView: (props: { onMapClick?: (p: { lat: number; lng: number }) => void }) => (
    <button onClick={() => props.onMapClick?.({ lat: 19.39, lng: -99.17 })}>clic en mapa</button>
  ),
}));

const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("App con la misión grabada", () => {
  it("recorre Lugares, Ficha y Misión hasta tener cartas", async () => {
    render(<App />);
    fireEvent.click(screen.getByText("clic en mapa"));
    fireEvent.change(screen.getByLabelText("Nombre del lugar"), { target: { value: "Trabajo" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await wait(500);
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: "Lanzar misión" }));
    await wait(10);
    expect(screen.getByRole("button", { name: /^Explorador/ })).toBeInTheDocument();
    await wait(60_000);
    expect(screen.getByRole("heading", { name: "Misión terminada" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver cartas" })).toBeEnabled();
  });
});
