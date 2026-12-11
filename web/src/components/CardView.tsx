import { useState } from "react";
import { blueComparison, trafficCost, worstAnchor, type Anchor, type Card, type Commute } from "@leaseme/shared";
import { t, type TextKey } from "../i18n";
import { minutes, money } from "../lib/format";

type Lang = "es" | "en";
type Tab = "summary" | "money" | "commutes" | "listing" | "match";
const TABS: Tab[] = ["summary", "money", "commutes", "listing", "match"];
const WEIGHTS = { commute: 40, price: 25, nearby: 20, nice: 15 } as const;

interface Props {
  card: Card;
  allCards: Card[];
  anchors: Anchor[];
  lang: Lang;
}

export function CardView({ card, allCards, anchors, lang }: Props) {
  const [tab, setTab] = useState<Tab>("summary");
  const [shownId, setShownId] = useState(card.id);
  if (shownId !== card.id) {
    setShownId(card.id);
    setTab("summary");
  }
  const active = shownId === card.id ? tab : "summary";
  const { listing } = card;

  return (
    <article className={`card card--${card.zone}`}>
      <header className="card__head">
        <span className={`score score--${card.zone}`}>{card.match}</span>
        <div>
          <span className="tag tag--zone">{t(lang, card.zone === "gold" ? "zone_gold" : "zone_blue")}</span>
          <h2>{listing.title}</h2>
          <p className="muted">
            {listing.colonia} · {t(lang, "facts", { m2: listing.m2, beds: listing.beds, baths: listing.baths })}
          </p>
        </div>
        <strong className="card__price">{t(lang, "per_month", { price: money(listing.price, lang) })}</strong>
      </header>
      <div className="tabs" role="tablist">
        {TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={active === id}
            aria-controls="card-panel"
            onClick={() => setTab(id)}
          >
            {t(lang, `tab_${id}`)}
          </button>
        ))}
      </div>
      <div className="card__body" role="tabpanel" id="card-panel" aria-labelledby={`tab-${active}`}>
        {active === "summary" && <Summary card={card} allCards={allCards} anchors={anchors} lang={lang} />}
        {active === "money" && <Money card={card} lang={lang} />}
        {active === "commutes" && <Commutes card={card} anchors={anchors} lang={lang} />}
        {active === "listing" && <ListingTab card={card} lang={lang} />}
        {active === "match" && <Match card={card} lang={lang} />}
      </div>
    </article>
  );
}

/** Nombre del ancla, o "Lugar N" si la carta trae un ancla que la app no conoce. */
function anchorLabel(card: Card, anchors: Anchor[], anchorId: string, lang: Lang): string {
  const known = anchors.find((a) => a.id === anchorId)?.label;
  if (known) return known;
  const ids = [...new Set(card.commutes.map((c) => c.anchorId))];
  return t(lang, "place_n", { n: ids.indexOf(anchorId) + 1 });
}

/** "10% abajo de la mediana de la colonia ($18,000)", o null si no hay mediana. */
function medianLine(card: Card, lang: Lang): string | null {
  const { median, listing } = card;
  if (!median || !(median.amount > 0)) return null;
  const pct = Math.round(((listing.price - median.amount) / median.amount) * 100);
  const amount = money(median.amount, lang);
  if (pct === 0) return t(lang, "vs_median_same", { amount });
  return t(lang, `vs_median_${pct < 0 ? "below" : "above"}_${median.scope}`, { pct: Math.abs(pct), amount });
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="stat" role="group" aria-label={label}>
      <span className="muted small">{label}</span>
      <strong>{value}</strong>
      {hint && <span className="muted small">{hint}</span>}
    </div>
  );
}

function Summary({ card, allCards, anchors, lang }: { card: Card; allCards: Card[]; anchors: Anchor[]; lang: Lang }) {
  const versus = card.zone === "blue" ? blueComparison(card, allCards) : null;
  const worst = worstAnchor(card.commutes);
  const vsMedian = medianLine(card, lang);
  const nearby = new Set(card.pois.filter((p) => p.walkMin <= 10).map((p) => p.category)).size;
  return (
    <>
      {versus && versus.savingsPerMonth > 0 && (
        <p className="notice notice--blue">
          {t(lang, "blue_tradeoff", {
            savings: money(versus.savingsPerMonth, lang),
            minutes: Math.max(0, versus.extraMinutes),
          })}
        </p>
      )}
      {card.zoneShifted && <p className="notice notice--warn">{t(lang, "zone_shifted")}</p>}
      <p>{card.why}</p>
      {vsMedian && <p className="tag tag--median">{vsMedian}</p>}
      <div className="stats">
        {worst && (
          <Stat
            label={t(lang, "worst_commute")}
            value={minutes(worst.minutes, lang)}
            hint={t(lang, "to_place", { label: anchorLabel(card, anchors, worst.anchorId, lang) })}
          />
        )}
        <Stat
          label={t(lang, "entry_cost")}
          value={money(card.entryCost.amount, lang)}
          hint={card.entryCost.estimated ? t(lang, "estimated") : undefined}
        />
        <Stat label={t(lang, "part_nearby")} value={t(lang, "nearby_count", { n: nearby })} hint={t(lang, "nearby_hint")} />
        {card.safety ? (
          <Stat
            label={t(lang, "safety")}
            value={t(lang, `safety_${card.safety.level}`)}
            hint={t(lang, "safety_hint", {
              crimes: card.safety.crimes.toLocaleString(lang === "es" ? "es-MX" : "en-US"),
              period: card.safety.period,
              colonia: card.safety.colonia,
            })}
          />
        ) : (
          <Stat label={t(lang, "safety")} value={t(lang, "safety_none")} hint={t(lang, "safety_none_hint")} />
        )}
      </div>
      {card.safety && (
        <p className="muted small">
          {t(lang, "safety_source", { types: card.safety.crimeTypes, source: card.safety.source })}
        </p>
      )}
      {card.check.status === "suspicious" && (
        <div className="notice notice--error">
          <strong>{t(lang, "suspicious")}</strong>
          <ul>
            {card.check.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
      {card.pending.length > 0 && (
        <div>
          <h3>{t(lang, "to_confirm")}</h3>
          <div className="row">
            {card.pending.map((chip) => (
              <span key={chip} className="tag">
                {t(lang, `chip_${chip}`)}
              </span>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function Row({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="kv">
      <dt>{label}</dt>
      <dd>
        {value}
        {note && <small className="muted"> {note}</small>}
      </dd>
    </div>
  );
}

function Money({ card, lang }: { card: Card; lang: Lang }) {
  const { listing, entryCost } = card;
  const perM2 = listing.m2 > 0 ? listing.price / listing.m2 : null;
  return (
    <dl className="kvs">
      <Row label={t(lang, "rent")} value={money(listing.price, lang)} />
      <Row label={t(lang, "maintenance")} value={money(listing.maintenance, lang)} />
      <Row label={t(lang, "deposit")} value={money(listing.deposit, lang)} />
      <Row
        label={t(lang, "entry_cost")}
        value={
          entryCost.estimated
            ? t(lang, "entry_from", { amount: money(entryCost.amount, lang) })
            : money(entryCost.amount, lang)
        }
        note={entryCost.estimated ? t(lang, "estimated") : undefined}
      />
      <Row label={t(lang, "price_m2")} value={money(perM2, lang)} />
    </dl>
  );
}

function Commutes({ card, anchors, lang }: { card: Card; anchors: Anchor[]; lang: Lang }) {
  const outbound = card.commutes.filter((c) => c.direction === "to");
  const back = (c: Commute) => card.commutes.find((x) => x.anchorId === c.anchorId && x.direction === "from");
  return (
    <ul className="list">
      {outbound.map((c) => {
        const label = anchorLabel(card, anchors, c.anchorId, lang);
        const cost = c.mode === "car" ? trafficCost(c.minutes, c.freeFlowMinutes) : null;
        const hasTraffic = c.mode === "car" && cost !== null && c.freeFlowMinutes != null;
        const returnTrip = back(c);
        return (
          <li key={c.anchorId} className="box commute" aria-label={label}>
            <div className="row row--between">
              <strong>{label}</strong>
              <span className="commute__min">{minutes(c.minutes, lang)}</span>
            </div>
            <div className="muted small">
              {t(lang, MODE_KEY[c.mode])} · {t(lang, "commute_depart", { time: c.departAt })}
              {returnTrip && (
                <>
                  {" "}
                  · {t(lang, "commute_back", { n: returnTrip.minutes })} ·{" "}
                  {t(lang, "hours_week", { h: (((c.minutes + returnTrip.minutes) * 5) / 60).toFixed(1) })}
                </>
              )}
            </div>
            {hasTraffic && (
              <div className="commute__traffic">
                {c.trafficLevel && (
                  <span className={`tag traffic traffic--${c.trafficLevel}`}>{t(lang, `traffic_${c.trafficLevel}`)}</span>
                )}
                <span className="small">
                  {t(lang, "commute_free", { n: c.freeFlowMinutes! })}. {t(lang, "commute_cost", { n: cost })}.
                </span>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const MODE_KEY: Record<Commute["mode"], TextKey> = {
  car: "mode_car",
  transit: "mode_transit",
  bike: "mode_bike",
  walk: "mode_walk",
};

function ListingTab({ card, lang }: { card: Card; lang: Lang }) {
  const { listing } = card;
  const quotes = card.evidence.filter((e) => e.quote);
  return (
    <>
      <dl className="kvs">
        <Row label={t(lang, "source")} value={listing.source} />
        <Row label={t(lang, "published")} value={listing.publishedAt ?? t(lang, "not_stated")} />
        <Row
          label={t(lang, "publisher")}
          value={listing.publisher ? t(lang, `publisher_${listing.publisher}`) : t(lang, "not_stated")}
        />
      </dl>
      {quotes.length > 0 && (
        <div>
          <h3>{t(lang, "quotes")}</h3>
          {quotes.map((e) => (
            <blockquote key={e.field}>{e.quote}</blockquote>
          ))}
        </div>
      )}
      <a className="btn" href={listing.url} target="_blank" rel="noopener noreferrer">
        {t(lang, "see_original")}
      </a>
    </>
  );
}

function Match({ card, lang }: { card: Card; lang: Lang }) {
  const parts = ["commute", "price", "nearby", "nice"] as const;
  return (
    <>
      <ul className="list">
        {parts.map((part) => {
          const weight = WEIGHTS[part];
          const share = Math.min(1, Math.max(0, card.matchParts[part] || 0));
          const label = t(lang, `part_${part}`);
          return (
            <li key={part} className="part" aria-label={label}>
              <div className="row row--between">
                <span>{label}</span>
                <strong>{t(lang, "part_of", { points: Math.round(share * weight), weight })}</strong>
              </div>
              <div className="bar">
                <div className="bar__fill" style={{ width: `${share * 100}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="row row--between total">
        <span>{t(lang, "match_total")}</span>
        <strong>{card.match}</strong>
      </p>
      <p className="muted small">
        {card.median
          ? t(lang, card.median.scope === "colonia" ? "median_colonia" : "median_alcaldia", {
              amount: money(card.median.amount, lang),
            })
          : t(lang, "median_none")}
      </p>
    </>
  );
}
