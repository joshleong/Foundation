/** The brush in hand, in the editor's side panel: which one, how wide, how much shows, and its colour (docs/drawings.md, Paint). */
import { useEffect, useRef, useState } from "react";
import { VECTOR_SWATCHES, type Brush, type VectorArt, type VectorNode } from "@foundation/protocol";
import { Hex, IconBtn, Part, Slide } from "../controls";
import { colorsOf } from "../edit";
import { nameOf } from "../icons";
import { Chip, PaintPop } from "../PaintPop";
import { BRUSH, BRUSH_LIST, canvas, Hand, settle } from "./brush";
import { setBrush, useBrushSet, widthOf, WIDTHS, withWidth } from "./settings";

const W = 104;
const H = 34;
/** a brush's own stroke, in the ink of the panel */
function Look({ of }: { of: Brush }) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = box.current!;
    const draw = () => {
      const k = 2;
      const [marks, m] = canvas(W * k, H * k);
      const hand = new Hand(m, { brush: of, size: { ink: 9, bristle: 22, marker: 18, air: 30, pencil: 6 }[of] * k, color: toHex(getComputedStyle(el).color) }, of);
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        hand.add([(12 + t * (W - 24)) * k, (H / 2 - Math.sin(t * Math.PI * 2) * 7) * k, 0.25 + 0.75 * Math.sin(t * Math.PI)]);
      }
      hand.end();
      const [out, g] = canvas(W * k, H * k);
      settle(g, marks, hand.take(), { a: BRUSH[of].a });
      el.replaceChildren(out);
    };
    draw();
    // the room's own colours change with the night: the stroke is drawn again in them
    const room = new MutationObserver(() => requestAnimationFrame(draw));
    room.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    return () => room.disconnect();
  }, [of]);
  return <span ref={box} className="v-brush-look" aria-hidden />;
}
/** a computed colour in figures: what the brushes take */
function toHex(color: string): string {
  const g = canvas(1, 1)[1];
  g.fillStyle = color;
  g.fillRect(0, 0, 1, 1);
  return `#${[...g.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export function BrushPanel({ rub, art, nodes, target, onNew }: { rub: boolean; art: VectorArt; nodes: readonly VectorNode[]; target: VectorNode | undefined; onNew(): void }) {
  const s = useBrushSet();
  const [open, setOpen] = useState<HTMLElement | null>(null);
  const long = Math.max(art.w, art.h);
  const own = s.of[s.brush];
  const px = (v: number) => (v < 10 ? v.toFixed(1) : String(Math.round(v)));
  return (
    <aside className="vector-side" aria-label={rub ? "Rubber" : "Brush"} data-vector-brushes>
      <Part name={rub ? "Rub out with" : "Brush"}>
        <div className="v-brushes" role="radiogroup" aria-label="Which brush">
          {BRUSH_LIST.map((b) => (
            <button key={b.id} type="button" role="radio" aria-checked={b.id === s.brush} data-tip={b.says} data-brush={b.id} onClick={() => setBrush({ brush: b.id })}>
              <Look of={b.id} />
              <span>{b.name}</span>
            </button>
          ))}
        </div>
        <Slide name="Width" value={Math.round(widthOf(s, rub) * long * 10) / 10} min={Math.max(0.1, Math.round(WIDTHS[0] * long * 10) / 10)} max={Math.round(WIDTHS[1] * long)} step={0.1} log show={px} onSet={(v) => setBrush(withWidth(s, rub, v / long))} />
        {!rub && <Slide name="Shows" value={Math.round(own.a * 100)} min={1} max={100} rest={Math.round(BRUSH[s.brush].a * 100)} show={(v) => `${Math.round(v)}%`} onSet={(v) => setBrush({ of: { ...s.of, [s.brush]: { ...own, a: Math.max(0.01, v / 100) } } })} />}
      </Part>
      {!rub && (
        <Part name="Colour">
          <div className="v-paint">
            <button type="button" className="v-paint-chip" aria-label={`Colour: ${s.color}. Choose another`} aria-haspopup="dialog" aria-expanded={!!open} data-tip="Choose a colour" onClick={(e) => setOpen(open ? null : e.currentTarget)}><Chip paint={{ kind: "solid", color: s.color }} /></button>
            <Hex name="Brush colour" value={s.color} onSet={(color) => setBrush({ color })} />
          </div>
          <div className="v-colours">
            {[...new Set([...colorsOf(nodes), ...VECTOR_SWATCHES])].slice(0, 16).map((c) => <button key={c} type="button" aria-label={c} aria-pressed={c === s.color} data-tip={c} onClick={() => setBrush({ color: c })}><Chip paint={{ kind: "solid", color: c }} /></button>)}
          </div>
          {open && <PaintPop from={open} name="Brush colour" paint={{ kind: "solid", color: s.color }} plain colors={colorsOf(nodes)} onSet={(p) => p.kind === "solid" && setBrush({ color: p.color })} onShut={() => setOpen(null)} />}
        </Part>
      )}
      <Part name="Layer" acts={<IconBtn icon="plus" name="A new paint layer" onClick={onNew} />}>
        <p className="v-note">{target ? <>{rub ? "Rubs out of" : "Goes on"} <b>{nameOf(target)}</b>. Pick another in Layers.</> : rub ? "There is no paint yet. Pick a picture to rub parts of it out." : "The first stroke makes a layer, in front."}</p>
      </Part>
      <Part name="Keys">
        <dl className="v-keys">
          <div><dt>[ ]</dt><dd>narrower, wider</dd></div>
          {!rub && <div><dt>1 … 0</dt><dd>how much shows</dd></div>}
          <div><dt>Shift</dt><dd>straight from the last stroke</dd></div>
          {!rub && <div><dt>Alt</dt><dd>take a colour off the sheet</dd></div>}
        </dl>
      </Part>
    </aside>
  );
}
