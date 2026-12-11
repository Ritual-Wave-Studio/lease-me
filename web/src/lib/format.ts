import { t } from "../i18n";

type Lang = "es" | "en";
const missing = (n: number | undefined | null): n is undefined | null => n == null || !Number.isFinite(n);

/** "$18,000", o "no dice" cuando el anuncio no trae el dato. */
export function money(amount: number | undefined | null, lang: Lang): string {
  if (missing(amount)) return t(lang, "not_stated");
  return `$${Math.round(amount).toLocaleString("en-US")}`;
}

/** "39 min", o "no dice". */
export function minutes(n: number | undefined | null, lang: Lang): string {
  if (missing(n)) return t(lang, "not_stated");
  return t(lang, "minutes", { n: Math.round(n) });
}
