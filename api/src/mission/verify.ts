import { comparablePrice, medianFor, type Discarded } from "@leaseme/shared";
import type { SourceListing } from "../ports";

const SUSPICIOUS_BELOW = 0.6; // menos del 60% de la mediana
const ADVANCE_PAYMENT = /antes de (la )?visita|antes de visitar|anticipo/i;

export interface Issue {
  status: Extract<Discarded["status"], "suspicious" | "duplicate">;
  reason: string;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Revisa todos los anuncios leídos. Duplicado: misma colonia, precio y m² en otro portal.
 * Sospechoso: muy por debajo de la mediana (calculada ya sin duplicados) o pide dinero antes de la visita.
 */
export function verify(read: SourceListing[]): { unique: SourceListing[]; issues: Map<string, Issue> } {
  const issues = new Map<string, Issue>();
  const firstSeen = new Map<string, string>();
  const unique: SourceListing[] = [];

  for (const item of read) {
    const l = item.listing;
    const key = `${l.alcaldia}|${l.colonia}|${l.price}|${l.m2}`;
    const source = firstSeen.get(key);
    if (source !== undefined && source !== l.source) {
      issues.set(l.id, {
        status: "duplicate",
        reason: "Es el mismo anuncio que ya salió en otro portal: misma colonia, precio y m².",
      });
      continue;
    }
    if (source === undefined) firstSeen.set(key, l.source);
    unique.push(item);
  }

  const all = unique.map((item) => item.listing);
  for (const { listing } of unique) {
    const reasons: string[] = [];
    const median = medianFor(listing, all);
    if (median && comparablePrice(listing) < SUSPICIOUS_BELOW * median.amount) {
      const percent = Math.round((1 - comparablePrice(listing) / median.amount) * 100);
      const scope = median.scope === "colonia" ? "colonia" : "alcaldía";
      reasons.push(`cuesta ${percent}% menos que la mediana de la ${scope}`);
    }
    if (ADVANCE_PAYMENT.test(listing.description)) reasons.push("pide dinero antes de la visita");
    if (reasons.length > 0) {
      issues.set(listing.id, { status: "suspicious", reason: `${capitalize(reasons.join(" y "))}.` });
    }
  }
  return { unique, issues };
}
