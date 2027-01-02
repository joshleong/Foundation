/** What opens beside the drawing's panel (a colour, a font): against the panel's edge, level with what opened it, and shut by Esc or a press elsewhere. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useWayBack } from "../lib/wayBack";
import { IconBtn } from "./controls";

const GAP = 8;

export function Pop({ from, name, onShut, children }: { /** what opened it */ from: HTMLElement; name: string; onShut(): void; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  useWayBack(onShut);
  useLayoutEffect(() => {
    const place = () => {
      const pop = el.current;
      if (!pop || !from.isConnected) return;
      const [own, panel] = [from.getBoundingClientRect(), (from.closest("[data-vector-side]") ?? from).getBoundingClientRect()];
      const beside = panel.left - pop.offsetWidth - GAP;
      const left = beside >= GAP ? beside : Math.max(GAP, innerWidth - pop.offsetWidth - GAP);
      const top = beside >= GAP ? own.top - GAP : own.top - pop.offsetHeight - GAP;
      setAt({ left, top: Math.max(GAP, Math.min(top, innerHeight - pop.offsetHeight - GAP)) });
    };
    place();
    const sized = new ResizeObserver(place);
    sized.observe(el.current!);
    addEventListener("resize", place);
    return () => (sized.disconnect(), removeEventListener("resize", place));
  }, [from]);
  // the keys come here once it stands: to what is typed in first, if anything is
  useEffect(() => (el.current?.querySelector<HTMLElement>("[data-first]") ?? el.current)?.focus({ preventScroll: true }), []);
  const shut = useRef(onShut);
  shut.current = onShut;
  useEffect(() => {
    const press = (e: PointerEvent) => {
      const on = e.target as Element;
      if (!el.current?.contains(on) && !from.contains(on) && !on.closest?.(".context-menu")) shut.current();
    };
    addEventListener("pointerdown", press, true);
    return () => removeEventListener("pointerdown", press, true);
  }, [from]);
  return createPortal(
    <div ref={el} className="v-pop" role="dialog" aria-label={name} tabIndex={-1} style={at ?? { left: 0, top: 0, opacity: 0 }} data-vector-pop>
      <header>
        <h3>{name}</h3>
        <IconBtn icon="close" name={`Close ${name.toLowerCase()}`} tip="Close" onClick={onShut} />
      </header>
      {children}
    </div>,
    from.closest("[data-vector-editor]") ?? document.body,
  );
}
