import { useMemo, useState } from "react";
import type { Card } from "@leaseme/shared";
import { t } from "../i18n";
import { money } from "../lib/format";
import { buildIcs } from "../lib/ics";
import { nextSaturdayAt10, visitRoute } from "../lib/visitRoute";
import { whatsappUrl } from "../lib/whatsapp";
import { useStore } from "../state/store";

type Lang = "es" | "en";
const VISIT_MIN = 45;
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

function Dossier({ card, lang }: { card: Card; lang: Lang }) {
  const { listing } = card;
  const [message, setMessage] = useState(card.message);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const whatsapp = listing.phone ? whatsappUrl(listing.phone, message) : null;
  const headingId = `dossier-${card.id}`;

  const copyAndOpen = async () => {
    window.open(listing.url, "_blank", "noopener");
    try {
      await navigator.clipboard.writeText(message);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  };

  return (
    <section className="box dossier" aria-labelledby={headingId}>
      <header className="row row--between">
        <h3 id={headingId}>{listing.title}</h3>
        <span className={`score score--${card.zone}`}>{card.match}</span>
      </header>
      <p className="muted small">
        {listing.colonia} · {t(lang, "per_month", { price: money(listing.price, lang) })}
      </p>

      <label className="form">
        <strong>{t(lang, "message")}</strong>
        <textarea
          rows={6}
          lang="es"
          aria-label={t(lang, "message")}
          value={message}
          onChange={(e) => {
            setMessage(e.target.value);
            setCopy("idle");
          }}
        />
      </label>
      {lang === "en" && card.messageEn && (
        <div className="notice">
          <p>{card.messageEn}</p>
          <p className="muted small">{t(lang, "sent_in_spanish")}</p>
        </div>
      )}
      <div className="row">
        {whatsapp ? (
          <a className="btn btn--primary" href={whatsapp} target="_blank" rel="noopener noreferrer">
            {t(lang, "open_whatsapp")}
          </a>
        ) : (
          <button type="button" className="btn btn--primary" onClick={copyAndOpen}>
            {t(lang, "copy_open")}
          </button>
        )}
        <span role="status" className="small">
          {copy === "copied" && t(lang, "copied")}
          {copy === "failed" && t(lang, "copy_failed")}
        </span>
      </div>

      <div className="dossier__cols">
        <div>
          <h4>{t(lang, "visit_check")}</h4>
          <ul aria-label={t(lang, "visit_check")}>
            {card.questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </div>
        <div>
          <h4>{t(lang, "entry_need")}</h4>
          <p className="dossier__amount">{money(card.entryCost.amount, lang)}</p>
          <p className="muted small">
            {t(lang, "entry_breakdown")}
            {card.entryCost.estimated && ` · ${t(lang, "estimated_short")}`}
          </p>
        </div>
      </div>
    </section>
  );
}

export function Expediente() {
  const { state, dispatch } = useStore();
  const { mission, liked, lang } = state;
  const cards = useMemo(
    () => visitRoute(mission.cards.filter((c) => liked.includes(c.id))),
    [mission.cards, liked],
  );
  const firstVisit = useMemo(() => nextSaturdayAt10(new Date()), []);
  const visits = cards.map((c, i) => ({
    card: c,
    start: new Date(firstVisit.getTime() + i * 60 * 60_000),
  }));

  if (cards.length === 0) {
    return (
      <section className="empty">
        <h2>{t(lang, "dossier_title")}</h2>
        <p>{t(lang, "no_liked")}</p>
        <button type="button" className="btn btn--primary" onClick={() => dispatch({ type: "go", step: "cartas" })}>
          {t(lang, "back_to_cards")}
        </button>
      </section>
    );
  }

  const ics = buildIcs(
    visits.map((v) => ({
      title: t(lang, "visit_title", { title: v.card.listing.title }),
      address: `${v.card.listing.colonia}, ${v.card.listing.alcaldia}`,
      start: v.start,
      durationMin: VISIT_MIN,
    })),
  );
  const date = firstVisit.toLocaleDateString(lang === "es" ? "es-MX" : "en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <>
      <section className="dossiers">
        <div>
          <h2>{t(lang, "dossier_title")}</h2>
          <p className="muted">{t(lang, "dossier_hint")}</p>
        </div>
        {cards.map((c) => (
          <Dossier key={c.id} card={c} lang={lang} />
        ))}
      </section>
      <aside className="panel">
        <div>
          <h2>{t(lang, "visit_route")}</h2>
          <p className="muted">{t(lang, "visit_route_hint", { date })}</p>
        </div>
        <ol className="list route" aria-label={t(lang, "visit_route")}>
          {visits.map((v, i) => (
            <li key={v.card.id} className="box mini">
              <span className="score">{i + 1}</span>
              <div>
                <strong>{v.card.listing.title}</strong>
                <div className="muted small">
                  {hhmm(v.start)} · {v.card.listing.colonia}
                </div>
              </div>
            </li>
          ))}
        </ol>
        <a
          className="btn btn--violet"
          download="visitas-leaseme.ics"
          href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`}
        >
          {t(lang, "download_ics")}
        </a>
        <button type="button" className="btn push-down" onClick={() => dispatch({ type: "go", step: "cartas" })}>
          {t(lang, "back_to_cards")}
        </button>
      </aside>
    </>
  );
}
