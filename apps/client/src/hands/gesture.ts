/**
 * A person's hands in front of the camera, read as moves on the grid (2026-12-24, Josh: "I also like how he used the
 * camera and finger gestures to help control the interface"). Pure: a tracker's points in, what the hands are doing out.
 *
 * - An open hand points: the cursor is at its knuckles, and nothing is pressed. The fingertips move half a palm as
 *   they close, which took the cursor off the card it was over; the knuckles stay where they are.
 * - Thumb and finger together hold what is under them: a card is carried, the paper is pulled along.
 * - Both hands holding pull the paper between them: apart is closer, together is further.
 *
 * A pinch is measured against the hand's own size, so it reads the same near the camera and far from it, and flat in
 * the picture: a tracker's guess at depth is wrong most where the fingers hide each other. It closes at
 * one distance and opens at a wider one, and a look must stand for two frames, so a hand at rest never flickers.
 */

export interface Point { x: number; y: number }
/** 21 points, as hand trackers number them, in fractions of the camera's picture: x of its width, y of its
 *  height. `tall` is its height over its width, so that a distance is the same whichever way the hand is turned */
export interface Hand { points: Point[]; side: "left" | "right"; tall: number }

const WRIST = 0, THUMB = 4, FIRST = 5, INDEX = 8, KNUCKLE = 9;
const CLOSES = 0.36;
const OPENS = 0.46;
const FRAMES = 2;
/** a hand the tracker loses for a moment is still there */
const LOST_MS = 260;
/** the part of the picture that is the whole view: knuckles anywhere in it leave room for the fingers above and the
 *  palm below, so a hand needn't reach the picture's edge, where it is lost */
export const VIEW = { left: 0.16, right: 0.84, top: 0.26, bottom: 0.74 };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** steady when the hand is slow, and with it when it is quick: the more speed, the less smoothing (Casiez 2012) */
export class Steady {
  private v: number | null = null;
  private dv = 0;
  private t = 0;
  constructor(private slow = 1.4, private quick = 6) {}
  next(x: number, t: number): number {
    if (this.v === null || t - this.t > 400) {
      this.v = x;
      this.dv = 0;
      this.t = t;
      return x;
    }
    const dt = Math.max(1, t - this.t) / 1000;
    this.t = t;
    const a = (hz: number) => 1 / (1 + 1 / (2 * Math.PI * hz * dt));
    this.dv += a(1) * ((x - this.v) / dt - this.dv);
    this.v += a(this.slow + this.quick * Math.abs(this.dv)) * (x - this.v);
    return this.v;
  }
}

interface Track {
  side: Hand["side"];
  x: Steady;
  y: Steady;
  /** where it points, in fractions of the view (mirrored: the person's right is the view's right) */
  at: Point;
  pinched: boolean;
  /** how closed the pinch is, 0 to 1 (the cursor's ring closes with it) */
  close: number;
  changing: number;
  seen: number;
}

export interface Cursor { x: number; y: number; close: number; held: boolean }
export type HandMove =
  | { kind: "none" }
  /** one hand has just closed, moves closed, or has let go; `lost`: it was not opened, it went out of sight */
  | { kind: "hold"; x: number; y: number }
  | { kind: "drag"; x: number; y: number }
  | { kind: "drop"; x: number; y: number; lost: boolean }
  /** both hands hold: about their middle, this much closer than the last frame, moved by dx, dy (fractions of the view) */
  | { kind: "zoom"; x: number; y: number; ratio: number; dx: number; dy: number };
export interface Reading { cursors: Cursor[]; move: HandMove }

export class HandReader {
  private tracks: Track[] = [];
  private holding: Track | null = null;
  private pair: { x: number; y: number; d: number } | null = null;
  /** after both hands pulled, one still closed holds nothing: it was zooming, not reaching for a card */
  private spent = false;

  /** `aspect` is the view's width over its height, so that apart is as far sideways as it is upright */
  read(hands: Hand[], t: number, aspect = 16 / 9): Reading {
    for (const h of hands.slice(0, 2)) this.follow(h, t);
    const gone = this.tracks.filter((k) => t - k.seen > LOST_MS);
    this.tracks = this.tracks.filter((k) => !gone.includes(k));
    return { move: this.move(aspect), cursors: this.tracks.map((k) => ({ x: k.at.x, y: k.at.y, close: k.close, held: k.pinched })) };
  }

  private follow(h: Hand, t: number) {
    const p = h.points;
    if (p.length < 21) return;
    const raw = {
      x: clamp((1 - (p[FIRST].x + p[KNUCKLE].x) / 2 - VIEW.left) / (VIEW.right - VIEW.left), 0, 1),
      y: clamp(((p[FIRST].y + p[KNUCKLE].y) / 2 - VIEW.top) / (VIEW.bottom - VIEW.top), 0, 1),
    };
    // the same hand as before is the one on that side; a tracker that swaps its sides for a frame is held to the nearer
    const fresh = this.tracks.filter((k) => k.seen !== t);
    const far = (k: Track) => Math.hypot(k.at.x - raw.x, k.at.y - raw.y);
    let k = fresh.filter((k) => far(k) < 0.25).sort((a, b) => far(a) - far(b))[0] ?? fresh.find((k) => k.side === h.side);
    if (!k) {
      if (this.tracks.length >= 2) return;
      k = { side: h.side, x: new Steady(), y: new Steady(), at: raw, pinched: false, close: 0, changing: 0, seen: t };
      this.tracks.push(k);
    }
    k.seen = t;
    const span = (a: Point, b: Point) => Math.hypot(a.x - b.x, (a.y - b.y) * h.tall);
    const pinch = span(p[THUMB], p[INDEX]) / Math.max(1e-4, span(p[WRIST], p[KNUCKLE]));
    k.close = clamp((0.9 - pinch) / (0.9 - CLOSES), 0, 1);
    k.changing = (k.pinched ? pinch > OPENS : pinch < CLOSES) ? k.changing + 1 : 0;
    if (k.changing >= FRAMES) {
      k.pinched = !k.pinched;
      k.changing = 0;
    }
    k.at = { x: k.x.next(raw.x, t), y: k.y.next(raw.y, t) };
  }

  private move(aspect: number): HandMove {
    const held = this.tracks.filter((k) => k.pinched);
    const was = this.holding;
    if (held.length === 2) {
      const [a, b] = held;
      const now = { x: (a.at.x + b.at.x) / 2, y: (a.at.y + b.at.y) / 2, d: Math.max(0.05, Math.hypot((a.at.x - b.at.x) * aspect, a.at.y - b.at.y)) };
      const last = this.pair;
      this.pair = now;
      this.spent = true;
      // the first hand was carrying: it is put down where it is before both pull
      if (was) {
        this.holding = null;
        return { kind: "drop", ...at(was), lost: false };
      }
      return last ? { kind: "zoom", x: now.x, y: now.y, ratio: now.d / last.d, dx: now.x - last.x, dy: now.y - last.y } : { kind: "none" };
    }
    this.pair = null;
    if (!held.length) this.spent = false;
    if (was) {
      if (was.pinched && this.tracks.includes(was)) return { kind: "drag", ...at(was) };
      this.holding = null;
      return { kind: "drop", ...at(was), lost: was.pinched };
    }
    if (!held.length || this.spent) return { kind: "none" };
    this.holding = held[0];
    return { kind: "hold", ...at(held[0]) };
  }
}
const at = (k: Track) => ({ x: k.at.x, y: k.at.y });
