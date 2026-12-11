import demo from "@leaseme/fixtures";
import type { MissionEvent, MissionResult, Zones } from "@leaseme/shared";
import type { MissionClient, MissionStream } from "./missionClient";

const events = demo.events as MissionEvent[];

/** Reproduce la misión grabada con el mismo ritmo que una real. */
export function createFixtureClient(opts: { speed?: number } = {}): MissionClient {
  const speed = opts.speed ?? 1;

  return {
    getZones: async () => demo.zones as Zones,
    startMission: async () => ({ missionId: demo.result.missionId }),
    getResult: async () => demo.result as MissionResult,

    streamEvents(_missionId, onEvent): MissionStream {
      let next = 0;
      let elapsed = 0; // tiempo de misión ya reproducido, en ms
      let resumedAt = Date.now();
      let timer: ReturnType<typeof setTimeout> | null = null;
      let state: "playing" | "paused" | "closed" = "playing";

      const missionTime = () => elapsed + (Date.now() - resumedAt) * speed;

      const tick = () => {
        timer = null;
        if (state !== "playing") return;
        const now = missionTime();
        while (next < events.length && events[next].at <= now) onEvent(events[next++]);
        if (next < events.length) timer = setTimeout(tick, (events[next].at - now) / speed);
      };

      tick();

      return {
        pause() {
          if (state !== "playing") return;
          elapsed = missionTime();
          state = "paused";
          if (timer) clearTimeout(timer);
          timer = null;
        },
        resume() {
          if (state !== "paused") return;
          resumedAt = Date.now();
          state = "playing";
          tick();
        },
        close() {
          state = "closed";
          if (timer) clearTimeout(timer);
          timer = null;
        },
      };
    },
  };
}
