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

  return async (token) => {
    const until = valid.get(token);
    if (until !== undefined && until > now()) return true;
    try {
      const res = await doFetch(`${base}/auth/v1/user`, {
        headers: { apikey: opts.key, Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5_000),
      });
      if (!res.ok) return false;
      valid.set(token, now() + CACHE_MS);
      if (valid.size > 1000) valid.delete(valid.keys().next().value!);
      return true;
    } catch {
      return false; // sin Supabase no se lanza nada: cuesta dinero
    }
  };
}
