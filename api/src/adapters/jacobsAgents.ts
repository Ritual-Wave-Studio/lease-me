// Une los agentes de api/agents (Explorador, Lector y Verificador, que llaman a Jacobs)
// con los puertos de la misión. El buscador y el verificador comparten los anuncios
// originales de Jacobs, por eso salen juntos de una sola función.
import type { ChipFacts, ChipId, Criteria } from "@leaseme/shared";
import type { BuscarAnunciosIn, JacobsAnuncio } from "../../agents/src/contrato-jacobs.ts";
import { explorar, MAX_COLONIAS, PORTALES_BASE } from "../../agents/src/explorador.ts";
import type { ClienteJacobs } from "../../agents/src/jacobs.ts";
import { completar } from "../../agents/src/lector.ts";
import { verificar } from "../../agents/src/verificador.ts";
import type { Colonia, Geocoder, Issue, LatLng, ListingSource, SourceListing, Verifier } from "../ports";

/** Se pide por encima del presupuesto para que la mediana de la colonia no salga recortada. */
const PRICE_MARGIN = 1.5;
const MIN_FOR_MEDIAN = 5;
/** Sin dirección que ubicar, el anuncio queda cerca del centro de su colonia. */
const SPREAD_METERS = 250;
/** Una dirección que cae más lejos que esto del centro de su colonia se toma por mal ubicada. */
const MAX_FROM_COLONIA_METERS = 3000;

/** Lecturas de página por colonia para anuncios a los que el listado no les trae lo básico. */
const DEFAULT_DETAIL_READS = 4;
/** Lo más que da el investigador por portal y colonia (no tiene página 2). */
const MAX_PER_PORTAL = 30;
const BASICS = ["price", "m2", "beds", "baths"] as const;

interface Original {
  anuncio: JacobsAnuncio;
  colonia: Colonia;
  /** Su página ya se leyó: el Lector no la vuelve a pedir. */
  detailed?: boolean;
  /** Punto de su dirección, cuando se pudo ubicar. */
  point?: LatLng;
  /** Ya se intentó ubicar su dirección. */
  located?: boolean;
}

const metersBetween = (a: LatLng, b: LatLng) =>
  Math.hypot((a.lat - b.lat) * 111_320, (a.lng - b.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180));

const incomplete = (a: JacobsAnuncio) => BASICS.some((field) => a[field] === null);

/** Con lo que sí se sabe, ¿todavía puede cumplir la ficha? Si no, no vale una lectura. */
const couldFit = (a: JacobsAnuncio, c: Criteria) =>
  (a.beds === null || a.beds >= c.beds) &&
  (a.baths === null || a.baths >= c.baths) &&
  (a.m2 === null || a.m2 >= c.minM2) &&
  (a.price === null || a.price <= c.maxPrice);

/** Rellena lo que el listado no traía con lo que dice la página, cada dato con su cita. */
function withDetail(a: JacobsAnuncio, detail: JacobsAnuncio): JacobsAnuncio {
  const merged: Record<string, unknown> = { ...a, evidence: [...a.evidence] };
  for (const [field, value] of Object.entries(detail)) {
    if (field === "evidence" || value === null || value === undefined) continue;
    if (merged[field] !== null && merged[field] !== undefined) continue;
    merged[field] = value;
    (merged.evidence as JacobsAnuncio["evidence"]).push(
      ...detail.evidence.filter((e) => e.field === field && e.value !== "no_dice"),
    );
  }
  return merged as JacobsAnuncio;
}

/** Páginas de anuncio que se leen a la vez: con 60 candidatos no se le pide todo junto al investigador. */
const READ_CONCURRENCY = 6;

/** Como Promise.all, pero con a lo más `limit` tareas en curso. */
async function inBatches<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

const idOf = (a: JacobsAnuncio) => `${a.source}:${a.sourceId}`;
const noop = () => {};

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Punto fijo para cada anuncio, a no más de SPREAD_METERS del centro de la colonia. */
function near(colonia: Colonia, id: string) {
  const angle = ((hash(id) % 3600) / 3600) * 2 * Math.PI;
  const dist = ((hash(`${id}#`) % 1000) / 1000) * SPREAD_METERS;
  return {
    lat: colonia.lat + (dist * Math.sin(angle)) / 111_320,
    lng: colonia.lng + (dist * Math.cos(angle)) / (111_320 * Math.cos((colonia.lat * Math.PI) / 180)),
  };
}

const yesNo = (value: boolean | null | undefined, whenTrue: "yes" | "no"): "yes" | "no" | undefined =>
  value === null || value === undefined ? undefined : value ? whenTrue : whenTrue === "yes" ? "no" : "yes";

const CHIP_FIELD: Partial<Record<ChipId, string>> = {
  pet_small: "petsAllowed",
  furnished: "furnished",
  no_aval: "requiresAval",
  parking: "parking",
};

/**
 * Estados y ciudades fuera de la CDMX. Un portal sin resultados en la colonia a veces rellena
 * con anuncios de otra ciudad que tiene una colonia del mismo nombre (Del Carmen en Aguascalientes).
 */
const ELSEWHERE = new Set(
  [
    "aguascalientes", "baja california", "baja california sur", "campeche", "chiapas", "chihuahua", "coahuila",
    "colima", "durango", "guanajuato", "guerrero", "hidalgo", "jalisco", "estado de mexico", "edo mex", "edomex",
    "michoacan", "morelos", "nayarit", "nuevo leon", "oaxaca", "puebla", "queretaro", "quintana roo",
    "san luis potosi", "sinaloa", "sonora", "tabasco", "tamaulipas", "tlaxcala", "veracruz", "yucatan", "zacatecas",
    "guadalajara", "zapopan", "monterrey", "merida", "cancun", "tijuana", "toluca", "leon", "morelia", "cuernavaca",
    "pachuca", "acapulco", "metepec",
    // Municipios del Estado de México pegados a la CDMX.
    "naucalpan", "naucalpan de juarez", "tlalnepantla", "tlalnepantla de baz", "ecatepec", "ecatepec de morelos",
    "nezahualcoyotl", "huixquilucan", "atizapan", "atizapan de zaragoza", "cuautitlan izcalli", "chimalhuacan",
    "la paz", "valle de chalco", "chalco", "ixtapaluca", "tecamac", "coacalco", "texcoco",
  ],
);

const plain = (text: string) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[.]/g, "").trim();

/**
 * ¿El anuncio dice estar en otro estado? Solo cuenta lo que va después de una coma
 * ("Zona Centro, Aguascalientes"), para no confundir calles como Durango o Sonora.
 */
export function outsideCdmx(a: JacobsAnuncio): boolean {
  const texts = [
    a.title,
    a.alcaldia ? `, ${a.alcaldia}` : null,
    ...a.evidence.filter((e) => e.field === "colonia" || e.field === "alcaldia").map((e) => e.quote ?? null),
  ];
  return texts.some((text) => !!text && text.split(",").slice(1).some((part) => ELSEWHERE.has(plain(part))));
}

/** Frases del título o del texto del listado que dicen un deseo (sin leer la página). El "no" va primero. */
const TEXT_RULES: { chip: ChipId; value: "yes" | "no"; re: RegExp }[] = [
  { chip: "pet_small", value: "no", re: /\b(no se aceptan mascotas|no (?:acepta|admite)n? mascotas|no mascotas|sin mascotas)\b/ },
  { chip: "pet_small", value: "yes", re: /\b(pet ?friendly|(?:se )?aceptan? mascotas|mascotas bienvenidas|admite mascotas)\b/ },
  { chip: "furnished", value: "no", re: /\b(sin amueblar|sin muebles|no amueblad[oa])\b/ },
  { chip: "furnished", value: "yes", re: /(?<!semi[ -]?)\b(amueblad[oa]s?|furnished)\b/ },
  { chip: "terrace", value: "yes", re: /\b(terraza|jardin|roof ?garden|roof ?top)\b/ },
  { chip: "elevator", value: "yes", re: /\b(elevador|ascensor|planta baja)\b/ },
  { chip: "no_aval", value: "no", re: /\b(con aval|requiere aval|se requiere aval|aval obligatorio)\b/ },
  { chip: "no_aval", value: "yes", re: /\b(sin aval|no (?:se )?requiere aval|sin fiador)\b/ },
  { chip: "parking", value: "yes", re: /\b(estacionamiento|cajon(?:es)? de estacionamiento)\b/ },
];

export function factsFromText(text: string): { facts: Partial<ChipFacts>; quotes: Partial<Record<ChipId, string>> } {
  const facts: Partial<ChipFacts> = {};
  const quotes: Partial<Record<ChipId, string>> = {};
  const flat = plain(text).replace(/[-–]/g, " ");
  // "semi amueblado" no es amueblado: se quita antes de buscar.
  const cleaned = flat.replace(/\bsemi ?amueblad[oa]s?\b/g, " ");
  for (const rule of TEXT_RULES) {
    if (facts[rule.chip]) continue;
    const m = rule.re.exec(cleaned);
    if (!m) continue;
    facts[rule.chip] = rule.value;
    quotes[rule.chip] = m[1];
  }
  if (facts.pet_small === "no") facts.pet_large = "no";
  return { facts, quotes };
}

/** Sin precio, m², recámaras o baños no se puede comparar contra la ficha: el anuncio no entra. */
export function toSourceListing({ anuncio: a, colonia, point }: Original): SourceListing | null {
  if (a.price === null || a.m2 === null || a.beds === null || a.baths === null) return null;
  const id = idOf(a);

  const facts: Partial<ChipFacts> = {};
  const pets = yesNo(a.petsAllowed, "yes");
  if (pets) facts.pet_small = pets;
  if (pets === "no") facts.pet_large = "no"; // "se aceptan mascotas" no dice de qué tamaño
  const furnished = yesNo(a.furnished, "yes");
  if (furnished) facts.furnished = furnished;
  const noAval = yesNo(a.requiresAval, "no");
  if (noAval) facts.no_aval = noAval;
  if (a.parking !== null) facts.parking = a.parking > 0 ? "yes" : "no";

  const quotes: Partial<Record<ChipId, string>> = {};
  for (const chip of Object.keys(facts) as ChipId[]) {
    const quote = a.evidence.find((e) => e.field === CHIP_FIELD[chip] && e.value !== "no_dice")?.quote;
    if (quote) quotes[chip] = quote;
  }
  // Lo que los campos no dicen, a veces lo dice el título o el texto del listado (sin costo).
  const fromText = factsFromText(`${a.title ?? ""}. ${a.description ?? ""}`);
  for (const chip of Object.keys(fromText.facts) as ChipId[]) {
    if (facts[chip]) continue;
    facts[chip] = fromText.facts[chip];
    if (fromText.quotes[chip]) quotes[chip] = fromText.quotes[chip];
  }

  return {
    facts,
    quotes,
    listing: {
      id,
      source: a.source,
      sourceId: a.sourceId,
      url: a.url,
      title: a.title ?? `Departamento en ${colonia.name}`,
      price: a.price,
      m2: a.m2,
      beds: a.beds,
      baths: a.baths,
      ...(a.parking !== null ? { parking: a.parking } : {}),
      ...(point ?? near(colonia, id)),
      colonia: colonia.name,
      alcaldia: colonia.alcaldia,
      photos: [],
      description: a.description ?? "",
      ...(a.phone ? { phone: a.phone } : {}),
      ...(a.deposit !== null ? { deposit: a.deposit } : {}),
      ...(a.maintenance !== null ? { maintenance: a.maintenance } : {}),
      ...(a.publishedAt ? { publishedAt: a.publishedAt } : {}),
      // El nombre de quien publica no se pasa a la misión.
    },
  };
}

const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;

function median(values: number[]): number | null {
  if (values.length < MIN_FOR_MEDIAN) return null;
  const sorted = [...values].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function jacobsAgents(opts: {
  /** Con hasSearch (el caché delante), la misión sabe qué colonias ya están guardadas. */
  jacobs: ClienteJacobs & {
    hasSearches?(inputs: BuscarAnunciosIn[]): Promise<boolean[]>;
    searchAges?(inputs: BuscarAnunciosIn[]): Promise<(number | null)[]>;
    refrescarAnuncios?: ClienteJacobs["buscarAnuncios"];
  };
  colonias: Colonia[];
  /** Facebook Marketplace como quinta fuente. */
  facebook?: boolean;
  maxColonias?: number;
  /** Tope de páginas que se leen por colonia para completar anuncios sin precio, m², recámaras o baños. */
  maxDetailReads?: number;
  /** Ubica el anuncio por su dirección. Sin él, todos quedan cerca del centro de su colonia. */
  geocoder?: Geocoder;
}): { source: ListingSource; verifier: Verifier } {
  const { jacobs } = opts;
  const originals = new Map<string, Original>();
  const filtrosDe = (criteria: Criteria) => ({
    max_price: Math.round(criteria.maxPrice * PRICE_MARGIN),
    beds: criteria.beds,
    baths: criteria.baths,
    min_m2: criteria.minM2,
  });
  const hasSearches = jacobs.hasSearches?.bind(jacobs);
  const searchAges = jacobs.searchAges?.bind(jacobs);
  const baseInputs = (colonias: Colonia[], criteria: Criteria) => {
    const filtros = filtrosDe(criteria);
    return colonias.flatMap((c) => PORTALES_BASE.map((portal) => ({ colonia: c.name, alcaldia: c.alcaldia, portal, filtros })));
  };

  const source: ListingSource = {
    label: `Jacobs (Inmuebles24, Vivanuncios y Pincali, con Lamudi y Trovit de reserva; ${opts.geocoder ? "ubicación por dirección cuando el anuncio la trae, si no" : "ubicación"} aproximada por colonia)`,
    maxColonias: opts.maxColonias ?? MAX_COLONIAS,
    colonias: () => opts.colonias,
    ...(hasSearches
      ? {
          // Guardada si los portales base ya se buscaron con esta ficha (las reservas son aparte).
          async cachedAmong(colonias: Colonia[], criteria: Criteria) {
            const filtros = filtrosDe(criteria);
            const inputs = colonias.flatMap((c) =>
              PORTALES_BASE.map((portal) => ({ colonia: c.name, alcaldia: c.alcaldia, portal, filtros })),
            );
            const hits = await hasSearches(inputs);
            return colonias.map((_, i) => PORTALES_BASE.every((__, j) => hits[i * PORTALES_BASE.length + j]));
          },
        }
      : {}),
    ...(searchAges
      ? {
          // Edad de lo guardado: la del portal base más viejo; nulo si alguno falta o venció.
          async cachedAges(colonias: Colonia[], criteria: Criteria) {
            const ages = await searchAges(baseInputs(colonias, criteria));
            return colonias.map((_, i) => {
              const mine = ages.slice(i * PORTALES_BASE.length, (i + 1) * PORTALES_BASE.length);
              return mine.some((a) => a === null) ? null : Math.max(...(mine as number[]));
            });
          },
        }
      : {}),

    async search(colonia: Colonia, criteria: Criteria, searchOpts: { refresh?: boolean } = {}) {
      // Al refrescar se vuelve a pagar la búsqueda aunque esté guardada, para ver anuncios nuevos.
      const investigator =
        searchOpts.refresh && jacobs.refrescarAnuncios ? { ...jacobs, buscarAnuncios: jacobs.refrescarAnuncios.bind(jacobs) } : jacobs;
      const found = await explorar(
        [{ nombre: colonia.name, alcaldia: colonia.alcaldia, centro: { lat: colonia.lat, lng: colonia.lng } }],
        {
          jacobs: investigator,
          emitir: noop,
          facebook: opts.facebook ?? false,
          filtros: filtrosDe(criteria),
          maxPorPortal: MAX_PER_PORTAL,
        },
      );
      if (found.anuncios.length === 0 && (found.jacobsCaido || found.topeDiario)) {
        throw new Error(
          found.topeDiario
            ? `El investigador llegó a su tope diario al buscar en ${colonia.name}`
            : `El investigador no respondió al buscar en ${colonia.name}`,
        );
      }
      // Al listado le pueden faltar datos básicos (Pincali llega sin precio): se lee la página
      // del anuncio antes de descartarlo. Solo sale el que sigue sin esos datos tras leerlo.
      const here = found.anuncios.filter((a) => !outsideCdmx(a));
      const toRead = new Set(
        here
          .filter((a) => incomplete(a) && a.source !== "facebook" && couldFit(a, criteria))
          .slice(0, opts.maxDetailReads ?? DEFAULT_DETAIL_READS),
      );
      const resolved = await Promise.all(
        here.map(async (anuncio): Promise<Original> => {
          if (!toRead.has(anuncio)) return { anuncio, colonia };
          const read = await jacobs.leerAnuncio({ url: anuncio.url, portal: anuncio.source });
          if ("error" in read || !read.anuncio) return { anuncio, colonia };
          return { anuncio: withDetail(anuncio, read.anuncio), colonia, detailed: true };
        }),
      );
      const out: SourceListing[] = [];
      for (const original of resolved) {
        const item = toSourceListing(original);
        if (!item) continue;
        originals.set(item.listing.id, original);
        out.push(item);
      }
      return out;
    },

    async enrich(items: SourceListing[]) {
      const detailed = await inBatches(items, READ_CONCURRENCY, async (item) => {
        const original = originals.get(item.listing.id);
        if (!original || original.detailed) return original;
        const { anuncio } = await completar(original.anuncio, { jacobs, emitir: noop });
        const next: Original = { ...original, anuncio, detailed: true };
        if (!toSourceListing(next)) return original;
        originals.set(item.listing.id, next);
        return next;
      });
      // La dirección se ubica una por una: los servicios públicos piden ir despacio.
      const out: SourceListing[] = [];
      for (const [i, original] of detailed.entries()) {
        if (!original) {
          out.push(items[i]);
          continue;
        }
        const street = original.anuncio.street?.trim();
        if (opts.geocoder && street && !original.located) {
          original.located = true;
          try {
            const point = await opts.geocoder.locate({ street, colonia: original.colonia });
            if (point && metersBetween(point, original.colonia) <= MAX_FROM_COLONIA_METERS) original.point = point;
          } catch {
            // Sin respuesta del servicio, el anuncio se queda cerca del centro de su colonia.
          }
          originals.set(items[i].listing.id, original);
        }
        out.push(toSourceListing(original) ?? items[i]);
      }
      return out;
    },
  };

  const verifier: Verifier = {
    label: "Verificador con señales de Jacobs",
    async verify(read: SourceListing[]) {
      // El verificador compara por colonia: se usa el nombre de la colonia buscada, no el del portal.
      const anuncios = read.flatMap((item) => {
        const original = originals.get(item.listing.id);
        return original ? [{ ...original.anuncio, colonia: original.colonia.name }] : [];
      });
      const prices = new Map<string, number[]>();
      for (const a of anuncios) {
        if (a.price !== null) prices.set(a.colonia, [...(prices.get(a.colonia) ?? []), a.price]);
      }
      const medians = Object.fromEntries([...prices].map(([name, list]) => [name, median(list)]));

      const { checks } = await verificar(anuncios, medians, { jacobs, emitir: noop });
      const issues = new Map<string, Issue>();
      for (const [id, check] of checks) {
        if (check.status !== "ok") issues.set(id, { status: check.status, reason: sentence(check.reasons.join("; ")) });
      }
      return { unique: read.filter((item) => issues.get(item.listing.id)?.status !== "duplicate"), issues };
    },
  };

  return { source, verifier };
}
