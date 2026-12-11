import type { ChipFacts, ChipId, Listing } from "@leaseme/shared";
import type { Colonia, ListingSource, SourceListing } from "../ports";

// Catálogo de muestra: anuncios inventados para trabajar mientras no está ligado el
// agente investigador. Ningún dato viene de un portal real. Se generan siempre igual.

interface ColoniaSeed extends Colonia {
  /** Renta de referencia de un depa de 2 recámaras. Inventada, solo para dar escala. */
  base: number;
}

const BJ = "Benito Juárez";
const CU = "Cuauhtémoc";
const MH = "Miguel Hidalgo";
const CO = "Coyoacán";
const AO = "Álvaro Obregón";

const COLONIAS: ColoniaSeed[] = [
  { name: "Del Valle Centro", alcaldia: BJ, lat: 19.386, lng: -99.167, base: 21000 },
  { name: "Del Valle Sur", alcaldia: BJ, lat: 19.372, lng: -99.168, base: 19500 },
  { name: "Narvarte Poniente", alcaldia: BJ, lat: 19.394, lng: -99.155, base: 19000 },
  { name: "Narvarte Oriente", alcaldia: BJ, lat: 19.394, lng: -99.145, base: 17500 },
  { name: "Nápoles", alcaldia: BJ, lat: 19.393, lng: -99.176, base: 21000 },
  { name: "Portales Sur", alcaldia: BJ, lat: 19.365, lng: -99.148, base: 15000 },
  { name: "Álamos", alcaldia: BJ, lat: 19.4, lng: -99.143, base: 14500 },
  { name: "San Pedro de los Pinos", alcaldia: BJ, lat: 19.391, lng: -99.186, base: 17500 },
  { name: "Mixcoac", alcaldia: BJ, lat: 19.375, lng: -99.187, base: 18000 },
  { name: "Roma Norte", alcaldia: CU, lat: 19.418, lng: -99.162, base: 28000 },
  { name: "Roma Sur", alcaldia: CU, lat: 19.407, lng: -99.162, base: 22000 },
  { name: "Condesa", alcaldia: CU, lat: 19.412, lng: -99.174, base: 30000 },
  { name: "Hipódromo", alcaldia: CU, lat: 19.409, lng: -99.17, base: 29000 },
  { name: "Juárez", alcaldia: CU, lat: 19.427, lng: -99.161, base: 26000 },
  { name: "Cuauhtémoc", alcaldia: CU, lat: 19.431, lng: -99.168, base: 25000 },
  { name: "San Rafael", alcaldia: CU, lat: 19.438, lng: -99.163, base: 17000 },
  { name: "Doctores", alcaldia: CU, lat: 19.417, lng: -99.146, base: 13500 },
  { name: "Santa María la Ribera", alcaldia: CU, lat: 19.448, lng: -99.158, base: 15000 },
  { name: "Escandón", alcaldia: MH, lat: 19.402, lng: -99.18, base: 20000 },
  { name: "Polanco", alcaldia: MH, lat: 19.433, lng: -99.195, base: 38000 },
  { name: "Anzures", alcaldia: MH, lat: 19.432, lng: -99.177, base: 24000 },
  { name: "San Miguel Chapultepec", alcaldia: MH, lat: 19.412, lng: -99.186, base: 22000 },
  { name: "Tacubaya", alcaldia: MH, lat: 19.402, lng: -99.19, base: 14000 },
  { name: "Del Carmen", alcaldia: CO, lat: 19.352, lng: -99.162, base: 22000 },
  { name: "Copilco", alcaldia: CO, lat: 19.336, lng: -99.178, base: 15000 },
  { name: "San Ángel", alcaldia: AO, lat: 19.346, lng: -99.19, base: 24000 },
  { name: "Santa Fe", alcaldia: AO, lat: 19.362, lng: -99.262, base: 27000 },
];

const BEDS = [1, 2, 2, 2, 3, 2, 2];
const BED_FACTOR: Record<number, number> = { 1: 0.72, 2: 1, 3: 1.3 };
const TITLES = [
  "Departamento iluminado en calle tranquila",
  "Depa remodelado cerca del parque",
  "Departamento con balcón y buena ventilación",
  "Depa en edificio pequeño, pocos vecinos",
  "Departamento amplio para familia",
  "Depa a unas cuadras del transporte",
  "Departamento con cocina integral nueva",
];

const QUOTES: Record<ChipId, { yes: string; no: string }> = {
  pet_small: { yes: "Se aceptan mascotas pequeñas", no: "No se aceptan mascotas" },
  pet_large: { yes: "Mascotas de cualquier tamaño bienvenidas", no: "Solo mascotas pequeñas" },
  furnished: { yes: "Se renta amueblado", no: "Se entrega sin muebles" },
  parking: { yes: "Incluye un cajón de estacionamiento", no: "No cuenta con estacionamiento" },
  terrace: { yes: "Terraza privada con lavadero", no: "Sin terraza ni balcón" },
  elevator: { yes: "Edificio con elevador", no: "Tercer piso sin elevador" },
  no_aval: { yes: "Sin aval, se acepta póliza jurídica", no: "Se requiere aval con propiedad en CDMX" },
};

/** Generador determinista (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (n: number, d: number) => Number(n.toFixed(d));

function build(colonia: ColoniaSeed, ci: number, j: number): SourceListing {
  const r = rng(ci * 131 + j * 17 + 7);
  const beds = BEDS[j % BEDS.length];
  const price = Math.round((colonia.base * BED_FACTOR[beds] * (0.85 + r() * 0.3)) / 100) * 100;
  const m2 = Math.round(beds * (27 + r() * 9));
  const baths = beds === 3 || r() < 0.25 ? 2 : 1;
  const parking = r() < 0.55 ? 1 : 0;
  const hasMaintenance = r() < 0.6;
  const hasDeposit = r() < 0.7;

  const facts: Partial<ChipFacts> = { parking: parking ? "yes" : "no" };
  const pet = r();
  if (pet < 0.5) facts.pet_small = "yes";
  else if (pet < 0.7) facts.pet_small = "no";
  if (facts.pet_small === "yes" && r() < 0.4) facts.pet_large = "yes";
  if (facts.pet_small === "no") facts.pet_large = "no";
  if (r() < 0.15) facts.furnished = "yes";
  const terrace = r();
  if (terrace < 0.3) facts.terrace = "yes";
  else if (terrace < 0.55) facts.terrace = "no";
  const elevator = r();
  if (elevator < 0.4) facts.elevator = "yes";
  else if (elevator < 0.6) facts.elevator = "no";
  const aval = r();
  if (aval < 0.2) facts.no_aval = "yes";
  else if (aval < 0.5) facts.no_aval = "no";

  const quotes: Partial<Record<ChipId, string>> = {};
  for (const chip of Object.keys(facts) as ChipId[]) {
    const value = facts[chip];
    if (value === "yes" || value === "no") quotes[chip] = QUOTES[chip][value];
  }

  const title = `${TITLES[(ci + j) % TITLES.length]}, ${colonia.name}`;
  const listing: Listing = {
    id: `m${ci + 1}-${j + 1}`,
    source: `muestra_${((ci + j) % 4) + 1}`,
    sourceId: `muestra-${ci + 1}-${j + 1}`,
    url: `https://example.com/muestra/${ci + 1}-${j + 1}`,
    title,
    price,
    m2,
    beds,
    baths,
    parking,
    lat: round(colonia.lat + (r() - 0.5) * 0.008, 5),
    lng: round(colonia.lng + (r() - 0.5) * 0.008, 5),
    colonia: colonia.name,
    alcaldia: colonia.alcaldia,
    photos: [],
    description:
      `${title}. ${m2} m², ${beds} ${beds === 1 ? "recámara" : "recámaras"}, ${baths} ${baths === 1 ? "baño" : "baños"}. ` +
      Object.values(quotes).join(". ") +
      ".",
    publishedAt: `2026-12-${String(1 + Math.floor(r() * 9)).padStart(2, "0")}`,
    publisher: r() < 0.5 ? "particular" : "inmobiliaria",
    ...(hasMaintenance ? { maintenance: 400 + Math.round(r() * 14) * 100 } : {}),
    ...(hasDeposit ? { deposit: price } : {}),
  };
  return { listing, facts, quotes };
}

/** El mismo anuncio publicado en otro portal: mismo precio, m² y colonia. */
function duplicateOf(original: SourceListing, ci: number): SourceListing {
  const n = Number(original.listing.source.slice(-1));
  return {
    ...original,
    listing: {
      ...original.listing,
      id: `m${ci + 1}-dup`,
      source: `muestra_${(n % 4) + 1}`,
      sourceId: `muestra-${ci + 1}-dup`,
      url: `https://example.com/muestra/${ci + 1}-dup`,
    },
  };
}

/** Un anuncio demasiado barato que pide dinero por adelantado. */
function baitOf(colonia: ColoniaSeed, ci: number): SourceListing {
  const sample = build(colonia, ci, 1);
  const price = Math.round((colonia.base * 0.42) / 100) * 100;
  const { maintenance: _m, ...rest } = sample.listing;
  return {
    facts: {},
    quotes: {},
    listing: {
      ...rest,
      id: `m${ci + 1}-gancho`,
      sourceId: `muestra-${ci + 1}-gancho`,
      url: `https://example.com/muestra/${ci + 1}-gancho`,
      title: `Depa de 2 recámaras en ${colonia.name}, oportunidad`,
      price,
      deposit: price,
      description: `Oportunidad en ${colonia.name}. Se pide el depósito antes de la visita para apartar.`,
    },
  };
}

export function catalogSource(): ListingSource {
  const byColonia = new Map<string, SourceListing[]>();
  COLONIAS.forEach((colonia, ci) => {
    const listings = Array.from({ length: 7 }, (_, j) => build(colonia, ci, j));
    if (ci % 3 === 0) listings.push(duplicateOf(listings[1], ci));
    if (ci % 4 === 0) listings.push(baitOf(colonia, ci));
    byColonia.set(`${colonia.alcaldia}|${colonia.name}`, listings);
  });

  return {
    label: "catálogo de muestra",
    colonias: () => COLONIAS.map(({ base: _base, ...colonia }) => colonia),
    search: async (colonia) =>
      structuredClone(byColonia.get(`${colonia.alcaldia}|${colonia.name}`) ?? []),
  };
}
