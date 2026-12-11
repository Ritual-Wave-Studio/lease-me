import type { Card, Zone } from "@leaseme/shared";
import { t } from "../i18n";
import { money } from "../lib/format";

interface Props {
  cards: Card[];
  selectedId: string | null;
  liked?: string[];
  lang: "es" | "en";
  onSelect: (id: string) => void;
}

/** La mano: cartas agrupadas por zona, de mayor a menor match. */
export function HandList({ cards, selectedId, liked = [], lang, onSelect }: Props) {
  const group = (zone: Zone) => cards.filter((c) => c.zone === zone).sort((a, b) => b.match - a.match);
  return (
    <>
      {(["gold", "blue"] as const).map((zone) => {
        const list = group(zone);
        if (list.length === 0) return null;
        const title = t(lang, zone === "gold" ? "zone_gold" : "zone_blue");
        return (
          <section key={zone}>
            <h3 className="hand__title">
              <span className={`swatch swatch--${zone}`} /> {title}
            </h3>
            <ul className="list" aria-label={title}>
              {list.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className={`box mini hand__card${c.id === selectedId ? " hand__card--on" : ""}`}
                    aria-current={c.id === selectedId}
                    onClick={() => onSelect(c.id)}
                  >
                    <span className={`score score--${c.zone}`}>{c.match}</span>
                    <span>
                      <strong>{c.listing.title}</strong>
                      {c.isNew && <span className="chip chip--new">{t(lang, "new_badge")}</span>}
                      <span className="muted small">
                        {c.listing.colonia} · {money(c.listing.price, lang)}
                        {liked.includes(c.id) && " · ♥"}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
