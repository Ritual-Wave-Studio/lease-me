import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { vi } from "vitest";
import type { Zones } from "@leaseme/shared";
import type { MissionClient, MissionStream } from "../data/missionClient";
import { initialState, StoreProvider, useStore, type State } from "../state/store";

/** Deja ver el estado global desde las pruebas. */
function Probe() {
  const { state } = useStore();
  return (
    <>
      <output data-testid="step">{state.step}</output>
      <output data-testid="state">{JSON.stringify(state)}</output>
    </>
  );
}

export function renderWithStore(ui: ReactNode, initial: Partial<State> = {}) {
  return render(
    <StoreProvider initial={{ ...initialState, ...initial }}>
      {ui}
      <Probe />
    </StoreProvider>,
  );
}

export const readState = (): State =>
  JSON.parse(document.querySelector('[data-testid="state"]')!.textContent!) as State;

const square = (lng: number, lat: number, d: number): GeoJSON.MultiPolygon => ({
  type: "MultiPolygon",
  coordinates: [[[[lng - d, lat - d], [lng + d, lat - d], [lng + d, lat + d], [lng - d, lat + d], [lng - d, lat - d]]]],
});

export const zonesBoth: Zones = {
  gold: square(-99.17, 19.39, 0.02),
  blue: square(-99.17, 19.39, 0.05),
  approximateAnchorIds: [],
};

export const stream = (): MissionStream => ({ pause: vi.fn(), resume: vi.fn(), close: vi.fn() });

export function fakeClient(over: Partial<MissionClient> = {}): MissionClient {
  return {
    getZones: vi.fn().mockResolvedValue(zonesBoth),
    startMission: vi.fn().mockResolvedValue({ missionId: "m1" }),
    streamEvents: vi.fn().mockImplementation(() => stream()),
    getResult: vi.fn(),
    ...over,
  };
}
