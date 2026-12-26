import { initials } from "./Presence";

/** Someone in a grid's ⓘ pane: their initials on their colour, an agent's spark, or an outline for an address nobody has signed in with. */
export function PersonDot({ name, color, agent }: { name: string; color?: string; agent?: boolean }) {
  return (
    <span className={`person-dot${agent ? " is-agent" : color ? "" : " is-new"}`} style={{ background: agent ? undefined : color }}>
      {agent ? "✦" : initials(name)}
    </span>
  );
}
