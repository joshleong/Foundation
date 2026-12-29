/**
 * Something has stopped moving, counted in the frames the page drew. A plain timer counts a stalled frame as rest: the
 * board repainted at a new size takes 120-200 ms in WebKit, a 160 ms timer ran out inside it, and the work kept for
 * the end of a zoom landed in the middle of it, on the next frame (2026-12-21, plan webkit-frames). Here a frame
 * counts for two at most, however long it took.
 */

/** the most one frame adds to the rest: two frames of 60 Hz */
export const FRAME_COUNTS_MS = 34;

interface Clock {
  now(): number;
  frame(fn: (now: number) => void): number;
  cancel(id: number): void;
}
const page: Clock = {
  now: () => performance.now(),
  frame: (fn) => requestAnimationFrame(fn),
  cancel: (id) => cancelAnimationFrame(id),
};

export interface Still {
  /** it moved: start counting again */
  moved(): void;
  stop(): void;
}

/** calls `fn` once, `ms` of drawn frames after the last `moved()` */
export function whenStill(ms: number, fn: () => void, clock: Clock = page): Still {
  let left = 0;
  let last = 0;
  let id: number | null = null;
  const tick = () => {
    const now = clock.now();
    left -= Math.min(now - last, FRAME_COUNTS_MS);
    last = now;
    if (left > 0) id = clock.frame(tick);
    else {
      id = null;
      fn();
    }
  };
  return {
    moved() {
      left = ms;
      if (id !== null) return;
      last = clock.now();
      id = clock.frame(tick);
    },
    stop() {
      if (id !== null) clock.cancel(id);
      id = null;
    },
  };
}
