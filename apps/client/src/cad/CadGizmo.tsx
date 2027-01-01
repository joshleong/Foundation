/**
 * The axis gizmo on a CAD card's model (2026-12-11, Josh: "implement the great 3D gizmos we have in vision"), ported
 * from Vision's packages/ui axis-gizmo.tsx: the file's three axes as they stand now. Press an end to look from that
 * side (a solid end is +, a hollow one −). Under it: the isometric corner, perspective or parallel, turn, tilt, fit,
 * and stand it up.
 *
 * No tile behind it: every mark is ink with a rim of paper, so it reads on a pale ground, a dark one or the part. It
 * is moved by hand (no render) as the part turns. On a still it works the same: the camera is numbers (camera.ts).
 */
import { useEffect, useRef, type ReactNode } from "react";
import { axisVec, facing, fitted, ISO, lookAlong, turned, type AxisEnd, type Box } from "./camera";
import { FLOWFORM } from "../backend/line";
import { cadView, camGoal, glideTo, onCadView, setCadHand, setCadView, useCadHand, useCadLens } from "./view";

const R = 25;
const ENDS: AxisEnd[] = ["+x", "+y", "+z", "-x", "-y", "-z"];
const nameOf = (e: AxisEnd) => `${e[0] === "-" ? "−" : ""}${e[1].toUpperCase()}`;

export function CadGizmo({ card, up, box, aspect }: { card: string; up: AxisEnd; box(): Box; aspect(): number }) {
  const root = useRef<SVGSVGElement>(null);
  const perspective = useCadLens(card);
  const { motion } = useCadHand(card);

  useEffect(() => {
    const svg = root.current!;
    const marks = svg.querySelector<SVGGElement>(".cad-gizmo-marks")!;
    const one = (attr: string) => new Map(ENDS.map((e) => [e, [...svg.querySelectorAll<SVGElement>(`[${attr}="${e}"]`)]]));
    const [mark, hit, arm] = [one("data-mark"), one("data-axis"), one("data-arm")];
    let order = "";
    const place = () => {
      const { cam } = cadView(card);
      const at = ENDS.map((end) => ({ end, v: turned(cam, up, axisVec(end)) }));
      for (const { end, v } of at) {
        const [x, y] = [(v[0] * R).toFixed(1), (-v[1] * R).toFixed(1)];
        for (const el of [...mark.get(end)!, ...hit.get(end)!]) el.setAttribute("transform", `translate(${x} ${y})`);
        // seen end on, the near end covers the far one: the press is the near one's
        for (const el of hit.get(end)!) el.style.pointerEvents = v[2] < -0.9 ? "none" : "";
        for (const el of arm.get(end)!) {
          el.setAttribute("x2", x);
          el.setAttribute("y2", y);
        }
      }
      // back to front, so the near ends sit on top
      const next = at.sort((a, b) => a.v[2] - b.v[2]).map((a) => a.end);
      if (next.join() === order) return;
      order = next.join();
      for (const end of next) marks.append(...mark.get(end)!);
    };
    place();
    return onCadView(card, place);
  }, [card, up]);

  const standUp = () => {
    const end = facing(camGoal(card), up);
    if (end === up) return;
    setCadView(card, { up: end });
    glideTo(card, { ...ISO, zoom: 1, panX: 0, panY: 0 });
  };
  const turnBy = (deg: number) => glideTo(card, { yaw: camGoal(card).yaw + (deg * Math.PI) / 180 });
  const tiltBy = (deg: number) => glideTo(card, { pitch: camGoal(card).pitch + (deg * Math.PI) / 180 });
  return (
    <div className="cad-gizmo cad-over" role="group" aria-label="Turn the model">
      <svg ref={root} className="cad-gizmo-axes" viewBox="-35 -35 70 70" role="group" aria-label="Axes">
        {ENDS.slice(0, 3).map((e) => (
          <line key={`rim${e}`} data-arm={e} className="cad-gizmo-rim" />
        ))}
        {ENDS.slice(0, 3).map((e) => (
          <line key={e} data-arm={e} className={`cad-gizmo-arm is-${e[1]}`} />
        ))}
        <g className="cad-gizmo-marks" aria-hidden>
          {ENDS.map((e) => (
            <g key={e} data-mark={e} className={`cad-gizmo-mark is-${e[1]}${e[0] === "-" ? " is-minus" : ""}`}>
              <circle r={e[0] === "+" ? 9 : 6.5} className="cad-gizmo-halo" />
              <circle r={e[0] === "+" ? 7.5 : 4.5} className="cad-gizmo-dot" />
              {e[0] === "+" && (
                <text y={3.2} textAnchor="middle">
                  {e[1].toUpperCase()}
                </text>
              )}
            </g>
          ))}
        </g>
        {ENDS.map((e) => (
          <circle
            key={e}
            data-axis={e}
            r={10}
            className="cad-gizmo-hit"
            role="button"
            tabIndex={0}
            aria-label={`Look from ${nameOf(e)}`}
            data-tip={`Look from ${nameOf(e)}`}
            onClick={() => glideTo(card, lookAlong(up, e))}
            onKeyDown={(ev) => {
              if (ev.key !== "Enter" && ev.key !== " ") return;
              ev.preventDefault();
              glideTo(card, lookAlong(up, e));
            }}
          />
        ))}
      </svg>
      <div className="cad-gizmo-tools">
        <Tool name="Isometric" act="iso" onClick={() => glideTo(card, ISO)}>
          <path d="M8 1.8l5.4 3.1v6.2L8 14.2l-5.4-3.1V4.9zM8 8l5.4-3.1M8 8L2.6 4.9M8 8v6.2" />
        </Tool>
        <Tool name={perspective ? "Perspective: press for parallel" : "Parallel: press for perspective"} act="lens" on={perspective ? "perspective" : "parallel"} onClick={() => glideTo(card, { lens: perspective ? 0 : 1 })}>
          {perspective ? <path d="M2 6h7v7.5H2zM2 6l9.5-3.5M9 6l2.5-3.5M9 13.5l2.5-11" /> : <path d="M2.5 5.5h7.5v8H2.5zM2.5 5.5l3.5-3h7.5l-3.5 3M13.5 2.5v8l-3.5 3" />}
        </Tool>
        {!FLOWFORM && <Tool name={motion === "turn" ? "Stop turning" : "Turn by itself"} act="spin" on={motion === "turn" ? "turning" : undefined} onClick={() => setCadHand(card, { motion: motion === "turn" ? null : "turn" })}>
          {motion === "turn" ? <path d="M5.5 3.5v9M10.5 3.5v9" /> : <path d="M13.6 8c0 1.5-2.5 2.7-5.6 2.7S2.4 9.5 2.4 8 4.9 5.3 8 5.3c1.4 0 2.7.2 3.7.6M10 3.6l2 2.3-2.6 1.4" />}
        </Tool>}
        <Tool name="Turn left 45°" act="left" wide onClick={() => turnBy(-45)}>
          <path d="M4.5 6.5A4.5 4.5 0 1 1 4 10.5M4.5 2.8v3.7h3.7" />
        </Tool>
        <Tool name="Turn right 45°" act="right" wide onClick={() => turnBy(45)}>
          <path d="M11.5 6.5A4.5 4.5 0 1 0 12 10.5M11.5 2.8v3.7H7.8" />
        </Tool>
        <Tool name="Tilt to the top 15°" act="up" wide onClick={() => tiltBy(15)}>
          <path d="M4 10l4-4 4 4" />
        </Tool>
        <Tool name="Tilt to the side 15°" act="down" wide onClick={() => tiltBy(-15)}>
          <path d="M4 6l4 4 4-4" />
        </Tool>
        <Tool name="Fit" act="fit" onClick={() => glideTo(card, fitted(camGoal(card), up, box(), aspect()))}>
          <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
        </Tool>
        <Tool name="Stand it up: the side facing you becomes the top" act="stand" onClick={standUp}>
          <path d="M2.5 13.5h11M5 13.5V8.2h6v5.3M8 5.6V1.8M6 3.6l2-2 2 2" />
        </Tool>
      </div>
    </div>
  );
}

function Tool({ name, act, on, wide, onClick, children }: { name: string; act: string; on?: string; wide?: boolean; onClick(): void; children: ReactNode }) {
  return (
    <button type="button" className={wide ? "is-wide" : undefined} aria-label={name} data-tip={name} data-cad-view={act} data-on={on} onClick={onClick}>
      <svg viewBox="0 0 16 16" aria-hidden>
        {children}
      </svg>
    </button>
  );
}
