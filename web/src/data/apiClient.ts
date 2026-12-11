import type { Card, MissionEvent, MissionResult, Zones } from "@leaseme/shared";
import type { MissionClient, MissionStream } from "./missionClient";

const TIMEOUT_MS = 30_000;

/** Da el token de la sesión abierta, o nulo si no hay. */
export type TokenSource = () => Promise<string | null>;

async function request<T>(url: string, body?: unknown, token?: TokenSource): Promise<T> {
  let res: Response;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let bearer: string | null = null;
  try {
    bearer = token ? await token() : null;
  } catch {
    throw new Error("No se pudo leer la sesión");
  }
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  try {
    res = await fetch(url, {
      method: body === undefined ? "GET" : "POST",
      headers: Object.keys(headers).length > 0 ? headers : undefined,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new Error(timedOut ? "La API no respondió a tiempo" : "No se pudo conectar con la API");
  }
  if (!res.ok) {
    // Si la API explica por qué rechaza la petición (por ejemplo, el tope del día), el error lleva su mensaje.
    let message = `La API respondió ${res.status}`;
    if (res.status < 500) {
      try {
        const body = (await res.json()) as { error?: unknown };
        if (typeof body?.error === "string" && body.error) message = body.error;
      } catch {
        // Sin cuerpo legible, se queda el mensaje con el código.
      }
    }
    throw Object.assign(new Error(message), { status: res.status });
  }
  if (res.status === 204) return undefined as T;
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
export function createApiClient(baseUrl: string, token?: TokenSource): MissionClient {
  const base = baseUrl.replace(/\/+$/, "");

  return {
    getZones: (anchors, idealMin, maxMin) =>
      request<Zones>(`${base}/zones`, { anchors, idealMin, maxMin }, token),
    startMission: (anchors, criteria) =>
      request<{ missionId: string }>(`${base}/missions`, { anchors, criteria }, token),
    getResult: (missionId) => request<MissionResult>(`${base}/missions/${missionId}`),
    getCardDetail: async (missionId, cardId) =>
      (
        await request<{ card: Card }>(
          `${base}/missions/${encodeURIComponent(missionId)}/cards/${encodeURIComponent(cardId)}/detail`,
          {},
          token,
        )
      ).card,
    markRented: (listingId) => request<void>(`${base}/listings/${encodeURIComponent(listingId)}/rented`, {}, token),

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
