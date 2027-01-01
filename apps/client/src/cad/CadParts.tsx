/**
 * A model's parts on its card (2026-12-31): the labels down its sides with a line to each, the one that is picked and
 * what can be done with it, and in full screen the whole list. What a part's checklists say of it (cad/rules.ts) is its
 * tone everywhere it is named. Ways of looking are this device's (cad/view.ts); nothing here writes the board.
 */
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { LitPart } from "@foundation/protocol";
import type { Assembly, Part } from "./assembly";
import { sideCallouts, type Callout } from "./callouts";
import { project, type AxisEnd, type Ball, type Vec3 } from "./camera";
import { lengthText, type CadFacts } from "./look";
import { litOf, TONE_ORDER, TONE_WORD, type CadRules } from "./rules";
import { cadView, onCadView, setCadHand, setCadView, useCadHand, useCadView } from "./view";

/** a part the view can see: the spot on it nearest its middle, in the file's coordinates, and its share of the frame */
export interface SeenPart {
  key: string;
  at: Vec3;
  share: number;
}

const LABEL_H = 22;

/** a part's size as its row says it */
export const partSize = (p: Pick<Part, "box">, units: CadFacts["units"]) =>
  `${p.box.max.map((v, i) => lengthText(v - p.box.min[i])).join(" × ")}${units === "mm" ? " mm" : ""}`;

export function CadLabels({ card, stage, seen, assembly, rules, ball, up }: { card: string; stage: RefObject<HTMLDivElement | null>; seen: readonly SeenPart[]; assembly: Assembly; rules: CadRules | null; ball(): Ball; up: AxisEnd }) {
  const hand = useCadHand(card);
  const [at, setAt] = useState<{ list: Callout<{ part: Part; lit: LitPart | null }>[]; more: number; w: number; h: number; wide: number }>({ list: [], more: 0, w: 0, h: 0, wide: 0 });
  useLayoutEffect(() => {
    const byKey = new Map(assembly.parts.map((p) => [p.key, p]));
    let raf = 0;
    const place = () => {
      raf = 0;
      const el = stage.current;
      if (!el) return;
      const w = el.offsetWidth, h = el.offsetHeight;
      const { cam } = cadView(card);
      const b = ball();
      const foot = (sel: string) => {
        const x = el.querySelector<HTMLElement>(sel);
        return x && x.offsetHeight ? x.offsetTop + x.offsetHeight + 6 : 8;
      };
      const chip = el.querySelector<HTMLElement>(".cad-part");
      const all = seen.flatMap((s) => {
        const part = byKey.get(s.key);
        if (!part) return [];
        const q = project(cam, up, b, w / h, s.at);
        if (q.x < 0 || q.x > 1 || q.y < 0 || q.y > 1) return [];
        const lit = rules ? litOf(part, rules.lit) : null;
        // the picked one, then what fails, then the biggest in sight
        const rank = s.key === hand.part ? -1 : (lit ? TONE_ORDER[lit.tone] : 3) + 1 - Math.min(0.99, s.share);
        return [{ key: s.key, it: { part, lit }, ax: q.x * w, ay: q.y * h, rank }];
      });
      const { list, more } = sideCallouts(all, { w, h, labelH: LABEL_H, perSide: 12, top: Math.max(foot(".cad-title"), foot(".cad-list-foot")), topRight: foot(".cad-gizmo"), bottom: 8, bottomLeft: chip ? h - chip.offsetTop + 6 : 8 });
      setAt({ list, more, w, h, wide: Math.round(Math.min(200, w * 0.3)) });
    };
    place();
    const soon = () => void (raf ||= requestAnimationFrame(place));
    const off = onCadView(card, soon);
    const ro = new ResizeObserver(soon);
    if (stage.current) ro.observe(stage.current);
    return () => {
      off();
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [card, seen, assembly, rules, up, hand.part]); // eslint-disable-line react-hooks/exhaustive-deps
  const stands = (c: { ly: number; side: "left" | "right" }) => ({ top: c.ly, maxWidth: at.wide, [c.side === "left" ? "right" : "left"]: at.w - 8 - at.wide });
  return (
    <div className="cad-labels" data-cad-labels={at.list.length}>
      <svg width={at.w} height={at.h} aria-hidden>
        {at.list.map((c) => {
          const y = c.ly + LABEL_H / 2;
          const x = c.side === "left" ? 8 + at.wide : at.w - 8 - at.wide;
          return (
            <g key={c.key} data-tone={c.it.lit?.tone}>
              <path className="is-rim" d={`M${x} ${y}L${c.ax} ${c.ay}`} />
              <path d={`M${x} ${y}L${c.ax} ${c.ay}`} />
              <circle cx={c.ax} cy={c.ay} r={2.6} />
            </g>
          );
        })}
      </svg>
      {at.list.map((c) => (
        <button
          key={c.key}
          type="button"
          className={`cad-label cad-over is-${c.side}`}
          data-cad-label={c.it.part.name}
          data-tone={c.it.lit?.tone}
          aria-pressed={hand.part === c.key}
          data-tip={c.it.lit ? [c.it.lit.label, ...c.it.lit.fails].join(" · ") : undefined}
          style={stands(c)}
          onClick={() => setCadHand(card, { part: hand.part === c.key ? null : c.key })}
        >
          <b>{c.it.part.name}</b>
          {c.it.lit?.fails[0] && <span>{c.it.lit.fails[0]}</span>}
        </button>
      ))}
    </div>
  );
}

/** the part that is picked: its name, its size, what the rules say, and the three things done with it */
export function CadPartChip({ card, part, units, lit, onFrame }: { card: string; part: Part; units: CadFacts["units"]; lit: LitPart | null; onFrame(): void }) {
  const hand = useCadHand(card);
  const hidden = useCadView(card, "hidden");
  const alone = hand.only === part.key;
  return (
    <div className="cad-part cad-over" role="group" aria-label={`Part: ${part.name}`} data-cad-part={part.name} data-tone={lit?.tone} onPointerDown={(e) => e.stopPropagation()}>
      <b>{part.name}</b>
      <span className="cad-part-size">
        {partSize(part, units)}
        {part.bodies.length > 1 ? ` · ${part.bodies.length} bodies` : ""}
      </span>
      {lit && (
        <span className="cad-part-rule" data-tone={lit.tone}>
          <i aria-hidden />
          {lit.fails.length ? `Fails ${lit.fails.join(" · ")}` : TONE_WORD[lit.tone]}
        </span>
      )}
      <span className="cad-part-acts">
        <Act name="Go to it" act="frame" onClick={onFrame}>
          <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
          <circle cx={8} cy={8} r={1.6} />
        </Act>
        <Act name={alone ? "Show the rest again" : "Only this part: the rest goes faint"} act="only" on={alone} onClick={() => setCadHand(card, { only: alone ? null : part.key })}>
          <path d="M8 2.6l4.7 2.7v5.4L8 13.4l-4.7-2.7V5.3z" />
          <path d="M8 5.6l2.1 1.2v2.4L8 10.4 5.9 9.2V6.8z" />
        </Act>
        <Act
          name="Hide it"
          act="hide"
          onClick={() => {
            setCadView(card, { hidden: [...hidden, part.key] });
            setCadHand(card, { part: null, only: null });
          }}
        >
          <path d="M1.8 8S4 3.9 8 3.9 14.2 8 14.2 8 12 12.1 8 12.1 1.8 8 1.8 8zM2.8 13.2L13.2 2.8" />
        </Act>
        <Act name="Put it down (Esc)" act="done" onClick={() => setCadHand(card, { part: null, only: null })}>
          <path d="M4 4l8 8M12 4l-8 8" />
        </Act>
      </span>
    </div>
  );
}

/** every part, in full screen where there is room for a list: a press picks it, its eye hides and shows it */
export function CadPartsList({ card, assembly, rules }: { card: string; assembly: Assembly; rules: CadRules | null }) {
  const hand = useCadHand(card);
  const hidden = useCadView(card, "hidden");
  const lits = new Map(assembly.parts.map((p) => [p.key, rules ? litOf(p, rules.lit) : null]));
  const rank = (p: Part) => (lits.get(p.key) ? TONE_ORDER[lits.get(p.key)!.tone] : 3);
  const list = [...assembly.parts].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  const row = useRef<HTMLLIElement>(null);
  useLayoutEffect(() => row.current?.scrollIntoView({ block: "nearest" }), [hand.part]);
  return (
    <ul className="cad-list cad-over" aria-label="Parts" data-cad-list onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      {list.map((p) => {
        const off = hidden.includes(p.key);
        const lit = lits.get(p.key);
        return (
          <li key={p.key} ref={hand.part === p.key ? row : undefined} data-off={off || undefined} data-tone={lit?.tone}>
            <button type="button" className="cad-list-part" aria-pressed={hand.part === p.key} data-tip={lit ? [lit.label, ...lit.fails].join(" · ") : undefined} onClick={() => setCadHand(card, { part: hand.part === p.key ? null : p.key })}>
              <i aria-hidden />
              <span>{p.name}</span>
              {p.bodies.length > 1 && <em>{p.bodies.length}</em>}
            </button>
            <button
              type="button"
              className="cad-list-eye"
              aria-label={`${off ? "Show" : "Hide"} ${p.name}`}
              aria-pressed={!off}
              onClick={() => setCadView(card, { hidden: off ? hidden.filter((k) => k !== p.key) : [...hidden, p.key] })}
            >
              <svg viewBox="0 0 16 16" aria-hidden>
                <path d="M1.8 8S4 3.9 8 3.9 14.2 8 14.2 8 12 12.1 8 12.1 1.8 8 1.8 8z" />
                {off ? <path d="M2.8 13.2L13.2 2.8" /> : <circle cx={8} cy={8} r={1.9} />}
              </svg>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Act({ name, act, on, onClick, children }: { name: string; act: string; on?: boolean; onClick(): void; children: ReactNode }) {
  return (
    <button type="button" aria-label={name} data-tip={name} aria-pressed={on} data-cad-part-act={act} onClick={onClick}>
      <svg viewBox="0 0 16 16" aria-hidden>
        {children}
      </svg>
    </button>
  );
}
