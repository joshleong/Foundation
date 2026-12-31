/** Paints the neuron view's ground (ground.ts) under its roads: once when a road moves, and each frame only while a delivery runs. */

import { useImperativeHandle, useLayoutEffect, useRef } from "react";
import { onLook } from "@foundation/ui";
import { flowEase, passOf } from "../shell/flowScore";
import { walkOf } from "../shell/pathWalk";
import { bedOf, swellAt, type Dot, type GroundRoad } from "./ground";

export interface GroundHandle {
  /** the roads as they are now; one that hasn't moved is not worked out again */
  lay(roads: Array<GroundRoad & { tone: string }>, size: { w: number; h: number }): void;
  /** a delivery sets off along this road */
  pulse(id: string): void;
}

/** past this many pixels the canvas is drawn a little softer rather than larger */
const MOST = 9_000_000;

export function NeuronGround({ ref }: { ref: React.Ref<GroundHandle> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const beds = useRef(new Map<string, { key: string; tone: string; live: boolean; /** seconds the light takes along it */ pass: number; dots: Dot[] }>());
  const pulses = useRef(new Map<string, number>());
  const ink = useRef(new Map<string, string>());
  const frame = useRef(0);
  const size = useRef({ w: 0, h: 0 });

  /** a token as the canvas can use it, read once per look */
  const inkOf = (tone: string) => {
    const el = canvas.current!;
    let c = ink.current.get(tone);
    if (!c) {
      el.style.color = tone;
      c = getComputedStyle(el).color;
      ink.current.set(tone, c);
    }
    return c;
  };
  const paint = () => {
    frame.current = 0;
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g) return;
    const { w, h } = size.current;
    const k = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MOST / Math.max(1, w * h)));
    const [cw, ch] = [Math.round(w * k), Math.round(h * k)];
    if (el.width !== cw || el.height !== ch) [el.width, el.height] = [cw, ch];
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, w, h);
    const now = performance.now();
    for (const [id, bed] of beds.current) {
      const at = pulses.current.get(id);
      const run = at === undefined ? -1 : (now - at) / 1000 / bed.pass;
      if (run > 1.15) pulses.current.delete(id);
      const front = run < 0 ? -1 : run >= 1 ? run : flowEase(run);
      g.fillStyle = inkOf(bed.live ? bed.tone : "var(--color-dim)");
      // the bed is a tint in the ground; the line on it is what is read
      g.globalAlpha = bed.live ? 0.24 : 0.16;
      g.beginPath();
      for (const d of bed.dots) {
        const r = d.r + (front < 0 ? 0 : swellAt(d.t, front));
        g.moveTo(d.x + r, d.y);
        g.arc(d.x, d.y, r, 0, Math.PI * 2);
      }
      g.fill();
    }
    g.globalAlpha = 1;
    if (pulses.current.size) soon();
  };
  const soon = () => {
    if (!frame.current) frame.current = requestAnimationFrame(paint);
  };

  useImperativeHandle(ref, () => ({
    lay(roads, s) {
      size.current = s;
      const ids = new Set(roads.map((r) => r.id));
      for (const id of beds.current.keys()) if (!ids.has(id)) beds.current.delete(id);
      for (const r of roads) {
        const key = `${r.d}|${r.dx ?? 0}|${r.live}|${r.amount}|${r.clear ? `${r.clear.x},${r.clear.y},${r.clear.w}` : ""}`;
        const was = beds.current.get(r.id);
        if (was?.key === key) was.tone = r.tone;
        else beds.current.set(r.id, { key, tone: r.tone, live: r.live, pass: passOf(walkOf(r.d)?.length ?? 0), dots: bedOf(r) });
      }
      soon();
    },
    pulse(id) {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      pulses.current.set(id, performance.now());
      soon();
    },
  }));

  useLayoutEffect(() => {
    // day to night is a blend of tokens: read them again as it settles
    let waits: number[] = [];
    const off = onLook(() => {
      waits.forEach(clearTimeout);
      waits = [0, 400, 1500].map((ms) =>
        window.setTimeout(() => {
          ink.current.clear();
          soon();
        }, ms),
      );
    });
    return () => {
      off();
      waits.forEach(clearTimeout);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <canvas ref={canvas} className="neuron-ground" aria-hidden data-neuron-ground />;
}
