import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Anchor } from "@leaseme/shared";
import type { MapViewProps } from "../components/MapView";
import { fakeClient, readState, renderWithStore, zonesBoth } from "../test/harness";
import { Lugares } from "./Lugares";

vi.mock("../components/MapView", () => ({
  MapView: (props: MapViewProps) => (
    <div data-testid="map" data-pins={JSON.stringify(props.pins)} data-show-blue={String(props.showBlue)} data-focus={JSON.stringify(props.focus ?? null)}>
      <button onClick={() => props.onMapClick?.({ lat: 19.4, lng: -99.16 })}>clic en mapa</button>
    </div>
  ),
}));

const work: Anchor = { id: "a1", label: "Trabajo", kind: "work", lat: 19.43, lng: -99.2, arriveAt: "09:00", mode: "car" };
const friend: Anchor = { id: "a2", label: "Casa de Dani", kind: "other", lat: 19.36, lng: -99.16, arriveAt: "08:30", mode: "transit" };

/** Deja pasar la espera de 400 ms y resuelve las promesas pendientes. */
const settle = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(400);
  });
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("Lugares", () => {
  it("el trayecto máximo llega hasta 2 horas", () => {
    renderWithStore(<Lugares client={fakeClient()} />);
    const max = screen.getByRole("slider", { name: /aguanto/i });
    expect(max.getAttribute("max")).toBe("120");
  });

  it("sin anclas no deja continuar ni pide zonas", async () => {
    const client = fakeClient();
    renderWithStore(<Lugares client={client} />);
    await settle();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
    expect(client.getZones).not.toHaveBeenCalled();
  });

  it("un clic en el mapa abre el formulario y al guardar el ancla aparece en la lista y como pin", async () => {
    renderWithStore(<Lugares client={fakeClient()} />);
    fireEvent.click(screen.getByText("clic en mapa"));
    fireEvent.change(screen.getByLabelText("Nombre del lugar"), { target: { value: "Oficina" } });
    fireEvent.change(screen.getByLabelText("Hora de llegada"), { target: { value: "08:15" } });
    fireEvent.change(screen.getByLabelText("Medio"), { target: { value: "transit" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await settle();

    expect(screen.getByRole("listitem")).toHaveTextContent("Oficina");
    expect(screen.getByRole("listitem")).toHaveTextContent("08:15");
    const [anchor] = readState().anchors;
    expect(anchor).toMatchObject({ label: "Oficina", arriveAt: "08:15", mode: "transit", lat: 19.4, lng: -99.16 });
    const pins = JSON.parse(screen.getByTestId("map").dataset.pins!);
    expect(pins).toEqual([expect.objectContaining({ label: "Oficina", kind: "anchor", lat: 19.4, lng: -99.16 })]);
  });

  it("numera las anclas a1, a2 sin repetir aunque se quite una", async () => {
    renderWithStore(<Lugares client={fakeClient()} />, { anchors: [{ ...work, id: "a2" }] });
    fireEvent.click(screen.getByText("clic en mapa"));
    fireEvent.change(screen.getByLabelText("Nombre del lugar"), { target: { value: "Gimnasio" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    fireEvent.click(screen.getByText("clic en mapa"));
    fireEvent.change(screen.getByLabelText("Nombre del lugar"), { target: { value: "Escuela" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await settle();
    expect(readState().anchors.map((a) => a.id)).toEqual(["a2", "a1", "a3"]);
  });

  it("se puede agregar un lugar sin hacer clic en el mapa, con coordenadas editables", async () => {
    renderWithStore(<Lugares client={fakeClient()} />);
    fireEvent.click(screen.getByRole("button", { name: "Agregar lugar" }));
    fireEvent.change(screen.getByLabelText("Nombre del lugar"), { target: { value: "Oficina" } });
    fireEvent.change(screen.getByLabelText("Latitud"), { target: { value: "19.41" } });
    fireEvent.change(screen.getByLabelText("Longitud"), { target: { value: "-99.17" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await settle();
    expect(readState().anchors[0]).toMatchObject({ label: "Oficina", lat: 19.41, lng: -99.17 });
  });

  it("el lugar en borrador se ve en el mapa antes de guardarlo", () => {
    renderWithStore(<Lugares client={fakeClient()} />);
    fireEvent.click(screen.getByText("clic en mapa"));
    const pins = JSON.parse(screen.getByTestId("map").dataset.pins!);
    expect(pins).toEqual([expect.objectContaining({ lat: 19.4, lng: -99.16, active: true })]);
  });

  it("no guarda un ancla sin nombre", () => {
    renderWithStore(<Lugares client={fakeClient()} />);
    fireEvent.click(screen.getByText("clic en mapa"));
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
  });

  it("pide las zonas con las anclas y los minutos, y las guarda", async () => {
    const client = fakeClient();
    renderWithStore(<Lugares client={client} />, { anchors: [work] });
    await settle();
    expect(client.getZones).toHaveBeenCalledTimes(1);
    expect(client.getZones).toHaveBeenCalledWith([work], 30, 45);
    expect(readState().zones).toEqual(zonesBoth);
    expect(screen.getByRole("button", { name: "Continuar" })).toBeEnabled();
  });

  it("varios cambios seguidos de minutos piden las zonas una sola vez más", async () => {
    const client = fakeClient();
    renderWithStore(<Lugares client={client} />, { anchors: [work] });
    await settle();
    fireEvent.change(screen.getByLabelText("Trayecto ideal"), { target: { value: "20" } });
    fireEvent.change(screen.getByLabelText("Trayecto ideal"), { target: { value: "25" } });
    fireEvent.change(screen.getByLabelText("Aguanto hasta"), { target: { value: "50" } });
    await settle();
    expect(client.getZones).toHaveBeenCalledTimes(2);
    expect(client.getZones).toHaveBeenLastCalledWith([work], 25, 50);
  });

  it("quitar un ancla vuelve a pedir las zonas", async () => {
    const client = fakeClient();
    renderWithStore(<Lugares client={client} />, { anchors: [work, friend] });
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Quitar Casa de Dani" }));
    await settle();
    expect(client.getZones).toHaveBeenLastCalledWith([work], 30, 45);
  });

  it("si no hay zona dorada pero sí azul, lo avisa y deja continuar", async () => {
    const client = fakeClient({ getZones: vi.fn().mockResolvedValue({ ...zonesBoth, gold: null }) });
    renderWithStore(<Lugares client={client} />, { anchors: [work, friend] });
    await settle();
    expect(screen.getByText(/Tus lugares quedan lejos entre sí/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeEnabled();
  });

  it("si no hay ninguna zona, pide subir el máximo o quitar un lugar y no deja continuar", async () => {
    const client = fakeClient({
      getZones: vi.fn().mockResolvedValue({ gold: null, blue: null, approximateAnchorIds: [] }),
    });
    renderWithStore(<Lugares client={client} />, { anchors: [work, friend] });
    await settle();
    expect(screen.getByText(/Sube el máximo o quita un lugar/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
  });

  it("marca como aproximado el ancla cuya zona es un círculo", async () => {
    const client = fakeClient({
      getZones: vi.fn().mockResolvedValue({ ...zonesBoth, approximateAnchorIds: ["a2"] }),
    });
    renderWithStore(<Lugares client={client} />, { anchors: [work, friend] });
    await settle();
    const items = screen.getAllByRole("listitem");
    expect(items[0]).not.toHaveTextContent("aproximado");
    expect(items[1]).toHaveTextContent("aproximado");
  });

  it("el interruptor de zona azul la oculta en el mapa", async () => {
    renderWithStore(<Lugares client={fakeClient()} />, { anchors: [work] });
    await settle();
    expect(screen.getByTestId("map").dataset.showBlue).toBe("true");
    fireEvent.click(screen.getByLabelText("Mostrar zona azul"));
    expect(screen.getByTestId("map").dataset.showBlue).toBe("false");
  });

  it("si las zonas fallan, avisa, conserva las anclas y deja reintentar", async () => {
    const getZones = vi.fn().mockRejectedValueOnce(new Error("La API respondió 500")).mockResolvedValue(zonesBoth);
    renderWithStore(<Lugares client={fakeClient({ getZones })} />, { anchors: [work] });
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos calcular tus zonas");
    expect(readState().anchors).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await settle();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeEnabled();
  });

  it("una respuesta vieja no pisa a la más nueva", async () => {
    let resolveFirst!: (z: typeof zonesBoth) => void;
    const getZones = vi
      .fn()
      .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
      .mockResolvedValue({ ...zonesBoth, approximateAnchorIds: ["nuevo"] });
    renderWithStore(<Lugares client={fakeClient({ getZones })} />, { anchors: [work] });
    await settle();
    fireEvent.change(screen.getByLabelText("Aguanto hasta"), { target: { value: "55" } });
    await settle();
    await act(async () => resolveFirst(zonesBoth));
    expect(readState().zones?.approximateAnchorIds).toEqual(["nuevo"]);
  });

  it("Continuar lleva a la Ficha", async () => {
    renderWithStore(<Lugares client={fakeClient()} />, { anchors: [work] });
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByTestId("step")).toHaveTextContent("ficha");
  });

  describe("buscar un lugar por nombre", () => {
    const torre = { name: "Torre Reforma", address: "Paseo de la Reforma 483, CDMX", lat: 19.4235, lng: -99.1756 };

    it("escribir el nombre muestra opciones y elegir una pone el ancla ahí, con su nombre", async () => {
      const search = vi.fn(async () => [torre]);
      renderWithStore(<Lugares client={fakeClient()} placeSearch={search} />);
      fireEvent.change(screen.getByLabelText("Buscar lugar"), { target: { value: "torre ref" } });
      await settle();
      expect(search).toHaveBeenCalledWith("torre ref");
      fireEvent.click(screen.getByRole("option", { name: /Torre Reforma/ }));

      expect(screen.getByLabelText("Nombre del lugar")).toHaveValue("Torre Reforma");
      const focus = JSON.parse(screen.getByTestId("map").dataset.focus!);
      expect(focus).toMatchObject({ lat: 19.4235, lng: -99.1756 });
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await settle();
      expect(readState().anchors[0]).toMatchObject({ label: "Torre Reforma", lat: 19.4235, lng: -99.1756 });
    });

    it("no busca con cada tecla: espera a que dejes de escribir", async () => {
      const search = vi.fn(async () => [torre]);
      renderWithStore(<Lugares client={fakeClient()} placeSearch={search} />);
      const box = screen.getByLabelText("Buscar lugar");
      fireEvent.change(box, { target: { value: "tor" } });
      fireEvent.change(box, { target: { value: "torr" } });
      fireEvent.change(box, { target: { value: "torre" } });
      await settle();
      expect(search).toHaveBeenCalledTimes(1);
      expect(search).toHaveBeenCalledWith("torre");
    });

    it("si la búsqueda falla lo dice y deja usar el mapa", async () => {
      const search = vi.fn(async () => { throw new Error("No se pudo buscar el lugar"); });
      renderWithStore(<Lugares client={fakeClient()} placeSearch={search} />);
      fireEvent.change(screen.getByLabelText("Buscar lugar"), { target: { value: "torre" } });
      await settle();
      expect(screen.getByText(/No se pudo buscar el lugar/)).toBeInTheDocument();
    });

    it("sin búsqueda configurada no muestra la caja", () => {
      renderWithStore(<Lugares client={fakeClient()} />);
      expect(screen.queryByLabelText("Buscar lugar")).not.toBeInTheDocument();
    });
  });
});
