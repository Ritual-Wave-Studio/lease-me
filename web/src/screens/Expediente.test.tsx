import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Card } from "@leaseme/shared";
import { initialState } from "../state/store";
import { anchorsDemo, card, listing } from "../test/cards";
import { renderWithStore } from "../test/harness";
import { Expediente } from "./Expediente";

const withPhone = card({
  id: "p",
  match: 90,
  // Teléfono ficticio, solo para esta prueba.
  listing: listing({ id: "lp", title: "Con teléfono", phone: "55 0000 0000", url: "https://example.com/anuncio/7" }),
  message: "Hola, me interesa el depa.",
  messageEn: "Hello, I am interested in the apartment.",
  questions: ["¿Piden aval o aceptan póliza jurídica?", "¿De cuánto es el depósito?"],
  entryCost: { amount: 36000, estimated: true },
});
const noPhone = card({
  id: "n",
  match: 70,
  listing: listing({ id: "ln", title: "Sin teléfono", url: "https://example.com/anuncio/8" }),
  message: "Hola, vi su anuncio.",
  entryCost: { amount: 30000, estimated: false },
});
const other = card({ id: "o", listing: listing({ id: "lo", title: "No elegida" }) });

const setup = (liked: string[], over = {}) =>
  renderWithStore(<Expediente />, {
    step: "expediente",
    anchors: anchorsDemo,
    liked,
    mission: { ...initialState.mission, id: "m1", status: "done", cards: [withPhone, noPhone, other] as Card[] },
    ...over,
  });
const section = (title: string) => screen.getByRole("region", { name: title });

let writeText: ReturnType<typeof vi.fn>;
let open: ReturnType<typeof vi.fn>;
beforeEach(() => {
  writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  open = vi.fn();
  vi.stubGlobal("open", open);
});
afterEach(() => vi.unstubAllGlobals());

describe("Expediente", () => {
  it("hay una sección por carta que te gustó, con su mensaje editable", () => {
    setup(["p", "n"]);
    expect(screen.getAllByRole("region")).toHaveLength(2);
    expect(screen.queryByText("No elegida")).not.toBeInTheDocument();
    const box = within(section("Con teléfono")).getByRole("textbox", { name: "Mensaje" });
    expect(box).toHaveValue("Hola, me interesa el depa.");
    fireEvent.change(box, { target: { value: "Hola, ¿sigue disponible?" } });
    expect(box).toHaveValue("Hola, ¿sigue disponible?");
  });

  it("con teléfono en el anuncio ofrece WhatsApp con el mensaje editado", () => {
    setup(["p"]);
    fireEvent.change(screen.getByRole("textbox", { name: "Mensaje" }), { target: { value: "Hola" } });
    const link = screen.getByRole("link", { name: "Abrir en WhatsApp" });
    expect(link).toHaveAttribute("href", "https://wa.me/525500000000?text=Hola");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("sin teléfono no hay WhatsApp y sí Copiar y abrir anuncio", async () => {
    setup(["n"]);
    expect(screen.queryByRole("link", { name: "Abrir en WhatsApp" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copiar y abrir anuncio" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("Hola, vi su anuncio."));
    expect(open).toHaveBeenCalledWith("https://example.com/anuncio/8", "_blank", "noopener");
    expect(await screen.findByText("Mensaje copiado")).toBeInTheDocument();
  });

  it("si el portapapeles falla, abre el anuncio y pide copiar a mano", async () => {
    writeText.mockRejectedValue(new Error("denegado"));
    setup(["n"]);
    fireEvent.click(screen.getByRole("button", { name: "Copiar y abrir anuncio" }));
    expect(await screen.findByText(/Copia el mensaje a mano/)).toBeInTheDocument();
    expect(open).toHaveBeenCalled();
  });

  it("en inglés muestra la traducción y avisa que el mensaje se envía en español", () => {
    setup(["p", "n"], { lang: "en" });
    const first = section("Con teléfono");
    expect(within(first).getByRole("textbox", { name: "Message" })).toHaveValue("Hola, me interesa el depa.");
    expect(first).toHaveTextContent("Hello, I am interested in the apartment.");
    expect(first).toHaveTextContent("The message is sent in Spanish");
    expect(section("Sin teléfono")).not.toHaveTextContent("Hello");
  });

  it("en español no muestra la traducción", () => {
    setup(["p"]);
    expect(section("Con teléfono")).not.toHaveTextContent("Hello");
  });

  it("lista qué revisar en la visita y cuánto se necesita para entrar", () => {
    setup(["p", "n"]);
    const first = section("Con teléfono");
    const list = within(first).getByRole("list", { name: "Qué revisar en la visita" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(first).toHaveTextContent("Cuánto necesitas para entrar");
    expect(first).toHaveTextContent("$36,000");
    expect(first).toHaveTextContent("estimado");
    expect(section("Sin teléfono")).toHaveTextContent("$30,000");
    expect(section("Sin teléfono")).not.toHaveTextContent("estimado");
  });

  it("propone el orden de visita y deja descargar la ruta en .ics", () => {
    setup(["n", "p"]);
    const route = screen.getByRole("list", { name: "Ruta de visitas" });
    expect(within(route).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringContaining("Con teléfono"),
      expect.stringContaining("Sin teléfono"),
    ]);
    expect(within(route).getAllByRole("listitem")[0]).toHaveTextContent("10:00");
    expect(within(route).getAllByRole("listitem")[1]).toHaveTextContent("11:00");
    const link = screen.getByRole("link", { name: "Descargar ruta (.ics)" });
    expect(link).toHaveAttribute("download", "visitas-leaseme.ics");
    const ics = decodeURIComponent(link.getAttribute("href")!.replace("data:text/calendar;charset=utf-8,", ""));
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("SUMMARY:Visita: Con teléfono");
  });

  it("sin cartas que te gusten manda de regreso a Cartas", () => {
    setup([]);
    expect(screen.getByText(/Todavía no marcas ninguna carta/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Volver a las cartas" }));
    expect(screen.getByTestId("step")).toHaveTextContent("cartas");
  });
});
