import type { CardDetails } from "./detail";
import {
  comparablePrice,
  medianFor,
  mustCheck,
  trafficLevel,
  worstAnchor,
  zoneFor,
  type AgentId,
  type Anchor,
  type Card,
  type ChipId,
  type Commute,
  type Discarded,
  type MissionEvent,
  type Poi,
} from "@leaseme/shared";
import { inMultiPolygon, toHHMM, toMinutes } from "../geo";
import type {
  Colonia,
  ListingSource,
  MissionRecord,
  MissionStore,
  PoiProvider,
  RouteProvider,
  SourceListing,
  Verifier,
  SafetyProvider,
  ZoneProvider,
  RentedListings,
  ListingArchive,
} from "../ports";
import { buildCard, chipFacts, CHIP_LABEL } from "./card";
import { verify } from "./verify";

const RETURN_DEPART_AT = "18:30";
const DEFAULT_MAX_CANDIDATES = 150;
/** Si lo guardado da al menos esto, no se buscan colonias nuevas (salvo "buscar otras"). */
const ENOUGH_FROM_CACHE = 20;
/** Colonias doradas guardadas que se vuelven a buscar por misión, para ver anuncios nuevos. */
const MAX_REFRESH = 5;
/** Las primeras doradas se refrescan con 24 h; las demás doradas con 48 h. Las azules no. */
const TOP_GOLD = 5;
const REFRESH_TOP_MS = 24 * 3_600_000;
const REFRESH_REST_MS = 48 * 3_600_000;
/** Con al menos tantos anuncios vistos y ninguno en el presupuesto, la colonia no se vuelve a buscar. */
const MIN_SEEN_TO_SKIP = 5;
/** Cuántas colonias de la zona se revisan en el caché. */
const MAX_CACHE_CHECK = 80;
/** Pasado este número de eventos ya no se espera entre uno y otro: con 100 cartas sería eterno. */
const PACED_EVENTS = 150;
/** Cartas que se entregan por zona: las de mejor match. */
const DEFAULT_MAX_PER_ZONE = 50;
const DEFAULT_TIMEOUT_MS = 120_000;

export interface MissionDeps {
  store: MissionStore;
  source: ListingSource;
  routes: RouteProvider;
  pois: PoiProvider;
  zones: ZoneProvider;
  /** Seguridad por colonia. Sin uno, las cartas salen sin ese dato. */
  safety?: SafetyProvider;
  /** Verificador a usar. Sin uno, las reglas locales de duplicados y sospechosos. */
  verifier?: Verifier;
  /** Archivo de anuncios por colonia: se guarda lo encontrado y se saltan colonias sin nada en el presupuesto. */
  archive?: ListingArchive;
  now?: () => number;
  /** Pausa antes de cada evento, para que la misión se pueda seguir en pantalla. */
  pace?: () => Promise<void>;
  log?: (error: unknown) => void;
  /** Tope de anuncios a los que se les miden trayectos. */
  maxCandidates?: number;
  /** Cartas por zona (dorada y azul). Por omisión 20. */
  maxPerZone?: number;
  /** Plazo de toda la misión. Al vencer termina en error. */
  timeoutMs?: number;
  /** No leer la página de cada anuncio en la misión: se lee al abrir la carta (readCardDetail). */
  detailsOnDemand?: boolean;
  /** Dónde guardar lo necesario para completar una carta después. */
  details?: CardDetails;
  /** Anuncios que alguien marcó como rentados: no se ofrecen. */
  rented?: RentedListings;
}

type EventBody = MissionEvent extends infer E
  ? E extends MissionEvent
    ? Pick<E, "agent" | "type" | "payload">
    : never
  : never;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Reparte por turnos entre colonias, para que el tope no se lo lleve la primera. */
function interleave<T>(groups: T[][]): T[] {
  const out: T[] = [];
  for (let i = 0; groups.some((g) => i < g.length); i++) {
    for (const g of groups) if (i < g.length) out.push(g[i]);
  }
  return out;
}

async function measure(routes: RouteProvider, item: SourceListing, anchors: Anchor[]): Promise<Commute[]> {
  const home = { lat: item.listing.lat, lng: item.listing.lng };
  const trips: Commute[] = [];
  for (const anchor of anchors) {
    const to = await routes.route({ from: home, to: anchor, mode: anchor.mode, arriveAt: anchor.arriveAt });
    const from = await routes.route({ from: anchor, to: home, mode: anchor.mode, departAt: RETURN_DEPART_AT });
    const legs = [
      { direction: "to" as const, r: to, departAt: toHHMM(toMinutes(anchor.arriveAt) - to.minutes) },
      { direction: "from" as const, r: from, departAt: RETURN_DEPART_AT },
    ];
    for (const { direction, r, departAt } of legs) {
      const level = anchor.mode === "car" ? trafficLevel(r.minutes, r.freeFlowMinutes) : null;
      trips.push({
        anchorId: anchor.id,
        mode: anchor.mode,
        direction,
        departAt,
        minutes: r.minutes,
        ...(level && r.freeFlowMinutes !== undefined
          ? { freeFlowMinutes: r.freeFlowMinutes, trafficLevel: level }
          : {}),
      });
    }
  }
  return trips;
}

/**
 * Corre una misión completa y deja cada paso como evento en el almacén.
 * Nunca lanza: si algo falla, la misión termina con un evento de error.
 */
export async function runMission(deps: MissionDeps, record: MissionRecord): Promise<void> {
  const { store, source, routes } = deps;
  const { missionId, anchors, criteria } = record;
  const now = deps.now ?? Date.now;
  const startedAt = now();
  let seq = 0;

  let ended = false;
  const append = (body: EventBody) => {
    seq += 1;
    if (body.type === "mission_done" || body.type === "mission_error") ended = true;
    store.append({ missionId, seq, at: Math.max(0, now() - startedAt), ...body } as MissionEvent);
  };
  const emit = async (body: EventBody) => {
    if (seq < PACED_EVENTS) await deps.pace?.();
    if (ended) throw new Error("La misión ya terminó"); // venció el plazo: se abandona el trabajo
    append(body);
  };
  const status = (agent: AgentId, s: "working" | "done", count: number, note?: string) =>
    emit({ agent, type: "agent_status", payload: { status: s, count, ...(note ? { note } : {}) } });
  const discard = (agent: AgentId, item: SourceListing, st: Discarded["status"], reason: string) =>
    emit({
      agent,
      type: "listing_discarded",
      payload: { listingId: item.listing.id, title: item.listing.title, status: st, reason },
    });

  let discardedCount = 0;
  const work = async () => {
    // Orquestador: qué colonias tocan las zonas.
    const zones = await deps.zones.zones(anchors, criteria.idealMin, criteria.maxMin);
    // Si el usuario pidió evitar colonias muy violentas, ni se buscan.
    const all = source.colonias().filter((c) => !(criteria.avoidHighCrime && c.highCrime));
    // Mitad y mitad entre la zona dorada y la azul (si una no alcanza, la otra llena), por prioridad.
    const byPriority = (list: Colonia[]) => [...list].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
    const goldColonias = byPriority(all.filter((c) => inMultiPolygon(c, zones.gold)));
    const blueColonias = byPriority(all.filter((c) => !inMultiPolygon(c, zones.gold) && inMultiPolygon(c, zones.blue)));
    const ordered = interleave([goldColonias, blueColonias]);
    const limit = source.maxColonias ?? all.length;
    // Primero todo lo guardado de la zona (no cuesta); las colonias nuevas, hasta el tope.
    // Se revisan las primeras de la zona por prioridad, no las cientos que puede tocar una isócrona.
    const checked = ordered.slice(0, MAX_CACHE_CHECK);
    let cachedFlags = checked.map(() => false);
    let ages: (number | null)[] = checked.map(() => null);
    try {
      if (source.cachedAges) {
        const got = await source.cachedAges(checked, criteria);
        if (got.length === checked.length) {
          ages = got;
          cachedFlags = got.map((a) => a !== null);
        }
      } else if (source.cachedAmong) {
        const flags = await source.cachedAmong(checked, criteria);
        if (flags.length === checked.length) cachedFlags = flags;
      }
    } catch (error) {
      deps.log?.(error);
    }
    const cachedColonias = checked.filter((_, i) => cachedFlags[i]);
    // Doradas guardadas hace rato: se vuelven a buscar para no perder anuncios nuevos.
    const goldRank = new Map(goldColonias.map((c, i) => [c, i]));
    const refreshColonias = checked
      .filter((c, i) => {
        const rank = goldRank.get(c);
        const age = ages[i];
        if (rank === undefined || age === null || age === undefined) return false;
        return age > (rank < TOP_GOLD ? REFRESH_TOP_MS : REFRESH_REST_MS);
      })
      .slice(0, MAX_REFRESH);
    // Colonias donde ya se vieron varios anuncios y ninguno entra en el presupuesto: no se paga por buscarlas.
    let pricey = new Set<Colonia>();
    const notCached = ordered.filter((c) => !cachedColonias.includes(c));
    if (deps.archive) {
      const pool = notCached.slice(0, MAX_CACHE_CHECK);
      try {
        const floors = await deps.archive.priceFloor(pool);
        pricey = new Set(pool.filter((_, i) => {
          const f = floors[i];
          return f !== null && f !== undefined && f.count >= MIN_SEEN_TO_SKIP && f.min > criteria.maxPrice;
        }));
      } catch (error) {
        deps.log?.(error);
      }
    }
    const freshColonias = notCached.filter((c) => !pricey.has(c)).slice(0, limit);
    const colonias = source.cachedAmong || source.cachedAges ? [...cachedColonias, ...freshColonias] : ordered.slice(0, limit);
    await emit({ agent: "orchestrator", type: "mission_started", payload: { colonias: colonias.map((c) => c.name), zoneColonias: ordered.length } });
    if (colonias.length === 0) {
      await status("orchestrator", "done", 0, "Tus zonas no tocan ninguna colonia donde sé buscar. Prueba subir el trayecto máximo o mover un lugar.");
      await emit({ agent: "curator", type: "mission_done", payload: { cards: 0, discarded: 0 } });
      return;
    }
    await status("orchestrator", "done", colonias.length, `Armé el plan: ${plural(colonias.length, "colonia", "colonias")} entre tu zona dorada y tu zona azul.`);
    if (pricey.size > 0) {
      const names = [...pricey].map((c) => c.name);
      const shown = names.slice(0, 5).join(", ") + (names.length > 5 ? ` y ${names.length - 5} más` : "");
      await status("orchestrator", "done", colonias.length, `No busco en ${shown}: ahí no he visto nada dentro de tu presupuesto.`);
    }

    // Explorador: lee todo lo de cada colonia y se queda con lo que cumple lo básico.
    await status("explorer", "working", 0, `Buscando en ${plural(colonias.length, "colonia", "colonias")}. Fuente: ${source.label}.`);
    // Un portal puede devolver el mismo anuncio al buscar en dos colonias vecinas: cuenta una vez.
    // Lo que el usuario ya vio cuenta como visto desde el principio.
    const seen = new Set<string>(criteria.excludeListingIds ?? []);
    const fits = (item: SourceListing) =>
      item.listing.beds >= criteria.beds &&
      item.listing.baths >= criteria.baths &&
      item.listing.m2 >= criteria.minM2 &&
      comparablePrice(item.listing) <= criteria.maxPrice;
    const searchOne = async (colonia: Colonia) => {
      const group = await source.search(colonia, criteria);
      // Todo lo encontrado queda en el archivo; si falla, la misión sigue.
      if (deps.archive && group.length > 0) await deps.archive.record(group, colonia).catch((error) => deps.log?.(error));
      return group;
    };
    const searchAll = async (list: Colonia[]) =>
      (await Promise.all(list.map(searchOne))).map((group) =>
        group.filter((item) => !seen.has(item.listing.id) && seen.add(item.listing.id)),
      );
    const usesCache = Boolean(source.cachedAmong || source.cachedAges);
    // Lo que trae un refresco y no estaba en lo guardado de esa colonia es nuevo.
    const newIds = new Set<string>();
    if (refreshColonias.length > 0) {
      await status("explorer", "working", 0, `Buscando novedades en ${plural(refreshColonias.length, "colonia dorada", "colonias doradas")} que guardé hace más de un día.`);
    }
    const refreshOne = async (colonia: Colonia) => {
      const old = new Set((await source.search(colonia, criteria)).map((i) => i.listing.id));
      try {
        const group = await source.search(colonia, criteria, { refresh: true });
        for (const item of group) if (!old.has(item.listing.id)) newIds.add(item.listing.id);
        if (deps.archive && group.length > 0) await deps.archive.record(group, colonia).catch((error) => deps.log?.(error));
        return group;
      } catch (error) {
        deps.log?.(error);
        return source.search(colonia, criteria);
      }
    };
    const seenFilter = (groups: SourceListing[][]) =>
      groups.map((group) => group.filter((item) => !seen.has(item.listing.id) && seen.add(item.listing.id)));
    let byColonia = usesCache
      ? seenFilter(await Promise.all(cachedColonias.map((c) => (refreshColonias.includes(c) ? refreshOne(c) : searchOne(c)))))
      : await searchAll(colonias);
    if (refreshColonias.length > 0) {
      await status("explorer", "working", 0, newIds.size > 0 ? `${plural(newIds.size, "anuncio nuevo", "anuncios nuevos")} desde la última vez.` : "Sin anuncios nuevos desde la última vez.");
    }
    let explored = usesCache ? cachedColonias.length : colonias.length;
    if (usesCache) {
      const fromCache = byColonia.flat().filter(fits).length;
      // Solo se paga por colonias nuevas si lo guardado no alcanza o si el usuario pidió otras.
      if (criteria.more || fromCache < ENOUGH_FROM_CACHE) {
        byColonia = [...byColonia, ...(await searchAll(freshColonias))];
        explored += freshColonias.length;
      }
    }
    if (deps.rented) {
      try {
        const gone = await deps.rented.among(byColonia.flat().map((item) => item.listing.id));
        if (gone.size > 0) byColonia = byColonia.map((group) => group.filter((item) => !gone.has(item.listing.id)));
      } catch (error) {
        deps.log?.(error);
      }
    }
    const read = byColonia.flat();
    const fitting = interleave(byColonia.map((group) => group.filter(fits)));
    const candidates = fitting.slice(0, deps.maxCandidates ?? DEFAULT_MAX_CANDIDATES);
    for (const [i, item] of candidates.entries()) {
      const { id, source: portal, title } = item.listing;
      await emit({ agent: "explorer", type: "listing_found", payload: { listingId: id, source: portal, title } });
      await status("explorer", "working", i + 1);
    }
    await status(
      "explorer",
      "done",
      candidates.length,
      `Leí ${plural(read.length, "anuncio", "anuncios")}; ${fitting.length} cumplen recámaras, baños y presupuesto.` +
        (fitting.length > candidates.length ? ` Sigo con ${candidates.length} de ${fitting.length}.` : ""),
    );

    // Trayectos: ida y regreso a cada ancla; lo que pasa del máximo sale antes de gastar en leerlo.
    const outOfZone = (commutes: Commute[]) => {
      const worst = worstAnchor(commutes);
      return !worst || zoneFor(worst.minutes, criteria.idealMin, criteria.maxMin) === "out" ? (worst ?? null) : false;
    };
    const dropOut = async (item: SourceListing, worst: { anchorId: string; minutes: number } | null) => {
      const label = anchors.find((a) => a.id === worst?.anchorId)?.label ?? "";
      discardedCount += 1;
      await discard("commutes", item, "out_of_zone", `Queda a ${worst?.minutes ?? "?"} min de tu ancla ${label}.`);
    };
    await status("commutes", "working", 0, `Midiendo ida y regreso a ${anchors.map((a) => a.label).join(" y ")}. Fuente: ${routes.label}.`);
    let inZone: { item: SourceListing; commutes: Commute[] }[] = [];
    for (const [i, item] of candidates.entries()) {
      const commutes = await measure(routes, item, anchors);
      const out = outOfZone(commutes);
      if (out !== false) await dropOut(item, out);
      else inZone.push({ item, commutes });
      await status("commutes", "working", i + 1);
    }

    // Lector: completa el detalle solo de lo que quedó dentro de tu tiempo, si el buscador sabe hacerlo.
    await status("reader", "working", 0, "Leyendo cada anuncio y guardando la cita de cada dato.");
    let readerNote = deps.detailsOnDemand
      ? "La página de cada anuncio se lee al abrir su carta; mientras, lo que no dice el listado queda como pregunta."
      : "Lo que un anuncio no dice queda como pregunta para el mensaje.";
    let detailed: SourceListing[] | null = null;
    if (source.enrich && !deps.detailsOnDemand && inZone.length > 0) {
      try {
        detailed = await source.enrich(inZone.map(({ item }) => item));
      } catch (error) {
        deps.log?.(error);
        readerNote = "No se pudo leer el detalle de los anuncios: lo que falta queda como pregunta para el mensaje.";
      }
    }
    if (detailed && detailed.length === inZone.length) {
      const next: typeof inZone = [];
      for (const [i, { item, commutes }] of inZone.entries()) {
        const fresh = detailed[i];
        const moved = fresh.listing.lat !== item.listing.lat || fresh.listing.lng !== item.listing.lng;
        if (!moved) {
          next.push({ item: fresh, commutes });
          continue;
        }
        // Con la dirección del anuncio el punto cambió: se vuelve a medir desde ahí.
        let remeasured: Commute[];
        try {
          remeasured = await measure(routes, fresh, anchors);
        } catch (error) {
          // Sin poder medir desde la dirección, el anuncio se queda donde ya estaba medido.
          deps.log?.(error);
          next.push({ item: { ...fresh, listing: { ...fresh.listing, lat: item.listing.lat, lng: item.listing.lng } }, commutes });
          continue;
        }
        const out = outOfZone(remeasured);
        if (out !== false) await dropOut(fresh, out);
        else next.push({ item: fresh, commutes: remeasured });
      }
      inZone = next;
    }
    await status("reader", "done", inZone.length, readerNote);
    await status("commutes", "done", candidates.length, `Medí ${plural(candidates.length, "depa", "depas")}; ${inZone.length} quedan dentro de tu tiempo máximo.`);

    // Verificador: duplicados y sospechosos, contra todo lo leído.
    await status("verifier", "working", 0, "Comparando precios contra la mediana y buscando duplicados.");
    const { unique, issues } = deps.verifier ? await deps.verifier.verify(read) : verify(read);
    const verified: typeof inZone = [];
    for (const entry of inZone) {
      const issue = issues.get(entry.item.listing.id);
      if (!issue) {
        verified.push(entry);
        continue;
      }
      discardedCount += 1;
      await discard("verifier", entry.item, issue.status, issue.reason);
    }
    await status("verifier", "done", inZone.length, `${plural(verified.length, "anuncio pasó", "anuncios pasaron")} la revisión.`);
    inZone = verified;

    // Vecindario: si el servicio no responde, la misión sigue y lo declara.
    await status("neighborhood", "working", 0, `Buscando qué hay a pie de cada depa. Fuente: ${deps.pois.label}.`);
    let places: Poi[][] = inZone.map(() => []);
    let placesNote = "Ubiqué súper, plazas, transporte, parques, farmacias, hospitales, escuelas, gimnasios, mascotas y comida.";
    try {
      const found = await deps.pois.near(inZone.map(({ item }) => ({ lat: item.listing.lat, lng: item.listing.lng })));
      if (found.length === inZone.length) places = found;
    } catch (error) {
      deps.log?.(error);
      placesNote = "El servicio de lugares no respondió: las cartas salen sin lugares cercanos.";
    }
    await status("neighborhood", "done", inZone.length, placesNote);

    // Curador: indispensables, match y cartas.
    await status("curator", "working", 0, "Calculando el match y armando las cartas.");
    const uniqueListings = unique.map((item) => item.listing);
    const cards: Card[] = [];
    // La seguridad es un dato extra: si el índice falla, la carta sale sin él.
    const safetyAt = (p: { lat: number; lng: number }) => {
      try {
        return deps.safety?.at({ lat: p.lat, lng: p.lng }) ?? null;
      } catch (error) {
        deps.log?.(error);
        return null;
      }
    };
    for (const [i, { item, commutes }] of inZone.entries()) {
      const facts = chipFacts(item.facts);
      if (mustCheck(criteria.chips, facts).excluded) {
        const failed = (Object.keys(criteria.chips) as ChipId[]).filter(
          (id) => criteria.chips[id] === "must" && facts[id] === "no",
        );
        discardedCount += 1;
        await discard(
          "curator",
          item,
          "must_not_met",
          `El anuncio dice que no cumple con ${failed.map((id) => CHIP_LABEL[id]).join(" y ")} y lo marcaste como indispensable.`,
        );
        continue;
      }
      const input = {
        source: item,
        anchors,
        criteria,
        commutes,
        pois: places[i],
        median: medianFor(item.listing, uniqueListings),
        mapLooksGold: inMultiPolygon(item.listing, zones.gold),
      };
      const card: Card = { ...buildCard(input), safety: safetyAt(item.listing), ...(newIds.has(item.listing.id) ? { isNew: true } : {}) };
      deps.details?.remember(record.missionId, input, card);
      cards.push(card);
    }
    // Se entregan las mejores de cada zona, hasta el tope por zona.
    const perZone = deps.maxPerZone ?? DEFAULT_MAX_PER_ZONE;
    const best = [...cards].sort((a, b) => b.match - a.match);
    const kept = new Set([
      ...best.filter((c) => c.zone === "gold").slice(0, perZone),
      ...best.filter((c) => c.zone === "blue").slice(0, perZone),
    ]);
    const left = cards.length - kept.size;
    cards.splice(0, cards.length, ...cards.filter((c) => kept.has(c)));
    cards.sort((a, b) => a.match - b.match);
    for (const [i, card] of cards.entries()) {
      await emit({ agent: "curator", type: "card_ready", payload: { card } });
      await status("curator", "working", i + 1);
    }
    const gold = cards.filter((c) => c.zone === "gold").length;
    await status("curator", "done", cards.length, `${plural(cards.length, "carta lista", "cartas listas")}: ${gold} en zona dorada y ${cards.length - gold} en zona azul.` +
        (left > 0 ? ` Me quedé con las ${perZone} mejores de cada zona.` : ""));
    await emit({ agent: "curator", type: "mission_done", payload: { cards: cards.length, discarded: discardedCount, colonias: explored } });
  };

  // Si algo falla o se cuelga, la misión termina en error: nunca se queda "en curso".
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<"timeout">((resolve) => {
    timer = setTimeout(resolve, deps.timeoutMs ?? DEFAULT_TIMEOUT_MS, "timeout");
  });
  const outcome = await Promise.race([
    work().then(
      () => "ok" as const,
      (error) => {
        if (!ended) deps.log?.(error);
        return "failed" as const;
      },
    ),
    deadline,
  ]);
  clearTimeout(timer);
  if (outcome === "timeout") deps.log?.(new Error(`La misión ${missionId} pasó del plazo`));
  if (!ended) {
    try {
      append({
        agent: "orchestrator",
        type: "mission_error",
        payload: { message: "La misión no pudo terminar. Intenta de nuevo." },
      });
    } catch (error) {
      deps.log?.(error);
    }
  }
}
