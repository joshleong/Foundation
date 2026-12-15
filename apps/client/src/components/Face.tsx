/**
 * Who did something, as a face, the same wherever it is drawn (a note's byline, a comment, the timeline, a card's
 * who-put-it-here): a person is their photo, or their initials on their own colour, round; an agent is its figure on a
 * violet baseline, never a disc (chat/AgentFigure.tsx). Its name is on its tip.
 */

import { useFileSrc } from "../lib/fileSrc";
import { useFace } from "../lib/faces";
import { initials } from "../shell/Presence";
import { AgentFigure } from "../chat/AgentFigure";
import "./face.css";

export interface Who {
  kind: "person" | "agent" | "system";
  name: string;
  /** a person's id, when the record has it */
  id?: string;
}

export function Face({ who, size = 20, tip = true }: { who: Who; size?: number; tip?: boolean }) {
  if (who.kind === "agent") return <AgentFigure name={who.name} size={size} className="face is-agent" />;
  return <PersonFace who={who} size={size} tip={tip} />;
}

function PersonFace({ who, size, tip }: { who: Who; size: number; tip: boolean }) {
  const f = useFace(who.id, who.name);
  const src = useFileSrc(f?.photo ?? null, Boolean(f?.photo), { width: Math.min(256, size * 3) });
  return (
    <span className={`face is-person${src ? " has-photo" : ""}`} style={{ width: size, height: size, fontSize: Math.max(8, Math.round(size * 0.42)), background: src ? undefined : (f?.color ?? "var(--color-dim)") }} data-tip={tip ? who.name : undefined} aria-label={who.name} role="img">
      {src ? <img src={src} alt="" draggable={false} /> : (size < 18 ? initials(who.name).slice(0, 1) : initials(who.name)) || "?"}
    </span>
  );
}
