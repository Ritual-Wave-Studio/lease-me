import { useEffect, useState } from "react";
import { avalFact, duel, type Card, type CriterionId, type DuelRow } from "@leaseme/shared";
import { t } from "../i18n";
import { minutes, money } from "../lib/format";
import type { MissionClient } from "../data/missionClient";
import { useStore } from "../state/store";

type Lang = "es" | "en";

function value(row: DuelRow, v: number | null, lang: Lang): string {
  if (v === null) return t(lang, "not_stated");
  switch (row.id) {
    case "price":
    case "entry":
      return money(v, lang);
    case "commute":
    case "traffic":
      return minutes(v, lang);
    case "m2":
      return t(lang, "m2_value", { n: v });
    case "nearby":
      return t(lang, "nearby_count", { n: v });
    case "no_aval":
      return t(lang, v === 1 ? "aval_yes" : "aval_no");
    default:
      return String(v);
  }
}

const points = (n: number) => String(Math.round(n * 10) / 10);

export function Duelo({ client }: { client?: Partial<Pick<MissionClient, "getCardDetail">> } = {}) {
  const { state, dispatch } = useStore();
  const { mission, dismissed, lang } = state;
  const [weights, setWeights] = useState<Partial<Record<CriterionId, 1 | 2>>>({});
  const find = (id?: string): Card | undefined => mission.cards.find((c) => c.id === id);
  const a = find(state.duel?.a);
  const b = find(state.duel?.b);
  const close = () => dispatch({ type: "closeDuel" });

  // Para decidir entre dos, se lee la ficha completa de ambas (la API guarda la lectura y no la cobra dos veces).
  const getDetail = client?.getCardDetail;
  const [reading, setReading] = useState(0);
  useEffect(() => {
    const ids = [state.duel?.a, state.duel?.b].filter((id): id is string => Boolean(id));
    if (!getDetail || !mission.id || ids.length === 0) return;
    let live = true;
    setReading(ids.length);
    for (const id of ids) {
      getDetail(mission.id, id)
        .then((card) => live && dispatch({ type: "cardUpdated", card }))
        .catch(() => {})
        .finally(() => live && setReading((n) => n - 1));
    }
    return () => {
      live = false;
    };
  }, [getDetail, mission.id, state.duel?.a, state.duel?.b, dispatch]);

  if (!a || !b) {
    return (
      <section className="empty">
        <p className="notice notice--warn">{t(lang, "duel_gone")}</p>
        <button type="button" className="btn" onClick={close}>
          {t(lang, "close")}
        </button>
      </section>
    );
  }

  const result = duel(a, b, weights, { a: avalFact(a), b: avalFact(b) });
  const [scoreA, scoreB] = result.score;
  const winner = result.winner === "a" ? a : result.winner === "b" ? b : null;
  const verdict = !winner
    ? t(lang, "duel_tie")
    : scoreA === scoreB
      ? t(lang, "duel_wins_match", { title: winner.listing.title })
      : t(lang, "duel_wins", {
          title: winner.listing.title,
          a: points(Math.max(scoreA, scoreB)),
          b: points(Math.min(scoreA, scoreB)),
        });
  const rivals = mission.cards.filter((c) => c.id !== a.id && !dismissed.includes(c.id));

  const head = (card: Card, side: "a" | "b") => (
    <div className={`duel__side${result.winner === side ? " duel__side--win" : ""}`}>
      <span className={`score score--${card.zone}`}>{card.match}</span>
      <h3>{card.listing.title}</h3>
      <p className="muted small">{card.listing.colonia}</p>
    </div>
  );

  return (
    <section className="duel">
      <header className="row row--between">
        <div>
          <h2>{t(lang, "duel_title")}</h2>
          <p className="muted">{t(lang, "duel_hint")}</p>
        </div>
        <div className="row">
          <label className="form">
            {t(lang, "duel_change")}
            <select value={b.id} onChange={(e) => dispatch({ type: "openDuel", a: a.id, b: e.target.value })}>
              {rivals.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.match} · {c.listing.title}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn" onClick={close}>
            {t(lang, "close")}
          </button>
        </div>
      </header>

      {reading > 0 && <p className="notice small">{t(lang, "duel_reading")}</p>}

      <div className="duel__heads">
        {head(a, "a")}
        <p className="duel__score" role="status" aria-label={t(lang, "duel_score")}>
          {points(scoreA)} – {points(scoreB)}
        </p>
        {head(b, "b")}
      </div>

      <div className="duel__rows">
        {result.rows.map((row) => (
          <button
            key={row.id}
            type="button"
            className="duel__row"
            aria-label={`${t(lang, `duel_${row.id}`)}: ${value(row, row.a, lang)} / ${value(row, row.b, lang)}`}
            aria-pressed={row.weight === 2}
            onClick={() => setWeights({ ...weights, [row.id]: row.weight === 2 ? 1 : 2 })}
          >
            <span className={`duel__val${row.winner === "a" ? " duel__val--win" : ""}`}>{value(row, row.a, lang)}</span>
            <span className="duel__label">
              {t(lang, `duel_${row.id}`)}
              {row.weight === 2 && <small>{t(lang, "duel_x2")}</small>}
            </span>
            <span className={`duel__val${row.winner === "b" ? " duel__val--win" : ""}`}>{value(row, row.b, lang)}</span>
          </button>
        ))}
      </div>

      <p className="notice duel__verdict" role="status" aria-label={t(lang, "duel_verdict")}>
        {verdict}
      </p>
    </section>
  );
}
