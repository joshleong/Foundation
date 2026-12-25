/**
 * The people of a huddle, standing together (2026-12-20, 2026-12-23, Josh; DESIGN.md, "Together" and "The people of a
 * huddle stand on its frame"): one row, shoulders overlapping, bodies cut by the bottom edge of whatever holds them.
 * Someone in the huddle is coloured in and awake; someone who could be invited is asleep in the quiet tones, and
 * pointing at them wakes them: the press invites. Their name, and the word for where they stand, are over their head.
 */

import { BODY, HEAD } from "../characters/PlainFigure";
import { useEffect, useId, useRef, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { easings } from "@foundation/ui";
import { firstName, togetherLooks, type FigureLook } from "./togetherLooks";
import "./together.css";

/** hair in the one ink, and where the light catches it */
const HAIR: { ink: ReactNode; gloss: string }[] = [
  { ink: <path d="M29.5 34C26 1 74 1 70.5 34 62 22 38 22 29.5 34Z" />, gloss: "M37 17Q42 12 49 11" },
  { ink: <><circle cx="33" cy="28" r="6.6" /><circle cx="36.5" cy="20" r="8.6" /><circle cx="48" cy="14" r="10" /><circle cx="59.5" cy="17" r="9" /><circle cx="67" cy="26" r="6.8" /></>, gloss: "M42 11Q46 7.5 51 8" },
  { ink: <><circle cx="50" cy="6" r="7" /><path d="M29.5 34C26 3 74 3 70.5 34 62 24 38 24 29.5 34Z" /></>, gloss: "M37 18Q42 13 49 12" },
  { ink: <path d="M41 14Q45 3 57 6 51 8 53 11 60 7 63 12 55 13 55 18 48 13 41 14Z" />, gloss: "M46 9.5Q48.5 7.5 51 7.5" },
  { ink: <path d="M29.5 35C22 2 62-3 70.5 23 58 18 44 20 35 32Q31.5 30.5 29.5 35Z" />, gloss: "M37 16Q43 9 52 9" },
];

/** where a body's light and shade fall, over whatever colour it is in */
function Clay({ id }: { id: string }) {
  return <defs>
    <radialGradient id={id + "l"} cx="0.32" cy="0.2" r="0.62">
      <stop className="together-lit" offset="0" stopOpacity="0.62" />
      <stop className="together-lit" offset="0.45" stopOpacity="0.16" />
      <stop className="together-lit" offset="1" stopOpacity="0" />
    </radialGradient>
    <radialGradient id={id + "d"} cx="0.4" cy="0.34" r="0.72">
      <stop className="together-dark" offset="0.5" stopOpacity="0" />
      <stop className="together-dark" offset="0.8" stopOpacity="0.16" />
      <stop className="together-dark" offset="1" stopOpacity="0.44" />
    </radialGradient>
    <linearGradient id={id + "r"}>
      <stop className="together-dark" offset="0" stopOpacity="0.16" />
      <stop className="together-dark" offset="0.2" stopOpacity="0" />
      <stop className="together-dark" offset="0.58" stopOpacity="0" />
      <stop className="together-dark" offset="1" stopOpacity="0.4" />
    </linearGradient>
  </defs>;
}

/**
 * One person: a head on shoulders, and a body that runs on past the bottom of its box, so whatever it stands on cuts it.
 * The body, the head and the eyes are three layers: breathing, nodding and blinking move layers and redraw nothing.
 * The face is lines and nothing else (2026-12-24, Josh): two for the eyes, one for the mouth.
 */
export function TogetherFigure({ look }: { look: FigureLook }) {
  const id = "f" + useId().replace(/[^\w-]/g, "");
  const face = look.lean * 2.5;
  const hair = HAIR[look.hair];
  const ear = look.lean < 0 ? 31.5 : 68.5;
  return (
    <span className="together-figure" data-hue={look.hue} aria-hidden
      style={{ "--fig-drop": look.drop, "--fig-tip": look.lean, "--fig-beat": (look.hue * 3 + look.hair * 5 + look.drop) % 11 } as CSSProperties}>
      <span className="together-rise">
        <svg className="together-body" viewBox="0 0 100 150">
          <Clay id={id} />
          <path className="together-fill" d={BODY} />
          {/* round at the sides, all the way down; the light only on the shoulders */}
          <path fill={`url(#${id}r)`} d={BODY} />
          <g opacity="0.55" transform="translate(0 64)"><path fill={`url(#${id}l)`} d="M4 86V32C4 9 20 3 39 0H61C80 3 96 9 96 32V86Z" /></g>
          <path className="together-cast" d="M43 57H57C57 61 58 63 61 63.5Q51 72 41 64 43 62 43 57Z" />
        </svg>
        <span className="together-head">
          <svg viewBox="0 0 100 150">
            <Clay id={id + "h"} />
            <circle className="together-fill" cx={ear} cy="37" r="4.6" />
            <circle fill={`url(#${id}hd)`} cx={ear} cy="37" r="4.6" />
            <rect className="together-fill" {...HEAD} />
            <rect fill={`url(#${id}hd)`} {...HEAD} />
            <rect fill={`url(#${id}hl)`} {...HEAD} />
            <g className="together-ink">{hair.ink}</g>
            <path className="together-gloss" d={hair.gloss} />
          </svg>
          <svg className="together-face" viewBox="0 0 100 150">
            <g transform={`translate(${face} 0)`}>
              <path className="together-line together-smile" d="M45.5 48.5Q50 51 54.5 48.5" />
              <path className="together-line together-hum" d="M47.5 49H52.5" />
              <path className="together-line together-shut" d="M40.5 38.5H46M54 38.5H59.5" />
            </g>
          </svg>
          <svg className="together-eyes" viewBox="0 0 100 150">
            <path className="together-line" transform={`translate(${face} 0)`} d="M43.5 35V41M56.5 35V41" />
          </svg>
        </span>
      </span>
    </span>
  );
}

/** where someone stands: the word over their head, and only what is known */
export type Standing = "invite" | "sending" | "invited" | "accepted" | "declined" | "here";
export const STANDING: Record<Standing, string> = {
  invite: "Invite", sending: "Sending…", invited: "Invited", accepted: "Accepted", declined: "Can't now", here: "Here",
};

export interface TogetherSeatProps {
  name: string;
  /** what stands here: a person's look, or an agent's own figure */
  look?: FigureLook;
  figure?: ReactNode;
  /** coloured in: in the huddle, or invited */
  on?: boolean;
  /** the name over the figure when it is not the first name ("You") */
  label?: string;
  standing?: Standing;
  /** how an invitation reached them, in place of "Invited" ("Emailed", "Seen") */
  word?: string;
  agent?: boolean;
  /** a press: without one the seat is someone standing here, not a control */
  press?: { label: string; tip: string; description?: string; disabled?: boolean; busy?: boolean; onPress(): void; data?: Record<string, string | undefined> };
}

export function TogetherSeat({ name, look, figure, on, label, standing, word, agent, press }: TogetherSeatProps) {
  const stand = useRef<HTMLSpanElement>(null);
  const was = useRef(standing);
  useEffect(() => {
    const before = was.current;
    was.current = standing;
    // a hop when it's known: invited, accepted, here. Not on arriving at a card that already says so
    if (before === standing || !standing || !["invited", "accepted", "here"].includes(standing)) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    stand.current?.animate(
      [{ translate: "0 0" }, { translate: "0 -9%", offset: 0.38 }, { translate: "0 0", scale: "1.03 0.96", offset: 0.72 }, { translate: "0 0" }],
      { duration: 520, easing: `cubic-bezier(${easings.move.join(",")})` },
    );
  }, [standing]);
  // the words for a state stay; an offer ("Invite", "Here") is there only while they are pointed at
  const kept = standing && standing !== "invite" && standing !== "here";
  const cls = "together-seat" + (on ? " is-on" : "") + (agent ? " is-agent" : "") + (press && !press.disabled ? " is-invitable" : "") + (standing ? " is-" + standing : "");
  const style = (look ? { "--fig-drop": look.drop } : undefined) as CSSProperties | undefined;
  const body = <>
    <span className="together-tag">
      {standing && <span key={standing + (word ?? "")} className={"together-word" + (kept ? " is-kept" : "")}><span>{word ?? STANDING[standing]}</span></span>}
      <span className="together-name">{label ?? firstName(name)}</span>
    </span>
    <span ref={stand} className="together-stand">{look ? <TogetherFigure look={look} /> : figure}</span>
  </>;
  if (!press) return <span className={cls} style={style} title={name} data-together={name}>{body}</span>;
  return (
    <button type="button" className={cls} style={style} aria-label={press.label} aria-description={press.description} aria-busy={press.busy || undefined}
      data-tip={press.tip} data-together={name} aria-disabled={press.disabled || undefined}
      onClick={() => { if (!press.disabled) press.onPress(); }} {...press.data}>
      {body}
    </button>
  );
}

/** the row they stand in: `count` seats share its width, `size` fixes one figure's width, `wrap` lets a long row take a second line */
export function Together({ children, label, size, count, wrap }: { children: ReactNode; label: string; size?: string; count?: number; wrap?: boolean }) {
  const style = { ...(size ? { "--stand-w": size } : {}), ...(count ? { "--fig-n": count } : {}) } as CSSProperties;
  const row = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  // whoever is awake looks at the pointer while it is among them: two numbers a figure, once a frame
  const look = (x: number | null, y = 0) => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const heads = [...(row.current?.querySelectorAll<HTMLElement>(".together-figure") ?? [])];
      const boxes = x === null ? [] : heads.map((h) => h.getBoundingClientRect());
      heads.forEach((head, i) => {
        const b = boxes[i];
        const to = (v: number) => String(Math.round(Math.max(-1, Math.min(1, v)) * 100) / 100);
        head.style.setProperty("--look-x", b && x !== null ? to((x - b.left - b.width / 2) / (b.width * 1.5)) : "0");
        head.style.setProperty("--look-y", b ? to((y - b.top - b.height * 0.3) / b.height) : "0");
      });
    });
  };
  const over = (e: PointerEvent) => { if (e.pointerType === "mouse") look(e.clientX, e.clientY); };
  return <div ref={row} className={"together" + (wrap ? " is-wrap" : "")} role="group" aria-label={label} style={style}
    onPointerMove={over} onPointerLeave={() => look(null)}>{children}</div>;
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
  const names = ["Ada Lovelace", "Kai Moreno", "Ivo Sato", "Noa Berg", "Tom Reyes", "Mira Chen", "Zoe Grove"];
  const looks = togetherLooks(names);
  const states: Standing[] = ["here", "here", "invite", "sending", "invited", "accepted", "declined"];
  return <div className="together-sample">
    <div className="together-sample-frame">
      <Together label="Every state of a figure" count={names.length}>
        {names.map((name, i) => <TogetherSeat key={name} name={name} label={i ? undefined : "You"} look={looks[i]} standing={i ? states[i] : undefined}
          on={!["invite", "declined"].includes(states[i])}
          press={i < 2 ? undefined : { label: name + ": " + STANDING[states[i]], tip: name, disabled: states[i] !== "invite" && states[i] !== "declined", onPress: () => {} }} />)}
      </Together>
    </div>
    <div className="together-sample-posters">
      <div><TogetherPoster name="Airform design review" people={names.slice(0, 4)} live seed="sample" /></div>
      <div><TogetherPoster name="Weekly sync" people={[]} live={false} seed="sample" /></div>
    </div>
  </div>;
}
