import { describe, expect, it } from "vitest";
import { loadSafety, safetyIndex, type SafetyData } from "../src/adapters/safetyIndex";

const square = (lng: number, lat: number, d = 0.01) => [
  [
    [lng - d, lat - d],
    [lng + d, lat - d],
    [lng + d, lat + d],
    [lng - d, lat + d],
    [lng - d, lat - d],
  ],
];

const data: SafetyData = {
  fuente: "Fuente de prueba",
  periodo: ["2024-T1", "2024-T2", "2024-T3", "2024-T4"],
  delitos: "robos y lesiones",
  cortes: { media: 40, alta: 100 },
  colonias: [
    { c: "Tranquila", a: "BENITO JUAREZ", n: 10, p: 5000, r: 20, l: "baja", g: [square(-99.16, 19.39)] },
    { c: "Movida", a: "CUAUHTEMOC", n: 900, p: 6000, r: 1500, l: "alta", g: [square(-99.13, 19.43)] },
    { c: "Despoblada", a: "CUAUHTEMOC", n: 50, p: 100, r: null, l: null, g: [square(-99.1, 19.45)] },
  ],
};

describe("safetyIndex", () => {
  it("encuentra la colonia del punto y da su nivel con los números que lo sostienen", () => {
    expect(safetyIndex(data).at({ lat: 19.392, lng: -99.161 })).toEqual({
      level: "baja",
      colonia: "Tranquila",
      alcaldia: "BENITO JUAREZ",
      crimes: 10,
      ratePer10k: 20,
      period: "2024",
      crimeTypes: "robos y lesiones",
      source: "Fuente de prueba",
    });
    expect(safetyIndex(data).at({ lat: 19.43, lng: -99.13 })?.level).toBe("alta");
  });

  it("fuera de toda colonia conocida no inventa nada", () => {
    expect(safetyIndex(data).at({ lat: 19.6, lng: -99.0 })).toBeNull();
  });

  it("una colonia casi sin habitantes no tiene tasa: no se califica", () => {
    expect(safetyIndex(data).at({ lat: 19.45, lng: -99.1 })).toBeNull();
  });

  it("si dos colonias se enciman y una no tiene tasa, usa la que sí", () => {
    const overlap: SafetyData = {
      ...data,
      colonias: [
        { c: "Sin tasa", a: "X", n: 1, p: 10, r: null, l: null, g: [square(-99.16, 19.39)] },
        { c: "Con tasa", a: "X", n: 30, p: 5000, r: 60, l: "media", g: [square(-99.16, 19.39)] },
      ],
    };
    expect(safetyIndex(overlap).at({ lat: 19.39, lng: -99.16 })?.colonia).toBe("Con tasa");
  });

  it("un punto dentro de un hueco de la colonia no toma sus números", () => {
    const withHole: SafetyData = {
      ...data,
      colonias: [{ c: "Dona", a: "X", n: 30, p: 5000, r: 60, l: "media", g: [[...square(-99.16, 19.39), ...square(-99.16, 19.39, 0.002)]] }],
    };
    expect(safetyIndex(withHole).at({ lat: 19.39, lng: -99.16 })).toBeNull();
    expect(safetyIndex(withHole).at({ lat: 19.397, lng: -99.16 })?.colonia).toBe("Dona");
  });

  it("el archivo incluido trae las colonias de la CDMX con su periodo", () => {
    const real = loadSafety();
    expect(real.colonias.length).toBeGreaterThan(1500);
    expect(real.periodo).toHaveLength(4);
    // Un punto de la colonia Del Valle (Benito Juárez).
    expect(safetyIndex(real).at({ lat: 19.3852, lng: -99.1667 })?.alcaldia).toBe("BENITO JUAREZ");
  });
});
