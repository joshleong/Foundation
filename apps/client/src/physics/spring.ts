/**
 * Minimal high-performance spring physics engine.
 *
 * All springs share one rAF loop and write straight to subscribers
 * (usually DOM styles) — zero React re-renders on the hot path.
 */

export interface SpringConfig {
  stiffness: number;
  damping: number;
  mass: number;
  /** below these thresholds the spring snaps to target and sleeps */
  restDelta: number;
  restSpeed: number;
}

export const presets = {
  /** camera pan/zoom — tight, quick settle */
  camera: { stiffness: 170, damping: 26, mass: 1, restDelta: 0.01, restSpeed: 0.01 },
  /** the camera's zoom: the same feel at a scale's precision. A hundredth is a pixel's rest, and on a zoom it let the last
      8 px of a large grid's edge land in one jump while the pan was still gliding (2026-12-23) */
  zoom: { stiffness: 170, damping: 26, mass: 1, restDelta: 0.0001, restSpeed: 0.0001 },
  /** table entrance — bouncy, physical */
  pop: { stiffness: 260, damping: 20, mass: 1, restDelta: 0.001, restSpeed: 0.001 },
  /** drag follow — heavy object on a stiff tether */
  drag: { stiffness: 550, damping: 38, mass: 1, restDelta: 0.01, restSpeed: 0.01 },
  /** gentle ambient drift */
  soft: { stiffness: 90, damping: 22, mass: 1, restDelta: 0.01, restSpeed: 0.01 },
} satisfies Record<string, SpringConfig>;

type Listener = (value: number) => void;

/** True when the user asked for reduced motion; safe in Node tests without window/matchMedia. */
export function prefersReducedMotion(): boolean {
  const mm =
    (typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia.bind(window)) ||
    (typeof globalThis !== "undefined" && typeof (globalThis as { matchMedia?: unknown }).matchMedia === "function"
      ? (globalThis as unknown as { matchMedia: (query: string) => { matches: boolean } }).matchMedia.bind(globalThis)
      : null);
  if (!mm) return false;
  try {
    return Boolean(mm("(prefers-reduced-motion: reduce)")?.matches);
  } catch {
    return false;
  }
}

const active = new Set<Spring>();
const changedPairs = new Set<() => void>();
let stepping: Spring | null = null;
let rafId: number | null = null;
let backupId: ReturnType<typeof setTimeout> | null = null;
let scheduled = false;
let lastTime = 0;

function clearScheduled() {
  scheduled = false;
  if (rafId !== null) {
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (backupId !== null) {
    clearTimeout(backupId);
    backupId = null;
  }
}

function onFrame(now: number) {
  clearScheduled();
  const dt = Math.min((now - lastTime) / 1000, 1 / 20); // clamp to avoid tab-suspend blowups
  lastTime = now;
  // A moving pair publishes once after both axes step, even on the final rest frame.
  try {
    for (const s of active) {
      stepping = s;
      s.step(dt);
    }
  } finally {
    stepping = null;
    for (const publish of changedPairs) publish();
  }
  if (active.size > 0) schedule();
}

/**
 * Prefer rAF, but arm a setTimeout backup: when the window is hidden or
 * occluded the compositor suppresses rAF entirely, and springs would
 * otherwise freeze mid-flight.
 */
function schedule() {
  if (scheduled) return;
  scheduled = true;
  if (typeof requestAnimationFrame === "function") {
    rafId = requestAnimationFrame(onFrame);
  }
  backupId = setTimeout(() => onFrame(performance.now()), 64);
}

function wake(spring: Spring) {
  active.add(spring);
  if (!scheduled) {
    lastTime = performance.now();
    schedule();
  }
}

export class Spring {
  private current: number;
  private velocity = 0;
  private target: number;
  private config: SpringConfig;
  private listeners = new Set<Listener>();

  constructor(initial: number, config: SpringConfig = presets.camera) {
    this.current = initial;
    this.target = initial;
    this.config = config;
  }

  get value() {
    return this.current;
  }

  get goal() {
    return this.target;
  }

  get restless() {
    return active.has(this);
  }

  setConfig(config: SpringConfig) {
    this.config = config;
  }

  /** animate toward a new target, preserving current velocity */
  to(target: number, velocity?: number) {
    if (prefersReducedMotion()) {
      this.set(target);
      return;
    }
    this.target = target;
    if (velocity !== undefined) this.velocity = velocity;
    wake(this);
  }

  /** jump instantly (e.g. while actively dragging) */
  set(value: number) {
    this.current = value;
    this.target = value;
    this.velocity = 0;
    active.delete(this);
    if (active.size === 0) clearScheduled();
    this.emit();
  }

  /** throw with velocity, target = wherever it lands (decay-style) */
  fling(velocity: number) {
    // project a resting point from current velocity for a natural glide
    const projected = this.current + velocity / (this.config.damping * 0.9);
    if (prefersReducedMotion()) {
      this.set(projected);
      return;
    }
    this.velocity = velocity;
    this.target = projected;
    wake(this);
  }

  nudgeVelocity(v: number) {
    if (prefersReducedMotion()) {
      this.set(this.target);
      return;
    }
    this.velocity += v;
    wake(this);
  }

  onChange(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  step(dt: number) {
    const { stiffness, damping, mass, restDelta, restSpeed } = this.config;
    // semi-implicit Euler with sub-stepping for stability at high stiffness
    const steps = Math.ceil(dt / (1 / 120));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const displacement = this.current - this.target;
      const springForce = -stiffness * displacement;
      const dampingForce = -damping * this.velocity;
      const accel = (springForce + dampingForce) / mass;
      this.velocity += accel * h;
      this.current += this.velocity * h;
    }
    if (
      Math.abs(this.current - this.target) < restDelta &&
      Math.abs(this.velocity) < restSpeed
    ) {
      this.current = this.target;
      this.velocity = 0;
      active.delete(this);
    }
    this.emit();
  }

  private emit() {
    for (const fn of this.listeners) fn(this.current);
  }
}

/** A 2D spring pair with a single combined onChange, handy for cameras/positions. */
export class Spring2D {
  readonly x: Spring;
  readonly y: Spring;
  private listeners = new Set<(x: number, y: number) => void>();
  private updating = false;
  private dirty = false;

  private publish = () => {
    changedPairs.delete(this.publish);
    for (const fn of this.listeners) fn(this.x.value, this.y.value);
  };

  constructor(ix: number, iy: number, config: SpringConfig = presets.camera) {
    this.x = new Spring(ix, config);
    this.y = new Spring(iy, config);
    const changed = () => {
      if (this.updating) this.dirty = true;
      else if (stepping === this.x || stepping === this.y) changedPairs.add(this.publish);
      else this.publish();
    };
    this.x.onChange(changed);
    this.y.onChange(changed);
  }

  // A jump or reduced-motion move is synchronous, even from a different spring's listener.
  private update(method: "to" | "set" | "fling", x: number, y: number) {
    this.updating = true;
    try {
      this.x[method](x);
      this.y[method](y);
    } finally {
      this.updating = false;
      if (this.dirty) {
        this.dirty = false;
        this.publish();
      }
    }
  }

  to(x: number, y: number) {
    this.update("to", x, y);
  }

  set(x: number, y: number) {
    this.update("set", x, y);
  }

  fling(vx: number, vy: number) {
    this.update("fling", vx, vy);
  }

  setConfig(c: SpringConfig) {
    this.x.setConfig(c);
    this.y.setConfig(c);
  }

  onChange(fn: (x: number, y: number) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}
