import type { MissionEvent, MissionResult, Zones } from "@leaseme/shared";
import type { MissionClient, MissionStream } from "./missionClient";

const TIMEOUT_MS = 30_000;

async function request<T>(url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new Error(timedOut ? "La API no respondió a tiempo" : "No se pudo conectar con la API");
  }
  if (!res.ok) throw new Error(`La API respondió ${res.status}`);
  return (await res.json()) as T;
}

function parseEvent(data: string): MissionEvent | null {
  try {
    const event = JSON.parse(data) as MissionEvent;
    return typeof event?.seq === "number" && typeof event?.type === "string" ? event : null;
  } catch {
    return null;
  }
}

/** Habla con la API de Lease.me por HTTP y SSE. */
export function createApiClient(baseUrl: string): MissionClient {
  const base = baseUrl.replace(/\/+$/, "");

  return {
    getZones: (anchors, idealMin, maxMin) =>
      request<Zones>(`${base}/zones`, { anchors, idealMin, maxMin }),
    startMission: (anchors, criteria) =>
      request<{ missionId: string }>(`${base}/missions`, { anchors, criteria }),
    getResult: (missionId) => request<MissionResult>(`${base}/missions/${missionId}`),

    streamEvents(missionId, onEvent, onError, opts): MissionStream {
      const source = new EventSource(
        `${base}/missions/${missionId}/${opts?.replay ? "replay" : "events"}`,
      );
      let paused = false;
      let closed = false;
      const queue: MissionEvent[] = [];

      const close = () => {
        closed = true;
        source.close();
      };

      source.onmessage = (message) => {
        const event = parseEvent(message.data as string);
        if (!event || closed) return;
        if (paused) queue.push(event);
        else onEvent(event);
        // Al terminar, el servidor cierra la conexión; se cierra aquí para que no cuente como caída.
        if (event.type === "mission_done" || event.type === "mission_error") close();
      };

      source.onerror = () => {
        if (closed) return;
        close();
        onError("connection_lost");
      };

      return {
        pause() {
          paused = true;
        },
        resume() {
          paused = false;
          while (queue.length > 0) onEvent(queue.shift()!);
        },
        close,
      };
    },
  };
}
