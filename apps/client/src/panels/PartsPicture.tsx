/**
 * A picture made of a CAD card, which knows its parts (2026-12-31; cad/picture.ts makes it, protocol cadparts.ts is its
 * shape): point at it and the part under the pointer is named, with what the checklists that name the model say of it
 * now. The failing ones are marked without pointing. The picture keeps names and places only; the rules are looked up.
 */
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { bodyKeys, type LitPart, type PartsPicture as Doc } from "@foundation/protocol";
import { TONE_WORD, useCadRules } from "../cad/rules";
import { setCadHand, setCadView } from "../cad/view";
import { getState, requestSnap } from "../state/store";
import "./parts-picture.css";

const share = (n: number) => `${n * 100}%`;
/** where a part or its spot is, from its shares of the picture */
const placed = ([left, top, width, height]: readonly number[]): CSSProperties => ({
  left: share(left), top: share(top), ...(width !== undefined && height !== undefined ? { width: share(width), height: share(height) } : {}),
});

export function PartsPicture({ doc, children }: { doc: Doc; children: ReactNode }) {
  const rules = useCadRules(doc.model);
  const [at, setAt] = useState<number | null>(null);
  const parts = useMemo(
    () =>
      doc.parts.map((p) => {
        const lit: LitPart | null = rules ? (bodyKeys([p.name, ...(p.also ?? [])]).map((k) => rules.lit.get(k)).find(Boolean) ?? null) : null;
        return { ...p, lit };
      }),
    [doc, rules],
  );
  const fails = parts.filter((p) => p.lit?.tone === "fail").length;
  /** of the parts whose place holds the pointer, the one whose own spot is nearest for its size: a screw on a cover is the
   *  screw, and a cover seen over its base is the cover */
  const under = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    let best: number | null = null, least = Infinity;
    parts.forEach(({ box: [l, t, w, h], spot }, i) => {
      if (x < l || y < t || x > l + w || y > t + h) return;
      const far = Math.hypot((x - spot[0]) / (w || 1), (y - spot[1]) / (h || 1));
      if (far < least) [best, least] = [i, far];
    });
    setAt(best);
  };
  /** the part in the model itself, picked and named */
  const open = (key: string) => {
    if (!getState().panels[doc.model]) return;
    setCadHand(doc.model, { open: "parts", part: key });
    setCadView(doc.model, { labels: true });
    requestSnap({ kind: "object", id: doc.model });
  };
  const on = at === null ? null : parts[at];
  const shape = { "--aspect": doc.aspect } as CSSProperties;
  return (
    <div className="parts-picture" data-parts-picture={parts.length}>
      <div className="parts-picture-sheet" style={shape} onPointerMove={under} onPointerLeave={() => setAt(null)}>
        {children}
        {on && <span className="parts-picture-place" data-tone={on.lit?.tone} style={placed(on.box)} aria-hidden />}
        {parts.map((p, i) => (
          <button
            key={`${p.name}${i}`}
            type="button"
            className={`parts-picture-spot${i === at ? " is-on" : ""}`}
            data-tone={p.lit?.tone}
            data-picture-part={p.name}
            style={placed(p.spot)}
            aria-label={[p.name, p.lit && (p.lit.fails.length ? `fails ${p.lit.fails.join(", ")}` : TONE_WORD[p.lit.tone].toLowerCase())].filter(Boolean).join(": ")}
            onPointerDown={(e) => e.stopPropagation()}
            onFocus={() => setAt(i)}
            onBlur={() => setAt(null)}
            onClick={() => open(bodyKeys([p.name])[0])}
          />
        ))}
        {on && (
          <span className={`parts-picture-name${on.spot[0] > 0.55 ? " is-left" : ""}${on.spot[1] > 0.7 ? " is-up" : ""}`} data-tone={on.lit?.tone} style={placed(on.spot)} role="status">
            <b>{on.name}</b>
            {on.lit && <span>{on.lit.fails.length ? `Fails ${on.lit.fails.join(" · ")}` : TONE_WORD[on.lit.tone]}</span>}
          </span>
        )}
        {rules && fails > 0 && at === null && <span className="parts-picture-sum" data-tone="fail">{`${fails} ${fails === 1 ? "part fails" : "parts fail"}`}</span>}
      </div>
    </div>
  );
}
