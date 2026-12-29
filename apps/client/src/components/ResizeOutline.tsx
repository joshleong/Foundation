import { useLayoutEffect, useRef } from "react";
import { grown, unionOutline, type Box } from "../lib/unionOutline";
import "./resize-outline.css";

/** what a card is pulled larger by: its edges, its corners, and the outer corner of the tools that hang over it */
const GRIPS = ".frame-edge, .map-resize, .pill-resize";

/**
 * The line that says a card can be pulled larger (2026-12-28, Josh: "bring back the subtle stroke around the card when
 * you roll over the edge … keep the context menu where it is and extend the stroke around it"). It is drawn when the
 * pointer comes to a grip, once round the card and the tools over its corner, as one shape (lib/unionOutline.ts).
 * Nothing is measured until then. Stand it inside the card, beside its grips.
 */
export function ResizeOutline({ shown = false }: { /** always out: `#/design`'s still copy */ shown?: boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  const line = useRef<SVGPathElement>(null);
  useLayoutEffect(() => {
    const host = svg.current;
    const card = host?.parentElement;
    if (!host || !card) return;
    let gone = false;
    const draw = (again = true) => {
      const face = card.getBoundingClientRect();
      const k = face.width / card.offsetWidth || 1;
      const look = getComputedStyle(card);
      const box: Box = { x: 0, y: 0, w: card.offsetWidth, h: card.offsetHeight, r: parseFloat(look.borderTopLeftRadius) || 0 };
      const hung = card.querySelector<HTMLElement>(":scope > .card-pill");
      const pill = hung?.getBoundingClientRect();
      const tools: Box | null = pill?.width
        ? { x: (pill.left - face.left) / k, y: (pill.top - face.top) / k, w: pill.width / k, h: pill.height / k, r: pill.height / k / 2 }
        : null;
      // from the card's outer edge: the line stands just off it
      host.style.left = `${-card.clientLeft}px`;
      host.style.top = `${-card.clientTop}px`;
      line.current?.setAttribute("d", unionOutline(grown(box, 1.5), tools && grown(tools, 1.5)));
      // tools still on their way in are measured once more where they come to rest
      const coming = again ? (hung?.getAnimations() ?? []) : [];
      if (coming.length) void Promise.allSettled(coming.map((a) => a.finished)).then(() => gone || draw(false));
    };
    if (shown) {
      draw();
      const seen = new ResizeObserver(() => draw());
      seen.observe(card);
      return () => {
        gone = true;
        seen.disconnect();
      };
    }
    const onGrip = (e: Event) => e.target instanceof Element && e.target.matches(GRIPS) && e.target.parentElement === card;
    const over = (e: PointerEvent) => {
      if (!onGrip(e) || e.pointerType === "touch") return;
      draw();
      host.toggleAttribute("data-on", true);
    };
    const out = (e: PointerEvent) => {
      if (onGrip(e)) host.removeAttribute("data-on");
    };
    card.addEventListener("pointerover", over);
    card.addEventListener("pointerout", out);
    return () => {
      gone = true;
      card.removeEventListener("pointerover", over);
      card.removeEventListener("pointerout", out);
    };
  }, [shown]);
  return (
    <svg ref={svg} className="resize-outline" data-on={shown ? "" : undefined} aria-hidden>
      <path ref={line} />
    </svg>
  );
}
