import { describe, expect, it, vi } from "vitest";
import { supabaseAuth } from "../src/adapters/supabaseAuth";

const ok = () => new Response(JSON.stringify({ id: "u1" }), { status: 200 });

describe("supabaseAuth", () => {
  it("pregunta a Supabase por el usuario del token con la llave pública", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(ok());
    const verify = supabaseAuth({ url: "https://x.supabase.co/", key: "pub", fetch: fetchMock });
    expect(await verify("tok")).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://x.supabase.co/auth/v1/user");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer tok");
    expect(new Headers(init?.headers).get("apikey")).toBe("pub");
  });

  it("un token que Supabase rechaza o una red caída no pasan", async () => {
    const rejected = supabaseAuth({ url: "https://x", key: "k", fetch: async () => new Response("{}", { status: 401 }) });
    expect(await rejected("tok")).toBe(false);
    const down = supabaseAuth({ url: "https://x", key: "k", fetch: async () => { throw new Error("red"); } });
    expect(await down("tok")).toBe(false);
  });

  it("recuerda un token válido un minuto para no preguntar en cada petición", async () => {
    let now = 0;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => ok());
    const verify = supabaseAuth({ url: "https://x", key: "k", fetch: fetchMock, now: () => now });
    await verify("tok");
    now = 30_000;
    await verify("tok");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    now = 61_000;
    await verify("tok");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
