/** What the picked shapes are made of (VectorEditor.tsx): place, size, look and words. With nothing picked, the sheet's own size. */
import { openContextMenu } from "../components/ContextMenu";
import { useEffect, useState } from "react";
import { VECTOR_BLENDS, VECTOR_FILL, VECTOR_INK, VECTOR_SWATCHES, type VectorArt, type VectorEffect, type VectorNode, type VectorPaint, type VectorStroke, type VectorText, type vectorPlaces } from "@foundation/protocol";
import { angleOf, ownBox, unionOf, type Change, type Side } from "./edit";
import { retype, sizeOfText } from "./text";

const r1 = (v: number) => Math.round(v * 100) / 100;

/** a number that takes sums ("120/2"), written on Enter or on leaving */
function Num({ label, name, value, min, max, off, onSet }: { label: string; name: string; value: number | undefined; min?: number; max?: number; off?: boolean; onSet(v: number): void }) {
  const shown = value === undefined ? "" : String(r1(value));
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const send = () => {
    const m = /^\s*(-?[\d.]+)\s*(?:([-+*/])\s*(-?[\d.]+))?\s*[%°]?\s*$/.exec(text);
    const [a, b] = [Number(m?.[1]), Number(m?.[3])];
    let v = !m ? NaN : m[2] === "+" ? a + b : m[2] === "-" ? a - b : m[2] === "*" ? a * b : m[2] === "/" ? a / b : a;
    if (!Number.isFinite(v)) return setText(shown);
    v = Math.min(max ?? 1e6, Math.max(min ?? -1e6, v));
    if (r1(v) === (value === undefined ? NaN : r1(value))) return setText(shown);
    onSet(v);
  };
  return (
    <label className="vector-num">
      <span aria-hidden>{label}</span>
      <input aria-label={name} inputMode="decimal" value={text} disabled={off} onChange={(e) => setText(e.target.value)} onBlur={send} onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if ((e.key === "ArrowUp" || e.key === "ArrowDown") && value !== undefined) {
          e.preventDefault();
          onSet(Math.min(max ?? 1e6, Math.max(min ?? -1e6, value + (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1))));
        }
      }} />
    </label>
  );
}

function Color({ name, value, off, onSet }: { name: string; value: string; off?: boolean; onSet(v: string): void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const send = (v: string) => {
    const hex = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(v.trim())?.[1];
    if (!hex) return setText(value);
    const full = `#${hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex}`.toLowerCase();
    if (full !== value) onSet(full);
  };
  return (
    <span className="vector-color">
      {/* the system's picker fires as it is dragged: it is written once it settles */}
      <input type="color" aria-label={`${name}, picked`} value={text.length === 7 && /^#[\da-f]{6}$/i.test(text) ? text : value} disabled={off} onChange={(e) => setText(e.target.value)} onBlur={() => send(text)} />
      <input className="vector-hex" aria-label={name} value={text} disabled={off} onChange={(e) => setText(e.target.value)} onBlur={() => send(text)} onKeyDown={(e) => e.key === "Enter" && send(text)} />
    </span>
  );
}

/** one of a few, chosen from a menu */
function Choice<T extends string | number | boolean | undefined>({ name, value, of, off, onSet }: { name: string; value: T; of: ReadonlyArray<readonly [T, string]>; off: boolean; onSet(v: T): void }) {
  return (
    <button type="button" className="vector-choice" aria-label={`${name}: ${of.find(([v]) => v === value)?.[1] ?? value}`} aria-haspopup="menu" disabled={off} onClick={(e) => {
      const b = e.currentTarget.getBoundingClientRect();
      openContextMenu(b.left, b.bottom + 4, of.map(([v, label]) => ({ label, icon: v === value ? "✓" : "", action: () => onSet(v) })), { kind: name, el: e.currentTarget });
    }}>
      {of.find(([v]) => v === value)?.[1] ?? value} <i aria-hidden>▾</i>
    </button>
  );
}
const MIXES: ReadonlyArray<readonly [VectorNode["blend"], string]> = [[undefined, "Normal"], ...VECTOR_BLENDS.map((b) => [b, b[0]!.toUpperCase() + b.slice(1).replace("-", " ")] as const)];
const JOBS: ReadonlyArray<readonly [VectorNode["job"], string]> = [[undefined, "Laser: by its look"], ["cut", "Laser: cut"], ["score", "Laser: score"], ["engrave", "Laser: engrave"], ["skip", "Laser: leave out"]];
const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900].map((w) => [w, `Weight ${w}`] as const);

const Swatches = ({ onSet }: { onSet(c: string): void }) => (
  <div className="vector-swatches">
    {VECTOR_SWATCHES.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => onSet(c)}><svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden><rect width="1" height="1" fill={c} /></svg></button>)}
  </div>
);

/** the fills or the stroke's paints: a solid's colour and strength; a gradient's stops; a picture's fit */
function Paints({ name, paints, off, onSet }: { name: string; paints: VectorPaint[]; off: boolean; onSet(p: VectorPaint[]): void }) {
  const put = (i: number, p: VectorPaint) => onSet(paints.map((q, k) => (k === i ? p : q)));
  return (
    <>
      {paints.map((p, i) => (
        <div key={i} className="vector-paint">
          {p.kind === "solid" ? (
            <Color name={`${name} colour`} value={p.color} off={off} onSet={(color) => put(i, { ...p, color })} />
          ) : p.kind === "image" ? (
            <Choice name="How the picture fits" value={p.fit} off={off} of={[["cover", "Fill"], ["contain", "Fit whole"], ...(p.m ? [["crop", "Cropped"] as const] : [])]} onSet={(fit) => put(i, { ...p, fit, ...(fit === "crop" ? {} : { m: undefined }) })} />
          ) : (
            <div className="vector-stops">
              {p.stops.map((s, k) => <Color key={k} name={`Stop ${k + 1}`} value={s.color} off={off} onSet={(color) => put(i, { ...p, stops: p.stops.map((x, j) => (j === k ? { ...x, color } : x)) })} />)}
            </div>
          )}
          <Num label="%" name={`${name} strength`} value={Math.round((p.a ?? 1) * 100)} min={0} max={100} off={off} onSet={(v) => put(i, { ...p, a: v >= 100 ? undefined : v / 100 })} />
          {!off && <button type="button" className="icon-btn" aria-label={`Remove the ${name.toLowerCase()}`} onClick={() => onSet(paints.filter((_, k) => k !== i))}>×</button>}
        </div>
      ))}
    </>
  );
}

const SIDES: Array<[Side, string, string]> = [["left", "Left edges", "⇤"], ["centre", "Middles, across", "↔"], ["right", "Right edges", "⇥"], ["top", "Top edges", "⤒"], ["middle", "Middles, down", "↕"], ["bottom", "Bottom edges", "⤓"]];

export function Inspector({ nodes, picked, places, art, viewer, write, onArt, turn, size, move, align, order, onGroup, onUngroup, onRemove }: {
  nodes: VectorNode[]; picked: string[]; places: ReturnType<typeof vectorPlaces>; art: VectorArt; viewer: boolean;
  write(c: Change): boolean; onArt(a: VectorArt): void; turn(deg: number): void; size(to: { w?: number; h?: number }): void; move(dx: number, dy: number): void;
  align(s: Side): void; order(to: "front" | "forward" | "backward" | "back"): void; onGroup(): void; onUngroup(): void; onRemove(): void;
}) {
  const mine = nodes.filter((n) => picked.includes(n.id));
  const first = mine[0];
  if (!first)
    return (
      <aside className="vector-side" aria-label="Properties">
        <h2>Sheet</h2>
        <div className="vector-fields">
          <Num label="W" name="Sheet width" value={art.w} min={1} max={100_000} off={viewer} onSet={(w) => onArt({ ...art, w })} />
          <Num label="H" name="Sheet height" value={art.h} min={1} max={100_000} off={viewer} onSet={(h) => onArt({ ...art, h })} />
          <Choice name="What one unit is" value={art.mm} off={viewer} of={[[undefined, "Pixels"], [true, "Millimetres"]]} onSet={(mm) => onArt({ ...art, mm })} />
        </div>
        <p className="vector-hint">{nodes.length} shape{nodes.length === 1 ? "" : "s"}. Double-click a shape to edit its points or its words.</p>
      </aside>
    );
  const one = mine.length === 1 ? first : undefined;
  const box = one && !one.m ? { ...places.get(one.id)!.box, ...(({ w, h }) => ({ w, h }))(ownBox(nodes, one)) } : unionOf(mine.map((n) => places.get(n.id)!.box))!;
  const own = one ? ownBox(nodes, one) : box;
  const off = viewer || mine.some((n) => n.locked);
  const each = (to: (n: VectorNode) => VectorNode) => write({ put: mine.map(to) });
  const drawn = mine.filter((n) => n.type !== "group");
  const inked = drawn[0];
  const line = inked?.stroke;
  const setLine = (to: Partial<VectorStroke>) => write({ put: drawn.map((n) => ({ ...n, stroke: { ...(n.stroke ?? { paints: [{ kind: "solid", color: VECTOR_INK }], w: 1 }), ...to } as VectorStroke })) });
  const words = mine.filter((n) => n.text);
  const text = words[0]?.text;
  // a change of type drops where another program broke the lines: they are broken again for the new type
  const setText = (to: Partial<VectorText>) => write({ put: words.map((n) => { const t = { ...n.text!, ...to, ...("font" in to || "size" in to || "weight" in to || "letter" in to || "wrap" in to ? { breaks: undefined } : {}) }; if ("size" in to || "weight" in to) t.runs = undefined; return { ...n, text: t, ...(t.wrap ? {} : sizeOfText(t, n.w)) }; }) });
  const shadow = inked?.effects?.find((e) => e.kind === "shadow") as Extract<VectorEffect, { kind: "shadow" }> | undefined;
  const setShadow = (s: VectorEffect | null) => write({ put: drawn.map((n) => { const rest = (n.effects ?? []).filter((e) => e.kind !== "shadow"); const effects = s ? [...rest, s] : rest; return { ...n, effects: effects.length ? effects : undefined }; }) });

  return (
    <aside className="vector-side" aria-label="Properties">
      <h2>{one ? "Shape" : `${mine.length} shapes`}</h2>
      <div className="vector-fields">
        <Num label="X" name="Left" value={box.x} off={off} onSet={(v) => move(v - box.x, 0)} />
        <Num label="Y" name="Top" value={box.y} off={off} onSet={(v) => move(0, v - box.y)} />
        <Num label="W" name="Width" value={own.w} min={0.1} off={off || !one || !own.w} onSet={(w) => size({ w })} />
        <Num label="H" name="Height" value={own.h} min={0.1} off={off || !one || !own.h} onSet={(h) => size({ h })} />
        {one && <Num label="°" name="Turned" value={angleOf(one)} min={-360} max={360} off={off} onSet={turn} />}
        <Num label="%" name="Opacity" value={Math.round((first.opacity ?? 1) * 100)} min={0} max={100} off={off} onSet={(v) => each((n) => ({ ...n, opacity: v >= 100 ? undefined : v / 100 }))} />
        {(first.type === "rect" || first.type === "frame" || first.type === "image") && <Num label="⌜" name="Corner radius" value={Array.isArray(first.radius) ? first.radius[0] : (first.radius ?? 0)} min={0} off={off} onSet={(v) => each((n) => ({ ...n, radius: v || undefined }))} />}
      </div>
      <div className="vector-blend">
        <Choice name="How it mixes with what is under it" value={first.blend} off={off} of={MIXES} onSet={(blend) => each((n) => ({ ...n, blend }))} />
        <Choice name="On a laser" value={first.job} off={off} of={JOBS} onSet={(job) => each((n) => ({ ...n, job }))} />
      </div>
      {!off && (
        <div className="vector-acts">
          {SIDES.map(([s, tip, g]) => <button key={s} type="button" className="icon-btn" aria-label={`Line up: ${tip.toLowerCase()}`} data-tip={tip} onClick={() => align(s)}>{g}</button>)}
        </div>
      )}
      {!off && (
        <div className="vector-acts">
          <button type="button" className="f-pill" onClick={() => order("front")}>To front</button>
          <button type="button" className="f-pill" onClick={() => order("back")}>To back</button>
          {mine.length > 1 && <button type="button" className="f-pill" onClick={onGroup}>Group</button>}
          {mine.some((n) => n.type === "group" || n.type === "frame") && <button type="button" className="f-pill" onClick={onUngroup}>Ungroup</button>}
        </div>
      )}

      {text && (
        <section>
          <h2>Words</h2>
          {one && <textarea className="vector-words" aria-label="The words" key={one.id + text.chars} defaultValue={text.chars} readOnly={off} onBlur={(e) => { const t = retype(text, e.target.value); if (t !== text) write({ put: [{ ...one, text: t, ...sizeOfText(t, one.w) }] }); }} />}
          <input className="vector-font" aria-label="Font" placeholder="Hanken Grotesk" key={`${one?.id}${text.font}`} defaultValue={text.font ?? ""} disabled={off} onBlur={(e) => e.target.value.trim() !== (text.font ?? "") && setText({ font: e.target.value.trim() || undefined })} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
          <div className="vector-fields">
            <Num label="px" name="Type size" value={text.size} min={1} max={2000} off={off} onSet={(v) => setText({ size: v, line: text.line ? (text.line * v) / text.size : undefined })} />
            <Num label="↕" name="Line height" value={text.line ?? text.size * 1.21} min={1} off={off} onSet={(v) => setText({ line: v })} />
            <Num label="↔" name="Letter spacing" value={text.letter ?? 0} off={off} onSet={(v) => setText({ letter: v || undefined })} />
            <Choice name="Weight" value={text.weight ?? 400} off={off} of={WEIGHTS} onSet={(weight) => setText({ weight })} />
          </div>
          {!off && (
            <div className="vector-acts">
              {([[undefined, "Left"], ["center", "Centre"], ["right", "Right"]] as const).map(([a, name]) => <button key={name} type="button" className="f-pill" aria-pressed={text.align === a} onClick={() => setText({ align: a })}>{name}</button>)}
              <button type="button" className="f-pill" aria-pressed={!!text.italic} onClick={() => setText({ italic: !text.italic || undefined })}>Italic</button>
              <button type="button" className="f-pill" aria-pressed={!!text.wrap} onClick={() => setText({ wrap: !text.wrap || undefined })}>Wrap</button>
            </div>
          )}
        </section>
      )}

      {inked && (
        <>
          <section>
            <h2>Fill {!off && <button type="button" className="icon-btn" aria-label="Add a fill" onClick={() => write({ put: drawn.map((n) => ({ ...n, fills: [...(n.fills ?? []), { kind: "solid", color: VECTOR_FILL }] })) })}>+</button>}</h2>
            <Paints name="Fill" paints={inked.fills ?? []} off={off} onSet={(p) => write({ put: drawn.map((n) => ({ ...n, fills: p.length ? p : undefined })) })} />
            {!off && inked.fills?.some((p) => p.kind === "solid") && <Swatches onSet={(color) => write({ put: drawn.map((n) => ({ ...n, fills: (n.fills ?? [{ kind: "solid", color }]).map((p) => (p.kind === "solid" ? { ...p, color } : p)), ...(n.text?.runs ? { text: { ...n.text, runs: n.text.runs.map((r) => ({ ...r, color: undefined })) } } : {}) })) })} />}
          </section>
          {inked.type !== "text" && (
            <section>
              <h2>Line {!off && !line && <button type="button" className="icon-btn" aria-label="Add a line" onClick={() => setLine({})}>+</button>}</h2>
              {line && (
                <>
                  <Paints name="Line" paints={line.paints} off={off} onSet={(p) => (p.length ? setLine({ paints: p }) : write({ put: drawn.map((n) => ({ ...n, stroke: undefined })) }))} />
                  <div className="vector-fields">
                    <Num label="w" name="Line width" value={line.w} min={0} max={1000} off={off} onSet={(w) => setLine({ w })} />
                    <Num label="┄" name="Dash" value={line.dash?.[0] ?? 0} min={0} off={off} onSet={(v) => setLine({ dash: v ? [v, v] : undefined })} />
                    <Choice name="Where the line lies" value={line.align} off={off} of={[[undefined, "Centre"], ["inside", "Inside"], ["outside", "Outside"]]} onSet={(align) => setLine({ align })} />
                    <Choice name="Line ends" value={line.cap} off={off} of={[[undefined, "Flat ends"], ["round", "Round ends"], ["square", "Square ends"]]} onSet={(cap) => setLine({ cap, join: cap === "round" ? "round" : undefined })} />
                  </div>
                </>
              )}
            </section>
          )}
          <section>
            <h2>Shadow {!off && !shadow && <button type="button" className="icon-btn" aria-label="Add a shadow" onClick={() => setShadow({ kind: "shadow", x: 0, y: 4, r: 12, color: VECTOR_INK, a: 0.25 })}>+</button>}</h2>
            {shadow && (
              <>
                <div className="vector-paint">
                  <Color name="Shadow colour" value={shadow.color} off={off} onSet={(color) => setShadow({ ...shadow, color })} />
                  <Num label="%" name="Shadow strength" value={Math.round(shadow.a * 100)} min={0} max={100} off={off} onSet={(v) => setShadow({ ...shadow, a: v / 100 })} />
                  {!off && <button type="button" className="icon-btn" aria-label="Remove the shadow" onClick={() => setShadow(null)}>×</button>}
                </div>
                <div className="vector-fields">
                  <Num label="x" name="Shadow across" value={shadow.x} off={off} onSet={(x) => setShadow({ ...shadow, x })} />
                  <Num label="y" name="Shadow down" value={shadow.y} off={off} onSet={(y) => setShadow({ ...shadow, y })} />
                  <Num label="◌" name="Shadow softness" value={shadow.r} min={0} max={500} off={off} onSet={(r) => setShadow({ ...shadow, r })} />
                </div>
              </>
            )}
          </section>
        </>
      )}
      {!off && <button type="button" className="f-pill vector-remove" onClick={onRemove}>Remove</button>}
    </aside>
  );
}
