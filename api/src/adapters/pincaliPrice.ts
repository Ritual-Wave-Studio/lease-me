// Pincali muestra la renta en su página ("$10,000 MXN"), pero el investigador a veces la devuelve
// vacía y el anuncio se descarta por no tener precio. Aquí se lee ese precio de la página, con su cita.
import type { JacobsAnuncio } from "../../agents/src/contrato-jacobs.ts";
import type { ClienteJacobs } from "../../agents/src/jacobs.ts";

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

const PRICE = /\$\s?(\d{1,3}(?:,\d{3})+|\d{4,7})\s*MXN/;
const CONCURRENCY = 6;
const TIMEOUT_MS = 8_000;

/** El primer precio en pesos de la página: es el del anuncio (los de abajo son de anuncios parecidos). */
export function parsePincaliPrice(html: string): { price: number; quote: string } | null {
  const match = PRICE.exec(html);
  if (!match) return null;
  const price = Number(match[1].replace(/,/g, ""));
  return price > 0 ? { price, quote: match[0].replace(/\s+/g, " ") } : null;
}

const isPincali = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "www.pincali.com" || u.hostname === "pincali.com");
  } catch {
    return false;
  }
};

export function pincaliPrice<T extends ClienteJacobs>(jacobs: T, opts: { fetch?: Fetch } = {}): T {
  const doFetch: Fetch = opts.fetch ?? ((url, init) => fetch(url, init));
  const seen = new Map<string, Promise<{ price: number; quote: string } | null>>();

  const priceOf = (url: string) => {
    const known = seen.get(url);
    if (known) return known;
    const run = (async () => {
      try {
        const res = await doFetch(url, {
          headers: { "user-agent": "Mozilla/5.0 (compatible; Leaseme/1.0)", "accept-language": "es-MX,es" },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) return null;
        return parsePincaliPrice(await res.text());
      } catch {
        return null;
      }
    })();
    seen.set(url, run);
    // Un fallo no se recuerda: la próxima misión lo vuelve a intentar.
    run.then((r) => r === null && seen.delete(url));
    return run;
  };

  const fill = async (a: JacobsAnuncio): Promise<JacobsAnuncio> => {
    if (a.source !== "pincali" || a.price !== null || !isPincali(a.url)) return a;
    const found = await priceOf(a.url);
    if (!found) return a;
    return {
      ...a,
      price: found.price,
      evidence: [
        ...a.evidence.filter((e) => e.field !== "price"),
        { field: "price", value: String(found.price), quote: found.quote, apiSource: "pincali" },
      ],
    } as JacobsAnuncio;
  };

  const fillAll = async (list: JacobsAnuncio[]) => {
    const out = [...list];
    let next = 0;
    const worker = async () => {
      while (next < out.length) {
        const i = next++;
        out[i] = await fill(out[i]);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, out.length) }, worker));
    return out;
  };

  const wrapped = Object.create(jacobs) as T;
  wrapped.buscarAnuncios = async (input) => {
    const out = await jacobs.buscarAnuncios(input);
    if ("error" in out) return out;
    return { ...out, anuncios: await fillAll(out.anuncios) };
  };
  wrapped.leerAnuncio = async (input) => {
    const out = await jacobs.leerAnuncio(input);
    if ("error" in out || !out.anuncio) return out;
    return { ...out, anuncio: await fill(out.anuncio) };
  };
  const refrescar = (jacobs as { refrescarAnuncios?: ClienteJacobs["buscarAnuncios"] }).refrescarAnuncios;
  if (refrescar) {
    (wrapped as { refrescarAnuncios?: ClienteJacobs["buscarAnuncios"] }).refrescarAnuncios = async (input) => {
      const out = await refrescar.call(jacobs, input);
      if ("error" in out) return out;
      return { ...out, anuncios: await fillAll(out.anuncios) };
    };
  }
  return wrapped;
}
