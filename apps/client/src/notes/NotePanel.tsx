/** What is in a note, beside it: its headings (a press goes there, the one being read is marked), its to-dos, and its page's own parts. */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { outlineOf, type NoteCounts } from "./noteText";

export function NotePanel({ text, counts, scroller, onClose, children }: { text: string; counts: NoteCounts; scroller: React.RefObject<HTMLDivElement | null>; onClose(): void; children?: ReactNode }) {
  const heads = useMemo(() => outlineOf(text), [text]);
  const [here, setHere] = useState(-1);
  const drawn = () => [...(scroller.current?.querySelectorAll<HTMLElement>(".note-page-body .note-rendered :is(h1, h2, h3)") ?? [])];
  useEffect(() => {
    const view = scroller.current;
    if (!view) return;
    const read = () => {
      const top = view.getBoundingClientRect().top + 80;
      let at = -1;
      drawn().forEach((h, i) => {
        if (h.offsetParent && h.getBoundingClientRect().top <= top) at = i;
      });
      setHere(at);
    };
    read();
    view.addEventListener("scroll", read, { passive: true });
    return () => view.removeEventListener("scroll", read);
  }, [heads]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (i: number) => {
    const h = drawn()[i];
    const view = scroller.current;
    if (!h || !view) return;
    // a heading in a folded toggle: its toggle is unfolded on this screen, as a reader unfolds it
    for (let t = h.closest<HTMLElement>(".md-toggle"); t; t = t.parentElement?.closest<HTMLElement>(".md-toggle") ?? null) t.dataset.open = "true";
    view.scrollTo({ top: view.scrollTop + h.getBoundingClientRect().top - view.getBoundingClientRect().top - 24, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const least = Math.min(3, ...heads.map((h) => h.level));
  return (
    <aside className="note-side" aria-label="Contents" data-note-panel>
      <div className="note-side-head">
        <span>Contents</span>
        <button type="button" className="rich-btn" aria-label="Close" data-tip="Close" onClick={onClose} data-note-panel-close>
          ✕
        </button>
      </div>
      {heads.length ? (
        <nav aria-label="Headings">
          {heads.map((h) => (
            <button key={h.at} type="button" className={`note-side-row${h.at === here ? " is-on" : ""}`} aria-current={h.at === here ? "location" : undefined} style={{ "--depth": h.level - least } as React.CSSProperties} onClick={() => go(h.at)} data-note-heading={h.at}>
              {h.text || "Untitled heading"}
            </button>
          ))}
        </nav>
      ) : (
        <p className="note-side-none">Its headings show here. Type ## and a space to make one.</p>
      )}
      {counts.todos > 0 && (
        <section>
          <h3>To do</h3>
          <div className="note-side-done" role="img" aria-label={`${counts.done} of ${counts.todos} done`}>
            <i style={{ width: `${(counts.done / counts.todos) * 100}%` }} />
          </div>
          <span className="note-side-none">
            {counts.done} of {counts.todos} done
          </span>
        </section>
      )}
      {children}
    </aside>
  );
}
