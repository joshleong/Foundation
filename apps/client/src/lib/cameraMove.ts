/**
 * Moving a camera that can move itself (2026-12-22): a gimbal webcam such as the Insta360 Link, a conference
 * camera on a motor, or a lens that only zooms. The browser reports what a camera can do on its open track once
 * the person has allowed Foundation to "use and move" it (media.ts asks for that with the camera; a camera that
 * can't move is asked for as before). Nothing here opens a device, and nothing moves one but a person's press.
 *
 * Positions are the camera's own: pan and tilt in arc seconds, pan positive to the camera's right, tilt positive
 * up (W3C MediaStream Image Capture). One mover per track, so every place that draws the controls agrees.
 */

import { followOf, setFollow } from "./cameraFollow";

export type Axis = "pan" | "tilt" | "zoom";
export interface AxisRange {
  min: number;
  max: number;
  step: number;
}
export type CameraRange = Partial<Record<Axis, AxisRange>>;
export type CameraAt = Partial<Record<Axis, number>>;

const AXES: Axis[] = ["pan", "tilt", "zoom"];
const DEGREE = 3600;

/** what this track's camera can do, or null for one that can't move (or that the person hasn't let us move) */
export function rangeOf(track: MediaStreamTrack): CameraRange | null {
  const caps = (track.getCapabilities?.() ?? {}) as Partial<Record<Axis, Partial<AxisRange>>>;
  const at = track.getSettings() as CameraAt;
  const range: CameraRange = {};
  for (const axis of AXES) {
    const { min, max, step } = caps[axis] ?? {};
    if (typeof at[axis] !== "number" || typeof min !== "number" || typeof max !== "number" || !(min < max)) continue;
    range[axis] = { min, max, step: step && step > 0 ? step : (max - min) / 100 };
  }
  return Object.keys(range).length ? range : null;
}

/** the nearest place the camera can be */
export function snap(v: number, r: AxisRange): number {
  const stepped = r.min + Math.round((v - r.min) / r.step) * r.step;
  return Math.min(r.max, Math.max(r.min, stepped));
}

/** straight ahead, or the middle of what it can do when 0 isn't in it */
const ahead = (r: AxisRange) => (r.min <= 0 && r.max >= 0 ? 0 : snap((r.min + r.max) / 2, r));

export interface MoverState {
  range: CameraRange;
  /** where it was last told to be, or was when it opened: a camera following someone doesn't say where it looks */
  at: CameraAt;
  /** the camera's own person tracking (cameraFollow.ts): on or off, null where it can't be switched from here */
  follow: boolean | null;
  error: string | null;
}

export class CameraMover {
  state: MoverState;
  private wanted: CameraAt | null = null;
  private running: Promise<void> | null = null;
  private subs = new Set<() => void>();

  constructor(
    private track: MediaStreamTrack,
    range: CameraRange,
    private native = { followOf, setFollow },
  ) {
    this.state = { range, at: this.read(range), follow: null, error: null };
    void this.native.followOf(track.label).then((follow) => this.emit({ follow }));
  }

  subscribe = (fn: () => void) => {
    this.subs.add(fn);
    return () => void this.subs.delete(fn);
  };
  snapshot = () => this.state;
  private emit(patch: Partial<MoverState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.subs) fn();
  }
  private read(range: CameraRange): CameraAt {
    const s = this.track.getSettings() as CameraAt;
    return Object.fromEntries(AXES.filter((a) => range[a]).map((a) => [a, s[a]]));
  }

  /** how far in it is, as a multiple of its widest (null: it can't zoom, or its numbers aren't a ratio) */
  get times(): number | null {
    const r = this.state.range.zoom;
    return r && r.min > 0 ? (this.state.at.zoom ?? r.min) / r.min : null;
  }

  /** go somewhere; while it is on its way the latest place wins, so a drag never queues */
  move(to: CameraAt): Promise<void> {
    const next: CameraAt = {};
    for (const axis of AXES) {
      const r = this.state.range[axis];
      const v = to[axis];
      if (r && v !== undefined && Number.isFinite(v)) next[axis] = snap(v, r);
    }
    if (!Object.keys(next).length) return Promise.resolve();
    this.wanted = { ...this.wanted, ...next };
    this.emit({ at: { ...this.state.at, ...next }, error: null });
    return (this.running ??= this.run().finally(() => (this.running = null)));
  }

  private async run() {
    try {
      // its own tracking overrides where it is told to look: aiming it by hand ends that first
      if (this.state.follow && (this.wanted?.pan !== undefined || this.wanted?.tilt !== undefined)) await this.setFollow(false).catch(() => {});
      while (this.wanted) {
        const to = this.wanted;
        this.wanted = null;
        // Chrome takes these as advanced constraints only
        await this.track.applyConstraints({ advanced: [to as MediaTrackConstraintSet] });
      }
    } catch (e) {
      this.wanted = null;
      this.emit({ at: this.read(this.state.range), error: (e as Error)?.name === "NotAllowedError" ? "The browser isn't letting Foundation move this camera." : "The camera didn't move." });
    }
  }

  /** a nudge (1 = one press) to the camera's right and up; less when zoomed in, so a press looks the same */
  nudge(right: number, up: number) {
    const by = (axis: "pan" | "tilt", n: number) => {
      const r = this.state.range[axis];
      if (!r || !n) return undefined;
      const press = Math.max(r.step, Math.min(3 * DEGREE, (r.max - r.min) / 20) / (this.times ?? 1));
      return (this.state.at[axis] ?? 0) + n * press;
    };
    return this.move({ pan: by("pan", right), tilt: by("tilt", up) });
  }

  zoomBy(n: number) {
    const r = this.state.range.zoom;
    return r ? this.move({ zoom: (this.state.at.zoom ?? r.min) + (n * (r.max - r.min)) / 20 }) : Promise.resolve();
  }

  centre() {
    const { pan, tilt, zoom } = this.state.range;
    return this.move({ pan: pan && ahead(pan), tilt: tilt && ahead(tilt), zoom: zoom?.min });
  }

  async setFollow(on: boolean) {
    try {
      this.emit({ follow: await this.native.setFollow(this.track.label, on), error: null });
    } catch (e) {
      this.emit({ error: on ? "The camera didn't start following." : "The camera didn't stop following." });
      throw e;
    }
  }
}

const movers = new WeakMap<MediaStreamTrack, CameraMover | null>();

/** the mover for a camera's track, or null when it can't move */
export function moverOf(track: MediaStreamTrack | null | undefined): CameraMover | null {
  if (!track || track.kind !== "video") return null;
  let m = movers.get(track);
  if (m === undefined) {
    const range = rangeOf(track);
    movers.set(track, (m = range ? new CameraMover(track, range) : null));
  }
  return m;
}
