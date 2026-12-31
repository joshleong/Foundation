/**
 * A card that is on its way in (lib/arriving.ts): its own place, size and name, and the shape of what it is (a table's
 * rows, a note's lines, a picture's plain ground). Nothing in it is made up: it says only what the grid already knows.
 */
import { useRef, type ReactNode } from "react";
import { FLOWFORM } from "../backend/line";
import { comeIn, useArrived } from "../lib/arriving";
import { objectPixelSize, type AnyObject } from "../state/store";
import "./silhouette.css";

const kindOf = (o: AnyObject) => ("cols" in o ? "table" : "text" in o ? ("line" in o && o.line ? "text" : "note") : "media" in o ? "media" : "card");

export function Silhouette({ o, pos }: { o: AnyObject; pos: { x: number; y: number } }) {
  const { w, h } = objectPixelSize(o);
  const kind = kindOf(o);
  return (
    <div className={`silhouette is-${kind}`} style={{ width: w, height: h, transform: `translate(${pos.x}px, ${pos.y}px)` }} aria-hidden>
      {kind !== "media" && kind !== "text" && <span className="silhouette-name">{o.name}</span>}
    </div>
  );
}

/** the card once its turn has come, its silhouette until then */
export function Arriving({ o, pos, children }: { o: AnyObject; pos: { x: number; y: number }; children: ReactNode }) {
  const at = useRef<HTMLDivElement>(null);
  const ready = useArrived(o.id, () => {
    const r = at.current?.firstElementChild?.getBoundingClientRect();
    return r ? Math.hypot(r.left + r.width / 2 - innerWidth / 2, r.top + r.height / 2 - innerHeight / 2) : 0;
  });
  if (ready || FLOWFORM) return <>{children}</>;
  return (
    <div ref={at} onPointerEnter={() => comeIn(o.id)} onPointerDown={() => comeIn(o.id)}>
      <Silhouette o={o} pos={pos} />
    </div>
  );
}
