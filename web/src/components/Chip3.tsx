import type { ChipState } from "@leaseme/shared";

/** Chip de tres estados: apagado, me gustaría, indispensable. */
export function Chip3(props: { label: string; state: ChipState; stateLabel: string; onCycle: () => void }) {
  return (
    <button
      type="button"
      className={`chip chip--${props.state}`}
      aria-label={`${props.label}: ${props.stateLabel}`}
      onClick={props.onCycle}
    >
      {props.label}
      {props.state !== "off" && <small>{props.stateLabel}</small>}
    </button>
  );
}
