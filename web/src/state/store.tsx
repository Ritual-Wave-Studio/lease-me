import { createContext, useContext, useReducer, type Dispatch, type ReactNode } from "react";
import type {
  Anchor,
  Card,
  ChipId,
  ChipState,
  Criteria,
  Discarded,
  MissionEvent,
  Zones,
} from "@leaseme/shared";

export type Step = "lugares" | "ficha" | "mision" | "cartas" | "expediente";
export type Lang = "es" | "en";
export type MissionStatus = "idle" | "running" | "paused" | "done" | "error";

export interface MissionState {
  id: string | null;
  status: MissionStatus;
  events: MissionEvent[];
  cards: Card[];
  discarded: Discarded[];
  error: string | null;
}

export interface State {
  step: Step;
  lang: Lang;
  anchors: Anchor[];
  criteria: Criteria;
  zones: Zones | null;
  mission: MissionState;
  liked: string[];
  dismissed: string[];
  selectedCardId: string | null;
  duel: { a: string; b: string } | null;
}

export type Action =
  | { type: "go"; step: Step }
  | { type: "setLang"; lang: Lang }
  | { type: "addAnchor"; anchor: Anchor }
  | { type: "updateAnchor"; anchor: Anchor }
  | { type: "removeAnchor"; id: string }
  | { type: "setCriteria"; patch: Partial<Criteria> }
  | { type: "cycleChip"; chip: ChipId }
  | { type: "setZones"; zones: Zones | null }
  | { type: "missionStarted"; id: string }
  | { type: "missionEvent"; event: MissionEvent }
  | { type: "missionReset" }
  | { type: "setMissionStatus"; status: MissionStatus; error?: string }
  | { type: "like"; cardId: string }
  | { type: "dismiss"; cardId: string }
  | { type: "select"; cardId: string | null }
  | { type: "cardUpdated"; card: Card }
  | { type: "openDuel"; a: string; b: string }
  | { type: "closeDuel" };

const MAX_COMMUTE_CAP = 60;
const MIN_GAP = 5;
const NEXT_CHIP: Record<ChipState, ChipState> = { off: "nice", nice: "must", must: "off" };

const emptyMission: MissionState = {
  id: null,
  status: "idle",
  events: [],
  cards: [],
  discarded: [],
  error: null,
};

export const initialState: State = {
  step: "lugares",
  lang: "es",
  anchors: [],
  criteria: {
    maxPrice: 20000,
    beds: 1,
    baths: 1,
    minM2: 40,
    idealMin: 30,
    maxMin: 45,
    chips: {
      pet_small: "off",
      pet_large: "off",
      furnished: "off",
      parking: "off",
      terrace: "off",
      elevator: "off",
      no_aval: "off",
    },
  },
  zones: null,
  mission: emptyMission,
  liked: [],
  dismissed: [],
  selectedCardId: null,
  duel: null,
};

function withCommuteLimits(criteria: Criteria): Criteria {
  const idealMin = Math.min(criteria.idealMin, MAX_COMMUTE_CAP - MIN_GAP);
  let maxMin = Math.min(criteria.maxMin, MAX_COMMUTE_CAP);
  if (maxMin <= idealMin) maxMin = idealMin + MIN_GAP;
  return { ...criteria, idealMin, maxMin };
}

function applyEvent(mission: MissionState, event: MissionEvent): MissionState {
  if (mission.events.some((e) => e.seq === event.seq)) {
    // Al repetir la misión los eventos ya vistos no se duplican, pero el final sí vuelve a contar.
    if (event.type === "mission_done") return { ...mission, status: "done" };
    if (event.type === "mission_error") return { ...mission, status: "error", error: event.payload.message };
    return mission;
  }
  const next = { ...mission, events: [...mission.events, event] };
  switch (event.type) {
    case "card_ready":
      return { ...next, cards: [...mission.cards, event.payload.card] };
    case "listing_discarded":
      return { ...next, discarded: [...mission.discarded, event.payload] };
    case "mission_done":
      return { ...next, status: "done" };
    case "mission_error":
      return { ...next, status: "error", error: event.payload.message };
    default:
      return next;
  }
}

/** Hay cartas que ver: la misión terminó, o falló pero alcanzó a entregar alguna. */
export const canSeeCards = (mission: MissionState) =>
  mission.cards.length > 0 && (mission.status === "done" || mission.status === "error");

const without = (list: string[], id: string) => list.filter((x) => x !== id);

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "go":
      return { ...state, step: action.step };
    case "setLang":
      return { ...state, lang: action.lang };
    case "addAnchor":
      return { ...state, anchors: [...state.anchors, action.anchor] };
    case "updateAnchor":
      return {
        ...state,
        anchors: state.anchors.map((a) => (a.id === action.anchor.id ? action.anchor : a)),
      };
    case "removeAnchor":
      return { ...state, anchors: state.anchors.filter((a) => a.id !== action.id) };
    case "setCriteria":
      return { ...state, criteria: withCommuteLimits({ ...state.criteria, ...action.patch }) };
    case "cycleChip":
      return {
        ...state,
        criteria: {
          ...state.criteria,
          chips: { ...state.criteria.chips, [action.chip]: NEXT_CHIP[state.criteria.chips[action.chip]] },
        },
      };
    case "setZones":
      return { ...state, zones: action.zones };
    case "missionStarted":
      return {
        ...state,
        mission: { ...emptyMission, id: action.id, status: "running" },
        liked: [],
        dismissed: [],
        selectedCardId: null,
        duel: null,
      };
    case "missionEvent":
      return { ...state, mission: applyEvent(state.mission, action.event) };
    case "missionReset":
      return {
        ...state,
        mission: { ...emptyMission, id: state.mission.id, status: "running" },
        liked: [],
        dismissed: [],
        selectedCardId: null,
        duel: null,
      };
    case "setMissionStatus":
      return {
        ...state,
        mission: { ...state.mission, status: action.status, error: action.error ?? null },
      };
    case "cardUpdated":
      return {
        ...state,
        mission: { ...state.mission, cards: state.mission.cards.map((c) => (c.id === action.card.id ? action.card : c)) },
      };
    case "like":
      return {
        ...state,
        liked: state.liked.includes(action.cardId)
          ? without(state.liked, action.cardId)
          : [...state.liked, action.cardId],
        dismissed: without(state.dismissed, action.cardId),
      };
    case "dismiss":
      return {
        ...state,
        dismissed: state.dismissed.includes(action.cardId)
          ? state.dismissed
          : [...state.dismissed, action.cardId],
        liked: without(state.liked, action.cardId),
      };
    case "select":
      return { ...state, selectedCardId: action.cardId };
    case "openDuel":
      return { ...state, duel: { a: action.a, b: action.b } };
    case "closeDuel":
      return { ...state, duel: null };
  }
}

const StoreContext = createContext<{ state: State; dispatch: Dispatch<Action> } | null>(null);

export function StoreProvider({ children, initial }: { children: ReactNode; initial?: State }) {
  const [state, dispatch] = useReducer(reducer, initial ?? initialState);
  return <StoreContext.Provider value={{ state, dispatch }}>{children}</StoreContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore necesita un StoreProvider");
  return store;
}
