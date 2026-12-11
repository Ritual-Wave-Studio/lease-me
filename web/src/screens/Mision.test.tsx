import { act, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AgentId, Card, MissionEvent } from "@leaseme/shared";
import demo from "@leaseme/fixtures";
import type { MissionClient, MissionStream } from "../data/missionClient";
import { initialState } from "../state/store";
import { fakeClient, readState, renderWithStore } from "../test/harness";
import { Mision } from "./Mision";

vi.mock("../components/MapView", () => ({
  MapView: (props: { pins: unknown[] }) => <div data-testid="map" data-pins={JSON.stringify(props.pins)} />,
}));

const cards = demo.result.cards as Card[];
let seq = 0;
const ev = (agent: AgentId, type: MissionEvent["type"], payload: unknown): MissionEvent =>
  ({ missionId: "m1", seq: ++seq, at: seq * 100, agent, type, payload }) as MissionEvent;
const status = (agent: AgentId, s: "working" | "done", count: number, note?: string) =>
  ev(agent, "agent_status", { status: s, count, note });
const cardReady = (card: Card) => ev("curator", "card_ready", { card });
const done = () => ev("orchestrator", "mission_done", { cards: 1, discarded: 0 });

/** Cliente falso: guarda cada stream abierto para entregarle eventos a mano. */
function manualClient() {
  const opened: {
    onEvent: (e: MissionEvent) => void;
    onError: (reason: string) => void;
    opts?: { replay?: boolean };
    stream: MissionStream;
  }[] = [];
  const client: MissionClient = fakeClient({
    streamEvents: vi.fn((_id, onEvent, onError, opts) => {
      const stream = { pause: vi.fn(), resume: vi.fn(), close: vi.fn() };
      opened.push({ onEvent, onError, opts, stream });
      return stream;
    }),
  });
  const emit = (...events: MissionEvent[]) => act(() => events.forEach((e) => opened.at(-1)!.onEvent(e)));
  const fail = (reason = "connection_lost") => act(() => opened.at(-1)!.onError(reason));
  return { client, opened, emit, fail };
}

const running = {
  step: "mision" as const,
  mission: { ...initialState.mission, id: "m1", status: "running" as const },
};

const setup = () => {
  const m = manualClient();
  const view = renderWithStore(<Mision client={m.client} />, running);
  return { ...m, ...view };
};

describe("Misión", () => {
  it("abre el stream de la misión al entrar", () => {
    const { client, opened } = setup();
    expect(client.streamEvents).toHaveBeenCalledTimes(1);
    expect(vi.mocked(client.streamEvents).mock.calls[0][0]).toBe("m1");
    expect(opened[0].opts?.replay).toBeFalsy();
  });

  it("muestra los seis agentes con su estado y contador más reciente", () => {
    const { emit } = setup();
    const names = ["Explorador", "Lector", "Verificador", "Trayectos", "Vecindario", "Curador"];
    for (const name of names) expect(screen.getByRole("button", { name: new RegExp(`^${name}`) })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Explorador/ })).toHaveTextContent("en espera");

    emit(status("explorer", "working", 12), status("explorer", "working", 48), status("reader", "done", 7));
    expect(screen.getByRole("button", { name: /^Explorador/ })).toHaveTextContent("trabajando");
    expect(screen.getByRole("button", { name: /^Explorador/ })).toHaveTextContent("48");
    expect(screen.getByRole("button", { name: /^Lector/ })).toHaveTextContent("listo");
    expect(screen.getByRole("button", { name: /^Lector/ })).toHaveTextContent("7");
  });

  it("tocar un agente muestra sus notas en orden", () => {
    const { emit } = setup();
    emit(
      status("verifier", "working", 1, "Dos anuncios comparten fotos"),
      status("explorer", "working", 3, "Busco en Narvarte"),
      status("verifier", "done", 2, "Marqué un precio sospechoso"),
    );
    fireEvent.click(screen.getByRole("button", { name: /^Verificador/ }));
    const notes = within(screen.getByRole("list", { name: "Notas de Verificador" })).getAllByRole("listitem");
    expect(notes.map((n) => n.textContent)).toEqual(["Dos anuncios comparten fotos", "Marqué un precio sospechoso"]);
  });

  it("cada carta lista aparece como carta mini y como pin en el mapa", () => {
    const { emit } = setup();
    emit(cardReady(cards[0]), cardReady(cards[1]));
    const list = screen.getByRole("list", { name: "Cartas listas" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(list).toHaveTextContent(cards[0].listing.title);
    const pins = JSON.parse(screen.getByTestId("map").dataset.pins!) as { id: string; kind: string }[];
    expect(pins.filter((p) => p.kind === "card").map((p) => p.id)).toEqual([cards[0].id, cards[1].id]);
  });

  it("cuenta los descartados y al abrirlos enseña título y razón", () => {
    const { emit } = setup();
    emit(
      ev("verifier", "listing_discarded", {
        listingId: "x1",
        title: "Depa con precio raro",
        status: "suspicious",
        reason: "Precio 45% bajo la mediana",
      }),
    );
    const toggle = screen.getByRole("button", { name: "Descartados: 1" });
    expect(screen.queryByText("Precio 45% bajo la mediana")).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.getByText("Depa con precio raro")).toBeInTheDocument();
    expect(screen.getByText("Precio 45% bajo la mediana")).toBeInTheDocument();
  });

  it("Pausar detiene el stream y Continuar lo reanuda", () => {
    const { opened } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Pausar" }));
    expect(opened[0].stream.pause).toHaveBeenCalled();
    expect(readState().mission.status).toBe("paused");
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(opened[0].stream.resume).toHaveBeenCalled();
    expect(readState().mission.status).toBe("running");
  });

  it("Ver cartas solo se habilita al terminar y lleva a Cartas", () => {
    const { emit } = setup();
    expect(screen.getByRole("button", { name: "Ver cartas" })).toBeDisabled();
    emit(cardReady(cards[0]), done());
    fireEvent.click(screen.getByRole("button", { name: "Ver cartas" }));
    expect(screen.getByTestId("step")).toHaveTextContent("cartas");
  });

  it("si la misión termina sin cartas, lo dice y propone volver a la Ficha", () => {
    const { emit } = setup();
    emit(done());
    expect(screen.getByText(/Ningún anuncio pasó/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver cartas" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Ajustar la ficha" }));
    expect(screen.getByTestId("step")).toHaveTextContent("ficha");
  });

  it("si se corta la conexión avisa, conserva las cartas y Reintentar repite sin duplicarlas", () => {
    const { emit, fail, opened } = setup();
    const first = cardReady(cards[0]);
    emit(first);
    fail();
    expect(screen.getByRole("alert")).toHaveTextContent("Se cortó la conexión");
    expect(within(screen.getByRole("list", { name: "Cartas listas" })).getAllByRole("listitem")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(opened).toHaveLength(2);
    expect(opened[1].opts).toEqual({ replay: true });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    emit(first, cardReady(cards[1]));
    expect(within(screen.getByRole("list", { name: "Cartas listas" })).getAllByRole("listitem")).toHaveLength(2);
  });

  it("si la misión falla con cartas ya recibidas, deja verlas", () => {
    const { emit, fail } = setup();
    emit(cardReady(cards[0]));
    fail();
    fireEvent.click(screen.getByRole("button", { name: "Ver cartas" }));
    expect(screen.getByTestId("step")).toHaveTextContent("cartas");
  });

  it("si la misión falla sin cartas, Ver cartas sigue deshabilitado", () => {
    const { fail } = setup();
    fail();
    expect(screen.getByRole("button", { name: "Ver cartas" })).toBeDisabled();
  });

  it("un mission_error muestra su mensaje y deja reintentar", () => {
    const { emit } = setup();
    emit(ev("orchestrator", "mission_error", { message: "Se agotó la cuota de lectura" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Se agotó la cuota de lectura");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("Repetir limpia la misión, conserva el id y vuelve a abrir el stream en modo repetición", () => {
    const { emit, opened } = setup();
    emit(cardReady(cards[0]), done());
    fireEvent.click(screen.getByRole("button", { name: "Repetir" }));
    expect(readState().mission).toMatchObject({ id: "m1", status: "running", cards: [], events: [] });
    expect(opened).toHaveLength(2);
    expect(opened[1].opts).toEqual({ replay: true });
    expect(opened[0].stream.close).toHaveBeenCalled();
  });

  it("al volver a una misión terminada no abre otro stream", () => {
    const m = manualClient();
    renderWithStore(<Mision client={m.client} />, {
      step: "mision",
      mission: { ...initialState.mission, id: "m1", status: "done", cards: [cards[0]] },
    });
    expect(m.client.streamEvents).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Ver cartas" })).toBeEnabled();
  });

  it("al salir de la pantalla cierra el stream", () => {
    const { opened, unmount } = setup();
    unmount();
    expect(opened[0].stream.close).toHaveBeenCalled();
  });
});
