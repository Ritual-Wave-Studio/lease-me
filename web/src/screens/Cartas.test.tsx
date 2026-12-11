import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Card } from "@leaseme/shared";
import type { MapViewProps } from "../components/MapView";
import { initialState } from "../state/store";
import { anchorsDemo, card, listing } from "../test/cards";
import { fakeClient, readState, renderWithStore } from "../test/harness";
import { Cartas } from "./Cartas";

vi.mock("../components/MapView", () => ({
  MapView: (props: MapViewProps) => (
    <div data-testid="map" data-pins={JSON.stringify(props.pins)} data-rings={JSON.stringify(props.rings ?? null)}>
      <button onClick={() => props.onPinClick?.("b1")}>pin b1</button>
    </div>
  ),
}));

const g1 = card({ id: "g1", match: 71, listing: listing({ id: "lg1", title: "Dorada 71" }) });
const g2 = card({
  id: "g2",
  match: 90,
  listing: listing({ id: "lg2", title: "Dorada 90" }),
  pois: [
    { category: "park", name: "Parque Hundido", lat: 19.37, lng: -99.18, walkMin: 6 },
    { category: "food", name: "Café", lat: 19.38, lng: -99.17, walkMin: 3 },
  ],
});
const b1 = card({ id: "b1", zone: "blue", match: 64, listing: listing({ id: "lb1", title: "Azul 64" }) });
const b2 = card({ id: "b2", zone: "blue", match: 46, listing: listing({ id: "lb2", title: "Azul 46" }) });

const withCards = (cards: Card[], over = {}) => ({
  step: "cartas" as const,
  anchors: anchorsDemo,
  mission: { ...initialState.mission, id: "m1", status: "done" as const, cards },
  ...over,
});
const pins = () => JSON.parse(screen.getByTestId("map").dataset.pins!) as { id: string; kind: string; label: string }[];

describe("Cartas", () => {
  it("la mano agrupa por zona, ordena por match y oculta las descartadas", () => {
    renderWithStore(<Cartas />, withCards([b2, g1, b1, g2], { dismissed: ["b2"] }));
    const gold = screen.getByRole("list", { name: "Zona dorada" });
    const blue = screen.getByRole("list", { name: "Zona azul" });
    expect(within(gold).getAllByRole("button").map((b) => b.textContent)).toEqual([
      expect.stringContaining("Dorada 90"),
      expect.stringContaining("Dorada 71"),
    ]);
    expect(within(blue).getAllByRole("button")).toHaveLength(1);
    expect(blue).toHaveTextContent("Azul 64");
  });

  it("se puede elegir ver todas, solo doradas o solo azules, con cuántas hay de cada una", () => {
    renderWithStore(<Cartas />, withCards([g1, g2, b1]));
    const filter = screen.getByRole("group", { name: /zona/i });
    expect(within(filter).getByRole("button", { name: /todas.*3/i })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(filter).getByRole("button", { name: /azul.*1/i }));
    expect(screen.queryByText("Dorada 90")).toBeNull();
    expect(screen.getAllByText("Azul 64").length).toBeGreaterThan(0);
    fireEvent.click(within(filter).getByRole("button", { name: /dorada.*2/i }));
    expect(screen.queryByText("Azul 64")).toBeNull();
    expect(screen.getAllByText("Dorada 90").length).toBeGreaterThan(0);
  });

  it("si no salió ninguna azul, lo explica y lleva a subir el trayecto máximo", () => {
    renderWithStore(<Cartas />, withCards([g1, g2]));
    fireEvent.click(screen.getByRole("button", { name: /azul.*0/i }));
    expect(screen.getByText(/ninguna carta quedó en tu zona azul/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /subir el trayecto máximo/i }));
    expect(readState().step).toBe("lugares");
  });

  it("abre con la carta dorada de mayor match", () => {
    renderWithStore(<Cartas />, withCards([b1, g1, g2]));
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Dorada 90");
  });

  it("sin doradas abre con la azul de mayor match", () => {
    renderWithStore(<Cartas />, withCards([b2, b1]));
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Azul 64");
  });

  it("elegir en la mano o en el mapa cambia la carta", () => {
    renderWithStore(<Cartas />, withCards([g1, g2, b1]));
    fireEvent.click(screen.getByRole("button", { name: /Dorada 71/ }));
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Dorada 71");
    fireEvent.click(screen.getByText("pin b1"));
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Azul 64");
  });

  it("Me gusta guarda la carta y habilita el expediente", () => {
    renderWithStore(<Cartas />, withCards([g1, g2]));
    expect(screen.getByRole("button", { name: /Ir al expediente/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Me gusta" }));
    expect(readState().liked).toEqual(["g2"]);
    expect(screen.getByRole("button", { name: "Me gusta" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /Ir al expediente/ }));
    expect(screen.getByTestId("step")).toHaveTextContent("expediente");
  });

  it("Descartar la quita de la mano y pasa a la siguiente", () => {
    renderWithStore(<Cartas />, withCards([g1, g2]));
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(readState().dismissed).toEqual(["g2"]);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Dorada 71");
  });

  it("descartarlas todas deja un aviso en vez de una carta", () => {
    renderWithStore(<Cartas />, withCards([g1], { dismissed: ["g1"] }));
    expect(screen.getByText(/Descartaste todas las cartas/)).toBeInTheDocument();
  });

  it("Duelo pide rival y abre el duelo", () => {
    renderWithStore(<Cartas />, withCards([g1, g2, b1]));
    fireEvent.click(screen.getByRole("button", { name: "Duelo" }));
    fireEvent.change(screen.getByLabelText("Contra cuál"), { target: { value: "b1" } });
    expect(readState().duel).toEqual({ a: "g2", b: "b1" });
  });

  it("con una sola carta no hay con quién hacer duelo", () => {
    renderWithStore(<Cartas />, withCards([g1]));
    expect(screen.getByRole("button", { name: "Duelo" })).toBeDisabled();
  });

  it("mapa en Barrio a pie: anillos de 5 y 10 min y lugares filtrables por categoría", () => {
    renderWithStore(<Cartas />, withCards([g2, b1]));
    expect(JSON.parse(screen.getByTestId("map").dataset.rings!)).toEqual({ lat: 19.38, lng: -99.17, minutes: [5, 10] });
    expect(pins().filter((p) => p.kind === "poi").map((p) => p.label)).toEqual(["Parque Hundido", "Café"]);
    for (const name of ["Compras", "Centros comerciales", "Transporte", "Parques", "Farmacias", "Hospitales", "Escuelas", "Gimnasios", "Mascotas", "Comida"])
      expect(screen.getByRole("checkbox", { name })).toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "Parques" }));
    expect(pins().filter((p) => p.kind === "poi").map((p) => p.label)).toEqual(["Café"]);
  });

  it("mapa en Trayectos: todas las cartas numeradas y las anclas, sin anillos", () => {
    renderWithStore(<Cartas />, withCards([g1, g2, b1]));
    fireEvent.click(screen.getByRole("radio", { name: "Trayectos" }));
    expect(screen.getByTestId("map").dataset.rings).toBe("null");
    expect(pins().filter((p) => p.kind === "card").map((p) => p.label)).toEqual(["1", "2", "3"]);
    expect(pins().filter((p) => p.kind === "anchor")).toHaveLength(2);
    expect(pins().filter((p) => p.kind === "poi")).toHaveLength(0);
  });

  it("sin cartas: lo dice, enseña los descartados y manda a la Ficha", () => {
    renderWithStore(
      <Cartas />,
      withCards([], {
        mission: {
          ...initialState.mission,
          id: "m1",
          status: "done" as const,
          discarded: [{ listingId: "x", title: "Depa caro", status: "must_not_met", reason: "No acepta mascotas" }],
        },
      }),
    );
    expect(screen.getByText(/No encontramos rentas que cumplan/)).toBeInTheDocument();
    expect(screen.getByText("Depa caro")).toBeInTheDocument();
    expect(screen.getByText("No acepta mascotas")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ajustar la ficha" }));
    expect(screen.getByTestId("step")).toHaveTextContent("ficha");
  });

  it("hojear cartas no lee anuncios; el botón Ver anuncio completo sí, una sola vez", async () => {
    const detailed = { ...g2, listing: { ...g2.listing, deposit: 777 } };
    const getCardDetail = vi.fn().mockResolvedValue(detailed);
    renderWithStore(<Cartas client={fakeClient({ getCardDetail })} />, withCards([g1, g2]));
    fireEvent.click(screen.getByText("Dorada 71"));
    fireEvent.click(screen.getByText("Dorada 90"));
    expect(getCardDetail).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Ver anuncio completo" }));
    await waitFor(() => expect(readState().mission.cards.find((c) => c.id === "g2")?.listing.deposit).toBe(777));
    expect(getCardDetail).toHaveBeenCalledWith("m1", "g2");
    expect(screen.getByRole("button", { name: "Anuncio completo leído" })).toBeDisabled();
  });

  it("Me gusta también lee el anuncio completo", async () => {
    const getCardDetail = vi.fn().mockResolvedValue(g2);
    renderWithStore(<Cartas client={fakeClient({ getCardDetail })} />, withCards([g2]));
    fireEvent.click(screen.getByRole("button", { name: "Me gusta" }));
    await waitFor(() => expect(getCardDetail).toHaveBeenCalledWith("m1", "g2"));
  });

  it("si el detalle falla, la carta se queda como estaba y se puede reintentar", async () => {
    const getCardDetail = vi.fn().mockRejectedValue(new Error("x"));
    renderWithStore(<Cartas client={fakeClient({ getCardDetail })} />, withCards([g2]));
    fireEvent.click(screen.getByRole("button", { name: "Ver anuncio completo" }));
    await waitFor(() => expect(getCardDetail).toHaveBeenCalled());
    expect(readState().mission.cards[0]).toEqual(g2);
    await waitFor(() => expect(screen.getByRole("button", { name: "Ver anuncio completo" })).toBeEnabled());
  });

  it("Ya se rentó avisa a la API y quita la carta de la mano", async () => {
    const markRented = vi.fn().mockResolvedValue(undefined);
    renderWithStore(<Cartas client={fakeClient({ markRented })} />, withCards([g1, g2]));
    fireEvent.click(screen.getByRole("button", { name: "Ya se rentó" }));
    expect(markRented).toHaveBeenCalledWith("lg2");
    expect(readState().dismissed).toContain("g2");
  });

  it("Buscar otras lanza otra misión sin repetir lo ya visto y pasa a Misión", async () => {
    const startMission = vi.fn().mockResolvedValue({ missionId: "m2" });
    renderWithStore(<Cartas client={fakeClient({ startMission })} />, withCards([g1, g2]));
    fireEvent.click(screen.getByRole("button", { name: "Buscar otras" }));
    await waitFor(() => expect(readState().step).toBe("mision"));
    const [, sent] = startMission.mock.calls[0];
    expect(sent.more).toBe(true);
    expect(sent.excludeListingIds.sort()).toEqual(["lg1", "lg2"]);
    expect(readState().mission.id).toBe("m2");
  });

  it("la liga al anuncio original está a la vista, con el nombre del portal", () => {
    const fromPortal = { ...g2, listing: { ...g2.listing, source: "inmuebles24", url: "https://www.inmuebles24.com/x" } };
    renderWithStore(<Cartas />, withCards([fromPortal]));
    const link = screen.getByRole("link", { name: "Ver en Inmuebles24" });
    expect(link).toHaveAttribute("href", "https://www.inmuebles24.com/x");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("marca con Nuevo las cartas que salieron al volver a buscar", () => {
    renderWithStore(<Cartas />, withCards([{ ...g1, isNew: true }, g2]));
    const gold = screen.getByRole("list", { name: "Zona dorada" });
    const [first, second] = within(gold).getAllByRole("button");
    expect([first, second].filter((b) => /Nuevo/.test(b.textContent ?? ""))).toHaveLength(1);
  });

  it("dice cuántas colonias de la zona exploró la misión", () => {
    const events = [
      { missionId: "m1", seq: 1, at: 0, agent: "orchestrator", type: "mission_started", payload: { colonias: ["A"], zoneColonias: 80 } },
      { missionId: "m1", seq: 2, at: 1, agent: "curator", type: "mission_done", payload: { cards: 2, discarded: 0, colonias: 32 } },
    ];
    renderWithStore(<Cartas />, withCards([g1, g2], { mission: { ...initialState.mission, id: "m1", status: "done", cards: [g1, g2], events } }));
    expect(screen.getByText(/32 de 80 colonias de tu zona exploradas/)).toBeInTheDocument();
  });
  it("dentro de Deska muestra el pedido para pasar las cartas a Mis depas", () => {
    renderWithStore(<Cartas deska={{ apiUrl: "https://api.example.com" }} />, withCards([g1, g2]));
    const box = screen.getByRole("textbox", { name: "Pásalas a Mis depas" });
    expect((box as HTMLTextAreaElement).value).toContain("--api https://api.example.com --mission m1 --top 5");
  });

  it("fuera de Deska no muestra el pedido", () => {
    renderWithStore(<Cartas />, withCards([g1, g2]));
    expect(screen.queryByRole("textbox", { name: "Pásalas a Mis depas" })).toBeNull();
  });
});
