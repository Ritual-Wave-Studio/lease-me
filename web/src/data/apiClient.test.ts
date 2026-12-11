import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import demo from "@leaseme/fixtures";
import type { Anchor, Criteria, MissionEvent } from "@leaseme/shared";
import { createApiClient } from "./apiClient";

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  url: string;
  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }
  close() {
    this.closed = true;
  }
  emit(data: unknown) {
    this.onmessage?.({ data: typeof data === "string" ? data : JSON.stringify(data) });
  }
}

const anchors = demo.anchors as Anchor[];
const criteria = demo.criteria as Criteria;
const events = demo.events as MissionEvent[];
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("apiClient", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    FakeEventSource.instances = [];
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("EventSource", FakeEventSource);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("pide las zonas con anclas, ideal y máximo", async () => {
    fetchMock.mockResolvedValue(json(demo.zones));
    const zones = await createApiClient("https://api.test").getZones(anchors, 30, 45);
    expect(zones).toEqual(demo.zones);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.test/zones");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({ anchors, idealMin: 30, maxMin: 45 });
  });

  it("inicia la misión con anclas y ficha", async () => {
    fetchMock.mockResolvedValue(json({ missionId: "m1" }));
    const res = await createApiClient("https://api.test/").startMission(anchors, criteria);
    expect(res).toEqual({ missionId: "m1" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.test/missions");
    expect(JSON.parse(init?.body as string)).toEqual({ anchors, criteria });
  });

  it("con sesión manda el token al lanzar la misión", async () => {
    fetchMock.mockResolvedValue(json({ missionId: "m1" }));
    await createApiClient("https://api.test", async () => "tok").startMission(anchors, criteria);
    const [, init] = fetchMock.mock.calls[0];
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer tok");
  });

  it("pide el detalle de una carta con la sesión y devuelve la carta", async () => {
    const card = { id: "c-1" };
    fetchMock.mockResolvedValueOnce(json({ card }));
    const got = await createApiClient("https://api.test/", async () => "tok").getCardDetail!("m 1", "c-1");
    expect(got).toEqual(card);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://api.test/missions/m%201/cards/c-1/detail");
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("si la API dice por qué no, el error lleva su mensaje y el código", async () => {
    fetchMock.mockResolvedValueOnce(json({ error: "Ya usaste tus 5 búsquedas de hoy. Vuelve mañana." }, 429));
    const error = await createApiClient("https://api.test").startMission(anchors, criteria).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("Ya usaste tus 5 búsquedas de hoy. Vuelve mañana.");
    expect((error as { status?: number }).status).toBe(429);
  });

  it("marca un anuncio como rentado con la sesión", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await createApiClient("https://api.test", async () => "tok").markRented!("l 1");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://api.test/listings/l%201/rented");
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("si no se puede leer la sesión da un error claro y no llama a la API", async () => {
    const client = createApiClient("https://api.test", async () => { throw new Error("almacenamiento"); });
    await expect(client.startMission(anchors, criteria)).rejects.toThrow("No se pudo leer la sesión");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sin sesión no manda cabecera de autorización", async () => {
    fetchMock.mockResolvedValue(json({ missionId: "m1" }));
    await createApiClient("https://api.test", async () => null).startMission(anchors, criteria);
    const [, init] = fetchMock.mock.calls[0];
    expect(new Headers(init?.headers).get("authorization")).toBeNull();
  });

  it("lee el resultado de la misión", async () => {
    fetchMock.mockResolvedValue(json(demo.result));
    expect(await createApiClient("https://api.test").getResult("m1")).toEqual(demo.result);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.test/missions/m1");
  });

  it("rechaza con el status cuando la API responde con error", async () => {
    fetchMock.mockResolvedValue(json({ error: "boom" }, 503));
    await expect(createApiClient("https://api.test").getResult("m1")).rejects.toThrow("503");
  });

  it("abre el stream de eventos, o el de repetición", () => {
    const client = createApiClient("https://api.test");
    client.streamEvents("m1", () => {}, () => {});
    client.streamEvents("m1", () => {}, () => {}, { replay: true });
    expect(FakeEventSource.instances.map((s) => s.url)).toEqual([
      "https://api.test/missions/m1/events",
      "https://api.test/missions/m1/replay",
    ]);
  });

  it("entrega cada evento e ignora los mensajes que no son JSON", () => {
    const seen: MissionEvent[] = [];
    createApiClient("https://api.test").streamEvents("m1", (e) => seen.push(e), () => {});
    const source = FakeEventSource.instances[0];
    source.emit(events[0]);
    source.emit("esto no es json");
    source.emit(events[1]);
    expect(seen).toEqual([events[0], events[1]]);
  });

  it("guarda los eventos durante la pausa y los entrega al continuar", () => {
    const seen: MissionEvent[] = [];
    const stream = createApiClient("https://api.test").streamEvents("m1", (e) => seen.push(e), () => {});
    const source = FakeEventSource.instances[0];
    stream.pause();
    source.emit(events[0]);
    source.emit(events[1]);
    expect(seen).toEqual([]);
    stream.resume();
    expect(seen).toEqual([events[0], events[1]]);
  });

  it("avisa una sola vez cuando se cae la conexión y cierra", () => {
    const errors: string[] = [];
    createApiClient("https://api.test").streamEvents("m1", () => {}, (m) => errors.push(m));
    const source = FakeEventSource.instances[0];
    source.onerror?.();
    source.onerror?.();
    expect(errors).toEqual(["connection_lost"]);
    expect(source.closed).toBe(true);
  });

  it("cierra el stream al terminar la misión y no reporta error después", () => {
    const errors: string[] = [];
    createApiClient("https://api.test").streamEvents("m1", () => {}, (m) => errors.push(m));
    const source = FakeEventSource.instances[0];
    source.emit(events[events.length - 1]);
    expect(source.closed).toBe(true);
    source.onerror?.();
    expect(errors).toEqual([]);
  });
});

describe("apiClient: plazos", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("cada petición lleva un plazo para no esperar para siempre", async () => {
    fetchMock.mockResolvedValue(json({ missionId: "m1" }));
    await createApiClient("https://api.test").startMission(anchors, criteria);
    expect(fetchMock.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("si la API no contesta a tiempo, falla con un mensaje claro", async () => {
    fetchMock.mockRejectedValue(new DOMException("The operation timed out.", "TimeoutError"));
    await expect(createApiClient("https://api.test").getZones(anchors, 30, 45)).rejects.toThrow(
      "La API no respondió a tiempo",
    );
  });

  it("si no hay red, falla con un mensaje claro", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(createApiClient("https://api.test").getZones(anchors, 30, 45)).rejects.toThrow(
      "No se pudo conectar con la API",
    );
  });
});
