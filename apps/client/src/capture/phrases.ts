/** Phrases of speech, written down one at a time and in order: one that fails is tried again, then counted, and stops nothing. */
import type { Line } from "./clip";

export interface Heard {
  onLine: (line: Line) => void;
  /** a phrase was heard and could not be written down */
  onMissed: () => void;
}

/** the tries a phrase gets, and how long between them: the server answers 429 while it works on another */
const WAITS = [400, 1200, 3000];
/** more than this waiting and the transcriber can't keep up: the newest phrase is let go and counted */
const MOST_WAITING = 80;

/** phrases in, lines out, in order */
export function phraseQueue(say: (pcm: ArrayBuffer, signal: AbortSignal) => Promise<string>, on: Heard, waits = WAITS) {
  const ctrl = new AbortController();
  let chain = Promise.resolve();
  let waiting = 0;
  const one = async (at: number, who: Line["who"], pcm: ArrayBuffer) => {
    for (let n = 0; ; n++) {
      if (ctrl.signal.aborted) return;
      try {
        const text = await say(pcm, ctrl.signal);
        if (text && !ctrl.signal.aborted) on.onLine({ at, who, text });
        return;
      } catch {
        if (ctrl.signal.aborted) return;
        if (n >= waits.length) return on.onMissed();
        await new Promise((r) => setTimeout(r, waits[n]));
      }
    }
  };
  return {
    push(at: number, who: Line["who"], pcm: ArrayBuffer) {
      if (waiting >= MOST_WAITING) return on.onMissed();
      waiting++;
      chain = chain.then(() => one(at, who, pcm)).finally(() => void waiting--);
    },
    waiting: () => waiting,
    /** everything pushed so far has been written down or counted as missed */
    drained: () => chain,
    drop: () => ctrl.abort(),
  };
}
