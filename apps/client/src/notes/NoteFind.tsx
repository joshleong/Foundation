/** Find and replace in a note full size (⌘F): the words as they are drawn, one after the other, each replaced as if typed over. */
import { useCallback, useEffect, useRef, useState } from "react";
import { FindBox } from "../components/FindBox";
import { findIn, light, mayReplace, OWN_STEP } from "./findWords";

export function NoteFind({ scroller, canWrite, onClose }: { scroller: React.RefObject<HTMLDivElement | null>; canWrite: boolean; onClose(): void }) {
  const [want, setWant] = useState("");
  const [to, setTo] = useState("");
  const [hits, setHits] = useState<Range[]>([]);
  const [now, setNow] = useState(-1);
  const surface = useCallback(() => scroller.current?.querySelector<HTMLElement>(".note-page-body .note-rendered") ?? null, [scroller]);
  const wantNow = useRef(want);
  wantNow.current = want;

  const show = useCallback((r: Range | undefined) => {
    const box = r?.getBoundingClientRect();
    const view = scroller.current;
    if (!r || !box || !view) return;
    // a word in a folded toggle has no place on the page until its toggle opens: the press that opens it is the person's
    const v = view.getBoundingClientRect();
    if (box.height && (box.top < v.top + 64 || box.bottom > v.bottom - 64)) view.scrollTop += box.top - v.top - v.height / 3;
  }, [scroller]);

  // the words change under it (someone writes, a replace): looked for again, the one gone to kept by its number
  useEffect(() => {
    const host = surface();
    if (!host) return;
    const look = () => setHits(findIn(host, wantNow.current));
    look();
    const mo = new MutationObserver(look);
    mo.observe(host, { childList: true, subtree: true, characterData: true });
    return () => mo.disconnect();
  }, [surface, want]);
  useEffect(() => setNow(want ? 0 : -1), [want]);
  const at = hits.length ? Math.min(now, hits.length - 1) : -1;
  useEffect(() => {
    light(hits, hits[at] ?? null);
    return () => light([], null);
  }, [hits, at]);
  useEffect(() => show(hits[at]), [at, want]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (by: 1 | -1) => {
    if (!hits.length) return;
    const next = (at + by + hits.length) % hits.length;
    setNow(next);
    show(hits[next]);
  };
  const put = (r: Range) => {
    surface()?.focus({ preventScroll: true });
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
    if (to) document.execCommand("insertText", false, to);
    else document.execCommand("delete");
  };
  /** the keyboard goes back to the box (the words take it to be written in): to its field, since a button may have nothing left to do */
  const keeping = (act: () => void) => {
    const was = document.activeElement?.closest("[data-note-find]");
    const host = surface();
    host?.dispatchEvent(new Event(OWN_STEP));
    act();
    host?.dispatchEvent(new Event(OWN_STEP));
    was?.querySelector<HTMLElement>("[data-note-find-with]")?.focus({ preventScroll: true });
  };
  const can = hits.filter(mayReplace);
  return (
    <FindBox
      hook="note"
      label="Find in this note"
      want={want}
      setWant={setWant}
      to={to}
      setTo={setTo}
      count={hits.length}
      now={at}
      canWrite={canWrite}
      can={{ all: can.length, now: !!hits[at] && mayReplace(hits[at]) }}
      onGo={go}
      onOne={() => {
        const r = hits[at];
        if (!r || !mayReplace(r)) return go(1);
        keeping(() => put(r));
        // the words put in hold what is looked for: on to the one after them
        if (to.toLowerCase().includes(want.toLowerCase())) setNow(at + 1 < hits.length ? at + 1 : 0);
      }}
      // from the last to the first, so no place found is moved by a change before it
      onAll={() => keeping(() => [...can].reverse().forEach(put))}
      onClose={onClose}
    />
  );
}
