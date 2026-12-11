import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Anchor } from "@leaseme/shared";
import { initialState } from "../state/store";
import { fakeClient, readState, renderWithStore, zonesBoth } from "../test/harness";
import { Ficha } from "./Ficha";

vi.mock("../components/MapView", () => ({
  MapView: (props: { pins: unknown[] }) => <div data-testid="map" data-pins={JSON.stringify(props.pins)} />,
}));

const work: Anchor = { id: "a1", label: "Trabajo", kind: "work", lat: 19.43, lng: -99.2, arriveAt: "09:00", mode: "car" };
const base = { step: "ficha" as const, anchors: [work], zones: zonesBoth };

describe("Ficha", () => {
  it("presupuesto, recámaras, baños y m² editan los criterios", () => {
    renderWithStore(<Ficha client={fakeClient()} />, base);
    fireEvent.change(screen.getByLabelText("Presupuesto máximo al mes"), { target: { value: "18500" } });
    fireEvent.change(screen.getByLabelText("Recámaras"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Baños"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("m² mínimos"), { target: { value: "55" } });
    expect(readState().criteria).toMatchObject({ maxPrice: 18500, beds: 2, baths: 2, minM2: 55 });
  });

  it.each(["", "0"])("con presupuesto '%s' no deja lanzar la misión", (value) => {
    renderWithStore(<Ficha client={fakeClient()} />, base);
    fireEvent.change(screen.getByLabelText("Presupuesto máximo al mes"), { target: { value } });
    expect(screen.getByRole("button", { name: "Lanzar misión" })).toBeDisabled();
  });

  it("muestra los siete deseos del spec, apagados", () => {
    renderWithStore(<Ficha client={fakeClient()} />, base);
    for (const label of [
      "Mascota chica",
      "Mascota grande",
      "Amueblado",
      "Estacionamiento",
      "Terraza o jardín",
      "Elevador o planta baja",
      "Sin aval",
    ]) {
      expect(screen.getByRole("button", { name: `${label}: apagado` })).toBeInTheDocument();
    }
  });

  it("cada deseo cicla apagado, me gustaría, indispensable y apagado", () => {
    renderWithStore(<Ficha client={fakeClient()} />, base);
    fireEvent.click(screen.getByRole("button", { name: "Terraza o jardín: apagado" }));
    expect(readState().criteria.chips.terrace).toBe("nice");
    fireEvent.click(screen.getByRole("button", { name: "Terraza o jardín: me gustaría" }));
    expect(readState().criteria.chips.terrace).toBe("must");
    fireEvent.click(screen.getByRole("button", { name: "Terraza o jardín: indispensable" }));
    expect(screen.getByRole("button", { name: "Terraza o jardín: apagado" })).toBeInTheDocument();
  });

  it("la casilla de evitar colonias muy violentas empieza apagada y se puede encender", () => {
    renderWithStore(<Ficha client={fakeClient()} />, base);
    const box = screen.getByLabelText("Evitar colonias muy violentas") as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect(readState().criteria.avoidHighCrime).toBe(true);
  });

  it("el mapa conserva las anclas", () => {
    renderWithStore(<Ficha client={fakeClient()} />, base);
    expect(JSON.parse(screen.getByTestId("map").dataset.pins!)).toEqual([
      expect.objectContaining({ id: "a1", kind: "anchor" }),
    ]);
  });

  it("Lanzar misión manda anclas y criterios, guarda el id y pasa a Misión", async () => {
    const client = fakeClient();
    renderWithStore(<Ficha client={client} />, base);
    fireEvent.click(screen.getByRole("button", { name: "Lanzar misión" }));
    await waitFor(() => expect(screen.getByTestId("step")).toHaveTextContent("mision"));
    expect(client.startMission).toHaveBeenCalledWith([work], initialState.criteria);
    expect(readState().mission).toMatchObject({ id: "m1", status: "running" });
  });

  it("si la misión no arranca, muestra el error y se queda en la Ficha", async () => {
    const client = fakeClient({ startMission: vi.fn().mockRejectedValue(new Error("La API respondió 503")) });
    renderWithStore(<Ficha client={client} />, base);
    fireEvent.click(screen.getByRole("button", { name: "Lanzar misión" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos lanzar la misión");
    expect(screen.getByTestId("step")).toHaveTextContent("ficha");
    expect(screen.getByRole("button", { name: "Lanzar misión" })).toBeEnabled();
  });

  it("si ya se acabaron las búsquedas del día, muestra el aviso del servidor", async () => {
    const limit = Object.assign(new Error("Ya usaste tus 5 búsquedas de hoy. Vuelve mañana."), { status: 429 });
    renderWithStore(<Ficha client={fakeClient({ startMission: vi.fn().mockRejectedValue(limit) })} />, base);
    fireEvent.click(screen.getByRole("button", { name: "Lanzar misión" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ya usaste tus 5 búsquedas de hoy");
  });

  it.each([
    ["todavía no hay zonas", null],
    ["ninguna zona llega a todo", { gold: null, blue: null, approximateAnchorIds: [] }],
  ])("si %s no deja lanzar y dice por qué", (_name, zones) => {
    renderWithStore(<Ficha client={fakeClient()} />, { ...base, zones });
    expect(screen.getByRole("button", { name: "Lanzar misión" })).toBeDisabled();
    expect(screen.getByText(/Vuelve a Lugares/)).toBeInTheDocument();
  });

  it("con solo zona azul sí deja lanzar", () => {
    renderWithStore(<Ficha client={fakeClient()} />, { ...base, zones: { ...zonesBoth, gold: null } });
    expect(screen.getByRole("button", { name: "Lanzar misión" })).toBeEnabled();
  });

  it("mientras arranca no se puede lanzar dos veces", async () => {
    const client = fakeClient({ startMission: vi.fn().mockReturnValue(new Promise(() => {})) });
    renderWithStore(<Ficha client={client} />, base);
    fireEvent.click(screen.getByRole("button", { name: "Lanzar misión" }));
    fireEvent.click(screen.getByRole("button", { name: "Lanzar misión" }));
    expect(client.startMission).toHaveBeenCalledTimes(1);
  });
});
