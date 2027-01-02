import { useEffect, useRef, type RefObject } from "react";

/** the pointer may slip off a menu this long, as it crosses to it from its button */
const SLIP_MS = 260;

/** an open menu goes when the mouse rolls out of what holds it and its button (2026-12-31, Josh: "the hover context menu
 *  should dissappear when you roll out"). A finger and the keyboard close it as before: by pressing elsewhere, or Esc */
export function useRollOut(open: boolean, close: () => void, held: RefObject<HTMLElement | null>) {
  const shut = useRef(close);
  shut.current = close;
  useEffect(() => {
    const el = held.current;
    if (!open || !el) return;
    let slip: ReturnType<typeof setTimeout> | undefined;
    const out = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && !event.buttons) slip = setTimeout(() => shut.current(), SLIP_MS);
    };
    const back = () => clearTimeout(slip);
    el.addEventListener("pointerleave", out);
    el.addEventListener("pointerenter", back);
    return () => {
      clearTimeout(slip);
      el.removeEventListener("pointerleave", out);
      el.removeEventListener("pointerenter", back);
    };
  }, [open, held]);
}
