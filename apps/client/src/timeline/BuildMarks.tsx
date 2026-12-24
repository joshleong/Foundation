/**
 * Who is at work while a build is watched, on the grid itself: each agent's pointer, in its colour and with its label,
 * at the card of its newest step, and a ring round that card. The places come from the history's own events and kept
 * pointers (build.ts workingAt), the card's place from this window's layout. Nothing of the live crew is drawn then.
 */

import { useEffect, useRef } from "react";
import { onCamera } from "../state/camera";
import { getState, objectWorldRect } from "../state/store";
import { aimPoint } from "../shell/Crew";
import { atWork, getWatch, useBuildKey } from "./watch";

export function BuildMarks() {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => onCamera((c) => layer.current?.style.setProperty("--inv-scale", String(1 / c.scale))), []);
  const key = useBuildKey((w, p) => p >= w.plan!.pace.length ? "" : atWork(w, p).working.map((a) => `${a.who.key}@${a.object ?? a.section}@${a.x ?? ""}`).join("|"), "");
  const w = getWatch();
  // at the end the grid is shown as it stands, with nobody on it
  const working = key && w?.head && w.plan && w.head.playingAt < w.plan.pace.length ? atWork(w, w.head.playingAt).working : [];
  const st = getState();
  return (
    <div ref={layer} className="bw-marks" aria-hidden>
      {working.map((a, i) => {
        const o = a.object ? (st.tables[a.object] ?? st.maps[a.object] ?? st.notes[a.object] ?? st.media[a.object] ?? st.panels[a.object]) : undefined;
        const r = o ? objectWorldRect(o) : null;
        const at = r ? { x: r.x + Math.min(r.w * 0.6, r.w - 24), y: r.y + Math.min(r.h * 0.6, r.h - 12) } : typeof a.x === "number" && typeof a.y === "number" ? { x: a.x, y: a.y } : a.section ? aimPoint({ kind: "section", id: a.section } as Parameters<typeof aimPoint>[0], i) : null;
        if (!at) return null;
        return (
          <div key={a.who.key} style={{ ["--crew" as string]: `var(--color-crew-${w!.read!.hues.get(a.who.key) ?? 0})` }}>
            {r && <span key={o!.id} className="bw-ring" style={{ transform: `translate(${r.x}px, ${r.y}px)`, width: r.w, height: r.h }} />}
            <div className="bw-cursor" data-bw-cursor={a.who.name} style={{ transform: `translate3d(${at.x}px, ${at.y}px, 0) scale(var(--inv-scale, 1))` }}>
              <svg width="20" height="22" viewBox="0 0 18 20">
                <path d="M1.5 1.5 L16 9.5 L9.2 11.2 L6 18 Z" fill="var(--crew)" stroke="var(--color-raise)" strokeWidth="1.5" strokeLinejoin="round" />
              </svg>
              <span className="bw-name">{a.who.name}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
