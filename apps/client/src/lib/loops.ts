/**
 * The looping videos on the screen, measured together and given their turns by one rule (lib/loopPolicy.ts). A loop
 * asks with `useLoopTurn` and is told whether to play and how wide a still it needs.
 *
 * Sizes are read in one pass once the camera is calm (lib/calm.ts), never while it moves; one that leaves the screen
 * stops at once; and those whose turn it is start one at a time.
 */

import { useCallback, useEffect, useState } from "react";
import { onCamera } from "../state/camera";
import { whenCalm } from "./calm";
import { onFullscreen } from "./cardUse";
import { LOD_WIDTHS, nextLevel } from "./imageLod";
import { chooseLoops, LOOP_MIN_WIDTH, LOOPS_AT_ONCE, middleDistance } from "./loopPolicy";

export interface LoopTurn {
  /** on the screen, or within 200 px of it */
  near: boolean;
  /** its turn: play */
  play: boolean;
  /** the width of still that is sharp at the size it is drawn */
  level: number;
  /** this person asks for less motion */
  reduced: boolean;
}

interface Entry {
  id: string;
  auto: boolean;
  near: boolean;
  on: boolean;
  width: number;
  distance: number;
  turn: LoopTurn;
  tell(t: LoopTurn): void;
}

const entries = new Map<Element, Entry>();
/** what this person pressed, by card, for this visit: true plays it, false pauses it */
const asked = new Map<string, boolean>();
/** the starts waiting for their moment */
const starting = new Map<Entry, () => void>();

const lessMotion = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;

function tell(e: Entry, next: Partial<LoopTurn>) {
  const t = { ...e.turn, ...next };
  if (t.near === e.turn.near && t.play === e.turn.play && t.level === e.turn.level && t.reduced === e.turn.reduced) return;
  e.turn = t;
  e.tell(t);
}

function stop(e: Entry) {
  starting.get(e)?.();
  starting.delete(e);
  tell(e, { play: false });
}

let pending: (() => void) | null = null;
/** measure and choose again, once the camera is calm */
function settle() {
  if (pending || !entries.size) return;
  pending = whenCalm(() => {
    pending = null;
    const [vw, vh] = [window.innerWidth, window.innerHeight];
    const full = document.fullscreenElement;
    const shown = [...entries].filter(([el, e]) => e.on && (!full || full.contains(el)));
    for (const [el, e] of shown) {
      const r = el.getBoundingClientRect();
      e.width = r.width;
      e.distance = middleDistance(r, vw, vh);
    }
    const seen = new Set(shown.map(([, e]) => e));
    const reduced = lessMotion?.matches ?? false;
    const turns = document.hidden
      ? new Set<string>()
      : chooseLoops(
          shown.map(([, e]) => ({ id: e.id, on: true, width: e.width, distance: e.distance, playing: e.turn.play, asked: asked.get(e.id), auto: e.auto })),
          { max: LOOPS_AT_ONCE, minWidth: LOOP_MIN_WIDTH, reduced },
        );
    for (const e of entries.values()) {
      tell(e, { reduced, ...(seen.has(e) ? { level: nextLevel(e.turn.level, e.width * (window.devicePixelRatio || 1)) } : {}) });
      if (!seen.has(e) || !turns.has(e.id)) stop(e);
      else if (!e.turn.play && !starting.has(e))
        starting.set(
          e,
          whenCalm(() => {
            starting.delete(e);
            tell(e, { play: true });
          }),
        );
    }
  });
}

const watch = (margin: string, apply: (e: Entry, inside: boolean) => void) =>
  new IntersectionObserver(
    (changes) => {
      for (const c of changes) {
        const e = entries.get(c.target);
        if (e) apply(e, c.isIntersecting);
      }
      settle();
    },
    { rootMargin: margin },
  );

let observers: { near: IntersectionObserver; on: IntersectionObserver; size: ResizeObserver } | null = null;
function observe() {
  if (observers) return observers;
  // what plays plays on through a pan: stopping and starting again dropped more frames than it saved (measured 2026-12-23)
  onCamera(settle);
  onFullscreen(settle);
  lessMotion?.addEventListener("change", settle);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) for (const e of entries.values()) stop(e);
    settle();
  });
  window.addEventListener("resize", settle);
  // a section's fit or a card moved by someone else changes how big it is drawn, with nothing here to hear it
  window.setInterval(() => !document.hidden && [...entries.values()].some((e) => e.on) && settle(), 2000);
  return (observers = {
    near: watch("200px", (e, near) => tell(e, { near })),
    on: watch("0px", (e, on) => {
      e.on = on;
      if (!on) stop(e);
    }),
    size: new ResizeObserver(settle),
  });
}

/**
 * A loop's turn. `id` is the card's (what a person pressed is remembered by it); `active` false takes it out (a still
 * picture, a page that is live over it); `auto` false plays only when pressed.
 */
export function useLoopTurn(ref: React.RefObject<HTMLElement | null>, id: string, { active = true, auto = true } = {}) {
  const [turn, setTurn] = useState<LoopTurn>({ near: false, play: false, level: LOD_WIDTHS[0], reduced: lessMotion?.matches ?? false });
  useEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    const e: Entry = { id, auto, near: false, on: false, width: 0, distance: 0, turn: { near: false, play: false, level: LOD_WIDTHS[0], reduced: lessMotion?.matches ?? false }, tell: setTurn };
    entries.set(el, e);
    const o = observe();
    o.near.observe(el);
    o.on.observe(el);
    o.size.observe(el);
    return () => {
      o.near.unobserve(el);
      o.on.unobserve(el);
      o.size.unobserve(el);
      starting.get(e)?.();
      starting.delete(e);
      entries.delete(el);
      setTurn((t) => ({ ...t, play: false }));
      settle();
    };
  }, [ref, id, active, auto]);
  /** this person's press: play it, or pause it, for this visit */
  const press = useCallback(() => {
    asked.set(id, !turn.play);
    settle();
  }, [id, turn.play]);
  return { ...turn, press };
}
