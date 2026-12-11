import { commuteScore, matchScore, type Commute, type Poi } from "@leaseme/shared";
import { describe, expect, it } from "vitest";
import { buildCard, chipFacts } from "../src/mission/card";
import { anchors, criteria, sample } from "./helpers";

const trips = (carMin: number): Commute[] => [
  { anchorId: "a1", mode: "car", direction: "to", departAt: "08:30", minutes: carMin, freeFlowMinutes: 20, trafficLevel: "heavy" },
  { anchorId: "a1", mode: "car", direction: "from", departAt: "18:30", minutes: carMin + 2, freeFlowMinutes: 20, trafficLevel: "heavy" },
  { anchorId: "a2", mode: "walk", direction: "to", departAt: "06:50", minutes: 10 },
  { anchorId: "a2", mode: "walk", direction: "from", departAt: "18:30", minutes: 10 },
];
const pois: Poi[] = [
  { category: "shop", name: "Súper", lat: 19.39, lng: -99.16, walkMin: 4 },
  { category: "park", name: "Parque", lat: 19.39, lng: -99.16, walkMin: 8 },
  { category: "food", name: "Café", lat: 19.39, lng: -99.16, walkMin: 14 },
];

const build = (over: Parameters<typeof sample>, carMin = 36, extra = {}) =>
  buildCard({
    source: sample(...over),
    anchors,
    criteria,
    commutes: trips(carMin),
    pois,
    median: { amount: 17000, scope: "colonia" },
    mapLooksGold: true,
    ...extra,
  });

describe("chipFacts", () => {
  it("lo que el anuncio no dice queda como no_dice", () => {
    expect(chipFacts({ parking: "yes" })).toMatchObject({ parking: "yes", pet_small: "no_dice", no_aval: "no_dice" });
  });
});

describe("buildCard", () => {
  it("calcula zona y match con las reglas compartidas", () => {
    const card = build([{ price: 17000, maintenance: 1000 }]);
    expect(card.zone).toBe("blue");
    expect(card.zoneShifted).toBe(true);
    expect(card.matchParts.commute).toBeCloseTo(commuteScore(36, 30, 45), 4);
    expect(card.matchParts.nearby).toBeCloseTo(2 / 10, 4);
    expect(card.matchParts.nice).toBe(0.5); // estacionamiento sí, terraza no dice
    expect(card.match).toBe(matchScore(card.matchParts));
    expect(card.median).toEqual({ amount: 17000, scope: "colonia" });
    expect(card.check).toEqual({ status: "ok", reasons: [] });
  });

  it("dentro del ideal es dorada y no cambió de zona", () => {
    const card = build([{}], 25);
    expect(card.zone).toBe("gold");
    expect(card.zoneShifted).toBe(false);
  });

  it("un indispensable que no dice queda pendiente y se vuelve la primera pregunta", () => {
    const card = build([{}, { parking: "yes" }, { parking: "Un cajón" }]);
    expect(card.pending).toEqual(["pet_small"]);
    expect(card.questions[0]).toBe("¿Aceptan una mascota chica?");
    expect(card.why).toContain("Falta confirmar mascota chica");
  });

  it("pregunta lo que el anuncio no dice: deseables, mantenimiento, depósito y aval", () => {
    const card = build([{}]);
    expect(card.questions).toEqual([
      "¿Tiene terraza o algún espacio exterior?",
      "¿Cuánto es el mantenimiento y qué incluye?",
      "¿De cuánto es el depósito?",
      "¿Piden aval o aceptan póliza jurídica?",
    ]);
  });

  it("no pregunta lo que el anuncio ya dice", () => {
    const card = build([
      { maintenance: 900, deposit: 16000 },
      { pet_small: "yes", parking: "yes", terrace: "no", no_aval: "yes" },
      { pet_small: "a", parking: "b", terrace: "c", no_aval: "Sin aval" },
    ]);
    expect(card.questions).toEqual([]);
    expect(card.message).not.toContain("quisiera confirmar");
    expect(card.entryCost).toEqual({ amount: card.listing.price + 16000, estimated: false });
  });

  it("el mensaje nombra la colonia y el precio, y trae traducción", () => {
    const card = build([{ price: 17500 }]);
    expect(card.message).toContain("Narvarte Poniente");
    expect(card.message).toContain("$17,500");
    expect(card.message).toContain("¿Tiene terraza o algún espacio exterior?");
    expect(card.messageEn).toContain("Does it have a terrace or any outdoor space?");
    expect(card.messageEn).toContain("$17,500");
  });

  it("guarda la evidencia de cada dato con su cita", () => {
    const card = build([{ price: 17500, maintenance: 900 }]);
    const byField = Object.fromEntries(card.evidence.map((e) => [e.field, e]));
    expect(byField.price.value).toBe("17500");
    expect(byField.maintenance.value).toBe("900");
    expect(byField.deposit.value).toBe("no_dice");
    expect(byField.pet_small).toMatchObject({ value: "yes", quote: "Se aceptan mascotas pequeñas" });
    expect(byField.terrace.value).toBe("no_dice");
    expect(byField.no_aval.value).toBe("no_dice");
  });

  it("explica el porqué con el trayecto más largo", () => {
    const card = build([{}]);
    expect(card.why).toContain("Queda a 36 min de Trabajo, tu trayecto más largo.");
    expect(card.why).toContain("Cumple con mascota chica y estacionamiento.");
  });
});
