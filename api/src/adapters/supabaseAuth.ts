/** Hasta cuándo vale el token según su campo exp (JWT), o nulo si no se puede leer. */
function expiresAt(token: string): number | null {
  try {
    const exp = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()).exp;
    return typeof exp === "number" ? exp * 1000 : null;
  } catch {
    return null;
  }
}

/** Verifica una sesión de Supabase Auth preguntándole a Supabase por el usuario del token. */
export function supabaseAuth(opts: {
  url: string;
  key: string;
  fetch?: typeof fetch;
  now?: () => number;
}): (token: string) => Promise<boolean> {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const base = opts.url.replace(/\/+$/, "");
  const CACHE_MS = 60_000;
  const valid = new Map<string, number>(); // token → hasta cuándo se da por bueno
  const pending = new Map<string, Promise<boolean>>(); // preguntas a Supabase en curso

  const ask = async (token: string): Promise<boolean> => {
    try {
      const res = await doFetch(`${base}/auth/v1/user`, {
        headers: { apikey: opts.key, Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5_000),
      });
      if (!res.ok) return false;
      // Nunca más allá de cuando vence el token.
      valid.set(token, Math.min(now() + CACHE_MS, expiresAt(token) ?? Infinity));
      if (valid.size > 1000) valid.delete(valid.keys().next().value!);
      return true;
    } catch {
      return false; // sin Supabase no se lanza nada: cuesta dinero
    }
  };

  return async (token) => {
    const until = valid.get(token);
    if (until !== undefined && until > now()) return true;
    if (until !== undefined) valid.delete(token);
    let inFlight = pending.get(token);
    if (!inFlight) {
      inFlight = ask(token).finally(() => pending.delete(token));
      pending.set(token, inFlight);
    }
    return inFlight;
  };
}
