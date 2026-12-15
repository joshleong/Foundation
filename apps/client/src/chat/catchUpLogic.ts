/**
 * What a window still has to catch up on after its socket dropped or skipped an event.
 *
 * `at` is the last time the window heard from the server. `behind` is the time it was last known to be up to date
 * while a catch-up is owed: it is set from `at` AS IT WAS BEFORE the event that revealed the gap (the hello of a
 * reconnect, an event whose rev skips), and it is cleared only by a catch-up that succeeded and asked from that
 * very time. So a drop of any length asks for everything since before the drop, and a catch-up that failed, or a
 * second drop during one, asks again from the earliest time still owed.
 *
 * The window used to stamp `at` with the time of the hello and then ask "since `at` less ten seconds": anything
 * said during a drop longer than ten seconds was never asked for.
 */
export type Heard = { at: number; behind: number | null };

export const CATCH_UP_MARGIN_MS = 10_000;

export const neverHeard: Heard = { at: 0, behind: null };

/** an event arrived at `now`; `owes`: it showed that events were missed (a reconnect's hello, a gap in rev) */
export function heard(h: Heard, now: number, owes: boolean): Heard {
  const behind = owes ? Math.min(h.behind ?? h.at, h.at) : h.behind;
  return { at: now, behind };
}

/** the time to ask the server from (ms), with a margin for the two clocks; null: nothing is owed */
export function owedSince(h: Heard): number | null {
  return h.behind === null ? null : Math.max(0, h.behind - CATCH_UP_MARGIN_MS);
}

/** a catch-up that asked from `asked` succeeded: nothing is owed, unless more was missed meanwhile */
export function caughtUp(h: Heard, asked: number): Heard {
  return owedSince(h) === asked ? { at: h.at, behind: null } : h;
}

/**
 * Which timelines a catch-up touches. `asked` is the channel that was open when the catch-up began (its timeline
 * is held as loading meanwhile); `now` is the one open when the list came back. The person may have opened another
 * channel in between: an answer about `asked` is never merged into `now`.
 *  - same channel: `merge` it with what changed since;
 *  - another channel: `reload` that one whole (what it holds is as stale as the first), and `asked`'s copy is
 *    dropped with every other (each is fetched afresh when it is opened).
 */
export function catchUpPlan(asked: string | null, now: string | null): { merge: string | null; reload: string | null } {
  if (asked !== null && asked === now) return { merge: asked, reload: null };
  return { merge: null, reload: now };
}

/**
 * What to do with the answer to "what changed since": the changed messages, oldest first, at most a page of them.
 * When the server says there are more than the page holds, merging would leave a hole between the page and
 * whatever arrives next, so the timeline is reloaded whole from its newest page instead.
 */
export function pageCovers(page: { after: boolean }): boolean {
  return !page.after;
}

/**
 * Merge what changed since into the window of the channel a timeline holds, and only into that window.
 *
 * A timeline holds a run of messages with nothing missing between its first and last; `before` / `after` say there
 * are more on the server beyond either end, and paging asks by the end's `seq`. So a changed message beyond an end
 * that still has more is left out: put in, it would become the new end, and the next page would start from it and
 * skip everything between. It is fetched in its place when that page is read. Inside the window, and beyond an end
 * the timeline is complete to, everything is taken (a message already held is replaced by its newer self).
 */
export function mergeCaught<M extends { id: string; seq: number }>(tl: { messages: M[]; before: boolean; after: boolean }, changed: M[]): M[] {
  const held = new Map(tl.messages.map((m) => [m.id, m]));
  const first = tl.messages.length ? tl.messages[0].seq : null;
  const last = tl.messages.length ? tl.messages[tl.messages.length - 1].seq : null;
  for (const m of changed) {
    if (held.has(m.id)) held.set(m.id, m);
    else if (last !== null && m.seq > last ? !tl.after : first !== null && m.seq < first ? !tl.before : !(first === null && (tl.after || tl.before))) held.set(m.id, m);
  }
  return [...held.values()].sort((a, b) => a.seq - b.seq);
}

/**
 * One catch-up at a time. A gap and a reconnect close together used to start two: each pruned what the other
 * held, and the first to finish said "done loading" while the second was still fetching. A second ask while one
 * runs is remembered and run once, after it (what is owed is read afresh then).
 */
export function singleFlight(run: () => Promise<void>): () => Promise<void> {
  let running: Promise<void> | null = null;
  let again = false;
  const go = (): Promise<void> => {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      try {
        do {
          again = false;
          await run();
        } while (again);
      } finally {
        running = null;
      }
    })();
    return running;
  };
  return go;
}
