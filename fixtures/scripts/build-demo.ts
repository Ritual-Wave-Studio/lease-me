// Genera fixtures/mission-demo.json: una misión completa con datos inventados.
// Los números de cada carta se calculan con las reglas de @leaseme/shared, así el fixture
// siempre es coherente con ellas. Correr con: npm run build -w fixtures
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  commuteScore,
  comparablePrice,
  entryCost,
  haversineMeters,
  matchScore,
  mustCheck,
  nearbyScore,
  niceScore,
  priceScore,
  trafficLevel,
  walkMinutes,
  worstAnchor,
  zoneFor,
  type AgentId,
  type Anchor,
  type Card,
  type ChipFacts,
  type ChipId,
  type Commute,
  type Criteria,
  type Discarded,
  type Evidence,
  type Listing,
  type MissionEvent,
  type Poi,
  type PoiCategory,
  type Zones,
} from "@leaseme/shared";

const MISSION_ID = "demo";

const anchors: Anchor[] = [
  { id: "a1", label: "Trabajo", kind: "work", lat: 19.428, lng: -99.163, arriveAt: "09:00", mode: "car" },
  { id: "a2", label: "Casa de Dani", kind: "partner", lat: 19.35, lng: -99.162, arriveAt: "08:30", mode: "transit" },
];

const criteria: Criteria = {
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

const rect = (w: number, s: number, e: number, n: number): number[][] => [
  [w, s],
  [e, s],
  [e, n],
  [w, n],
  [w, s],
];
const GOLD = rect(-99.185, 19.368, -99.15, 19.402);
const zones: Zones = {
  gold: { type: "MultiPolygon", coordinates: [[GOLD]] },
  blue: {
    type: "MultiPolygon",
    coordinates: [[rect(-99.2, 19.345, -99.13, 19.416), [...GOLD].reverse()]],
  },
  approximateAnchorIds: ["a2"],
};

const CHIP_LABEL: Record<ChipId, string> = {
  pet_small: "mascota chica",
  pet_large: "mascota grande",
  furnished: "amueblado",
  parking: "estacionamiento",
  terrace: "terraza o jardín",
  elevator: "elevador o planta baja",
  no_aval: "sin aval",
};

const QUESTION: Record<string, string> = {
  pet_small: "¿Aceptan una mascota chica?",
  terrace: "¿Tiene terraza o algún espacio exterior?",
  maintenance: "¿Cuánto es el mantenimiento y qué incluye?",
  deposit: "¿De cuánto es el depósito?",
  no_aval: "¿Piden aval o aceptan póliza jurídica?",
};

const QUESTION_EN: Record<string, string> = {
  pet_small: "Do you accept a small pet?",
  terrace: "Does it have a terrace or any outdoor space?",
  maintenance: "How much is the maintenance fee and what does it include?",
  deposit: "How much is the deposit?",
  no_aval: "Do you require a guarantor, or do you accept a legal policy?",
};

interface Seed {
  n: number;
  title: string;
  colonia: string;
  price: number;
  maintenance?: number;
  deposit?: number;
  m2: number;
  baths: number;
  parking: number;
  lat: number;
  lng: number;
  car: [minutes: number, freeFlow: number];
  transit: number;
  facts: Partial<ChipFacts>;
  quotes: Partial<Record<ChipId, string>>;
  median: Card["median"];
  mapLooksGold: boolean;
  publisher: "particular" | "inmobiliaria";
  daysAgo: number;
  near: PoiCategory[];
  far: PoiCategory[];
}

const seeds: Seed[] = [
  {
    n: 1, title: "Departamento con balcón cerca de Parque Hundido", colonia: "Del Valle Centro",
    price: 18000, maintenance: 1200, deposit: 18000, m2: 68, baths: 1, parking: 1, lat: 19.386, lng: -99.167,
    car: [24, 17], transit: 26,
    facts: { pet_small: "yes", parking: "yes", terrace: "no" },
    quotes: { pet_small: "Se aceptan mascotas pequeñas", parking: "Un cajón de estacionamiento techado", terrace: "Sin terraza, balcón tipo francés" },
    median: { amount: 17500, scope: "colonia" }, mapLooksGold: true, publisher: "inmobiliaria", daysAgo: 3,
    near: ["shop", "transit", "park", "pharmacy", "school", "gym", "food"], far: ["pet", "hospital", "mall"],
  },
  {
    n: 2, title: "Depa remodelado con roof garden privado", colonia: "Narvarte Poniente",
    price: 16500, maintenance: 800, deposit: 16500, m2: 62, baths: 1, parking: 1, lat: 19.394, lng: -99.155,
    car: [21, 15], transit: 29,
    facts: { pet_small: "yes", parking: "yes", terrace: "yes" },
    quotes: { pet_small: "Pet friendly", parking: "Incluye un lugar de estacionamiento", terrace: "Roof garden privado de 12 m²" },
    median: { amount: 16000, scope: "colonia" }, mapLooksGold: true, publisher: "particular", daysAgo: 6,
    near: ["shop", "mall", "transit", "park", "pharmacy", "hospital", "gym", "pet", "food"], far: ["school"],
  },
  {
    n: 3, title: "Departamento iluminado a dos cuadras de Insurgentes", colonia: "Nápoles",
    price: 17200, m2: 55, baths: 1, parking: 0, lat: 19.393, lng: -99.176,
    car: [27, 14], transit: 30,
    facts: { parking: "no" },
    quotes: { parking: "No cuenta con estacionamiento" },
    median: { amount: 17000, scope: "alcaldia" }, mapLooksGold: true, publisher: "inmobiliaria", daysAgo: 9,
    near: ["shop", "mall", "transit", "food", "pharmacy", "gym"], far: ["park", "pet", "hospital"],
  },
  {
    n: 4, title: "Depa de dos baños en calle tranquila", colonia: "Del Valle Sur",
    price: 15800, maintenance: 1000, deposit: 15800, m2: 58, baths: 2, parking: 1, lat: 19.372, lng: -99.168,
    car: [30, 18], transit: 19,
    facts: { pet_small: "yes", parking: "yes", terrace: "no" },
    quotes: { pet_small: "Mascotas pequeñas bienvenidas", parking: "Estacionamiento para un auto" },
    median: { amount: 16800, scope: "colonia" }, mapLooksGold: true, publisher: "particular", daysAgo: 2,
    near: ["shop", "park", "food", "pet", "school", "pharmacy"], far: ["transit", "hospital"],
  },
  {
    n: 5, title: "Departamento amplio con terraza cerca del mercado", colonia: "Portales Sur",
    price: 14700, maintenance: 500, deposit: 14700, m2: 64, baths: 1, parking: 1, lat: 19.369, lng: -99.151,
    car: [39, 19], transit: 24,
    facts: { pet_small: "yes", parking: "yes", terrace: "yes" },
    quotes: { pet_small: "Acepta mascotas", parking: "Un cajón de estacionamiento", terrace: "Terraza con lavadero" },
    median: { amount: 14200, scope: "colonia" }, mapLooksGold: true, publisher: "particular", daysAgo: 8,
    near: ["shop", "transit", "food", "pharmacy", "hospital", "pet", "school"], far: ["park", "gym"],
  },
  {
    n: 6, title: "Depa en planta alta con mucha luz", colonia: "Álamos",
    price: 13900, deposit: 13900, m2: 52, baths: 1, parking: 0, lat: 19.398, lng: -99.143,
    car: [23, 16], transit: 41,
    facts: { pet_small: "yes", parking: "no", terrace: "no" },
    quotes: { pet_small: "Se permite una mascota chica" },
    median: null, mapLooksGold: false, publisher: "inmobiliaria", daysAgo: 15,
    near: ["shop", "transit", "park", "school"], far: ["pharmacy", "food", "pet"],
  },
];

const POI_NAME: Record<PoiCategory, string> = {
  shop: "Mercado",
  transit: "Estación de Metrobús",
  park: "Parque",
  mall: "Plaza comercial",
  pharmacy: "Farmacia",
  hospital: "Clínica",
  school: "Primaria",
  gym: "Gimnasio",
  pet: "Veterinaria",
  food: "Café de barrio",
};

const round = (n: number, d: number) => Number(n.toFixed(d));

function pois(seed: Seed): Poi[] {
  // Cercanos: entre 200 y 700 m. Lejanos: alrededor de 1.1 km (más de 10 min a pie).
  const place = (category: PoiCategory, i: number, meters: number): Poi => {
    const angle = (i * 67 + seed.n * 23) * (Math.PI / 180);
    const lat = round(seed.lat + (meters / 111000) * Math.cos(angle), 4);
    const lng = round(seed.lng + (meters / 104900) * Math.sin(angle), 4);
    return {
      category,
      name: `${POI_NAME[category]} ${seed.colonia}`,
      lat,
      lng,
      walkMin: walkMinutes(haversineMeters({ lat: seed.lat, lng: seed.lng }, { lat, lng })),
    };
  };
  return [
    ...seed.near.map((c, i) => place(c, i, 220 + ((i * 130 + seed.n * 40) % 480))),
    ...seed.far.map((c, i) => place(c, i + 7, 1100 + i * 90)),
  ];
}

const hhmm = (total: number) =>
  `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

function commutes(seed: Seed): Commute[] {
  const [car, free] = seed.car;
  const [work, partner] = anchors;
  const carTrip = (direction: "to" | "from", minutes: number, departAt: string): Commute => ({
    anchorId: work.id,
    mode: "car",
    direction,
    departAt,
    minutes,
    freeFlowMinutes: free,
    trafficLevel: trafficLevel(minutes, free)!,
  });
  return [
    carTrip("to", car, hhmm(toMinutes(work.arriveAt) - car)),
    carTrip("from", car + 4, "18:30"),
    { anchorId: partner.id, mode: "transit", direction: "to", departAt: hhmm(toMinutes(partner.arriveAt) - seed.transit), minutes: seed.transit },
    { anchorId: partner.id, mode: "transit", direction: "from", departAt: "18:30", minutes: seed.transit + 3 },
  ];
}

function buildCard(seed: Seed): Card {
  const listing: Listing = {
    id: `l${seed.n}`,
    source: `portal_${((seed.n - 1) % 4) + 1}`,
    sourceId: `demo-${seed.n}`,
    url: `https://example.com/anuncio/${seed.n}`,
    title: seed.title,
    price: seed.price,
    m2: seed.m2,
    beds: 2,
    baths: seed.baths,
    parking: seed.parking,
    lat: seed.lat,
    lng: seed.lng,
    colonia: seed.colonia,
    alcaldia: "Benito Juárez",
    photos: [],
    description: `${seed.title}. ${seed.m2} m², 2 recámaras, ${seed.baths} ${seed.baths === 1 ? "baño" : "baños"}. Colonia ${seed.colonia}.`,
    publishedAt: `2026-12-${String(10 - Math.min(seed.daysAgo, 9)).padStart(2, "0")}`,
    publisher: seed.publisher,
    ...(seed.maintenance !== undefined ? { maintenance: seed.maintenance } : {}),
    ...(seed.deposit !== undefined ? { deposit: seed.deposit } : {}),
  };

  const facts: ChipFacts = {
    pet_small: "no_dice",
    pet_large: "no_dice",
    furnished: "no_dice",
    parking: "no_dice",
    terrace: "no_dice",
    elevator: "no_dice",
    no_aval: "no_dice",
    ...seed.facts,
  };
  const asked = (Object.keys(criteria.chips) as ChipId[]).filter((id) => criteria.chips[id] !== "off");
  const evidence: Evidence[] = [
    { field: "price", value: String(seed.price), quote: `Renta mensual $${seed.price.toLocaleString("en-US")}` },
    { field: "maintenance", value: seed.maintenance !== undefined ? String(seed.maintenance) : "no_dice" },
    { field: "deposit", value: seed.deposit !== undefined ? String(seed.deposit) : "no_dice" },
    { field: "no_aval", value: "no_dice" },
    ...asked.map((id): Evidence => ({
      field: id,
      value: facts[id],
      ...(seed.quotes[id] ? { quote: seed.quotes[id] } : {}),
    })),
  ];

  const trips = commutes(seed);
  const worst = worstAnchor(trips)!;
  const zone = zoneFor(worst.minutes, criteria.idealMin, criteria.maxMin);
  if (zone === "out") throw new Error(`La carta ${seed.n} queda fuera de zona`);
  const places = pois(seed);
  const { excluded, pending } = mustCheck(criteria.chips, facts);
  if (excluded) throw new Error(`La carta ${seed.n} no cumple un indispensable`);

  const matchParts = {
    commute: round(commuteScore(worst.minutes, criteria.idealMin, criteria.maxMin), 4),
    price: round(priceScore(comparablePrice(listing), criteria.maxPrice, seed.median?.amount ?? null), 4),
    nearby: round(nearbyScore(places), 4),
    nice: round(niceScore(criteria.chips, facts), 4),
  };

  const questionKeys = [
    ...pending,
    ...asked.filter((id) => criteria.chips[id] === "nice" && facts[id] === "no_dice"),
    ...(seed.maintenance === undefined ? ["maintenance"] : []),
    ...(seed.deposit === undefined ? ["deposit"] : []),
    "no_aval",
  ];
  const questions = questionKeys.map((k) => QUESTION[k]);
  const worstLabel = anchors.find((a) => a.id === worst.anchorId)!.label;
  const message =
    `Hola, vi su anuncio del departamento en ${seed.colonia} de $${seed.price.toLocaleString("en-US")} al mes y me interesa. ` +
    `Antes de agendar una visita quisiera confirmar: ${questions.join(" ")} ` +
    `¿Podría verlo este sábado? Gracias.`;
  const messageEn =
    `Hello, I saw your listing for the apartment in ${seed.colonia} at $${seed.price.toLocaleString("en-US")} a month and I am interested. ` +
    `Before scheduling a visit I would like to confirm: ${questionKeys.map((k) => QUESTION_EN[k]).join(" ")} ` +
    `Could I see it this Saturday? Thank you.`;
  const cumple = asked.filter((id) => facts[id] === "yes").map((id) => CHIP_LABEL[id]);

  return {
    id: `c${seed.n}`,
    listing,
    evidence,
    check: { status: "ok", reasons: [] },
    commutes: trips,
    pois: places,
    zone,
    zoneShifted: seed.mapLooksGold && zone === "blue",
    match: matchScore(matchParts),
    matchParts,
    pending,
    median: seed.median,
    entryCost: entryCost(listing),
    why:
      `Queda a ${worst.minutes} min de ${worstLabel}, tu trayecto más largo.` +
      (cumple.length ? ` Cumple con ${cumple.join(" y ")}.` : "") +
      (pending.length ? ` Falta confirmar ${pending.map((id) => CHIP_LABEL[id]).join(" y ")}.` : ""),
    message,
    messageEn,
    questions,
  };
}

const cards = seeds.map(buildCard);

const discarded: Discarded[] = [
  { listingId: "l7", title: "Depa de 2 recámaras en Del Valle a $7,500", status: "suspicious", reason: "Cuesta 57% menos que la mediana de la colonia y pide el depósito antes de la visita." },
  { listingId: "l8", title: "Departamento con balcón cerca de Parque Hundido", status: "duplicate", reason: "Es el mismo anuncio que ya salió en otro portal: misma colonia, precio y m²." },
  { listingId: "l9", title: "Loft nuevo en Santa Fe", status: "out_of_zone", reason: "Queda a 58 min de tu ancla Trabajo." },
  { listingId: "l10", title: "Depa en Narvarte Oriente, edificio sin mascotas", status: "must_not_met", reason: "El anuncio dice que no acepta mascotas y lo marcaste como indispensable." },
];

// --- Eventos ---------------------------------------------------------------

type EventBody = MissionEvent extends infer E ? (E extends MissionEvent ? Pick<E, "agent" | "type" | "payload"> : never) : never;
const timeline: { at: number; body: EventBody }[] = [];
const push = (at: number, body: EventBody) => timeline.push({ at, body });
const status = (at: number, agent: AgentId, s: "working" | "done", count: number, note?: string) =>
  push(at, { agent, type: "agent_status", payload: { status: s, count, ...(note ? { note } : {}) } });

const found = [
  ...cards.map((c) => ({ listingId: c.listing.id, source: c.listing.source, title: c.listing.title })),
  ...discarded.map((d, i) => ({ listingId: d.listingId, source: `portal_${(i % 4) + 1}`, title: d.title })),
].sort((a, b) => Number(a.listingId.slice(1)) % 4 - Number(b.listingId.slice(1)) % 4);

push(0, { agent: "orchestrator", type: "mission_started", payload: { colonias: [...new Set(seeds.map((s) => s.colonia))] } });
status(600, "orchestrator", "done", 6, "Armé el plan: 6 colonias entre tu zona dorada y tu zona azul.");
status(1200, "explorer", "working", 0, "Buscando en 4 portales.");
found.forEach((f, i) => {
  push(2000 + i * 700, { agent: "explorer", type: "listing_found", payload: f });
  status(2100 + i * 700, "explorer", "working", i + 1);
});
status(9400, "explorer", "done", found.length, `Encontré ${found.length} anuncios que cumplen recámaras, baños y presupuesto.`);

status(9800, "reader", "working", 0, "Leyendo cada anuncio y guardando la cita de cada dato.");
found.forEach((_, i) => status(10400 + i * 600, "reader", "working", i + 1));
status(16600, "reader", "done", found.length, "Leí los 10 anuncios. Lo que no dicen queda como pregunta para el mensaje.");

status(17000, "verifier", "working", 0, "Comparando precios contra la mediana y buscando duplicados.");
push(18200, { agent: "verifier", type: "listing_discarded", payload: discarded[0] });
status(18300, "verifier", "working", 4);
push(19600, { agent: "verifier", type: "listing_discarded", payload: discarded[1] });
status(21000, "verifier", "done", 10, "8 anuncios pasaron. Descarté uno sospechoso y uno duplicado.");

status(21400, "commutes", "working", 0, "Midiendo trayectos en hora pico a Trabajo y a Casa de Dani.");
status(21500, "neighborhood", "working", 0, "Buscando qué hay a 10 minutos a pie de cada depa.");
status(24000, "commutes", "working", 4);
status(24200, "neighborhood", "working", 4);
push(25400, { agent: "commutes", type: "listing_discarded", payload: discarded[2] });
status(27800, "commutes", "done", 8, "Medí ida y regreso de 8 depas. Uno quedó fuera por tiempo.");
status(28200, "neighborhood", "done", 7, "Ubiqué súper, plazas, transporte, parques, farmacias, clínicas, escuelas, gimnasios, veterinarias y cafés.");

status(28600, "curator", "working", 0, "Calculando el match y armando las cartas.");
push(29400, { agent: "curator", type: "listing_discarded", payload: discarded[3] });
[...cards]
  .sort((a, b) => a.match - b.match)
  .forEach((card, i) => {
    push(30400 + i * 1400, { agent: "curator", type: "card_ready", payload: { card } });
    status(30500 + i * 1400, "curator", "working", i + 1);
  });
status(38600, "curator", "done", cards.length, "6 cartas listas: 4 en zona dorada y 2 en zona azul.");
push(39200, { agent: "curator", type: "mission_done", payload: { cards: cards.length, discarded: discarded.length } });

const events = timeline
  .sort((a, b) => a.at - b.at)
  .map(({ at, body }, i) => ({ missionId: MISSION_ID, seq: i + 1, at, ...body }) as MissionEvent);

const demo = {
  anchors,
  criteria,
  zones,
  events,
  result: { missionId: MISSION_ID, status: "done" as const, cards, discarded },
};

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "mission-demo.json");
writeFileSync(out, JSON.stringify(demo, null, 2) + "\n");
console.log(`mission-demo.json: ${cards.length} cartas, ${discarded.length} descartados, ${events.length} eventos`);
for (const c of cards) console.log(c.id, c.zone, c.match, JSON.stringify(c.matchParts));
