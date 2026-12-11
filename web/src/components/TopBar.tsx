import { t, type TextKey } from "../i18n";
import { canSeeCards, useStore, type Step } from "../state/store";

const STEPS: { step: Step; label: TextKey }[] = [
  { step: "lugares", label: "step_lugares" },
  { step: "ficha", label: "step_ficha" },
  { step: "mision", label: "step_mision" },
  { step: "cartas", label: "step_cartas" },
  { step: "expediente", label: "step_expediente" },
];

export function TopBar() {
  const { state, dispatch } = useStore();
  const { lang, step: current, mission } = state;

  const locked = (step: Step) => {
    if (step === "mision") return mission.id === null;
    if (step === "cartas" || step === "expediente") return mission.status !== "done" && !canSeeCards(mission);
    return false;
  };

  return (
    <header className="topbar">
      <span className="topbar__brand">{t(lang, "app_name")}</span>
      <nav className="topbar__steps" aria-label={lang === "es" ? "Pasos" : "Steps"}>
        {STEPS.map(({ step, label }, i) => (
          <button
            key={step}
            type="button"
            className="topbar__step"
            aria-current={step === current ? "step" : undefined}
            disabled={locked(step)}
            onClick={() => dispatch({ type: "go", step })}
          >
            <span className="topbar__num">{i + 1}</span> {t(lang, label)}
          </button>
        ))}
      </nav>
      <button
        type="button"
        className="topbar__lang"
        onClick={() => dispatch({ type: "setLang", lang: lang === "es" ? "en" : "es" })}
      >
        {lang === "es" ? "EN" : "ES"}
      </button>
    </header>
  );
}
