import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentId, MissionEvent } from "@leaseme/shared";
import { AgentRow } from "../components/AgentRow";
import { MapView, type MapPin } from "../components/MapView";
import type { MissionClient, MissionStream } from "../data/missionClient";
import { t } from "../i18n";
import { useStore } from "../state/store";

type VisibleAgent = Exclude<AgentId, "orchestrator">;
const AGENTS: VisibleAgent[] = ["explorer", "reader", "verifier", "commutes", "neighborhood", "curator"];

type StatusEvent = Extract<MissionEvent, { type: "agent_status" }>;

const money = (n: number) => `$${n.toLocaleString("es-MX")}`;

export function Mision({ client }: { client: MissionClient }) {
  const { state, dispatch } = useStore();
  const { mission, anchors, zones, lang } = state;
  const streamRef = useRef<MissionStream | null>(null);
  const [openAgent, setOpenAgent] = useState<VisibleAgent | null>(null);
  const [showDiscarded, setShowDiscarded] = useState(false);

  const open = useCallback(
    (id: string, replay: boolean) => {
      streamRef.current?.close();
      streamRef.current = client.streamEvents(
        id,
        (event) => dispatch({ type: "missionEvent", event }),
        (reason) => dispatch({ type: "setMissionStatus", status: "error", error: reason }),
        replay ? { replay: true } : undefined,
      );
    },
    [client, dispatch],
  );

  const missionId = mission.id;
  const startStatus = useRef(mission.status);
  const hadEvents = useRef(mission.events.length > 0);
  useEffect(() => {
    if (missionId && startStatus.current !== "done") open(missionId, hadEvents.current);
    return () => {
      streamRef.current?.close();
      streamRef.current = null;
    };
  }, [missionId, open]);

  const statusEvents = mission.events.filter((e): e is StatusEvent => e.type === "agent_status");
  const lastStatus = (agent: VisibleAgent) => statusEvents.filter((e) => e.agent === agent).at(-1);
  const notes = (agent: VisibleAgent) =>
    statusEvents.filter((e) => e.agent === agent && e.payload.note).map((e) => ({ seq: e.seq, note: e.payload.note! }));
  const colonias = mission.events.find((e) => e.type === "mission_started")?.payload.colonias ?? [];

  const pins: MapPin[] = [
    ...anchors.map((a) => ({ id: a.id, lat: a.lat, lng: a.lng, label: a.label, kind: "anchor" as const })),
    ...mission.cards.map((c) => ({
      id: c.id,
      lat: c.listing.lat,
      lng: c.listing.lng,
      label: String(c.match),
      kind: "card" as const,
    })),
  ];

  const isDone = mission.status === "done";
  const retry = () => {
    if (!missionId) return;
    dispatch({ type: "setMissionStatus", status: "running" });
    open(missionId, true);
  };
  const repeat = () => {
    if (!missionId) return;
    dispatch({ type: "missionReset" });
    open(missionId, true);
  };

  return (
    <>
      <div className="map-wrap">
        <MapView pins={pins} zones={zones} />
      </div>
      <aside className="panel">
        <div>
          <h2>{t(lang, isDone ? "mision_done_title" : "mision_title")}</h2>
          {colonias.length > 0 && <p className="muted">{t(lang, "mision_colonias", { list: colonias.join(", ") })}</p>}
        </div>

        <div className="agents">
          {AGENTS.map((agent) => {
            const last = lastStatus(agent);
            const status = last ? last.payload.status : "waiting";
            const name = t(lang, `agent_${agent}`);
            return (
              <div key={agent}>
                <AgentRow
                  name={name}
                  status={status}
                  statusLabel={t(lang, `agent_${status}`)}
                  count={last ? last.payload.count : null}
                  open={openAgent === agent}
                  onToggle={() => setOpenAgent(openAgent === agent ? null : agent)}
                />
                {openAgent === agent &&
                  (notes(agent).length > 0 ? (
                    <ul className="notes" aria-label={t(lang, "agent_notes", { name })}>
                      {notes(agent).map((n) => (
                        <li key={n.seq}>{n.note}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted small notes">{t(lang, "agent_no_notes")}</p>
                  ))}
              </div>
            );
          })}
        </div>

        {mission.status === "error" && (
          <div className="notice notice--error" role="alert">
            <p>{mission.error && mission.error !== "connection_lost" ? mission.error : t(lang, "connection_lost")}</p>
            <button type="button" className="btn" onClick={retry}>
              {t(lang, "retry")}
            </button>
          </div>
        )}

        <div>
          <h3>{t(lang, "cards_ready")}</h3>
          {mission.cards.length === 0 && !isDone && <p className="muted small">{t(lang, "cards_none_yet")}</p>}
          <ul className="list" aria-label={t(lang, "cards_ready")}>
            {mission.cards.map((c) => (
              <li key={c.id} className="box mini">
                <span className={`score score--${c.zone}`}>{c.match}</span>
                <div>
                  <strong>{c.listing.title}</strong>
                  <div className="muted small">
                    {c.listing.colonia} · {t(lang, "per_month", { price: money(c.listing.price) })}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {isDone && mission.cards.length === 0 && (
          <div className="notice notice--warn">
            <p>{t(lang, "zero_cards")}</p>
            <button type="button" className="btn" onClick={() => dispatch({ type: "go", step: "ficha" })}>
              {t(lang, "adjust_brief")}
            </button>
          </div>
        )}

        <div>
          <button
            type="button"
            className="btn btn--small"
            aria-expanded={showDiscarded}
            disabled={mission.discarded.length === 0}
            onClick={() => setShowDiscarded(!showDiscarded)}
          >
            {t(lang, "discarded", { n: mission.discarded.length })}
          </button>
          {showDiscarded && (
            <ul className="list discarded">
              {mission.discarded.map((d) => (
                <li key={d.listingId} className="box">
                  <strong>{d.title}</strong>
                  <div className="muted small">{d.reason}</div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="row push-down">
          {mission.status === "running" && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                streamRef.current?.pause();
                dispatch({ type: "setMissionStatus", status: "paused" });
              }}
            >
              {t(lang, "pause")}
            </button>
          )}
          {mission.status === "paused" && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                streamRef.current?.resume();
                dispatch({ type: "setMissionStatus", status: "running" });
              }}
            >
              {t(lang, "resume")}
            </button>
          )}
          <button type="button" className="btn" onClick={repeat}>
            {t(lang, "repeat")}
          </button>
          <button
            type="button"
            className="btn btn--primary grow"
            disabled={!isDone || mission.cards.length === 0}
            onClick={() => dispatch({ type: "go", step: "cartas" })}
          >
            {t(lang, "see_cards")}
          </button>
        </div>
      </aside>
    </>
  );
}
