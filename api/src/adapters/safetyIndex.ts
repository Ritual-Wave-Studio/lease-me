import { readFileSync } from "node:fs";
import type { Safety, SafetyLevel } from "@leaseme/shared";
import { inMultiPolygon } from "../geo";
import type { LatLng, SafetyProvider } from "../ports";

/** Formato compacto del archivo api/data/seguridad-colonias.json. */
export interface SafetyData {
  fuente: string;
  /** Trimestres que cuenta, como "2024-T1". */
  periodo: string[];
  delitos: string;
  cortes: { media: number; alta: number };
  colonias: {
    c: string;
    a: string;
    /** Delitos del periodo. */
    n: number;
    /** Habitantes. */
    p: number;
    /** Delitos por cada 10 mil habitantes; nulo si casi no vive nadie ahí. */
    r: number | null;
    l: SafetyLevel | null;
    /** Polígonos con sus huecos, [lng, lat]. */
    g: number[][][][];
  }[];
}

const FILE = new URL("../../data/seguridad-colonias.json", import.meta.url);

export function loadSafety(): SafetyData {
  return JSON.parse(readFileSync(FILE, "utf8")) as SafetyData;
}

function periodLabel(periodo: string[]): string {
  const years = [...new Set(periodo.map((p) => p.slice(0, 4)))];
  return years.length === 1 && periodo.length === 4 ? years[0] : `${periodo[0]} a ${periodo.at(-1)}`;
}

/** Seguridad por colonia desde los datos abiertos de la Fiscalía de la CDMX. */
export function safetyIndex(data: SafetyData = loadSafety()): SafetyProvider {
  const period = periodLabel(data.periodo);
  const colonias = data.colonias.map((c) => {
    const lngs = c.g.flatMap((poly) => poly[0].map((pt) => pt[0]));
    const lats = c.g.flatMap((poly) => poly[0].map((pt) => pt[1]));
    return {
      ...c,
      shape: { type: "MultiPolygon", coordinates: c.g } as GeoJSON.MultiPolygon,
      box: [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)],
    };
  });
  return {
    label: "Fiscalía CDMX (datos abiertos)",
    at(point: LatLng): Safety | null {
      // Algunas colonias se enciman: se usa la primera que tenga tasa.
      const hit = colonias.find(
        (c) =>
          c.l !== null &&
          c.r !== null &&
          point.lng >= c.box[0] &&
          point.lat >= c.box[1] &&
          point.lng <= c.box[2] &&
          point.lat <= c.box[3] &&
          inMultiPolygon(point, c.shape),
      );
      if (!hit || hit.l === null || hit.r === null) return null;
      return {
        level: hit.l,
        colonia: hit.c,
        alcaldia: hit.a,
        crimes: hit.n,
        ratePer10k: hit.r,
        period,
        crimeTypes: data.delitos,
        source: data.fuente,
      };
    },
  };
}
