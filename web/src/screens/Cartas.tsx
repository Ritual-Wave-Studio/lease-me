import { useEffect, useRef, useState } from "react";
import { POI_CATEGORIES, type Card, type PoiCategory } from "@leaseme/shared";
import { CardView } from "../components/CardView";
import { HandList } from "../components/HandList";
import { MapView, type MapPin } from "../components/MapView";
import { t } from "../i18n";
import type { MissionClient } from "../data/missionClient";
import { useStore } from "../state/store";

type MapMode = "walk" | "commutes";
type ZoneFilter = "all" | "gold" | "blue";

/** Orden de la mano: doradas antes que azules y, dentro de cada zona, mayor match primero. */
const byHand = (a: Card, b: Card) =>
  a.zone === b.zone ? b.match - a.match : a.zone === "gold" ? -1 : 1;

export function Cartas({ client }: { client?: Pick<MissionClient, "getCardDetail"> } = {}) {
  const { state, dispatch } = useStore();
  const { mission, anchors, zones, liked, dismissed, lang } = state;
  const [mapMode, setMapMode] = useState<MapMode>("walk");
  const [hidden, setHidden] = useState<PoiCategory[]>([]);
  const [pickingRival, setPickingRival] = useState(false);
  const [zoneFilter, setZoneFilter] = useState<ZoneFilter>("all");

  const inHand = mission.cards.filter((c) => !dismissed.includes(c.id)).sort(byHand);
  const visible = zoneFilter === "all" ? inHand : inHand.filter((c) => c.zone === zoneFilter);
  const count = (zone: ZoneFilter) => (zone === "all" ? inHand.length : inHand.filter((c) => c.zone === zone).length);
  const selected = visible.find((c) => c.id === state.selectedCardId) ?? visible[0] ?? null;
  // La página del anuncio se lee al ver la carta, una sola vez por carta.
  const asked = useRef(new Set<string>());
  const selectedId = selected?.id ?? null;
  useEffect(() => {
    const getDetail = client?.getCardDetail;
    if (!getDetail || !selectedId || !mission.id || asked.current.has(selectedId)) return;
    asked.current.add(selectedId);
    getDetail(mission.id, selectedId)
      .then((card) => dispatch({ type: "cardUpdated", card }))
      .catch(() => {
        // Sin detalle, la carta se queda con lo que traía el listado.
      });
  }, [client, selectedId, mission.id, dispatch]);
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
        <HandList cards={visible} selectedId={selected?.id ?? null} liked={liked} lang={lang} onSelect={select} />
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
                onClick={() => dispatch({ type: "like", cardId: selected.id })}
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
