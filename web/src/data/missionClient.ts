import type { Anchor, Criteria, MissionEvent, MissionResult, Zones } from "@leaseme/shared";
import { createApiClient } from "./apiClient";
import { createFixtureClient } from "./fixtureClient";

export interface MissionStream {
  pause(): void;
  resume(): void;
  close(): void;
}

/** Única puerta del front hacia los datos de una misión. */
export interface MissionClient {
  getZones(anchors: Anchor[], idealMin: number, maxMin: number): Promise<Zones>;
  startMission(anchors: Anchor[], criteria: Criteria): Promise<{ missionId: string }>;
  streamEvents(
    missionId: string,
    onEvent: (event: MissionEvent) => void,
    onError: (message: string) => void,
    opts?: { replay?: boolean },
  ): MissionStream;
  getResult(missionId: string): Promise<MissionResult>;
}

/** Con VITE_API_URL usa la API; sin ella, la misión grabada de fixtures/. */
export function createMissionClient(): MissionClient {
  const baseUrl = import.meta.env.VITE_API_URL as string | undefined;
  return baseUrl ? createApiClient(baseUrl) : createFixtureClient();
}
