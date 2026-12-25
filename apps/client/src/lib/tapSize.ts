import { useCallback, useRef } from "react";
import { onCamera } from "../state/camera";
import { drawnScaleOf } from "../panels/scaledMouse";

/** how much larger a button is laid out so that it is drawn at its own size: never smaller than laid out, never over 2.5× */
export const tapGrow = (drawn: number) => (drawn > 0 && Number.isFinite(drawn) ? Math.min(2.5, Math.max(1, 1 / drawn)) : 1);

/**
 * A button on a card that a finger has to hit: a grid fitted to a phone draws its cards small, their 44 px targets
 * with them. On a touch screen this keeps `--tap-grow` on it, and its style sizes it by that. Measured as it appears
 * and when the camera comes to rest; with a mouse nothing runs.
 */
export function useTapSize(): (node: HTMLElement | null) => void {
  const stop = useRef<(() => void) | null>(null);
  return useCallback((node) => {
    stop.current?.();
    stop.current = null;
    if (!node || !window.matchMedia("(pointer: coarse)").matches) return;
    let last = 0;
    const measure = () => {
      const grow = tapGrow(drawnScaleOf(node));
      if (Math.abs(grow - last) < 0.02) return;
      last = grow;
      node.style.setProperty("--tap-grow", grow.toFixed(2));
    };
    // once the camera rests: it says so before the page has moved, and a section's fit settles on a spring after it
    let rest: ReturnType<typeof setTimeout>;
    const soon = () => {
      clearTimeout(rest);
      rest = setTimeout(measure, 250);
    };
    measure();
    soon();
    const off = onCamera(soon);
    stop.current = () => {
      off();
      clearTimeout(rest);
    };
  }, []);
}
