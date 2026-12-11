import {
  commuteScore,
  comparablePrice,
  entryCost,
  matchScore,
  mustCheck,
  nearbyScore,
  niceScore,
  priceScore,
  worstAnchor,
  zoneFor,
  type Anchor,
  type Card,
  type ChipFacts,
  type ChipId,
  type Commute,
  type Criteria,
  type Evidence,
  type Poi,
} from "@leaseme/shared";
import type { SourceListing } from "../ports";

export const CHIP_LABEL: Record<ChipId, string> = {
  pet_small: "mascota chica",
  pet_large: "mascota grande",
  furnished: "amueblado",
  parking: "estacionamiento",
  terrace: "terraza o jardín",
  elevator: "elevador o planta baja",
  no_aval: "sin aval",
};

type QuestionKey = ChipId | "maintenance" | "deposit";

const QUESTION: Record<QuestionKey, [es: string, en: string]> = {
  pet_small: ["¿Aceptan una mascota chica?", "Do you accept a small pet?"],
  pet_large: ["¿Aceptan una mascota grande?", "Do you accept a large pet?"],
  furnished: ["¿Se renta amueblado?", "Is it furnished?"],
  parking: ["¿Incluye estacionamiento?", "Does it include parking?"],
  terrace: ["¿Tiene terraza o algún espacio exterior?", "Does it have a terrace or any outdoor space?"],
  elevator: [
    "¿El edificio tiene elevador o el depa está en planta baja?",
    "Does the building have an elevator, or is it on the ground floor?",
  ],
  maintenance: [
    "¿Cuánto es el mantenimiento y qué incluye?",
    "How much is the maintenance fee and what does it include?",
  ],
  deposit: ["¿De cuánto es el depósito?", "How much is the deposit?"],
  no_aval: [
    "¿Piden aval o aceptan póliza jurídica?",
    "Do you require a guarantor, or do you accept a legal policy?",
  ],
};

const CHIPS = Object.keys(CHIP_LABEL) as ChipId[];
const round4 = (n: number) => Number(n.toFixed(4));
const money = (n: number) => `$${n.toLocaleString("en-US")}`;
const list = (items: string[]) => items.join(" y ");

/** Lo que el anuncio no dice queda como "no_dice". */
export function chipFacts(partial: Partial<ChipFacts>): ChipFacts {
  return Object.fromEntries(CHIPS.map((id) => [id, partial[id] ?? "no_dice"])) as ChipFacts;
}

export interface CardInput {
  source: SourceListing;
  anchors: Anchor[];
  criteria: Criteria;
  commutes: Commute[];
  pois: Poi[];
  median: Card["median"];
  /** El anuncio cae dentro de la zona dorada pintada en el mapa. */
  mapLooksGold: boolean;
}

/** Arma la carta de un anuncio que ya pasó zona e indispensables. El número lo deciden las reglas compartidas. */
export function buildCard(input: CardInput): Card {
  const { source, anchors, criteria, commutes, pois, median } = input;
  const { listing, quotes } = source;
  const facts = chipFacts(source.facts);
  const worst = worstAnchor(commutes);
  if (!worst) throw new Error(`El anuncio ${listing.id} no tiene trayectos`);
  const zone = zoneFor(worst.minutes, criteria.idealMin, criteria.maxMin);
  if (zone === "out") throw new Error(`El anuncio ${listing.id} queda fuera de zona`);

  const asked = CHIPS.filter((id) => criteria.chips[id] !== "off");
  const { pending } = mustCheck(criteria.chips, facts);

  const evidence: Evidence[] = [
    { field: "price", value: String(listing.price), quote: `Renta mensual ${money(listing.price)}` },
    { field: "maintenance", value: listing.maintenance !== undefined ? String(listing.maintenance) : "no_dice" },
    { field: "deposit", value: listing.deposit != null ? String(listing.deposit) : "no_dice" },
    ...[...new Set<ChipId>([...asked, "no_aval"])].map(
      (id): Evidence => ({
        field: id,
        value: facts[id],
        ...(quotes[id] ? { quote: quotes[id] } : {}),
      }),
    ),
  ];

  const matchParts = {
    commute: round4(commuteScore(worst.minutes, criteria.idealMin, criteria.maxMin)),
    price: round4(priceScore(comparablePrice(listing), criteria.maxPrice, median?.amount ?? null)),
    nearby: round4(nearbyScore(pois)),
    nice: round4(niceScore(criteria.chips, facts)),
  };

  const questionKeys: QuestionKey[] = [
    ...pending,
    ...asked.filter((id) => criteria.chips[id] === "nice" && facts[id] === "no_dice" && id !== "no_aval"),
    ...(listing.maintenance === undefined ? (["maintenance"] as const) : []),
    ...(listing.deposit == null ? (["deposit"] as const) : []),
    ...(facts.no_aval === "no_dice" && !pending.includes("no_aval") ? (["no_aval"] as const) : []),
  ];
  const questions = questionKeys.map((k) => QUESTION[k][0]);
  const ask = (lang: 0 | 1, lead: string) =>
    questionKeys.length ? `${lead} ${questionKeys.map((k) => QUESTION[k][lang]).join(" ")} ` : "";
  const message =
    `Hola, vi su anuncio del departamento en ${listing.colonia} de ${money(listing.price)} al mes y me interesa. ` +
    ask(0, "Antes de agendar una visita quisiera confirmar:") +
    `¿Podría verlo este sábado? Gracias.`;
  const messageEn =
    `Hello, I saw your listing for the apartment in ${listing.colonia} at ${money(listing.price)} a month and I am interested. ` +
    ask(1, "Before scheduling a visit I would like to confirm:") +
    `Could I see it this Saturday? Thank you.`;

  const worstLabel = anchors.find((a) => a.id === worst.anchorId)?.label ?? "tu lugar más lejano";
  const meets = asked.filter((id) => facts[id] === "yes").map((id) => CHIP_LABEL[id]);

  return {
    id: `c-${listing.id}`,
    listing,
    evidence,
    check: { status: "ok", reasons: [] },
    commutes,
    pois,
    zone,
    zoneShifted: input.mapLooksGold && zone === "blue",
    match: matchScore(matchParts),
    matchParts,
    pending,
    median,
    entryCost: entryCost(listing),
    why:
      `Queda a ${worst.minutes} min de ${worstLabel}, tu trayecto más largo.` +
      (meets.length ? ` Cumple con ${list(meets)}.` : "") +
      (pending.length ? ` Falta confirmar ${list(pending.map((id) => CHIP_LABEL[id]))}.` : ""),
    message,
    messageEn,
    questions,
  };
}
