import { createClient } from "@supabase/supabase-js";

/** Sesión de la persona. La app solo necesita saber si hay sesión y su token. */
export interface Auth {
  token(): Promise<string | null>;
  /** Devuelve el motivo si no se pudo entrar, o nulo si entró. */
  signIn(email: string, password: string): Promise<string | null>;
  signOut(): Promise<void>;
  /** Avisa cuando se entra o se sale. Devuelve cómo dejar de escuchar. */
  onChange(cb: (signedIn: boolean) => void): () => void;
}

/** Supabase Auth con correo y contraseña. */
export function createSupabaseAuth(url: string, key: string): Auth {
  const client = createClient(url, key);
  return {
    async token() {
      const { data } = await client.auth.getSession();
      return data.session?.access_token ?? null;
    },
    async signIn(email, password) {
      const { error } = await client.auth.signInWithPassword({ email, password });
      return error ? "Correo o contraseña incorrectos" : null;
    },
    async signOut() {
      await client.auth.signOut({ scope: "local" });
    },
    onChange(cb) {
      const { data } = client.auth.onAuthStateChange((_event, session) => cb(session !== null));
      return () => data.subscription.unsubscribe();
    },
  };
}

/** Con VITE_SUPABASE_URL y VITE_SUPABASE_KEY pide sesión; sin ellas, la app queda abierta. */
export function createAuth(): Auth | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
  return url && key ? createSupabaseAuth(url, key) : null;
}
