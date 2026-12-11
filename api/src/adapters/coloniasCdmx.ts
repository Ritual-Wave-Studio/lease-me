// Colonias de la CDMX donde buscar anuncios, sacadas del mismo archivo de seguridad
// (polígonos de colonias del IECM con su población).
import type { Colonia } from "../ports";
import type { SafetyData } from "./safetyIndex";

const ALCALDIAS: Record<string, string> = {
  "ALVARO OBREGON": "Álvaro Obregón",
  AZCAPOTZALCO: "Azcapotzalco",
  "BENITO JUAREZ": "Benito Juárez",
  COYOACAN: "Coyoacán",
  CUAJIMALPA: "Cuajimalpa",
  "CUAJIMALPA DE MORELOS": "Cuajimalpa",
  CUAUHTEMOC: "Cuauhtémoc",
  "GUSTAVO A. MADERO": "Gustavo A. Madero",
  "GUSTAVO A MADERO": "Gustavo A. Madero",
  IZTACALCO: "Iztacalco",
  IZTAPALAPA: "Iztapalapa",
  "LA MAGDALENA CONTRERAS": "La Magdalena Contreras",
  "MAGDALENA CONTRERAS": "La Magdalena Contreras",
  "MIGUEL HIDALGO": "Miguel Hidalgo",
  "MILPA ALTA": "Milpa Alta",
  TLAHUAC: "Tláhuac",
  TLALPAN: "Tlalpan",
  "VENUSTIANO CARRANZA": "Venustiano Carranza",
  XOCHIMILCO: "Xochimilco",
};

/** Con menos habitantes casi no hay anuncios: no vale una búsqueda. */
const MIN_POPULATION = 1000;
/** Las colonias conocidas por sus rentas van antes que cualquier otra. */
const KNOWN_BONUS = 10_000_000;

const plain = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

const titleCase = (text: string) => text.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());

/** Centro aproximado: el promedio de los vértices del anillo exterior más largo. */
function center(g: number[][][][]): { lat: number; lng: number } {
  const ring = g.map((polygon) => polygon[0]).sort((a, b) => b.length - a.length)[0];
  const points = ring.slice(0, -1).length > 0 ? ring.slice(0, -1) : ring;
  const lng = points.reduce((sum, p) => sum + p[0], 0) / points.length;
  const lat = points.reduce((sum, p) => sum + p[1], 0) / points.length;
  return { lat, lng };
}

/**
 * Colonias pobladas de la CDMX, cada una con prioridad = habitantes. Las de `known`
 * (las del catálogo, con mercado de rentas conocido) llevan su nombre con acentos y van primero.
 * Con skipHigh no entran las de incidencia alta.
 */
export function coloniasCdmx(data: SafetyData, known: Colonia[], opts: { skipHigh?: boolean } = {}): Colonia[] {
  const knownBy = new Map(known.map((c) => [`${plain(c.name)}|${plain(c.alcaldia)}`, c]));
  const out: Colonia[] = [];
  const matched = new Set<Colonia>();
  // Conocidas que solo aparecieron en polígonos altos saltados: no se agregan al final.
  const skippedKnown = new Set<Colonia>();
  for (const c of data.colonias) {
    if (c.p < MIN_POPULATION || c.g.length === 0) continue;
    const alcaldia = ALCALDIAS[c.a.toUpperCase()] ?? titleCase(c.a);
    if (opts.skipHigh && c.l === "alta") {
      // Tampoco entra como conocida: queda marcada para no agregarla al final.
      const skipped = knownBy.get(`${plain(c.c)}|${plain(alcaldia)}`);
      if (skipped) skippedKnown.add(skipped);
      continue;
    }
    // Una colonia conocida toma el lugar de un solo polígono, aunque el archivo repita el nombre.
    const found = knownBy.get(`${plain(c.c)}|${plain(alcaldia)}`);
    const match = found && !matched.has(found) ? found : undefined;
    if (match) matched.add(match);
    out.push({
      name: match?.name ?? c.c,
      alcaldia,
      ...center(c.g),
      priority: c.p + (match ? KNOWN_BONUS : 0),
      ...(c.l === "alta" ? { highCrime: true } : {}),
    });
  }
  for (const c of known) if (!matched.has(c) && !skippedKnown.has(c)) out.push({ ...c, priority: KNOWN_BONUS });
  return out;
}
