import { en } from "./en";
import { es, type TextKey } from "./es";

export type { TextKey };

const dictionaries: Record<"es" | "en", Record<TextKey, string>> = { es, en };

/** Texto de interfaz en el idioma pedido, con variables {nombre} sustituidas. */
export function t(lang: "es" | "en", key: TextKey, vars: Record<string, string | number> = {}): string {
  return dictionaries[lang][key].replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in vars ? String(vars[name]) : whole,
  );
}
