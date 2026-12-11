export interface AgentRowProps {
  name: string;
  statusLabel: string;
  status: "waiting" | "working" | "done";
  count: number | null;
  open: boolean;
  onToggle: () => void;
}

/** Renglón de un agente de la misión: nombre, estado y contador. */
export function AgentRow(props: AgentRowProps) {
  return (
    <button
      type="button"
      className={`agent agent--${props.status}`}
      aria-expanded={props.open}
      onClick={props.onToggle}
    >
      <span className="agent__dot" aria-hidden="true" />
      <strong>{props.name}</strong>
      <span className="agent__status">{props.statusLabel}</span>
      {props.count !== null && <span className="agent__count">{props.count}</span>}
    </button>
  );
}
