/** Small shared pieces: a press that asks twice, a copy that says how long it lasts, a code shown once. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CopyGlyph, DoneGlyph } from "./glyphs.tsx";

/** a press that can't be taken back asks once more in its own place, then forgets it was asked */
export function Sure({ label, sure, glyph, onSure }: { label: string; sure: string; glyph: ReactNode; onSure: () => void }) {
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!asked) return;
    const t = window.setTimeout(() => setAsked(false), 4000);
    return () => window.clearTimeout(t);
  }, [asked]);
  return (
    <button type="button" className={`v-act${asked ? " is-asking" : ""}`} onBlur={() => setAsked(false)} onClick={() => (asked ? onSure() : setAsked(true))}>
      {glyph}
      {asked ? sure : label}
    </button>
  );
}

/** copies a secret through the shell, then shows how long it stays on the clipboard */
export function CopyButton({ label, onCopy, onError }: { label: string; onCopy: () => Promise<number>; onError: (e: unknown) => void }) {
  const [left, setLeft] = useState(0);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => void (gone.current = true);
  }, []);
  useEffect(() => {
    if (!left) return;
    const t = window.setTimeout(() => setLeft(0), 2200);
    return () => window.clearTimeout(t);
  }, [left]);
  return (
    <button
      type="button"
      className={`v-round${left ? " is-done" : ""}`}
      aria-label={left ? `Copied. It leaves the clipboard in ${left} seconds` : label}
      data-tip={left ? undefined : label}
      onClick={(e) => {
        e.stopPropagation();
        void onCopy().then((s) => !gone.current && setLeft(s), onError);
      }}
    >
      {left ? <DoneGlyph /> : <CopyGlyph />}
      {left > 0 && (
        <span role="status" className="v-copied">
          Copied for {left} s
        </span>
      )}
    </button>
  );
}

/** the recovery key, once */
export function KeyOnce({ code, onDone, onCancel }: { code: string; onDone: () => void; /** where an older key goes on working */ onCancel?: () => void }) {
  const [kept, setKept] = useState(false);
  const groups = code.split("-");
  return (
    <section className="v-sheet v-once" aria-labelledby="v-once-title">
      <h2 id="v-once-title">Write down your recovery key</h2>
      <p>It opens the vault on any computer, whatever else is lost. Foundation keeps no copy and shows it only now.</p>
      <ol className="v-code" aria-label="Recovery key">
        {groups.map((g, i) => (
          <li key={i}>{g}</li>
        ))}
      </ol>
      {onCancel && <p>Your old key works until you press Done, and not after.</p>}
      <p className="v-quiet">On paper is best. Don't keep it beside the vault: not on this computer, and not on the same drive.</p>
      <label className="v-check">
        <input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} />
        I've written it down
      </label>
      <button type="button" className="v-main" disabled={!kept} onClick={onDone}>
        Done
      </button>
      {onCancel && (
        <button type="button" className="v-act" onClick={onCancel}>
          Keep the old one
        </button>
      )}
    </section>
  );
}

export const when = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
