/**
 * The marimba: nine bars in a passcode pad's place, and a dot for each note played. Bars answer a
 * pointer, the number keys 1 to 9 and the keyboard's own Enter. It never knows the tune: what was
 * played goes to the shell, which says yes or no.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { BAR_NAMES, opened, strike, thud } from "./marimba.ts";

export const TUNE_MIN = 6;
export const TUNE_MAX = 12;
export type Verdict = "open" | "wrong" | "again";

export function TuneLock({ notes, dots, busy = false, onTune, onNote }: {
  /** how many notes make a tune here; null while a new one is being played, which its player ends */
  notes: number | null;
  dots: number;
  busy?: boolean;
  onTune: (tune: number[]) => Promise<Verdict>;
  /** every note, with the tune so far; and [] when it is cleared */
  onNote?: (tune: number[]) => void;
}) {
  const tune = useRef<number[]>([]);
  const [count, setCount] = useState(0);
  const [is, setIs] = useState<"" | "wrong" | "open">("");
  const root = useRef<HTMLDivElement>(null);
  const waiting = useRef(false);
  const shaking = useRef<{ timer: number; next: () => void } | null>(null);

  // the newest one, without being a reason to start over: a redraw of what is around the pad must not take
  // back a note already played
  const note = useRef(onNote);
  note.current = onNote;

  const clear = useCallback(() => {
    tune.current = [];
    setCount(0);
    note.current?.([]);
  }, []);
  // a different question is a fresh pad
  useEffect(() => clear(), [notes, clear]);

  const hit = useCallback(
    async (bar: number, velocity = 0.8) => {
      if (busy) return;
      shaking.current?.next();
      if (waiting.current) return;
      if (notes === null && tune.current.length >= TUNE_MAX) return;
      strike(bar, velocity);
      const pad = root.current?.querySelectorAll<HTMLElement>(".tl-bar")[bar];
      if (pad) {
        // restarted by hand: the same bar twice in a row flashes twice
        pad.classList.remove("is-struck");
        void pad.offsetWidth;
        pad.classList.add("is-struck");
      }
      tune.current = [...tune.current, bar];
      setCount(tune.current.length);
      note.current?.(tune.current);
      if (notes === null || tune.current.length < notes) return;
      waiting.current = true;
      const said = await onTune(tune.current).catch((): Verdict => "wrong");
      if (said === "wrong") thud();
      if (said === "open") opened();
      setIs(said === "again" ? "" : said);
      const next = () => {
        window.clearTimeout(shaking.current?.timer);
        shaking.current = null;
        waiting.current = false;
        setIs("");
        clear();
      };
      const timer = window.setTimeout(next, said === "wrong" ? 700 : said === "open" ? 900 : 260);
      // a wrong tune's shake is over as soon as the next one is begun
      if (said === "wrong") shaking.current = { timer, next };
    },
    [busy, clear, notes, onTune],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.("input, textarea, [contenteditable]")) return;
      // the pad that is hidden (another tool in front of it) doesn't hear the keyboard
      if (!root.current?.offsetParent) return;
      if (/^[1-9]$/.test(e.key)) {
        e.preventDefault();
        void hit(Number(e.key) - 1);
      } else if (e.key === "Backspace" && tune.current.length) clear();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clear, hit]);

  return (
    <div ref={root} className={`tl${is ? ` is-${is}` : ""}`} data-tune-lock data-notes={count}>
      <div className="tl-dots" role="status" aria-label={`${count} ${count === 1 ? "note" : "notes"} played`}>
        {Array.from({ length: Math.max(dots, count) }, (_, i) => (
          <i key={i} className={i < count ? "is-on" : undefined} />
        ))}
      </div>
      <div className="tl-bars">
        {BAR_NAMES.map((name, i) => (
          <button
            key={i}
            type="button"
            className="tl-bar"
            style={{ ["--i" as string]: i }}
            aria-label={`Bar ${i + 1}, ${name}`}
            disabled={busy}
            // on the press, not the release: an instrument answers when it is struck, harder nearer its middle
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              const r = e.currentTarget.getBoundingClientRect();
              const off = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) / (r.width / 2);
              void hit(i, 1 - Math.min(1, off) * 0.4);
            }}
            onClick={(e) => e.detail === 0 && void hit(i)}
          >
            <span>{i + 1}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
