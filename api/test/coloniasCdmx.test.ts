import { describe, expect, it } from "vitest";
import { coloniasCdmx } from "../src/adapters/coloniasCdmx";
import { loadSafety, type SafetyData } from "../src/adapters/safetyIndex";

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
  fuente: "prueba",
  periodo: ["2024-T1"],
  delitos: "robos",
  cortes: { media: 40, alta: 100 },
  colonias: [
    { c: "Pueblo Grande", a: "TLALPAN", n: 10, p: 30000, r: 3, l: "baja", g: [square(-99.16, 19.29)] },
    { c: "Napoles", a: "BENITO JUAREZ", n: 10, p: 9000, r: 11, l: "baja", g: [square(-99.176, 19.393)] },
    { c: "Plazuela", a: "ALVARO OBREGON", n: 0, p: 300, r: null, l: null, g: [square(-99.23, 19.3)] },
  ],
};

describe("coloniasCdmx", () => {
  it("da nombre, alcaldía con acentos y centro de cada colonia, sin las casi deshabitadas", () => {
    const list = coloniasCdmx(data, []);
    expect(list.map((c) => c.name)).toEqual(["Pueblo Grande", "Napoles"]);
    expect(list[0]).toMatchObject({ alcaldia: "Tlalpan" });
    expect(list[1].alcaldia).toBe("Benito Juárez");
    expect(list[0].lat).toBeCloseTo(19.29, 3);
    expect(list[0].lng).toBeCloseTo(-99.16, 3);
  });

  it("las colonias conocidas por sus rentas van primero y con su nombre bien escrito; después, las más pobladas", () => {
    const list = coloniasCdmx(data, [{ name: "Nápoles", alcaldia: "Benito Juárez", lat: 19.393, lng: -99.176 }]);
    const napoles = list.find((c) => c.alcaldia === "Benito Juárez")!;
    const pueblo = list.find((c) => c.name === "Pueblo Grande")!;
    expect(napoles.name).toBe("Nápoles");
    expect(napoles.priority!).toBeGreaterThan(pueblo.priority!);
    expect(pueblo.priority).toBe(30000);
  });

  it("si el archivo trae dos polígonos con el nombre de una colonia conocida, solo uno toma su lugar", () => {
    const twice: SafetyData = { ...data, colonias: [...data.colonias, { ...data.colonias[1], p: 2000, g: [square(-99.18, 19.39)] }] };
    const list = coloniasCdmx(twice, [{ name: "Nápoles", alcaldia: "Benito Juárez", lat: 19.393, lng: -99.176 }]);
    expect(list.filter((c) => c.name === "Nápoles")).toHaveLength(1);
    expect(list.filter((c) => (c.priority ?? 0) > 1_000_000)).toHaveLength(1);
  });

  it("una colonia conocida que el archivo nombra distinto se agrega tal cual, con prioridad de conocida", () => {
    const roma = { name: "Roma Norte", alcaldia: "Cuauhtémoc", lat: 19.418, lng: -99.162 };
    const list = coloniasCdmx(data, [roma]);
    expect(list.find((c) => c.name === "Roma Norte")).toMatchObject({ ...roma });
    expect(list.find((c) => c.name === "Roma Norte")!.priority!).toBeGreaterThan(30000);
  });

  it("con el archivo real da más de mil colonias de la CDMX", () => {
    expect(coloniasCdmx(loadSafety(), []).length).toBeGreaterThan(1000);
  });

  it("con skipHigh deja fuera las colonias de incidencia alta, también las conocidas", () => {
    const withHigh: SafetyData = {
      ...data,
      colonias: [...data.colonias, { c: "Movida", a: "CUAUHTEMOC", n: 900, p: 6000, r: 150, l: "alta", g: [square(-99.13, 19.43)] }],
    };
    const known = [{ name: "Movida", alcaldia: "Cuauhtémoc", lat: 19.43, lng: -99.13 }];
    expect(coloniasCdmx(withHigh, known).map((c) => c.name)).toContain("Movida");
    expect(coloniasCdmx(withHigh, known, { skipHigh: true }).map((c) => c.name)).not.toContain("Movida");
  });

  it("con skipHigh, un polígono alto con el nombre de una conocida no le quita su lugar a otro polígono bajo", () => {
    const twice: SafetyData = {
      ...data,
      colonias: [
        ...data.colonias,
        { c: "Doble", a: "CUAUHTEMOC", n: 900, p: 6000, r: 150, l: "alta", g: [square(-99.13, 19.43)] },
        { c: "Doble", a: "CUAUHTEMOC", n: 10, p: 6000, r: 5, l: "baja", g: [square(-99.12, 19.44)] },
      ],
    };
    const known = [{ name: "Doble", alcaldia: "Cuauhtémoc", lat: 19.44, lng: -99.12 }];
    const list = coloniasCdmx(twice, known, { skipHigh: true }).filter((c) => c.name === "Doble");
    expect(list).toHaveLength(1);
    expect(list[0]!.priority!).toBeGreaterThan(6000);
  });

  it("marca las colonias de incidencia alta para que el usuario pueda evitarlas", () => {
    const withHigh: SafetyData = {
      ...data,
      colonias: [...data.colonias, { c: "Movida", a: "CUAUHTEMOC", n: 900, p: 6000, r: 150, l: "alta", g: [square(-99.13, 19.43)] }],
    };
    const list = coloniasCdmx(withHigh, []);
    expect(list.find((c) => c.name === "Movida")?.highCrime).toBe(true);
    expect(list.find((c) => c.name === "Napoles")?.highCrime).toBeFalsy();
  });
});
