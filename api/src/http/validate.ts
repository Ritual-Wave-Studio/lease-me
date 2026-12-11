import type { Anchor, ChipId, ChipState, Criteria, Mode } from "@leaseme/shared";

// Valida lo que llega del navegador y arma objetos nuevos solo con los campos del contrato.

const MODES: Mode[] = ["car", "transit", "bike", "walk"];
const CHIP_IDS: ChipId[] = ["pet_small", "pet_large", "furnished", "parking", "terrace", "elevator", "no_aval"];
const CHIP_STATES: ChipState[] = ["off", "nice", "must"];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_ANCHORS = 6;
const MAX_MINUTES = 60;
const MIN_IDEAL = 5;
const MAX_TEXT = 80;

export class InvalidRequest extends Error {}

const fail = (message: string): never => {
  throw new InvalidRequest(message);
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function number(v: unknown, name: string, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) {
    fail(`${name} debe ser un número entre ${min} y ${max}`);
  }
  return v as number;
}

function text(v: unknown, name: string): string {
  if (typeof v !== "string" || v.length === 0 || v.length > MAX_TEXT) {
    fail(`${name} debe ser un texto de 1 a ${MAX_TEXT} caracteres`);
  }
  return v as string;
}

export function parseAnchors(v: unknown): Anchor[] {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_ANCHORS) {
    fail(`anchors debe traer de 1 a ${MAX_ANCHORS} lugares`);
  }
  const anchors = (v as unknown[]).map((raw, i): Anchor => {
    if (!isObject(raw)) return fail(`anchors[${i}] debe ser un objeto`);
    if (typeof raw.arriveAt !== "string" || !HHMM.test(raw.arriveAt)) fail(`anchors[${i}].arriveAt debe ser HH:MM`);
    if (!MODES.includes(raw.mode as Mode)) fail(`anchors[${i}].mode no es un medio conocido`);
    return {
      id: text(raw.id, `anchors[${i}].id`),
      label: text(raw.label, `anchors[${i}].label`),
      kind: text(raw.kind, `anchors[${i}].kind`),
      lat: number(raw.lat, `anchors[${i}].lat`, -90, 90),
      lng: number(raw.lng, `anchors[${i}].lng`, -180, 180),
      arriveAt: raw.arriveAt as string,
      mode: raw.mode as Mode,
    };
  });
  if (new Set(anchors.map((a) => a.id)).size !== anchors.length) fail("anchors no puede repetir id");
  return anchors;
}

export function parseMinutes(ideal: unknown, max: unknown): { idealMin: number; maxMin: number } {
  const idealMin = number(ideal, "idealMin", MIN_IDEAL, MAX_MINUTES);
  const maxMin = number(max, "maxMin", MIN_IDEAL, MAX_MINUTES);
  if (maxMin <= idealMin) fail("maxMin debe ser mayor que idealMin");
  return { idealMin, maxMin };
}

function listingIds(v: unknown): string[] {
  if (!Array.isArray(v) || v.length > 1000 || !v.every((id) => typeof id === "string" && id.length > 0 && id.length <= 200)) {
    return fail("criteria.excludeListingIds debe ser una lista de hasta 1000 ids");
  }
  return v as string[];
}

export function parseCriteria(v: unknown): Criteria {
  if (!isObject(v)) return fail("criteria debe ser un objeto");
  if (!isObject(v.chips)) return fail("criteria.chips debe ser un objeto");
  const rawChips = v.chips;
  const chips = Object.fromEntries(
    CHIP_IDS.map((id) => {
      const state = rawChips[id] ?? "off";
      if (!CHIP_STATES.includes(state as ChipState)) fail(`criteria.chips.${id} no es un estado conocido`);
      return [id, state];
    }),
  ) as Record<ChipId, ChipState>;
  return {
    maxPrice: number(v.maxPrice, "criteria.maxPrice", 1, 1_000_000),
    beds: number(v.beds, "criteria.beds", 0, 10),
    baths: number(v.baths, "criteria.baths", 0, 10),
    minM2: number(v.minM2, "criteria.minM2", 0, 1000),
    ...parseMinutes(v.idealMin, v.maxMin),
    chips,
    ...(v.avoidHighCrime === undefined || v.avoidHighCrime === false
      ? {}
      : v.avoidHighCrime === true
        ? { avoidHighCrime: true }
        : fail("criteria.avoidHighCrime debe ser true o false")),
    ...(v.more === true ? { more: true } : {}),
    ...(v.excludeListingIds === undefined ? {} : { excludeListingIds: listingIds(v.excludeListingIds) }),
  };
}

export function parseBody(v: unknown): Record<string, unknown> {
  return isObject(v) ? v : fail("El cuerpo debe ser un objeto JSON");
}
