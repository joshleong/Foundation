/** The Shiba's room (Today's ground, and the neuron view's since 2026-12-12): Vision's shiba in WebGL2, edge to edge. */
import { useEffect, useRef, useState } from "react";
import { createShiba, type OrbMood } from "@foundation/ui/shiba";
import type { Mood } from "./model";
import "./shiba-room.css";

/** Vision's shiba, filling its host; a CSS glow of the same colours without WebGL2 */
export function ShibaRoom({ mood, maxFps = 30, resolution, levels }: { mood: Mood; maxFps?: number; /** of the room's pixels (the Shiba's own default, half, when unset) */ resolution?: number; levels?: () => { level: number; low: number; mid: number; high: number } }) {
  const host = useRef<HTMLDivElement>(null);
  const shiba = useRef<ReturnType<typeof createShiba>>(null);
  const [gl, setGl] = useState(true);
  const levelsRef = useRef(levels);
  levelsRef.current = levels;
  useEffect(() => {
    if (!host.current) return;
    const o = createShiba(host.current, { fit: "cover", maxFps, resolution });
    shiba.current = o;
    setGl(Boolean(o));
    o?.follow(() => levelsRef.current?.() ?? { level: 0, low: 0, mid: 0, high: 0 });
    return () => {
      o?.dispose();
      shiba.current = null;
    };
  }, [maxFps, resolution]);
  useEffect(() => shiba.current?.setMood(mood as OrbMood), [mood, gl]);
  return (
    <div ref={host} className="shiba-room" data-mood={mood} data-gl={gl || undefined} role="img" aria-label={`The Shiba is ${mood === "idle" ? "resting" : mood}`}>
      {!gl && <div className="shiba-fallback" aria-hidden />}
    </div>
  );
}
