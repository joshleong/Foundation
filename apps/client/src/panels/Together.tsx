/**
 * The people of a huddle, standing together (2026-12-20, 2026-12-23, Josh; DESIGN.md, "Together" and "The people of a
 * huddle stand on its frame"): one row, shoulders overlapping, bodies cut by the bottom edge of whatever holds them.
 * Someone in the huddle is coloured in and awake; someone who could be invited is asleep in the quiet tones, and
 * pointing at them wakes them: the press invites. A press on someone invited takes it back, and they go to sleep again.
 * Their name, and the word for where they stand, are over their head.
 */

import { FLOWFORM } from "../backend/line";
import { coat } from "./figureColours";
import { SideArms, ClayHead, type Gesture } from "./SideArms";
import { BODY, HEAD, HAIR, EYES, SMILE } from "../characters/PlainFigure";
import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { easings } from "@foundation/ui";
import { firstName, togetherLooks, type FigureLook } from "./togetherLooks";
import type { Arrangement, Spot } from "./ring";
import type { Presence } from "./meetingActivity";
import "./together.css";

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
export function TogetherFigure({ look, gesture = "rest", paired = false }: { look: FigureLook; gesture?: Gesture; paired?: boolean }) {
  const id = "f" + useId().replace(/[^\w-]/g, "");
  const face = look.lean * 2.5;
  const hair = HAIR[look.hair];
  const ear = look.lean < 0 ? 31.5 : 68.5;
  return (
    <span className="together-figure" data-hue={look.hue} aria-hidden
      style={{ ...(!FLOWFORM && { "--coat": coat(look.hue) }), "--arm-x": look.hue % 2 ? "18%" : "82%", "--arm-way": look.hue % 2 ? -1 : 1, "--fig-drop": look.drop, "--fig-tip": look.lean, "--fig-beat": (look.hue * 3 + look.hair * 5 + look.drop) % 11 } as CSSProperties}>
      <span className="together-rise">
        {FLOWFORM && <span className="together-arm">
          <svg viewBox="0 0 100 150">
            <g transform={look.hue % 2 ? "matrix(-1 0 0 1 100 0)" : undefined}>
              <path className="together-limb" d="M78 104C89 88 91 62 88 27" />
              <path className="together-limb-shade" d="M82 104C93 88 95 62 91.5 30" />
              <g className="together-hand">
                <path className="together-limb is-finger" d="M84.5 20 80.5 7.5M88 19 87.5 4.5M91.5 20 94.5 7M83.5 27 76.5 21.5" />
                <ellipse className="together-fill" cx="88" cy="23.5" rx="6.4" ry="7.4" />
              </g>
            </g>
          </svg>
        </span>}
        {!FLOWFORM && <SideArms pose={gesture} left={look.lean > 0 || (!look.lean && !!(look.hue % 2))} paired={paired} />}
        {FLOWFORM && <svg className="together-body" viewBox="0 0 100 150">
          <Clay id={id} />
          <path className="together-fill" d={BODY} />
          {/* round at the sides, all the way down; the light only on the shoulders */}
          <path fill={`url(#${id}r)`} d={BODY} />
          <g opacity="0.55" transform="translate(0 64)"><path fill={`url(#${id}l)`} d="M4 86V32C4 9 20 3 39 0H61C80 3 96 9 96 32V86Z" /></g>
          <path className="together-cast" d="M43 57H57C57 61 58 63 61 63.5Q51 72 41 64 43 62 43 57Z" />
        </svg>}
        <span className="together-head">
          {FLOWFORM ? <svg viewBox="0 0 100 150">
            <Clay id={id + "h"} />
            <circle className="together-fill" cx={ear} cy="37" r="4.6" />
            <circle fill={`url(#${id}hd)`} cx={ear} cy="37" r="4.6" />
            <rect className="together-fill" {...HEAD} />
            <rect fill={`url(#${id}hd)`} {...HEAD} />
            <rect fill={`url(#${id}hl)`} {...HEAD} />
            <g className="together-ink">{hair.ink}</g>
            <path className="together-gloss" d={hair.gloss} />
          </svg> : <ClayHead hair={look.hair} />}
          <svg className="together-face" viewBox="0 0 100 150">
            <g transform={`translate(${face} 0)`}>
              <path className="together-line together-smile" d={SMILE} />
              <path className="together-line together-hum" d="M47.5 49H52.5" />
              <path className="together-line together-shut" d="M40.5 38.5H46M54 38.5H59.5" />
            </g>
          </svg>
          <svg className="together-eyes" viewBox="0 0 100 150">
            <path className="together-line" transform={`translate(${face} 0)`} d={EYES} />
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
  /** where they are, for someone who isn't in the huddle: the dot by the name, and what their arm does */
  presence?: Presence;
  /** their place round a tall card's edges, in place of the row */
  spot?: Spot;
  /** a press: without one the seat is someone standing here, not a control */
  press?: { label: string; tip: string; description?: string; disabled?: boolean; busy?: boolean; /** it undoes what stands: they are invited, and this takes it back */ back?: boolean; onPress(): void; data?: Record<string, string | undefined> };
}

export function TogetherSeat({ name, look, figure, on, label, standing, word, agent, presence, spot, press }: TogetherSeatProps) {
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
  const cls = "together-seat" + (on ? " is-on" : "") + (agent ? " is-agent" : "") + (press && !press.disabled ? (press.back ? " is-returnable" : " is-invitable") : "") + (standing ? " is-" + standing : "");
  // an offer opens beside the name; how an invitation stands is read over it
  const offer = standing === "invite" || standing === "declined";
  const style = {
    ...(look ? { "--fig-drop": look.drop } : {}),
    ...(spot ? { "--at-x": spot.x + "px", "--at-y": spot.y + "px", "--turn": spot.turn.toFixed(1) } : {}),
  } as CSSProperties;
  const body = <>
    <span className="together-tag" data-far-rest data-ink-kept>
      {standing && <span key={standing + (word ?? "")} className={"together-word" + (kept ? " is-kept" : "")} data-back={press?.back ? "Un-invite" : undefined}><span>{word ?? STANDING[standing]}</span></span>}
      {presence && <i className="together-dot" aria-hidden />}
      <span className="together-name">{label ?? firstName(name)}</span>
    </span>
    <span ref={stand} className="together-stand">
      {look ? <TogetherFigure look={look} gesture={presence === "here" ? "curl" : presence === "online" ? "low" : "rest"} /> : figure}
      {press && (offer || press.back) && <span className="together-plus" data-far-rest aria-hidden>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d={offer ? "M8 3.5v9M3.5 8h9" : "M3.5 8h9"} /></svg>
      </span>}
    </span>
  </>;
  if (!press) return <span className={cls} style={style} title={name} data-together={name} data-presence={presence}>{body}</span>;
  return (
    <button type="button" className={cls} style={style} aria-label={press.label} aria-description={press.description} aria-busy={press.busy || undefined}
      data-tip={press.tip} data-together={name} data-presence={presence} aria-disabled={press.disabled || undefined}
      onClick={() => { if (!press.disabled) press.onPress(); }} {...press.data}>
      {body}
    </button>
  );
}

/** the row they stand in: `count` seats share its width, `size` fixes one figure's width, `line` keeps every figure
 *  its size and lets a long row run on, to be scrolled, and `ring` stands them round the edges of what holds them (panels/ring.ts) */
export function Together({ children, label, size, count, line, ring }: { children: ReactNode; label: string; size?: string; count?: number; line?: boolean; ring?: Arrangement }) {
  const round = ring?.kind === "ring" ? ring : undefined;
  const style = { ...(round ? { "--stand-w": round.size.toFixed(1) + "px" } : size ? { "--stand-w": size } : {}), ...(count ? { "--fig-n": count } : {}) } as CSSProperties;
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
  return <div ref={row} className={"together" + (round ? " is-ring" : line ? " is-line" : "")} role="group" aria-label={label} style={style}
    onPointerMove={over} onPointerLeave={() => look(null)}>{children}</div>;
}

/** `#/design`: every state a figure can be in */
export function TogetherSpecimen() {
  const [now, setNow] = useState<Record<number, Standing>>({});
  const names = ["Ada Lovelace", "Kai Moreno", "Ivo Sato", "Noa Berg", "Tom Reyes", "Mira Chen", "Zoe Grove"];
  const looks = togetherLooks(names);
  const states = (["here", "here", "invite", "sending", "invited", "accepted", "declined"] as Standing[]).map((s, i) => now[i] ?? s);
  const back = (i: number) => states[i] === "invited" || states[i] === "accepted";
  const where: (Presence | undefined)[] = [undefined, undefined, "here", "online", "offline", "online", "unknown"];
  return <div className="together-sample">
    <div className="together-sample-frame">
      <Together label="Every state of a figure" count={names.length}>
        {names.map((name, i) => <TogetherSeat key={name} name={name} label={i ? undefined : "You"} look={looks[i]} presence={where[i]} standing={i ? states[i] : undefined}
          on={!["invite", "declined"].includes(states[i])}
          press={i < 2 ? undefined : { label: name + ": " + STANDING[states[i]], tip: name, disabled: states[i] === "sending", back: back(i), onPress: () => setNow({ ...now, [i]: back(i) ? "invite" : "invited" }) }} />)}
      </Together>
    </div>
  </div>;
}
