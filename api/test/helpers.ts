import type { Anchor, ChipFacts, ChipId, Criteria, Listing } from "@leaseme/shared";
import type { SourceListing } from "../src/ports";

export const anchors: Anchor[] = [
  { id: "a1", label: "Trabajo", kind: "work", lat: 19.428, lng: -99.163, arriveAt: "09:00", mode: "car" },
  { id: "a2", label: "Gym", kind: "gym", lat: 19.39, lng: -99.17, arriveAt: "07:00", mode: "walk" },
];

export const criteria: Criteria = {
  maxPrice: 20000,
  beds: 2,
  baths: 1,
  minM2: 50,
  idealMin: 30,
  maxMin: 45,
  chips: {
    pet_small: "must",
    pet_large: "off",
    furnished: "off",
    parking: "nice",
    terrace: "nice",
    elevator: "off",
    no_aval: "off",
  },
};

let n = 0;
export function sample(
  over: Partial<Listing> = {},
  facts: Partial<ChipFacts> = { pet_small: "yes", parking: "yes" },
  quotes: Partial<Record<ChipId, string>> = { pet_small: "Se aceptan mascotas pequeñas", parking: "Un cajón" },
): SourceListing {
  n += 1;
  return {
    facts,
    quotes,
    listing: {
      id: `t${n}`,
      source: "muestra_1",
      sourceId: `t-${n}`,
      url: `https://example.com/t/${n}`,
      title: `Depa de prueba ${n}`,
      price: 16000 + n * 10,
      m2: 60 + (n % 7),
      beds: 2,
      baths: 1,
      parking: 1,
      lat: 19.39,
      lng: -99.16,
      colonia: "Narvarte Poniente",
      alcaldia: "Benito Juárez",
      photos: [],
      description: "Depa de prueba.",
      ...over,
    },
  };
}
