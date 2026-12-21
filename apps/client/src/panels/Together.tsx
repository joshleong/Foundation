/**
 * The people of a huddle, standing together (2026-12-20, Josh; DESIGN.md, "Together"): abstract figures in one row,
 * shoulders overlapping, each with only a name under it. Someone in the huddle is coloured in; someone who could be
 * invited is not, and pointing at them colours them in: the press invites. No tile, ring, badge or plus.
 */

import type { CSSProperties, ReactNode } from "react";
import { firstName, togetherLooks, type FigureLook } from "./togetherLooks";
import "./together.css";

const HAIR: ReactNode[] = [
  <path key="cap" d="M32 33C29 3 71 3 68 33 60 23 40 23 32 33Z" />,
  <g key="curls">
    <circle cx="38" cy="21" r="8" /><circle cx="48" cy="16" r="9" /><circle cx="58" cy="18" r="8" />
    <circle cx="65" cy="26" r="6" /><circle cx="35" cy="28" r="6" />
  </g>,
  <g key="bun"><circle cx="50" cy="9" r="6" /><path d="M32 33C29 5 71 5 68 33 60 24 40 24 32 33Z" /></g>,
  <path key="tuft" className="together-line" d="M43 22q3-5 6 0q3-5 6 0" />,
  <path key="sweep" d="M32 35C26 4 62 0 68 23 56 20 44 23 38 35Z" />,
];

/** one person: head, shoulders and a body that runs off the bottom of its box */
export function TogetherFigure({ look }: { look: FigureLook }) {
  const face = look.lean * 2;
  return (
    <svg className="together-figure" viewBox="0 0 100 150" data-hue={look.hue} aria-hidden>
      <g className="together-rise"><g transform={`translate(0 ${look.drop})`}>
        <path className="together-fill" d="M4 240V92C4 68 22 58 42 56H58C78 58 96 68 96 92V240Z" />
        <path className="together-ink" d="M39 56C43 66 57 66 61 56V60C57 70 43 70 39 60Z" />
        <path className="together-line" d="M35 70Q50 80 65 70" />
        <path className="together-line" d="M22 114V240M78 114V240" />
        <g transform={`rotate(${look.lean * 5} 50 58)`}>
          <rect className="together-fill" x="33" y="14" width="34" height="44" rx="16" />
          <circle className="together-fill" cx={look.lean < 0 ? 33 : 67} cy="38" r="5" />
          <g className="together-ink">{HAIR[look.hair]}</g>
          <circle className="together-ink" cx={44 + face} cy="37" r="1.8" />
          <circle className="together-ink" cx={55 + face} cy="37" r="1.8" />
          <path className="together-line" d={`M${50 + face} 38v6h-2.5M${45 + face} 48q5 4 10 0`} />
        </g>
      </g></g>
    </svg>
  );
}

export interface TogetherSeatProps {
  name: string;
  /** what stands here: a person's look, or an agent's own figure */
  look?: FigureLook;
  figure?: ReactNode;
  /** coloured in: in the huddle, or invited */
  on?: boolean;
  /** the word under the figure when it is not the first name ("You") */
  label?: string;
  note?: "invited" | "sending";
  agent?: boolean;
  /** a press: without one the seat is someone standing here, not a control */
  press?: { label: string; tip: string; description?: string; disabled?: boolean; busy?: boolean; onPress(): void; data?: Record<string, string | undefined> };
}

export function TogetherSeat({ name, look, figure, on, label, note, agent, press }: TogetherSeatProps) {
  const cls = "together-seat" + (on ? " is-on" : "") + (agent ? " is-agent" : "") + (note ? " is-" + note : "");
  const body = <>
    <span className="together-stand">{look ? <TogetherFigure look={look} /> : figure}</span>
    <span className="together-name">
      {note === "invited" && <svg className="together-tick" viewBox="0 0 12 12" aria-hidden><path d="M2.5 6.4l2.3 2.3 4.7-5.2" /></svg>}
      {label ?? firstName(name)}
    </span>
  </>;
  if (!press) return <span className={cls} title={name} data-together={name}>{body}</span>;
  return (
    <button type="button" className={cls} aria-label={press.label} aria-description={press.description} aria-busy={press.busy || undefined}
      data-tip={press.tip} data-together={name} disabled={press.disabled} onClick={press.onPress} {...press.data}>
      {body}
    </button>
  );
}

/** the row they stand in: `count` seats share its width, `size` fixes one figure's width, `wrap` lets a long row take a second line */
export function Together({ children, label, size, count, wrap }: { children: ReactNode; label: string; size?: string; count?: number; wrap?: boolean }) {
  const style = { ...(size ? { "--fig-w": size } : {}), ...(count ? { "--fig-n": count } : {}) } as CSSProperties;
  return <div className={"together" + (wrap ? " is-wrap" : "")} role="group" aria-label={label} style={style}>{children}</div>;
}

/**
 * What a huddle’s card wears when it is drawn too small to read: its name set large over the people in it,
 * coloured in, or three quiet figures when nobody is. Drawn, not a picture file, so it is sharp at any zoom.
 */
export function TogetherPoster({ name, people, live, seed }: { name: string; people: string[]; live: boolean; seed: string }) {
  const keys = people.length ? people.slice(0, 5) : [0, 1, 2].map(i => seed + ":" + i);
  const looks = togetherLooks(keys);
  return <div className="together-poster" data-huddle-poster={live ? "live" : "quiet"} aria-hidden>
    <span className={"together-poster-name" + (live ? " is-live" : "")}>{name}</span>
    <Together label={name} count={keys.length}>
      {keys.map((key, i) => <TogetherSeat key={key} name={key} look={looks[i]} on={people.length > 0} />)}
    </Together>
  </div>;
}

/** `#/design`: every state a figure can be in, then the poster live and quiet */
export function TogetherSpecimen() {
  const names = ["Ada Lovelace", "Kai Moreno", "Ivo Sato", "Lea Okafor", "Noa Berg", "Tom Reyes"];
  const looks = togetherLooks(names);
  const press = (label: string, disabled = false) => ({ label, tip: label, disabled, onPress: () => {} });
  return <div className="together-sample">
    <Together label="Every state of a figure">
      <TogetherSeat name={names[0]} label="You" look={looks[0]} on />
      <TogetherSeat name={names[1]} look={looks[1]} on />
      <TogetherSeat name={names[2]} look={looks[2]} press={press("Invite Ivo Sato")} />
      <TogetherSeat name={names[3]} look={looks[3]} press={press("Invite Lea Okafor")} />
      <TogetherSeat name={names[4]} look={looks[4]} on note="sending" press={press("Inviting Noa Berg", true)} />
      <TogetherSeat name={names[5]} look={looks[5]} on note="invited" press={press("Tom Reyes: invited", true)} />
    </Together>
    <div className="together-sample-posters">
      <div><TogetherPoster name="Airform design review" people={names.slice(0, 4)} live seed="sample" /></div>
      <div><TogetherPoster name="Weekly sync" people={[]} live={false} seed="sample" /></div>
    </div>
  </div>;
}
