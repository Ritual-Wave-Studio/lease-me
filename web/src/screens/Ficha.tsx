import { useState } from "react";
import type { ChipId } from "@leaseme/shared";
import { Chip3 } from "../components/Chip3";
import { MapView } from "../components/MapView";
import type { MissionClient } from "../data/missionClient";
import { t, type TextKey } from "../i18n";
import { useStore } from "../state/store";

const CHIPS: ChipId[] = ["pet_small", "pet_large", "furnished", "parking", "terrace", "elevator", "no_aval"];

export function Ficha({ client }: { client: MissionClient }) {
  const { state, dispatch } = useStore();
  const { anchors, criteria, zones, lang } = state;
  const [launching, setLaunching] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Aviso del servidor cuando el tope del día no deja lanzar. */
  const [limitNote, setLimitNote] = useState<string | null>(null);
  const hasZone = zones !== null && (zones.gold !== null || zones.blue !== null);

  const number = (key: "maxPrice" | "beds" | "baths" | "minM2", label: TextKey, step = 1) => (
    <label>
      {t(lang, label)}
      <input
        type="number"
        min={0}
        step={step}
        value={criteria[key] === 0 ? "" : criteria[key]}
        onChange={(e) => dispatch({ type: "setCriteria", patch: { [key]: Math.max(0, Number(e.target.value) || 0) } })}
      />
    </label>
  );

  const launch = async () => {
    if (launching) return;
    setLaunching(true);
    setFailed(false);
    setLimitNote(null);
    try {
      const { missionId } = await client.startMission(anchors, criteria);
      dispatch({ type: "missionStarted", id: missionId });
      dispatch({ type: "go", step: "mision" });
    } catch (error) {
      if ((error as { status?: number }).status === 429 && error instanceof Error) setLimitNote(error.message);
      setFailed(true);
      setLaunching(false);
    }
  };

  return (
    <>
      <div className="map-wrap">
        <MapView
          pins={anchors.map((a) => ({ id: a.id, lat: a.lat, lng: a.lng, label: a.label, kind: "anchor" as const }))}
          zones={zones}
        />
      </div>
      <aside className="panel">
        <div>
          <h2>{t(lang, "ficha_title")}</h2>
          <p className="muted">{t(lang, "ficha_hint")}</p>
        </div>
        <div className="box form">
          {number("maxPrice", "budget", 500)}
          <p className="muted small">{t(lang, "budget_note")}</p>
          <div className="grid-3">
            {number("beds", "beds")}
            {number("baths", "baths")}
            {number("minM2", "min_m2", 5)}
          </div>
        </div>
        <div className="box form">
          <h3>{t(lang, "wishes")}</h3>
          <p className="muted small">{t(lang, "wishes_hint")}</p>
          <div className="row">
            {CHIPS.map((chip) => (
              <Chip3
                key={chip}
                label={t(lang, `chip_${chip}`)}
                state={criteria.chips[chip]}
                stateLabel={t(lang, `chip_${criteria.chips[chip]}`)}
                onCycle={() => dispatch({ type: "cycleChip", chip })}
              />
            ))}
          </div>
          <label className="row small">
            <input
              type="checkbox"
              checked={criteria.avoidHighCrime ?? false}
              onChange={(e) => dispatch({ type: "setCriteria", patch: { avoidHighCrime: e.target.checked } })}
            />
            <span>{t(lang, "avoid_high_crime")}</span>
          </label>
          <p className="muted small">{t(lang, "avoid_high_crime_hint")}</p>
        </div>
        {!hasZone && <p className="notice notice--warn">{t(lang, "zones_needed")}</p>}
        {failed && (
          <p className="notice notice--error" role="alert">
            {limitNote ?? t(lang, "launch_error")}
          </p>
        )}
        <div className="row push-down">
          <button type="button" className="btn" onClick={() => dispatch({ type: "go", step: "lugares" })}>
            {t(lang, "back")}
          </button>
          <button
            type="button"
            className="btn btn--primary grow"
            disabled={criteria.maxPrice <= 0 || anchors.length === 0 || !hasZone || launching}
            aria-busy={launching}
            onClick={launch}
          >
            {t(lang, "launch")}
          </button>
        </div>
      </aside>
    </>
  );
}
