import { useState } from "react";
import { POI_CATEGORIES, type Card, type PoiCategory } from "@leaseme/shared";
import { CardView } from "../components/CardView";
import { HandList } from "../components/HandList";
import { MapView, type MapPin } from "../components/MapView";
import { t } from "../i18n";
import { misDepasPrompt } from "../lib/deska";
import type { MissionClient } from "../data/missionClient";
import { useStore } from "../state/store";

type MapMode = "walk" | "commutes";

const PORTALS: Record<string, string> = {
  inmuebles24: "Inmuebles24",
  vivanuncios: "Vivanuncios",
  pincali: "Pincali",
  lamudi: "Lamudi",
  trovit: "Trovit",
  facebook: "Facebook Marketplace",
};
type ZoneFilter = "all" | "gold" | "blue";

/** Orden de la mano: doradas antes que azules y, dentro de cada zona, mayor match primero. */
const byHand = (a: Card, b: Card) =>
  a.zone === b.zone ? b.match - a.match : a.zone === "gold" ? -1 : 1;

export function Cartas({
  client,
  deska,
}: {
  client?: Partial<Pick<MissionClient, "getCardDetail" | "markRented" | "startMission">>;
  /** Dentro del panel Leaseme de Deska: la API, para pasar las cartas al panel Mis depas. */
  deska?: { apiUrl: string };
} = {}) {
  const { state, dispatch } = useStore();
  const { mission, anchors, zones, liked, dismissed, lang } = state;
  const [mapMode, setMapMode] = useState<MapMode>("walk");
  const [hidden, setHidden] = useState<PoiCategory[]>([]);
  const [pickingRival, setPickingRival] = useState(false);
  const [zoneFilter, setZoneFilter] = useState<ZoneFilter>("all");
  // Cuántas colonias de la zona se exploraron (guardadas más las buscadas ahora).
  const started = mission.events.find((e) => e.type === "mission_started");
  const done = mission.events.find((e) => e.type === "mission_done");
  const zoneTotal = started?.type === "mission_started" ? started.payload.zoneColonias : undefined;
  const exploredN = done?.type === "mission_done" ? done.payload.colonias : undefined;
  const explored = zoneTotal !== undefined && exploredN !== undefined ? { n: exploredN, total: zoneTotal } : null;

  const inHand = mission.cards.filter((c) => !dismissed.includes(c.id)).sort(byHand);
  const visible = zoneFilter === "all" ? inHand : inHand.filter((c) => c.zone === zoneFilter);
  const count = (zone: ZoneFilter) => (zone === "all" ? inHand.length : inHand.filter((c) => c.zone === zone).length);
  const selected = visible.find((c) => c.id === state.selectedCardId) ?? visible[0] ?? null;
  // La página del anuncio (cuesta) se lee solo al pedirla o al dar Me gusta, una vez por carta.
  const [reading, setReading] = useState<Record<string, "loading" | "done">>({});
  const readDetail = (cardId: string) => {
    const getDetail = client?.getCardDetail;
    if (!getDetail || !mission.id || reading[cardId]) return;
    setReading((r) => ({ ...r, [cardId]: "loading" }));
    getDetail(mission.id, cardId)
      .then((card) => {
        dispatch({ type: "cardUpdated", card });
        setReading((r) => ({ ...r, [cardId]: "done" }));
      })
      .catch(() => {
        // Sin detalle, la carta se queda con lo que traía el listado y se puede reintentar.
        setReading(({ [cardId]: _, ...rest }) => rest);
      });
  };
  // Dentro de Deska: pedido para que un agente pase las 5 de mayor match a Mis depas.
  const handoff = deska && mission.id ? misDepasPrompt({ apiUrl: deska.apiUrl, missionId: mission.id, top: 5 }) : null;
  const [searchingMore, setSearchingMore] = useState(false);
  const searchMore = async () => {
    if (!client?.startMission || searchingMore) return;
    setSearchingMore(true);
    const seenIds = [...mission.cards.map((c) => c.listing.id), ...mission.discarded.map((d) => d.listingId)];
    try {
      const { missionId } = await client.startMission(anchors, { ...state.criteria, more: true, excludeListingIds: [...new Set(seenIds)] });
      dispatch({ type: "missionStarted", id: missionId });
      dispatch({ type: "go", step: "mision" });
    } catch {
      setSearchingMore(false);
    }
  };
  const select = (id: string) => {
    setPickingRival(false);
    dispatch({ type: "select", cardId: id });
  };

  if (mission.cards.length === 0) {
    return (
      <section className="empty">
        <h2>{t(lang, "no_cards")}</h2>
        <p className="muted">{t(lang, "zero_cards")}</p>
        {mission.discarded.length > 0 && (
          <>
            <h3>{t(lang, "discarded_title")}</h3>
            <ul className="list">
              {mission.discarded.map((d) => (
                <li key={d.listingId} className="box">
                  <strong>{d.title}</strong>
                  <div className="muted small">{d.reason}</div>
                </li>
              ))}
            </ul>
          </>
        )}
        <button type="button" className="btn btn--primary" onClick={() => dispatch({ type: "go", step: "ficha" })}>
          {t(lang, "adjust_brief")}
        </button>
      </section>
    );
  }

  const anchorPins: MapPin[] = anchors.map((a) => ({
    id: a.id,
    lat: a.lat,
    lng: a.lng,
    label: a.label,
    kind: "anchor",
  }));
  const cardPins: MapPin[] =
    mapMode === "commutes"
      ? visible.map((c, i) => ({
          id: c.id,
          lat: c.listing.lat,
          lng: c.listing.lng,
          label: String(i + 1),
          kind: "card",
          active: c.id === selected?.id,
        }))
      : selected
        ? [{ id: selected.id, lat: selected.listing.lat, lng: selected.listing.lng, label: String(selected.match), kind: "card", active: true }]
        : [];
  const poiPins: MapPin[] =
    mapMode === "walk" && selected
      ? selected.pois
          .filter((p) => !hidden.includes(p.category))
          .map((p, i) => ({ id: `poi-${i}-${p.name}`, lat: p.lat, lng: p.lng, label: p.name, kind: "poi" }))
      : [];
  const rivals = inHand.filter((c) => c.id !== selected?.id);

  return (
    <>
      <aside className="hand">
        <p className="eyebrow">{t(lang, "hand")}</p>
        <div className="seg" role="group" aria-label={t(lang, "zone_filter")}>
          {(["all", "gold", "blue"] as const).map((zone) => (
            <button key={zone} type="button" aria-pressed={zoneFilter === zone} onClick={() => setZoneFilter(zone)}>
              {t(lang, zone === "all" ? "zone_all" : zone === "gold" ? "zone_gold" : "zone_blue")} ({count(zone)})
            </button>
          ))}
        </div>
        {zoneFilter === "blue" && count("blue") === 0 && (
          <div className="notice notice--warn">
            <p>{t(lang, "no_blue_cards")}</p>
            <button type="button" className="btn" onClick={() => dispatch({ type: "go", step: "lugares" })}>
              {t(lang, "raise_max_commute")}
            </button>
          </div>
        )}
        {explored && <p className="muted small">{t(lang, "colonias_explored", explored)}</p>}
        <HandList cards={visible} selectedId={selected?.id ?? null} liked={liked} lang={lang} onSelect={select} />
        {client?.startMission && (
          <button type="button" className="btn" disabled={searchingMore} onClick={() => void searchMore()}>
            {t(lang, "search_more")}
          </button>
        )}
        {handoff && (
          <div className="deska-handoff small">
            <span className="eyebrow">{t(lang, "deska_handoff")}</span>
            <span className="muted">{t(lang, "deska_handoff_hint")}</span>
            <textarea
              readOnly
              rows={4}
              value={handoff}
              aria-label={t(lang, "deska_handoff")}
              onFocus={(e) => e.currentTarget.select()}
            />
          </div>
        )}
        <button
          type="button"
          className="btn btn--primary push-down"
          disabled={liked.length === 0}
          onClick={() => dispatch({ type: "go", step: "expediente" })}
        >
          {t(lang, "go_dossier", { n: liked.length })}
        </button>
      </aside>

      <section className="stage">
        {selected ? (
          <>
            <CardView card={selected} allCards={mission.cards} anchors={anchors} lang={lang} />
            <div className="row actions">
              <a className="btn" href={selected.listing.url} target="_blank" rel="noopener noreferrer">
                {PORTALS[selected.listing.source]
                  ? t(lang, "see_on", { portal: PORTALS[selected.listing.source] })
                  : t(lang, "see_original")}
              </a>
              {client?.getCardDetail && (
                <button
                  type="button"
                  className="btn"
                  disabled={Boolean(reading[selected.id])}
                  onClick={() => readDetail(selected.id)}
                >
                  {t(lang, reading[selected.id] === "done" ? "detail_done" : reading[selected.id] === "loading" ? "detail_loading" : "detail_read")}
                </button>
              )}
              {client?.markRented && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    void client.markRented!(selected.listing.id).catch(() => {});
                    dispatch({ type: "dismiss", cardId: selected.id });
                  }}
                >
                  {t(lang, "rented")}
                </button>
              )}
              <button type="button" className="btn" onClick={() => dispatch({ type: "dismiss", cardId: selected.id })}>
                {t(lang, "dismiss")}
              </button>
              <button
                type="button"
                className="btn btn--violet"
                disabled={rivals.length === 0}
                aria-expanded={pickingRival}
                onClick={() => setPickingRival(!pickingRival)}
              >
                {t(lang, "duel")}
              </button>
              <button
                type="button"
                className="btn btn--primary grow"
                aria-pressed={liked.includes(selected.id)}
                onClick={() => {
                  if (!liked.includes(selected.id)) readDetail(selected.id);
                  dispatch({ type: "like", cardId: selected.id });
                }}
              >
                {t(lang, "like")}
              </button>
            </div>
            {pickingRival && (
              <label className="box form">
                {t(lang, "duel_rival")}
                <select
                  value=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    dispatch({ type: "openDuel", a: selected.id, b: e.target.value });
                    setPickingRival(false);
                  }}
                >
                  <option value="">{t(lang, "duel_pick")}</option>
                  {rivals.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.match} · {c.listing.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        ) : (
          <p className="notice notice--warn">{t(lang, "all_dismissed")}</p>
        )}
      </section>

      <div className="map-wrap">
        <MapView
          pins={[...anchorPins, ...cardPins, ...poiPins]}
          zones={zones}
          rings={
            mapMode === "walk" && selected
              ? { lat: selected.listing.lat, lng: selected.listing.lng, minutes: [5, 10] }
              : null
          }
          focus={
            selected
              ? { lat: selected.listing.lat, lng: selected.listing.lng, zoom: mapMode === "walk" ? 14.5 : 12 }
              : null
          }
          onPinClick={(id) => {
            if (visible.some((c) => c.id === id)) select(id);
          }}
        />
        <div className="map-tools">
          <div className="seg" role="radiogroup" aria-label={t(lang, "map_mode")}>
            {(["walk", "commutes"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={mapMode === mode}
                onClick={() => setMapMode(mode)}
              >
                {t(lang, mode === "walk" ? "map_walk" : "map_commutes")}
              </button>
            ))}
          </div>
          {mapMode === "walk" && (
            <div className="row filters">
              {POI_CATEGORIES.map((category) => (
                <label key={category} className="check">
                  <input
                    type="checkbox"
                    checked={!hidden.includes(category)}
                    onChange={() =>
                      setHidden(hidden.includes(category) ? hidden.filter((c) => c !== category) : [...hidden, category])
                    }
                  />
                  {t(lang, `poi_${category}`)}
                </label>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
