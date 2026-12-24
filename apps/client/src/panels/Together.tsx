/**
 * The people of a huddle, standing together (2026-12-20, 2026-12-23, Josh; DESIGN.md, "Together" and "The people of a
 * huddle stand on its frame"): one row, shoulders overlapping, bodies cut by the bottom edge of whatever holds them.
 * Someone in the huddle is coloured in and awake; someone who could be invited is asleep in the quiet tones, and
 * pointing at them wakes them: the press invites. Their name, and the word for where they stand, are over their head.
 */

import { useEffect, useId, useRef, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { easings } from "@foundation/ui";
import { firstName, togetherLooks, type FigureLook } from "./togetherLooks";
import "./together.css";

/** hair in the one ink, and where the light catches it */
const HAIR: { ink: ReactNode; gloss: string }[] = [
  { ink: <path d="M23 40C18 4 82 4 77 40 72 27 62 25 50 25S28 27 23 40Z" />, gloss: "M32 21Q38 14 48 13" },
  { ink: <><circle cx="29" cy="27" r="9" /><circle cx="38" cy="18" r="10" /><circle cx="51" cy="14" r="11" /><circle cx="64" cy="18" r="10" /><circle cx="72" cy="28" r="8" /></>, gloss: "M33 17Q36 13 41 12M47 9Q51 6 56 8" },
  { ink: <><circle cx="50" cy="5" r="9" /><path d="M23 39C19 3 81 3 77 39 70 24 30 24 23 39Z" /></>, gloss: "M31 23Q37 16 47 14M46 2Q49 0 52 1" },
  { ink: <path d="M44 17C40 8 46 3 52 4 49 7 51 9 53 10 57 5 63 6 64 9 59 10 59 14 58 18 53 15 48 15 44 17Z" />, gloss: "M47 11Q48 8 50 7" },
  { ink: <path d="M23 43C15 8 60-2 78 27 66 21 52 23 42 27 33 30 27 34 23 43Z" />, gloss: "M30 23Q37 13 50 12" },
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
  </defs>;
}

const BODY = "M2 900V104C2 76 22 64 50 64S98 76 98 104V900Z";

/**
 * One person: a head on shoulders, and a body that runs on past the bottom of its box, so whatever it stands on cuts it.
 * The body, the head and the eyes are three layers: breathing, nodding and blinking move layers and redraw nothing.
 */
export function TogetherFigure({ look }: { look: FigureLook }) {
  const id = "f" + useId().replace(/[^\w-]/g, "");
  const face = look.lean * 2.5;
  const hair = HAIR[look.hair];
  return (
    <span className="together-figure" data-hue={look.hue} aria-hidden
      style={{ "--fig-drop": look.drop, "--fig-tip": look.lean, "--fig-beat": (look.hue * 3 + look.hair * 5 + look.drop) % 11 } as CSSProperties}>
      <span className="together-rise">
        <svg className="together-body" viewBox="0 0 100 150">
          <Clay id={id} />
          <path className="together-fill" d={BODY} />
          <g transform="translate(0 64)"><path fill={`url(#${id}l)`} d="M2 86V40C2 12 22 0 50 0S98 12 98 40V86Z" /></g>
          {/* round at the sides, all the way down: the shade is drawn as two soft edges */}
          <path className="together-side" d="M98 900V104C98 88 91 78 80 71 88 84 90 96 90 112V900Z" />
          <path className="together-side is-faint" d="M2 900V104C2 88 9 78 20 71 13 84 11 96 11 112V900Z" />
          <path className="together-crease" d="M21 118Q19 142 20 900M79 118Q81 142 80 900" />
          <ellipse className="together-cast" cx="51" cy="68" rx="21" ry="7.5" />
          <path className="together-crease" d="M30 71Q50 84 70 71" />
        </svg>
        <span className="together-head">
          <svg viewBox="0 0 100 150">
            <Clay id={id + "h"} />
            {look.hair === 4 && <path className="together-ink" d="M24 36C20 48 21 58 26 63L31 40Z" />}
            {[24, 76].map((x) => <g key={x}>
              <circle className="together-fill" cx={x} cy="44" r="6" />
              <circle fill={`url(#${id}hd)`} cx={x} cy="44" r="6" />
            </g>)}
            <rect className="together-fill" x="24" y="14" width="52" height="53" rx="25" />
            <rect fill={`url(#${id}hd)`} x="24" y="14" width="52" height="53" rx="25" />
            <rect fill={`url(#${id}hl)`} x="24" y="14" width="52" height="53" rx="25" />
            <g className="together-ink">{hair.ink}</g>
            <path className="together-gloss" d={hair.gloss} />
          </svg>
          <svg className="together-face" viewBox="0 0 100 150">
            <g transform={`translate(${face} 0)`}>
              <ellipse className="together-cheek" cx="35" cy="53" rx="4.6" ry="2.8" />
              <ellipse className="together-cheek" cx="65" cy="53" rx="4.6" ry="2.8" />
              <ellipse className="together-cast" cx="50.6" cy="51.4" rx="3.2" ry="1.8" />
              <circle className="together-fill" cx="50" cy="49.6" r="2.7" />
              <circle className="together-shine" cx="49.2" cy="48.7" r="1" />
              <path className="together-line together-smile" d="M44 56.5Q50 61.5 56 56.5" />
              <path className="together-line together-hum" d="M47.5 57.5Q50 59 52.5 57.5" />
              <path className="together-line together-shut" d="M36.5 44.5q4 3.6 8 0M55.5 44.5q4 3.6 8 0" />
            </g>
          </svg>
          <svg className="together-eyes" viewBox="0 0 100 150">
            <g transform={`translate(${face} 0)`}>
              {[41, 59].map((x) => <g key={x}>
                <ellipse className="together-ink" cx={x} cy="44" rx="3.1" ry="4" />
                <circle className="together-shine" cx={x - 0.9} cy="42.4" r="1.15" />
              </g>)}
            </g>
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
  agent?: boolean;
  /** a press: without one the seat is someone standing here, not a control */
  press?: { label: string; tip: string; description?: string; disabled?: boolean; busy?: boolean; onPress(): void; data?: Record<string, string | undefined> };
}

export function TogetherSeat({ name, look, figure, on, label, standing, agent, press }: TogetherSeatProps) {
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
      {standing && <span key={standing} className={"together-word" + (kept ? " is-kept" : "")}><span>{STANDING[standing]}</span></span>}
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
