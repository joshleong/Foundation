/**
 * The threads between the paper's dots round where a carried card will land (lib/dotThreads.ts), on one canvas over
 * the section's paper and under its cards. When the landing moves, the new threads draw themselves dot to dot, away
 * from where it was, and the old ones let go; what both share stays put. A card set down sends one faint ripple out
 * along them as they go (`down`). It draws only while something is moving.
 */

import { useEffect, useLayoutEffect, useRef } from "react";
import { DOT_PHASE, DOT_PITCH } from "../gl/background";
import { FLOWFORM } from "../backend/line";
import { SETTLE_MS, away, pulseInk, threadsFor, type Dots, type Rect, type Thread } from "../lib/dotThreads";
import { camera, toWorld } from "../state/camera";

/** ms: one thread's own draw, how much later each dot further away starts, the latest any starts, and letting go */
const DRAW = 220;
const STEP = 16;
const LATEST = 150;
const LET_GO = 180;
/** and letting go of the last of them, once the card is down or put back */
const LET_ALL_GO = FLOWFORM ? LET_GO : 420;
/** how finely a thread's ink is told apart from another's: one stroke for all of the same */
const INKS = 48;
/** a thread at full ink, and the dots it joins */
const LINE = 0.34;
const DOT = 0.7;

interface Live extends Thread {
  /** when it starts to draw */
  from: number;
  /** its ink when it was last told to change, and when that was */
  was: number;
  at: number;
  going: boolean;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const part = (now: number, from: number, ms: number) => Math.max(0, Math.min(1, (now - from) / ms));
const inkAt = (t: Live, now: number, letGo: number) => t.was + ((t.going ? 0 : t.ink) - t.was) * easeOut(part(now, t.at, letGo));

/** the paper's dots in the host's own px, and how many screen px one of its px is */
function dotsUnder(host: HTMLElement): { dots: Dots; k: number } {
  const box = host.getBoundingClientRect();
  const k = host.offsetWidth ? box.width / host.offsetWidth || 1 : 1;
  // off the grid (#/design) the specimen's own dots start at its corner
  if (!host.closest(".grid-viewport") || !camera.scale) return { k, dots: { pitch: DOT_PITCH, x: DOT_PHASE, y: DOT_PHASE } };
  const px = camera.scale / k;
  const at = toWorld(box.left - camera.left, box.top - camera.top);
  const first = (v: number) => ((((DOT_PHASE - v) % DOT_PITCH) + DOT_PITCH) % DOT_PITCH) * px;
  return { k, dots: { pitch: DOT_PITCH * px, x: first(at.x), y: first(at.y) } };
}

/** `land`: where the carried card lands (null: nothing is carried). `down`: where it was just set down, for as long as that shows */
export function DotThreads({ land, down = null }: { land: Rect | null; down?: Rect | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef(new Map<string, Live>());
  const last = useRef<Rect | null>(null);
  const raf = useRef(0);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  useLayoutEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !host || !ctx) return;
    const threads = live.current;
    if (!land && !threads.size) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const now = performance.now();
    const letGo = land ? LET_GO : LET_ALL_GO;
    const ripple = down && !still ? { from: down, at: now } : null;
    const { dots, k } = dotsUnder(host);
    const room = { w: host.offsetWidth, h: host.offsetHeight };

    const next = new Map((land ? threadsFor(land, dots, room) : []).map((t) => [t.key, t]));
    // the wave runs out from where the landing was; the first one, from its own middle
    const origin = last.current ?? (land && { x: land.x + land.w / 2, y: land.y + land.h / 2, w: 0, h: 0 });
    last.current = land;
    for (const [key, t] of threads) {
      const to = next.get(key);
      if (!to && t.going) continue;
      t.was = inkAt(t, now, LET_GO);
      t.at = now;
      t.going = !to;
      if (to) t.ink = to.ink;
    }
    for (const [key, t] of next) {
      if (threads.has(key) || !origin) continue;
      const a = away(t.x1, t.y1, origin);
      const b = away(t.x2, t.y2, origin);
      const flip = b < a;
      threads.set(key, {
        ...t,
        ...(flip && { x1: t.x2, y1: t.y2, x2: t.x1, y2: t.y1 }),
        from: still ? 0 : now + Math.min(LATEST, (Math.min(a, b) / dots.pitch) * STEP),
        was: t.ink,
        at: now,
        going: false,
      });
    }
    if (still) for (const [key, t] of threads) t.going ? threads.delete(key) : (t.was = t.ink);

    // only as large as what it draws, at the screen's own px
    let x0 = Infinity, y0 = Infinity, x1 = 0, y1 = 0;
    for (const t of threads.values()) {
      x0 = Math.min(x0, t.x1, t.x2);
      y0 = Math.min(y0, t.y1, t.y2);
      x1 = Math.max(x1, t.x1, t.x2);
      y1 = Math.max(y1, t.y1, t.y2);
    }
    const rim = 2 / k;
    x0 = Math.max(0, x0 - rim);
    y0 = Math.max(0, y0 - rim);
    const w = Math.max(0, Math.min(room.w, x1 + rim) - x0);
    const h = Math.max(0, Math.min(room.h, y1 + rim) - y0);
    const res = Math.min(k * Math.min(devicePixelRatio || 1, 2), 4096 / Math.max(1, w), 4096 / Math.max(1, h));
    canvas.style.left = `${x0}px`;
    canvas.style.top = `${y0}px`;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    canvas.width = Math.ceil(w * res);
    canvas.height = Math.ceil(h * res);
    const ink = getComputedStyle(canvas).color;

    const draw = () => {
      const t0 = performance.now();
      let moving = false;
      ctx.setTransform(res, 0, 0, res, -x0 * res, -y0 * res);
      ctx.clearRect(x0, y0, w, h);
      ctx.strokeStyle = ctx.fillStyle = ink;
      ctx.lineWidth = 1 / k;
      // one stroke for every thread of about the same ink
      const lines = new Map<number, Path2D>();
      const marks = new Map<number, Path2D>();
      const pathOf = (m: Map<number, Path2D>, a: number) => {
        const step = Math.round(a * INKS);
        let p = m.get(step);
        if (!p) m.set(step, (p = new Path2D()));
        return p;
      };
      const mark = 1.25 / k;
      for (const [key, t] of threads) {
        const own = inkAt(t, t0, letGo);
        const more = ripple ? pulseInk(t0 - ripple.at, away((t.x1 + t.x2) / 2, (t.y1 + t.y2) / 2, ripple.from) / dots.pitch) : 0;
        // a ripple still to come keeps its threads
        if (t.going && own <= 0.01 && !(ripple && t0 - ripple.at < SETTLE_MS)) {
          threads.delete(key);
          continue;
        }
        const a = Math.min(1, own + more);
        const p = easeOut(part(t0, t.from, DRAW));
        if (p < 1 || part(t0, t.at, letGo) < 1 || (ripple && t0 - ripple.at < SETTLE_MS)) moving = true;
        if (!p || a < 0.5 / INKS) continue;
        const x = t.x1 + (t.x2 - t.x1) * p;
        const y = t.y1 + (t.y2 - t.y1) * p;
        const line = pathOf(lines, a);
        line.moveTo(t.x1, t.y1);
        line.lineTo(x, y);
        const dot = pathOf(marks, a);
        dot.moveTo(t.x1 + mark, t.y1);
        dot.arc(t.x1, t.y1, mark, 0, Math.PI * 2);
      }
      for (const [step, p] of lines) {
        ctx.globalAlpha = (step / INKS) * LINE;
        ctx.stroke(p);
      }
      for (const [step, p] of marks) {
        ctx.globalAlpha = (step / INKS) * DOT;
        ctx.fill(p);
      }
      if (moving) raf.current = requestAnimationFrame(draw);
    };
    cancelAnimationFrame(raf.current);
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [land?.x, land?.y, land?.w, land?.h, down]);

  return <canvas ref={ref} className="dot-threads" data-dot-threads />;
}
