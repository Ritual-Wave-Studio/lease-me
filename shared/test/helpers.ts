import type { Card, Commute, Listing } from "../src/types";

export const listing = (over: Partial<Listing> = {}): Listing => ({
  id: "l1",
  source: "portal_1",
  sourceId: "1",
  url: "https://example.com/anuncio/1",
  title: "Depa",
  price: 18000,
  m2: 60,
  beds: 2,
  baths: 1,
  lat: 19.38,
  lng: -99.17,
  colonia: "Del Valle",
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
  why: "",
  message: "",
  questions: [],
  ...over,
});
