/**
 * The sign-in's ring: this year, as an instrument (DESIGN.md §5 The year ring). Seven rows of dots stand for each
 * day, and the row that is large is where the moon is that day, so the moon's month runs round the rim as a wave.
 * Inside it the Mondays and the months, then a spoke for each day as long as the sun stands high, then the clock:
 * the hour, the minute and the second, each a bead on its own orbit, with the time read out in the middle. What is
 * past is ink, what is to come is faint, and today is the one blue thing, under the needle.
 *
 * It answers: dots part round the pointer, a press sends a ripple, and the ring turns under a hand, reading out the
 * day the needle is on, and swings back to today when it's let go. While the browser finishes a sign-in the outer
 * orbit is the time that is left.
 *
 * Canvas 2D on the page's own tokens. At rest the ring is one kept picture and only the beads are drawn; it stops
 * while the page is hidden, and under reduced motion it is still and redraws once a minute.
 */
import { onLook } from "@foundation/ui";
import { dayOfYear, moonName, yearDays, type RingDay } from "./yearRing";

export interface RingField {
  /** a ripple, as a press would make (force 1 = a press) */
  tap(x: number, y: number, force?: number): void;
  /** a push, as if a hand had passed (x, y) */
  stir(x: number, y: number, wayX: number, wayY: number, force?: number): void;
  /** the edge of the opening the page is leaving through: dots swell on it */
  dissolve(x: number, y: number, radius: number, band: number): void;
  /** the browser has until `until` to finish (ms), out of `span`; null = nothing is waiting */
  wait(until: number | null, span?: number): void;
  /** where the form stands, so the ring keeps clear of it */
  clear(box: { x: number; y: number; width: number; height: number } | null): void;
  drawNow(): void;
  stop(): void;
}

/** from this width the form stands beside the ring; under it, above */
export const RING_WIDE = 900;
const TAU = Math.PI * 2;
const ROWS = 7;
/** days left open where the year closes on itself */
const SEAM = 6;
const REVEAL_MS = 1100;
const REACH = 92;
const inDesktop = "__TAURI_INTERNALS__" in window;
const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));

export function startRing(root: HTMLElement, canvas: HTMLCanvasElement): RingField {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ctx = canvas.getContext("2d")!;
  const rest = document.createElement("canvas");
  const restCtx = rest.getContext("2d")!;
  let days: RingDay[] = yearDays(new Date());
  let today = dayOfYear(new Date());

  let w = 0;
  let h = 0;
  let dpr = 1;
  let form: { x: number; y: number; width: number; height: number } | null = null;
  let ring = { cx: 0, cy: 0, r: 0, from: Math.PI, wide: true };
  let ink: Record<"frost" | "mist" | "dim" | "pulse" | "hour" | "minute" | "second", string>;
  let display = "";
  let sans = "";
  let restFresh = false;

  const born = performance.now();
  let spin = 0;
  let speed = 0;
  let grab: { at: number; spin: number; x: number; y: number; moved: boolean; t: number } | null = null;
  const hand = { x: 0, y: 0, force: 0, want: 0 };
  let ripples: Array<{ x: number; y: number; at: number; force: number }> = [];
  let front: { x: number; y: number; radius: number; band: number } | null = null;
  let waiting: { until: number; span: number } | null = null;
  let raf = 0;
  let timer = 0;
  let last = 0;
  let stopped = false;

  const readTokens = () => {
    const css = getComputedStyle(root);
    // a token may be a color-mix(); a probe's resolved colour is what a canvas can read
    const probe = root.ownerDocument.createElement("i");
    root.append(probe);
    const colour = (name: string) => {
      probe.style.color = `var(${name})`;
      return getComputedStyle(probe).color;
    };
    ink = {
      frost: colour("--color-frost"),
      mist: colour("--color-mist"),
      dim: colour("--color-dim"),
      pulse: colour("--color-pulse"),
      hour: colour("--chart-1"),
      minute: colour("--chart-3"),
      second: colour("--chart-5"),
    };
    probe.remove();
    display = css.getPropertyValue("--font-display");
    sans = css.getPropertyValue("--font-sans");
    restFresh = false;
  };

  const place = () => {
    const box = root.getBoundingClientRect();
    w = box.width;
    h = box.height;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [canvas, rest]) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const wide = w >= RING_WIDE;
    if (wide) {
      const left = form ? form.x + form.width + 72 : w * 0.36;
      const r = clamp(h * 0.6, 300, Math.max(300, (w - left) * 0.62));
      ring = { cx: Math.max(left + r, w * 0.5), cy: h / 2, r, from: Math.PI, wide };
    } else {
      const r = clamp(w * 0.92, 300, 640);
      const top = Math.max(h * 0.56, form ? form.y + form.height + 40 : 0);
      ring = { cx: w / 2, cy: top + r, r, from: -Math.PI / 2, wide };
    }
    restFresh = false;
  };

  const step = () => TAU / (days.length + SEAM);
  const angle = (i: number) => ring.from + (i - today) * step() + spin;
  /** the day at an angle, or -1 in the seam */
  const dayAt = (a: number) => {
    const n = days.length + SEAM;
    const i = Math.round((a - ring.from - spin) / step()) + today;
    const at = ((i % n) + n) % n;
    return at < days.length ? at : -1;
  };

  /** how far a dot is pushed and swollen by the hand, the ripples and the page's leaving */
  const push = (x: number, y: number, now: number, out: { x: number; y: number; k: number }) => {
    out.x = x;
    out.y = y;
    out.k = 1;
    if (hand.force > 0.01) {
      const dx = x - hand.x;
      const dy = y - hand.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < REACH) {
        const f = (1 - d / REACH) ** 2 * hand.force;
        out.x += (dx / d) * f * 15;
        out.y += (dy / d) * f * 15;
        out.k += f * 1.5;
      }
    }
    for (const p of ripples) {
      const age = (now - p.at) / 1000;
      const dx = x - p.x;
      const dy = y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const off = Math.abs(d - age * 620);
      if (off < 60) {
        const f = (1 - off / 60) * p.force * Math.max(0, 1 - age / 1.3);
        out.x += (dx / d) * f * 11;
        out.y += (dy / d) * f * 11;
        out.k += f * 1.3;
      }
    }
    if (front) {
      const d = front.radius - Math.hypot(x - front.x, y - front.y);
      if (d > -40 && d < front.band) out.k += 1.6 * (1 - Math.abs(d - front.band / 2 + 20) / (front.band / 2 + 20));
    }
  };

  /** the ring itself: everything but the clock */
  const drawRing = (c: CanvasRenderingContext2D, now: number, reveal: number) => {
    const { cx, cy, r } = ring;
    const scale = r / 540;
    const live = hand.force > 0.01 || ripples.length > 0 || front !== null;
    const past = new Path2D();
    const next = new Path2D();
    const blue = new Path2D();
    const spokesPast = new Path2D();
    const spokesNext = new Path2D();
    const p = { x: 0, y: 0, k: 1 };
    const span = Math.max(today, days.length - today);
    for (let i = 0; i < days.length; i++) {
      // it comes up from today, both ways round
      const e = reveal >= 1 ? 1 : clamp((reveal * (span + 40) - Math.abs(i - today)) / 40);
      if (e <= 0) continue;
      const a = angle(i);
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const path = i === today ? blue : i < today ? past : next;
      const lit = 1 - days[i].lit;
      for (let k = 0; k < ROWS; k++) {
        const row = k / (ROWS - 1);
        const size = Math.max(0.5, (0.6 + 2.5 * Math.exp(-((row - lit) ** 2) / 0.022)) * scale) * e;
        const out = r * (1 - k * 0.033) + (1 - e) * 24;
        const x = cx + cos * out;
        const y = cy + sin * out;
        // off the page, or under the window's own buttons
        if (x < -8 || y < -8 || x > w + 8 || y > h + 8 || (inDesktop && y < 48 && x > w - 148)) continue;
        if (live) push(x, y, now, p);
        else {
          p.x = x;
          p.y = y;
        }
        const q = size * p.k;
        path.moveTo(p.x + q, p.y);
        path.arc(p.x, p.y, q, 0, TAU);
      }
      // the sun: how high it stands, as a spoke inwards
      const a0 = r * 0.575;
      const a1 = a0 - r * (0.035 + 0.14 * days[i].sun) * e;
      const spoke = i === today ? blue : i < today ? spokesPast : spokesNext;
      if (i !== today) {
        spoke.moveTo(cx + cos * a0, cy + sin * a0);
        spoke.lineTo(cx + cos * a1, cy + sin * a1);
      }
      const tx = cx + cos * a1;
      const ty = cy + sin * a1;
      if (live) push(tx, ty, now, p);
      else {
        p.x = tx;
        p.y = ty;
      }
      const tip = Math.max(0.7, 1.25 * scale) * (i === today ? 1.8 : 1) * p.k;
      path.moveTo(p.x + tip, p.y);
      path.arc(p.x, p.y, tip, 0, TAU);
    }
    c.fillStyle = ink.frost;
    c.globalAlpha = 0.72;
    c.fill(past);
    c.globalAlpha = 0.3;
    c.fill(next);
    c.strokeStyle = ink.frost;
    c.lineWidth = 0.75;
    c.globalAlpha = 0.34;
    c.stroke(spokesPast);
    c.globalAlpha = 0.14;
    c.stroke(spokesNext);
    c.globalAlpha = 1;
    c.fillStyle = ink.pulse;
    c.fill(blue);

    // the Mondays and the months, each read along its own radius
    const words = clamp(reveal * 2 - 1);
    const small = Math.max(11, 11 * scale);
    const large = Math.max(13, 15 * scale);
    c.textBaseline = "middle";
    /** written outwards from `at` along its radius, and never upside down */
    const put = (text: string, a: number, at: number) => {
      const turned = Math.cos(a) < -0.001;
      c.save();
      c.translate(cx + Math.cos(a) * at, cy + Math.sin(a) * at);
      c.rotate(turned ? a + Math.PI : a);
      c.textAlign = turned ? "right" : "left";
      c.fillText(text, 0, 0);
      c.restore();
    };
    for (let i = 0; i < days.length; i++) {
      const d = days[i];
      const a = angle(i);
      if (d.monday && r > 450) {
        c.font = `500 ${small}px ${sans}`;
        c.fillStyle = ink.dim;
        c.globalAlpha = words * (i <= today ? 1 : 0.6);
        put(String(d.date), a, r * 0.76);
      }
      if (d.date === 15) {
        c.font = `600 ${large}px ${display}`;
        c.fillStyle = i <= today || d.month === days[today]?.month ? ink.frost : ink.dim;
        c.globalAlpha = words;
        put(new Date(d.at).toLocaleDateString("en-GB", { month: "long" }), a, r * 0.6);
      }
    }
    c.globalAlpha = 1;
  };

  /** the needle, the clock and what the needle is on */
  const drawClock = (c: CanvasRenderingContext2D, date: Date, reveal: number) => {
    const { cx, cy, r, from, wide } = ring;
    const e = clamp(reveal * 2 - 1);
    if (e <= 0) return;
    c.globalAlpha = e;
    c.strokeStyle = ink.pulse;
    c.lineWidth = 1.5;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(cx + Math.cos(from) * r * 1.03, cy + Math.sin(from) * r * 1.03);
    c.lineTo(cx + Math.cos(from) * (r * 1.03 + 28 * e), cy + Math.sin(from) * (r * 1.03 + 28 * e));
    c.stroke();
    if (!wide) return void (c.globalAlpha = 1);

    const second = date.getSeconds() + (reduced ? 0 : date.getMilliseconds() / 1000);
    const minute = date.getMinutes() + second / 60;
    const hour = date.getHours() + minute / 60;
    const left = waiting ? clamp((waiting.until - date.getTime()) / waiting.span) : 0;
    const orbits: Array<[number, number, string, "square" | "dot" | "arrow"]> = [
      [0.365, waiting ? left : hour / 24, waiting ? ink.pulse : ink.hour, "square"],
      [0.32, minute / 60, ink.minute, "dot"],
      [0.275, second / 60, ink.second, "arrow"],
    ];
    for (const [k, turn, colour, bead] of orbits) {
      const at = r * k;
      const a = -Math.PI / 2 + turn * TAU;
      c.strokeStyle = ink.frost;
      c.globalAlpha = 0.16 * e;
      c.lineWidth = 0.75;
      c.beginPath();
      c.arc(cx, cy, at, 0, TAU);
      c.stroke();
      c.globalAlpha = e;
      c.strokeStyle = colour;
      c.lineWidth = 1.5;
      c.beginPath();
      // the whole of what is gone (or left), or the short wake of the second
      c.arc(cx, cy, at, bead === "arrow" ? a - 0.5 : -Math.PI / 2, a);
      c.stroke();
      c.save();
      c.translate(cx + Math.cos(a) * at, cy + Math.sin(a) * at);
      c.rotate(a);
      c.fillStyle = colour;
      c.beginPath();
      if (bead === "dot") c.arc(0, 0, 4.5, 0, TAU);
      else if (bead === "square") c.rect(-4, -4, 8, 8);
      else {
        c.moveTo(0, 6);
        c.lineTo(5, -4);
        c.lineTo(-5, -4);
        c.closePath();
      }
      c.fill();
      c.restore();
    }

    const over = overDay();
    const i = over >= 0 ? over : dayAt(from);
    const d = days[i];
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = ink.frost;
    c.font = `600 ${Math.round(clamp(r * 0.074, 24, 40))}px ${display}`;
    const secs = waiting ? Math.max(0, Math.ceil((waiting.until - date.getTime()) / 1000)) : 0;
    c.fillText(waiting ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), cx, cy - 22);
    c.font = `600 13px ${sans}`;
    c.fillText(waiting ? "left to finish" : d ? new Date(d.at).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "") : "Between the years", cx, cy + 10);
    c.font = `400 12px ${sans}`;
    c.fillStyle = ink.mist;
    c.fillText(waiting ? "in your browser" : d ? moonName(d.at) : "", cx, cy + 30);
    c.globalAlpha = 1;
  };

  const overDay = () => {
    if (hand.want === 0 || grab?.moved) return -1;
    const dx = hand.x - ring.cx;
    const dy = hand.y - ring.cy;
    const d = Math.hypot(dx, dy) / ring.r;
    return d > 0.38 && d < 1.04 ? dayAt(Math.atan2(dy, dx)) : -1;
  };

  const draw = (t: number) => {
    const date = new Date();
    const now = performance.now();
    const reveal = reduced ? 1 : clamp((now - born) / REVEAL_MS);
    const eased = 1 - (1 - reveal) ** 2;
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016);
    last = t;
    // midnight: the needle moves on a day
    if (dayOfYear(date) !== today || date.getFullYear() !== new Date(days[0].at).getFullYear()) {
      days = yearDays(date);
      today = dayOfYear(date);
      restFresh = false;
    }
    if (!grab && (spin || speed)) {
      // swings back to today
      speed += (-spin * 26 - speed * 7) * dt;
      spin += speed * dt;
      if (reduced || (Math.abs(spin) < 0.0004 && Math.abs(speed) < 0.002)) spin = speed = 0;
      restFresh = false;
    }
    hand.force += (hand.want - hand.force) * Math.min(1, dt * 9);
    if (hand.want === 0 && hand.force < 0.01) hand.force = 0;
    ripples = ripples.filter((p) => now - p.at < 1300);
    const moving = reveal < 1 || hand.force > 0 || ripples.length > 0 || front !== null || spin !== 0;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (moving) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawRing(ctx, now, eased);
    } else {
      if (!restFresh) {
        restCtx.setTransform(1, 0, 0, 1, 0, 0);
        restCtx.clearRect(0, 0, rest.width, rest.height);
        restCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawRing(restCtx, now, 1);
        restFresh = true;
      }
      ctx.drawImage(rest, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    drawClock(ctx, date, eased);
    return moving;
  };

  const next = () => {
    if (stopped || document.hidden) return;
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    raf = requestAnimationFrame((t) => {
      const moving = draw(t);
      if (moving || grab) next();
      // at rest only the beads move: 20 a second is smooth for a hand that turns once a minute
      else timer = window.setTimeout(next, reduced ? (waiting ? 1000 : 60_000 - (Date.now() % 60_000)) : document.hasFocus() ? 50 : 1000);
    });
  };

  const local = (e: PointerEvent) => {
    const b = root.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  const onForm = (e: Event) => e.target instanceof Element && e.target.closest("[data-ring-clear]") !== null;
  const turnAt = (p: { x: number; y: number }) => Math.atan2(p.y - ring.cy, p.x - ring.cx);
  const move = (e: PointerEvent) => {
    const p = local(e);
    if (grab) {
      let d = turnAt(p) - grab.at;
      if (d > Math.PI) d -= TAU;
      if (d < -Math.PI) d += TAU;
      if (Math.hypot(p.x - grab.x, p.y - grab.y) > 5) grab.moved = true;
      if (grab.moved) {
        const was = spin;
        const t = performance.now();
        spin += d;
        speed = clamp((spin - was) / Math.max(0.008, (t - grab.t) / 1000), -14, 14);
        grab.at = turnAt(p);
        grab.t = t;
        restFresh = false;
      }
    }
    hand.x = p.x;
    hand.y = p.y;
    hand.want = onForm(e) ? 0 : reduced ? 0.0001 : 1;
    next();
  };
  const down = (e: PointerEvent) => {
    if (onForm(e) || e.button !== 0) return;
    const p = local(e);
    if (Math.hypot(p.x - ring.cx, p.y - ring.cy) < ring.r * 1.05) {
      grab = { at: turnAt(p), spin, ...p, moved: false, t: performance.now() };
      canvas.setPointerCapture?.(e.pointerId);
      root.dataset.ringHeld = "";
    } else api.tap(p.x, p.y);
    next();
  };
  const up = (e: PointerEvent) => {
    if (!grab) return;
    if (!grab.moved) api.tap(grab.x, grab.y);
    grab = null;
    delete root.dataset.ringHeld;
    if (e.pointerType !== "mouse") hand.want = 0;
    next();
  };
  const gone = () => {
    hand.want = 0;
    next();
  };
  const size = new ResizeObserver(() => {
    place();
    next();
  });
  // the orb turns every token over 1.4 s (tokens.css, html): the ring reads them until they rest
  let looks = 0;
  const offLook = onLook(() => {
    clearInterval(looks);
    const from = performance.now();
    looks = window.setInterval(() => {
      readTokens();
      next();
      if (performance.now() - from > 1500) clearInterval(looks);
    }, 60);
  });

  const api: RingField = {
    tap(x, y, force = 1) {
      if (reduced) return;
      ripples = [...ripples.slice(-3), { x, y, at: performance.now(), force }];
      next();
    },
    stir(x, y, _wayX, _wayY, force = 1) {
      api.tap(x, y, force * 0.4);
    },
    dissolve(x, y, radius, band) {
      front = radius > 0 && !reduced ? { x, y, radius, band } : null;
      next();
    },
    wait(until, span = 300_000) {
      waiting = until ? { until, span } : null;
      next();
    },
    clear(box) {
      form = box;
      place();
      next();
    },
    drawNow() {
      draw(performance.now());
    },
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      size.disconnect();
      offLook();
      clearInterval(looks);
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerdown", down);
      root.removeEventListener("pointerup", up);
      root.removeEventListener("pointercancel", up);
      root.removeEventListener("pointerleave", gone);
      document.removeEventListener("visibilitychange", next);
      window.removeEventListener("focus", next);
    },
  };

  readTokens();
  place();
  size.observe(root);
  root.addEventListener("pointermove", move);
  root.addEventListener("pointerdown", down);
  root.addEventListener("pointerup", up);
  root.addEventListener("pointercancel", up);
  root.addEventListener("pointerleave", gone);
  document.addEventListener("visibilitychange", next);
  window.addEventListener("focus", next);
  void document.fonts?.ready.then(() => {
    restFresh = false;
    next();
  });
  next();
  return api;
}
