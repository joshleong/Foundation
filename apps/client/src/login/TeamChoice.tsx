import { useId, useState } from "react";
import "./teamChoice.css";

/** A single opt-in. The input keeps native keyboard, disabled and screen reader behaviour. */
export function TeamChoice({ checked, disabled, onChange }: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  const id = useId();
  return <label className="login-team chat-team-choice">
    <input type="checkbox" checked={checked} disabled={disabled} data-shape="control"
      aria-labelledby={id} aria-describedby={id + "-detail"}
      onChange={event => onChange(event.currentTarget.checked)} />
    <svg aria-hidden viewBox="0 0 24 24" className="chat-team-check">
      <path d="m5.8 12.1 4.1 4.1 8.5-8.7" pathLength="1" fill="none" stroke="currentColor"
        strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.7" />
    </svg>
    <span>
      <strong id={id}>Join the Form Industries team</strong>
      <span id={id + "-detail"}>Use team chat and video calls. Your grids stay on this computer.</span>
    </span>
  </label>;
}

export function TeamChoiceDemo() {
  const [team, setTeam] = useState(false);
  return <TeamChoice checked={team} onChange={setTeam} />;
}
