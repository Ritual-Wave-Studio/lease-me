import type { Anchor, Card, Commute, Listing } from "@leaseme/shared";

export const anchorsDemo: Anchor[] = [
  { id: "a1", label: "Trabajo", kind: "work", lat: 19.43, lng: -99.2, arriveAt: "09:00", mode: "car" },
  { id: "a2", label: "Casa de Dani", kind: "other", lat: 19.36, lng: -99.16, arriveAt: "08:30", mode: "transit" },
];

export const listing = (over: Partial<Listing> = {}): Listing => ({
  id: "l1",
  source: "portal_1",
  sourceId: "1",
  url: "https://example.com/anuncio/1",
  title: "Depa luminoso",
  price: 18000,
  m2: 60,
  beds: 2,
  baths: 1,
  lat: 19.38,
  lng: -99.17,
  colonia: "Del Valle Centro",
  alcaldia: "Benito Juárez",
  photos: [],
  description: "",
  ...over,
});

export const commute = (over: Partial<Commute> = {}): Commute => ({
  anchorId: "a1",
  mode: "car",
  direction: "to",
  departAt: "08:30",
  minutes: 22,
  ...over,
});

export const card = (over: Partial<Card> = {}): Card => ({
  id: "c1",
  listing: listing(),
  evidence: [],
  check: { status: "ok", reasons: [] },
  commutes: [commute()],
  pois: [],
  zone: "gold",
  zoneShifted: false,
  match: 80,
  matchParts: { commute: 1, price: 0.5, nearby: 0.5, nice: 1 },
  pending: [],
  median: null,
  entryCost: { amount: 36000, estimated: true },
  why: "Queda a 22 min de Trabajo.",
  message: "Hola, me interesa el departamento.",
  questions: [],
  ...over,
});
