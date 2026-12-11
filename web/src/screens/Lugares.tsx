import { useEffect, useMemo, useRef, useState } from "react";
import type { Anchor, Mode } from "@leaseme/shared";
import { MapView, type MapPin } from "../components/MapView";
import type { MissionClient } from "../data/missionClient";
import type { Place, PlaceSearch } from "../data/placeSearch";
import { t, type TextKey } from "../i18n";
import { useStore } from "../state/store";

const DEBOUNCE_MS = 400;
const CDMX_CENTER = { lat: 19.4326, lng: -99.1332 };
const MODES: Mode[] = ["car", "transit", "bike", "walk"];
const MODE_KEY: Record<Mode, TextKey> = {
  car: "mode_car",
  transit: "mode_transit",
  bike: "mode_bike",
  walk: "mode_walk",
};

interface Draft {
  lat: number;
  lng: number;
  label: string;
  arriveAt: string;
  mode: Mode;
}

/** Primer "aN" libre: así las anclas coinciden con las de la misión grabada. */
function nextAnchorId(anchors: Anchor[]): string {
  let n = 1;
  while (anchors.some((a) => a.id === `a${n}`)) n++;
  return `a${n}`;
}

type ZoneRequest = "idle" | "loading" | "ready" | "error";

export function Lugares({ client, placeSearch }: { client: MissionClient; placeSearch?: PlaceSearch | null }) {
  const { state, dispatch } = useStore();
  const { anchors, criteria, zones, lang } = state;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [showBlue, setShowBlue] = useState(true);
  const [request, setRequest] = useState<ZoneRequest>("idle");
  const [attempt, setAttempt] = useState(0);
  const latestCall = useRef(0);
  const [query, setQuery] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [searchState, setSearchState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [focus, setFocus] = useState<{ lat: number; lng: number; zoom: number } | null>(null);
  const latestSearch = useRef(0);

  // Busca cuando dejas de escribir, no con cada tecla.
  useEffect(() => {
    if (!placeSearch) return;
    const call = ++latestSearch.current;
    if (query.trim().length < 3) {
      setPlaces([]);
      setSearchState("idle");
      return;
    }
    const timer = setTimeout(() => {
      setSearchState("loading");
      placeSearch(query).then(
        (found) => {
          if (call !== latestSearch.current) return;
          setPlaces(found);
          setSearchState("done");
        },
        () => {
          if (call !== latestSearch.current) return;
          setPlaces([]);
          setSearchState("error");
        },
      );
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, placeSearch]);

  const pickPlace = (p: Place) => {
    setDraft((d) => ({ lat: p.lat, lng: p.lng, label: p.name || p.address, arriveAt: d?.arriveAt ?? "09:00", mode: d?.mode ?? "car" }));
    setFocus({ lat: p.lat, lng: p.lng, zoom: 14 });
    setQuery("");
    setPlaces([]);
    setSearchState("idle");
  };

  useEffect(() => {
    const call = ++latestCall.current;
    if (anchors.length === 0) {
      dispatch({ type: "setZones", zones: null });
      setRequest("idle");
      return;
    }
    setRequest("loading");
    const timer = setTimeout(() => {
      client.getZones(anchors, criteria.idealMin, criteria.maxMin).then(
        (result) => {
          if (call !== latestCall.current) return;
          dispatch({ type: "setZones", zones: result });
          setRequest("ready");
        },
        () => {
          if (call !== latestCall.current) return;
          dispatch({ type: "setZones", zones: null });
          setRequest("error");
        },
      );
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [anchors, criteria.idealMin, criteria.maxMin, attempt, client, dispatch]);

  const draftLat = draft?.lat;
  const draftLng = draft?.lng;
  const draftPoint = useMemo(
    () =>
      draftLat !== undefined && draftLng !== undefined && Number.isFinite(draftLat) && Number.isFinite(draftLng)
        ? { lat: draftLat, lng: draftLng }
        : null,
    [draftLat, draftLng],
  );
  const newDraft = (p: { lat: number; lng: number }) => setDraft({ ...p, label: "", arriveAt: "09:00", mode: "car" });

  const saveDraft = () => {
    if (!draft || !draftPoint) return;
    const anchor: Anchor = {
      id: nextAnchorId(anchors),
      kind: "other",
      ...draft,
      label: draft.label.trim(),
    };
    dispatch({ type: "addAnchor", anchor });
    setDraft(null);
  };

  const pins: MapPin[] = useMemo(
    () => [
      ...anchors.map((a) => ({ id: a.id, lat: a.lat, lng: a.lng, label: a.label, kind: "anchor" as const })),
      ...(draftPoint
        ? [{ id: "draft", ...draftPoint, label: t(lang, "draft_pin"), kind: "anchor" as const, active: true }]
        : []),
    ],
    [anchors, draftPoint, lang],
  );
  const noZone = request === "ready" && zones !== null && !zones.gold && !zones.blue;
  const onlyBlue = request === "ready" && zones !== null && !zones.gold && !!zones.blue;
  const canContinue = anchors.length > 0 && request === "ready" && !noZone;

  return (
    <>
      <div className="map-wrap">
        <MapView
          pins={pins}
          zones={zones}
          showBlue={showBlue}
          focus={focus}
          onMapClick={newDraft}
        />
        <p className="map-note">{t(lang, "zones_no_traffic")}</p>
      </div>
      <aside className="panel">
        <div>
          <h2>{t(lang, "lugares_title")}</h2>
          <p className="muted">{t(lang, "lugares_hint")}</p>
          {placeSearch && (
            <div className="place-search">
              <label>
                {t(lang, "search_place")}
                <input
                  type="search"
                  role="combobox"
                  aria-expanded={places.length > 0}
                  aria-controls="place-results"
                  autoComplete="off"
                  placeholder={t(lang, "search_place_hint")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              {places.length > 0 && (
                <ul id="place-results" role="listbox" className="place-results">
                  {places.map((p, i) => (
                    <li key={`${p.lat},${p.lng},${i}`} role="option" aria-selected={false} tabIndex={0}
                      onClick={() => pickPlace(p)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && pickPlace(p)}>
                      <strong>{p.name}</strong>
                      {p.address && <span className="muted"> {p.address}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {searchState === "done" && places.length === 0 && <p className="muted">{t(lang, "search_none")}</p>}
              {searchState === "error" && <p className="notice notice--warn">{t(lang, "search_failed")}</p>}
            </div>
          )}
          {!draft && (
            <button type="button" className="btn btn--small" onClick={() => newDraft(CDMX_CENTER)}>
              {t(lang, "add_place")}
            </button>
          )}
        </div>

        {draft && (
          <form
            className="box form"
            onSubmit={(e) => {
              e.preventDefault();
              saveDraft();
            }}
          >
            <h3>{t(lang, "anchor_new")}</h3>
            <label>
              {t(lang, "anchor_label")}
              <input
                autoFocus
                value={draft.label}
                onChange={(e) => setDraft({ ...draft, label: e.target.value })}
              />
            </label>
            <label>
              {t(lang, "anchor_arrive")}
              <input
                type="time"
                value={draft.arriveAt}
                onChange={(e) => setDraft({ ...draft, arriveAt: e.target.value })}
              />
            </label>
            <label>
              {t(lang, "anchor_mode")}
              <select value={draft.mode} onChange={(e) => setDraft({ ...draft, mode: e.target.value as Mode })}>
                {MODES.map((m) => (
                  <option key={m} value={m}>
                    {t(lang, MODE_KEY[m])}
                  </option>
                ))}
              </select>
            </label>
            <details className="coords" open={!placeSearch}>
            <summary>{t(lang, "coords_adjust")}</summary>
            <div className="grid-2">
              <label>
                {t(lang, "latitude")}
                <input
                  type="number"
                  step="0.0001"
                  value={Number.isFinite(draft.lat) ? draft.lat : ""}
                  onChange={(e) => setDraft({ ...draft, lat: e.target.value === "" ? Number.NaN : Number(e.target.value) })}
                />
              </label>
              <label>
                {t(lang, "longitude")}
                <input
                  type="number"
                  step="0.0001"
                  value={Number.isFinite(draft.lng) ? draft.lng : ""}
                  onChange={(e) => setDraft({ ...draft, lng: e.target.value === "" ? Number.NaN : Number(e.target.value) })}
                />
              </label>
            </div>
            </details>
            <div className="row">
              <button
                type="submit"
                className="btn btn--primary"
                disabled={draft.label.trim() === "" || !draft.arriveAt || !draftPoint}
              >
                {t(lang, "save")}
              </button>
              <button type="button" className="btn" onClick={() => setDraft(null)}>
                {t(lang, "cancel")}
              </button>
            </div>
          </form>
        )}

        {anchors.length > 0 && (
          <ul className="list">
            {anchors.map((a) => (
              <li key={a.id} className="box anchor">
                <div>
                  <strong>{a.label}</strong>
                  {zones?.approximateAnchorIds.includes(a.id) && <span className="tag">{t(lang, "approximate")}</span>}
                  <div className="muted">
                    {t(lang, MODE_KEY[a.mode])} · {t(lang, "arrives_at", { time: a.arriveAt })}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn--small"
                  aria-label={t(lang, "remove", { label: a.label })}
                  onClick={() => dispatch({ type: "removeAnchor", id: a.id })}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="box form">
          <label>
            <span className="row row--between">
              {t(lang, "ideal_commute")}
              <strong>{t(lang, "minutes", { n: criteria.idealMin })}</strong>
            </span>
            <input
              type="range"
              min={10}
              max={55}
              step={5}
              aria-label={t(lang, "ideal_commute")}
              value={criteria.idealMin}
              onChange={(e) => dispatch({ type: "setCriteria", patch: { idealMin: Number(e.target.value) } })}
            />
          </label>
          <label>
            <span className="row row--between">
              {t(lang, "max_commute")}
              <strong>{t(lang, "minutes", { n: criteria.maxMin })}</strong>
            </span>
            <input
              type="range"
              min={15}
              max={120}
              step={5}
              aria-label={t(lang, "max_commute")}
              value={criteria.maxMin}
              onChange={(e) => dispatch({ type: "setCriteria", patch: { maxMin: Number(e.target.value) } })}
            />
          </label>
          <p className="legend">
            <span className="swatch swatch--gold" /> {t(lang, "legend_gold")}
          </p>
          <p className="legend">
            <span className="swatch swatch--blue" /> {t(lang, "legend_blue")}
          </p>
          <label className="check">
            <input type="checkbox" checked={showBlue} onChange={(e) => setShowBlue(e.target.checked)} />
            {t(lang, "show_blue")}
          </label>
        </div>

        {request === "loading" && <p className="muted" role="status">{t(lang, "zones_loading")}</p>}
        {onlyBlue && (
          <p className="notice notice--warn">
            {t(lang, "zones_far", { ideal: criteria.idealMin, max: criteria.maxMin })}
          </p>
        )}
        {noZone && <p className="notice notice--warn">{t(lang, "zones_none", { max: criteria.maxMin })}</p>}
        {request === "error" && (
          <div className="notice notice--error" role="alert">
            <p>{t(lang, "zones_error")}</p>
            <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>
              {t(lang, "retry")}
            </button>
          </div>
        )}

        <button
          type="button"
          className="btn btn--primary push-down"
          disabled={!canContinue}
          onClick={() => dispatch({ type: "go", step: "ficha" })}
        >
          {t(lang, "continue")}
        </button>
      </aside>
    </>
  );
}
