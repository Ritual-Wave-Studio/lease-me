import type { ChipFacts, ChipId, Criteria, Listing } from "@leaseme/shared";
import type { JacobsAnuncio } from "../../agents/src/contrato-jacobs.ts";
import { explorar } from "../../agents/src/explorador.ts";
import type { ClienteJacobs } from "../../agents/src/jacobs.ts";
import type { Colonia, ListingSource, SourceListing } from "../ports";
import { catalogSource } from "./catalogSource";

// Buscador real: Jacobs (servicio privado) lee Inmuebles24, Lamudi, Vivanuncios, Pincali,
// Trovit y Facebook Marketplace, y devuelve cada dato con su cita. Aquí solo se traduce
// lo que dijo Jacobs al formato de la misión; no se inventa nada que el anuncio no diga.

export interface JacobsSourceOptions {
  jacobs: ClienteJacobs;
  /** Buscar también en Facebook Marketplace (necesita el centro de la colonia). */
  facebook: boolean;
  /** Anuncios por portal y colonia. */
  maxPorPortal?: number;
  /** Colonias donde se puede buscar. Por omisión, las del catálogo (colonias reales de CDMX). */
  colonias?: Colonia[];
  log?: (message: string) => void;
}

/** Presupuesto para cuando la misión no pasa la ficha (no debería pasar). */
const SIN_FICHA_MAX_PRICE = 100_000;
const NO_LO_DICE = "Recámaras, baños o m² que el anuncio no lo dice: se toman de tu ficha y quedan por confirmar.";

/** Desplazamiento fijo por anuncio (±0.003°) para que no caigan todos en el mismo punto del mapa. */
function desplazamiento(id: string): [number, number] {
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const a = ((h >>> 0) % 1000) / 1000 - 0.5;
  const b = (((h >>> 10) >>> 0) % 1000) / 1000 - 0.5;
  return [a * 0.006, b * 0.006];
}

const r5 = (x: number) => Math.round(x * 1e5) / 1e5;

function cita(a: JacobsAnuncio, campo: string): string | undefined {
  return a.evidence.find((e) => e.field === campo && e.quote)?.quote;
}

function hechos(a: JacobsAnuncio): { facts: Partial<ChipFacts>; quotes: Partial<Record<ChipId, string>> } {
  const facts: Partial<ChipFacts> = {};
  const quotes: Partial<Record<ChipId, string>> = {};
  const poner = (chip: ChipId, valor: "yes" | "no", campo: string) => {
    facts[chip] = valor;
    const q = cita(a, campo);
    if (q) quotes[chip] = q;
  };
  if (a.petsAllowed === true) poner("pet_small", "yes", "petsAllowed");
  if (a.petsAllowed === false) {
    poner("pet_small", "no", "petsAllowed");
    poner("pet_large", "no", "petsAllowed");
  }
  if (a.furnished !== null) poner("furnished", a.furnished ? "yes" : "no", "furnished");
  if (a.parking !== null) poner("parking", a.parking > 0 ? "yes" : "no", "parking");
  if (a.requiresAval !== null) poner("no_aval", a.requiresAval ? "no" : "yes", "requiresAval");
  return { facts, quotes };
}

export function aSourceListing(a: JacobsAnuncio, colonia: Colonia, criteria?: Criteria): SourceListing | null {
  if (a.price === null) return null; // sin precio no hay con qué comparar el presupuesto
  const id = `${a.source}:${a.sourceId}`;
  const [dLat, dLng] = desplazamiento(id);
  const supuesto = a.beds === null || a.baths === null || a.m2 === null;
  const listing: Listing = {
    id,
    source: a.source,
    sourceId: a.sourceId,
    url: a.url,
    title: a.title ?? `${a.source} · ${colonia.name}`,
    price: a.price,
    m2: a.m2 ?? criteria?.minM2 ?? 0,
    beds: a.beds ?? criteria?.beds ?? 1,
    baths: a.baths ?? criteria?.baths ?? 1,
    lat: r5(colonia.lat + dLat),
    lng: r5(colonia.lng + dLng),
    colonia: colonia.name,
    alcaldia: colonia.alcaldia,
    photos: [],
    description: [a.description ?? "", supuesto ? NO_LO_DICE : ""].filter(Boolean).join("\n\n"),
    ...(a.parking !== null ? { parking: a.parking } : {}),
    ...(a.phone ? { phone: a.phone } : {}),
    ...(a.deposit !== null ? { deposit: a.deposit } : {}),
    ...(a.maintenance !== null ? { maintenance: a.maintenance } : {}),
    ...(a.publishedAt ? { publishedAt: a.publishedAt } : {}),
    ...(a.publisher === "particular" || a.publisher === "inmobiliaria" ? { publisher: a.publisher } : {}),
  };
  return { listing, ...hechos(a) };
}

export function jacobsSource(opts: JacobsSourceOptions): ListingSource {
  const colonias = opts.colonias ?? catalogSource().colonias();
  return {
    label: "Jacobs (portales reales, con cita por dato)",
    colonias: () => colonias,
    async search(colonia: Colonia, criteria?: Criteria): Promise<SourceListing[]> {
      try {
        const r = await explorar(
          [{ nombre: colonia.name, alcaldia: colonia.alcaldia, centro: { lat: colonia.lat, lng: colonia.lng } }],
          {
            jacobs: opts.jacobs,
            emitir: () => {},
            facebook: opts.facebook,
            concurrencia: 5,
            maxPorPortal: opts.maxPorPortal ?? 6, // más anuncios = más texto para el modelo = se pasa del plazo
            filtros: criteria
              ? { max_price: criteria.maxPrice, beds: criteria.beds, baths: criteria.baths, min_m2: criteria.minM2 }
              : { max_price: SIN_FICHA_MAX_PRICE },
          },
        );
        const fallidos = r.estados.filter((e) => e.estado !== "ok" && e.estado !== "parcial");
        if (fallidos.length) {
          opts.log?.(`jacobs ${colonia.name}: ${fallidos.map((e) => `${e.portal}=${e.estado}`).join(", ")}`);
        }
        return r.anuncios
          .map((a) => aSourceListing(a, colonia, criteria))
          .filter((x): x is SourceListing => x !== null);
      } catch (error) {
        opts.log?.(`jacobs ${colonia.name}: ${String(error)}`);
        return [];
      }
    },
  };
}
