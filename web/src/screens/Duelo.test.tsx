import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { initialState } from "../state/store";
import { anchorsDemo, card, commute, listing } from "../test/cards";
import { readState, renderWithStore } from "../test/harness";
import { Duelo } from "./Duelo";

const a = card({
  id: "a",
  match: 60,
  listing: listing({ id: "la", title: "Depa barato", price: 15000, m2: 50 }),
  commutes: [commute({ minutes: 20 })],
  entryCost: { amount: 30000, estimated: false },
});
const b = card({
  id: "b",
  match: 90,
  listing: listing({ id: "lb", title: "Depa grande", price: 18000, m2: 70 }),
  commutes: [commute({ minutes: 35 })],
  entryCost: { amount: 36000, estimated: true },
});
const c = card({ id: "c", match: 50, listing: listing({ id: "lc", title: "Tercero", price: 12000 }) });

const setup = (over = {}) =>
  renderWithStore(<Duelo />, {
    step: "cartas",
    anchors: anchorsDemo,
    duel: { a: "a", b: "b" },
    mission: { ...initialState.mission, id: "m1", status: "done", cards: [a, b, c] },
    ...over,
  });
const score = () => screen.getByRole("status", { name: "Marcador" }).textContent;

describe("Duelo", () => {
  it("pone las dos cartas lado a lado con su marcador", () => {
    setup();
    expect(screen.getByRole("heading", { name: "Depa barato" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Depa grande" })).toBeInTheDocument();
    // a gana precio, trayecto y entrada; b gana m²; vida cerca, pendientes y aval empatan.
    expect(score()).toBe("4.5 – 2.5");
  });

  it("cada criterio muestra los dos valores y quién gana", () => {
    setup();
    const price = screen.getByRole("button", { name: /^Precio/ });
    expect(price).toHaveTextContent("$15,000");
    expect(price).toHaveTextContent("$18,000");
    expect(within(price).getByText("$15,000")).toHaveClass("duel__val--win");
    expect(screen.getByRole("button", { name: /^Sin aval/ })).toHaveTextContent("revisar en el anuncio");
    expect(screen.queryByRole("button", { name: /^Tráfico/ })).not.toBeInTheDocument();
  });

  it("tocar un criterio lo hace valer doble y el marcador cambia; tocarlo otra vez lo regresa", () => {
    setup();
    const m2 = screen.getByRole("button", { name: /^Metros/ });
    fireEvent.click(m2);
    expect(m2).toHaveAttribute("aria-pressed", "true");
    expect(score()).toBe("4.5 – 3.5");
    fireEvent.click(m2);
    expect(score()).toBe("4.5 – 2.5");
  });

  it("dice quién gana con una frase", () => {
    setup();
    expect(screen.getByRole("status", { name: "Veredicto" })).toHaveTextContent("Gana Depa barato");
  });

  it("si empatan en todo, lo dice", () => {
    setup({ mission: { ...initialState.mission, id: "m1", status: "done", cards: [a, { ...a, id: "b" }, c] } });
    expect(screen.getByRole("status", { name: "Veredicto" })).toHaveTextContent("Empate");
  });

  it("deja cambiar de rival", () => {
    setup();
    fireEvent.change(screen.getByLabelText("Cambiar rival"), { target: { value: "c" } });
    expect(readState().duel).toEqual({ a: "a", b: "c" });
    expect(screen.getByRole("heading", { name: "Tercero" })).toBeInTheDocument();
  });

  it("Cerrar regresa a las cartas", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(readState().duel).toBeNull();
  });

  it("si una de las cartas ya no existe, cierra el duelo en vez de romperse", () => {
    setup({ duel: { a: "a", b: "zz" } });
    expect(screen.getByText(/Ese duelo ya no está disponible/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(readState().duel).toBeNull();
  });

  it("al abrir el duelo lee la ficha completa de las dos cartas y compara con lo leído", async () => {
    const readA = { ...a, listing: { ...a.listing, m2: 90 } };
    const getCardDetail = vi.fn((_m: string, id: string) => Promise.resolve(id === "a" ? readA : b));
    renderWithStore(<Duelo client={{ getCardDetail }} />, {
      step: "cartas",
      anchors: anchorsDemo,
      duel: { a: "a", b: "b" },
      mission: { ...initialState.mission, id: "m1", status: "done", cards: [a, b, c] },
    });
    expect(screen.getByText(/Leyendo la ficha completa/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: /^Metros/ })).toHaveTextContent("90"));
    expect(getCardDetail).toHaveBeenCalledTimes(2);
    expect(getCardDetail).toHaveBeenCalledWith("m1", "a");
    expect(getCardDetail).toHaveBeenCalledWith("m1", "b");
    expect(screen.queryByText(/Leyendo la ficha completa/)).not.toBeInTheDocument();
  });

  it("si la lectura falla, el duelo sigue con lo que ya traían las cartas", async () => {
    const getCardDetail = vi.fn().mockRejectedValue(new Error("x"));
    renderWithStore(<Duelo client={{ getCardDetail }} />, {
      step: "cartas",
      anchors: anchorsDemo,
      duel: { a: "a", b: "b" },
      mission: { ...initialState.mission, id: "m1", status: "done", cards: [a, b, c] },
    });
    await waitFor(() => expect(screen.queryByText(/Leyendo la ficha completa/)).not.toBeInTheDocument());
    expect(score()).toBe("4.5 – 2.5");
  });
});
