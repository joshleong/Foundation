/** Find, and replace where one may write: the same box over a table full size and a note full size. What is found is the caller's. */
import { useEffect, useRef } from "react";
import "./find-box.css";

export function FindBox({ hook, label, want, setWant, to, setTo, count, now, canWrite, can, onGo, onOne, onAll, onClose }: {
  /** `data-<hook>-find` and its parts, for the checks */
  hook: "sheet" | "note";
  label: string;
  want: string;
  setWant(s: string): void;
  to: string;
  setTo(s: string): void;
  count: number;
  /** which one is gone to, from 0; -1 for none */
  now: number;
  canWrite: boolean;
  /** how many of them can be replaced, and whether the one gone to can */
  can: { all: number; now: boolean };
  onGo(by: 1 | -1): void;
  onOne(): void;
  onAll(): void;
  onClose(): void;
}) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  const onKey = (e: React.KeyboardEvent, replace = false) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (replace) onOne();
      else onGo(e.shiftKey ? -1 : 1);
    }
  };
  const at = (part = "") => ({ [`data-${hook}-find${part}`]: "" });
  return (
    <div className="find-box" role="search" aria-label={label} data-own-esc {...at()}>
      <div>
        <input ref={field} className="find-field" value={want} onChange={(e) => setWant(e.target.value)} onKeyDown={onKey} placeholder="Find" aria-label="Find" spellCheck={false} {...at("-what")} />
        <span className="find-count" aria-live="polite">{want ? (count ? `${now >= 0 ? now + 1 : "–"} of ${count}` : "None") : ""}</span>
        <button type="button" className="rich-btn" aria-label="The one before" data-tip="The one before" disabled={!count} onClick={() => onGo(-1)}>↑</button>
        <button type="button" className="rich-btn" aria-label="The next one" data-tip="The next one" disabled={!count} onClick={() => onGo(1)}>↓</button>
        <button type="button" className="rich-btn" aria-label="Close" data-tip="Close" data-kbd="Esc" onClick={onClose}>✕</button>
      </div>
      {canWrite && (
        <div>
          <input className="find-field" value={to} onChange={(e) => setTo(e.target.value)} onKeyDown={(e) => onKey(e, true)} placeholder="Replace with" aria-label="Replace with" spellCheck={false} {...at("-with")} />
          <button type="button" className="f-pill" disabled={!can.now} onClick={onOne}>Replace</button>
          <button type="button" className="f-pill" disabled={!can.all} onClick={onAll} {...{ [`data-${hook}-replace-all`]: "" }}>All {can.all || ""}</button>
        </div>
      )}
    </div>
  );
}
