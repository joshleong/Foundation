/**
 * Where a carried card will land, drawn between the paper's own dots (2026-12-22, Josh: "more integrated with the dot
 * grid underneath, potentially drawing the lines in an animated way between the dots as you move around, instead of
 * creating the new grid"). The geometry alone: which neighbouring dots are joined for a landing, and how strongly.
 * components/DotThreads.tsx draws them; gl/background.ts draws the dots.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** the paper's dots as a section's content sees them: how far apart, and where one stands */
export interface Dots {
  pitch: number;
  x: number;
  y: number;
}
/** two neighbouring dots joined, and how strongly (0 to 1) */
export interface Thread {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  ink: number;
}

/** how many dots past the landing the threads run before they are gone */
export const REACH = 3;

/**
 * The card set down (2026-12-27, Josh: "just a very nuanced pulse on the grid lines when it settles"): one ripple, out
 * along the threads from the card's own edge, once, as it touches the paper. Its ink on a thread `d` dots from the card,
 * `ms` after the hand let go: later and fainter the further out, never more than PULSE of a thread's own.
 */
export const PULSE = 0.3;
/** ms: the card's own way down (--dur-land) before it starts, one dot to the next, and one thread's rise and fall */
const TOUCH = 190;
const NEXT = 75;
const RISE_FALL = 320;
export const SETTLE_MS = TOUCH + REACH * NEXT + RISE_FALL;
export function pulseInk(ms: number, d: number): number {
  const p = (ms - TOUCH - d * NEXT) / RISE_FALL;
  return p <= 0 || p >= 1 || d >= REACH ? 0 : PULSE * (1 - d / REACH) * Math.sin(Math.PI * p) ** 2;
}

/** how far a point is from a rectangle; 0 inside it */
export const away = (x: number, y: number, r: Rect) => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));

/**
 * The threads of a landing: full inside it, thinning over REACH dots round it. One that would run beside the
 * landing's own edge, nearly on it, is left out: the outline is that line. Nothing past `room` (the section's body). A thread's key is its dots' places on the paper, so two landings that share one share its key.
 */
export function threadsFor(land: Rect, dots: Dots, room: { w: number; h: number }): Thread[] {
  const { pitch } = dots;
  if (!(pitch > 0) || !(land.w > 0) || !(land.h > 0)) return [];
  const pad = REACH * pitch;
  const c0 = Math.ceil((Math.max(0, land.x - pad) - dots.x) / pitch);
  const c1 = Math.floor((Math.min(room.w, land.x + land.w + pad) - dots.x) / pitch);
  const r0 = Math.ceil((Math.max(0, land.y - pad) - dots.y) / pitch);
  const r1 = Math.floor((Math.min(room.h, land.y + land.h + pad) - dots.y) / pitch);
  const out: Thread[] = [];
  const near = pitch / 4;
  const beside = (v: number, a: number, b: number) => Math.abs(v - a) < near || Math.abs(v - b) < near;
  const within = (v: number, a: number, b: number) => v > a && v < b;
  const join = (c: number, r: number, dc: number, dr: number) => {
    const x1 = dots.x + c * pitch;
    const y1 = dots.y + r * pitch;
    const x2 = x1 + dc * pitch;
    const y2 = y1 + dr * pitch;
    if (dc ? beside(y1, land.y, land.y + land.h) && within((x1 + x2) / 2, land.x, land.x + land.w) : beside(x1, land.x, land.x + land.w) && within((y1 + y2) / 2, land.y, land.y + land.h)) return;
    const far = away((x1 + x2) / 2, (y1 + y2) / 2, land) / pad;
    if (far < 1) out.push({ key: `${c},${r},${dc}`, x1, y1, x2, y2, ink: far === 0 ? 1 : 0.8 * (1 - far) ** 2 });
  };
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      if (c < c1) join(c, r, 1, 0);
      if (r < r1) join(c, r, 0, 1);
    }
  return out;
}
