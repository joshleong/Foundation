/**
 * What the picked shapes are made of (VectorEditor.tsx): where they are, how large, how they look, their words, fills,
 * lines and effects; the colours and fonts of what is picked, each changed everywhere at once. With nothing picked, the
 * same for the whole sheet. In the order Figma's own panel has them, so a hand that knows one knows the other.
 *
 * Shapes come twice: `nodes` as they are shown now, and `base` as they stood before the control that is being pulled.
 * A change is always made from `base`, so pulling a slider to and fro ends where it says, and nothing is written until
 * it is let go (`put(list, live)`).
 */
import { useMemo, useState, type ReactNode } from "react";
import {
  through, vectorPlaces, vectorWithin, VECTOR_BLENDS, VECTOR_FILL, VECTOR_INK,
  type VectorArt, type VectorBox, type VectorEffect, type VectorNode, type VectorPaint, type VectorStroke, type VectorText,
} from "@foundation/protocol";
import { openContextMenu } from "../components/ContextMenu";
import { keys } from "../lib/keys";
import { Acts, Dial, Hex, IconBtn, Marks, Num, Pad, Part, Pick, Seg, Slide, Switch, Typed, type Option } from "./controls";
import { DEFAULT_LOOK } from "./drawings";
import { alignTo, angleOf, colorsOf, flip, moveBy, ownBox, recolor, reorder, resizeAll, resizeTo, turnBy, unionOf } from "./edit";
import { FontPop } from "./FontPop";
import { hasFont, OWN_FACE } from "./fonts";
import { Icon, KIND, nameOf } from "./icons";
import { Chip, PaintPop } from "./PaintPop";
import { dress, fontsOf, lookOf, refit, refont, textOf, wearing, type Look } from "./text";
import type { Typing } from "./Typing";

export interface InspectorProps {
  nodes: VectorNode[];
  base: VectorNode[];
  picked: string[];
  art: VectorArt;
  viewer: boolean;
  /** the words being typed: a change of look is for what is selected in them */
  typing: Typing | null;
  put(list: VectorNode[], live?: boolean): void;
  onArt(art: VectorArt, live: boolean): void;
  /** the words of a text, or the points of an outline */
  onOpen(n: VectorNode): void;
  onGroup(): void;
  onUngroup(): void;
  onDuplicate(): void;
  onRemove(): void;
  /** the brush taken up on a picture or a layer of paint */
  onPaint?(n: VectorNode): void;
}

/** what several shapes have alike: the first one's, and whether the others differ */
const alike = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const shared = <T,>(list: readonly VectorNode[], get: (n: VectorNode) => T): { v: T; mixed: boolean } => {
  const v = get(list[0]!);
  return { v, mixed: list.some((n) => !alike(get(n), v)) };
};
const only = <T,>({ v, mixed }: { v: T; mixed: boolean }) => (mixed ? undefined : v);
const per = (v: number) => `${Math.round(v * 10) / 10}%`;

export function Inspector(p: InspectorProps) {
  const mine = p.nodes.filter((n) => p.picked.includes(n.id));
  return (
    <aside
      className="vector-side"
      aria-label="Properties"
      data-keep-keys={p.typing ? "" : undefined}
      onMouseDown={(e) => {
        // a press here leaves the keys with the sheet (or the words being typed), and lets go of a figure being typed
        if ((e.target as Element).closest("input, label")) return;
        e.preventDefault();
        if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
      }}
    >
      {mine.length ? <Shapes key={mine.length === 1 ? mine[0]!.id : "several"} {...p} mine={mine} /> : <Sheet {...p} />}
    </aside>
  );
}

// ---------- the sheet ----------

function Sheet({ nodes, base, art, viewer, put, onArt }: InspectorProps) {
  return (
    <>
      <header className="v-head">
        <span className="v-tile"><Icon of="sheet" /></span>
        <div>
          <h2>Sheet</h2>
          <small>{count(nodes.filter((n) => !n.ink).length)}</small>
        </div>
      </header>
      <Part name="Size">
        <div className="v-pair">
          <Num word="W" name="Sheet width" value={art.w} min={1} max={100_000} off={viewer} onSet={(w, live) => onArt({ ...art, w }, live)} />
          <Num word="H" name="Sheet height" value={art.h} min={1} max={100_000} off={viewer} onSet={(h, live) => onArt({ ...art, h }, live)} />
        </div>
        <Seg name="What one unit is" value={art.mm ? "mm" : "px"} of={UNITS} off={viewer} onSet={(u) => onArt({ ...art, mm: u === "mm" || undefined }, false)} />
      </Part>
      <Colours name="Colours" list={byHand(base)} off={viewer} put={put} />
      <Fonts list={byHand(base)} off={viewer} put={put} />
    </>
  );
}
const UNITS: ReadonlyArray<Option<"px" | "mm">> = [{ value: "px", name: "Pixels", word: "Pixels" }, { value: "mm", name: "Millimetres", word: "Millimetres" }];
/** what a plugin made wears what its dials say: a colour changed here would be gone at the next turn of one */
const byHand = (list: VectorNode[]) => {
  const made = vectorWithin(list, list.filter((n) => n.made).map((n) => n.id));
  return made.size ? list.filter((n) => !made.has(n.id)) : list;
};

// ---------- shapes ----------

const ACROSS = [
  { side: "left", icon: "alignLeft", name: "Line up left edges" },
  { side: "centre", icon: "alignCentre", name: "Line up middles, across" },
  { side: "right", icon: "alignRight", name: "Line up right edges" },
] as const;
const DOWN = [
  { side: "top", icon: "alignTop", name: "Line up top edges" },
  { side: "middle", icon: "alignMiddle", name: "Line up middles, down" },
  { side: "bottom", icon: "alignBottom", name: "Line up bottom edges" },
] as const;
const MIXES: ReadonlyArray<readonly [VectorNode["blend"], string]> = [[undefined, "Normal"], ...VECTOR_BLENDS.map((b) => [b, b[0]!.toUpperCase() + b.slice(1).replace("-", " ")] as const)];
const JOBS: ReadonlyArray<readonly [VectorNode["job"], string]> = [[undefined, "Laser: by its look"], ["cut", "Laser: cut"], ["score", "Laser: score"], ["engrave", "Laser: engrave"], ["skip", "Laser: leave out"]];
const CORNERS = ["Top left", "Top right", "Bottom right", "Bottom left"] as const;

function Shapes(p: InspectorProps & { mine: VectorNode[] }) {
  const { nodes, base, picked, viewer, typing, put, mine } = p;
  const one = mine.length === 1 ? mine[0]! : undefined;
  const off = viewer || mine.some((n) => n.locked);
  const still = base.filter((n) => picked.includes(n.id));
  const each = (to: (n: VectorNode) => VectorNode, live = false, who: (n: VectorNode) => boolean = () => true) => put(still.filter(who).map(to), live);
  const drawn = mine.filter((n) => n.type !== "group" && n.type !== "paint");
  const inside = (list: VectorNode[]) => {
    const ids = vectorWithin(list, picked);
    return byHand(list).filter((n) => ids.has(n.id));
  };
  const letters = !!typing && !!one?.text && typing.a !== typing.b && typing.b - typing.a < typing.text.chars.length;
  const holds = mine.length > 1 || mine.some((n) => n.type === "group" || n.type === "frame" || n.text?.runs?.some((r) => r.color));
  return (
    <>
      <Head {...p} one={one} off={off} />
      <Place {...p} one={one} off={off} />
      <Part name="Look">
        <Slide name="Opacity" value={only(shared(mine, (n) => Math.round((n.opacity ?? 1) * 100)))} min={0} max={100} rest={100} show={per} off={off} onSet={(v, live) => each((n) => ({ ...n, opacity: v >= 100 ? undefined : v / 100 }), live)} />
        <Pick name="How it mixes with what is under it" icon="blend" value={mine[0]!.blend} mixed={shared(mine, (n) => n.blend).mixed} of={MIXES} off={off} onSet={(blend) => each((n) => ({ ...n, blend }))} />
        {mine.some((n) => n.type !== "paint") && <Pick name="On a laser" icon="laser" value={mine[0]!.job} mixed={shared(mine, (n) => n.job).mixed} of={JOBS} off={off} onSet={(job) => each((n) => ({ ...n, job }))} />}
      </Part>
      {mine.some((n) => n.text) && <Words {...p} off={off} />}
      {drawn.length > 0 &&
        (letters ? (
          <Letters n={one!} base={base} typing={typing!} put={put} off={off} />
        ) : (
          <Fills drawn={drawn} each={each} colors={colorsOf(base)} off={off} />
        ))}
      {drawn.some((n) => n.type !== "text") && <Line drawn={drawn.filter((n) => n.type !== "text")} each={each} colors={colorsOf(base)} off={off} />}
      {drawn.length > 0 && <Effects drawn={drawn} still={still.find((n) => n.id === drawn[0]!.id)} each={each} colors={colorsOf(base)} off={off} />}
      {holds && <Colours name="Colours in this" list={inside(base)} off={off} put={put} />}
      {holds && inside(nodes).some((n) => n.text) && !mine.some((n) => n.text) && <Fonts list={inside(base)} off={off} put={put} />}
    </>
  );
}
type Each = (to: (n: VectorNode) => VectorNode, live?: boolean, who?: (n: VectorNode) => boolean) => void;

function Head({ nodes, base, picked, mine, one, off, viewer, put, onOpen, onGroup, onUngroup, onDuplicate, onRemove, onPaint }: InspectorProps & { mine: VectorNode[]; one?: VectorNode; off: boolean }) {
  const every = (to: Partial<VectorNode>) => put(base.filter((n) => picked.includes(n.id)).map((n) => ({ ...n, ...to })));
  const [locked, hidden] = [mine.every((n) => n.locked), mine.every((n) => n.hidden)];
  const order = (to: "front" | "forward" | "backward" | "back") => put(reorder(base, picked, to));
  const kind = one ? KIND[one.type] : undefined;
  const more = (e: React.MouseEvent<HTMLButtonElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    openContextMenu(
      b.left,
      b.bottom + 4,
      [
        ...(one?.made ? [{ label: "Turn its dials", action: () => onOpen(one) }] : one?.text ? [{ label: "Edit the words", action: () => onOpen(one) }] : one && (one.type === "path" || one.type === "rect" || one.type === "ellipse") ? [{ label: "Edit the points", action: () => onOpen(one) }] : []),
        { label: `Duplicate  ${keys("mod+D")}`, action: onDuplicate },
        ...(mine.length > 1 ? [{ label: `Group  ${keys("mod+G")}`, action: onGroup }] : []),
        ...(!one?.made && mine.some((n) => n.type === "group" || n.type === "frame") ? [{ label: `Ungroup  ${keys("mod+shift+G")}`, action: onUngroup }] : []),
        { label: "To the front", divider: true, action: () => order("front") },
        { label: "Forward", action: () => order("forward") },
        { label: "Backward", action: () => order("backward") },
        { label: "To the back", action: () => order("back") },
        { label: "Remove", divider: true, danger: true, action: onRemove },
      ],
      { kind: "Shape", el: e.currentTarget },
    );
  };
  return (
    <header className="v-head">
      <span className="v-tile"><Icon of={kind?.icon ?? "shapes"} /></span>
      <div>
        {one ? <Name key={one.id} n={one} off={off} onSet={(name) => every({ name })} /> : <h2>{mine.length} shapes</h2>}
        <small>{kind ? kind.name : [...new Set(mine.map((n) => KIND[n.type].name))].join(", ")}{one?.type === "group" || one?.type === "frame" ? `, ${count(nodes.filter((n) => n.in === one.id).length)} in it` : ""}</small>
      </div>
      {!viewer && (
        <span className="v-head-acts">
          <IconBtn icon={hidden ? "eyeOff" : "eye"} name={hidden ? "Show" : "Hide"} on={hidden} onClick={() => every({ hidden: hidden ? undefined : true })} />
          <IconBtn icon={locked ? "lock" : "unlock"} name={locked ? "Unlock" : "Lock"} on={locked} onClick={() => every({ locked: locked ? undefined : true })} />
          {!off && onPaint && (one?.type === "image" || one?.type === "paint") && <IconBtn icon="paint" name="Paint on it" onClick={() => onPaint(one)} />}
          {!off && <IconBtn icon="more" name="More to do with it" tip="More" onClick={more} />}
        </span>
      )}
    </header>
  );
}
const count = (n: number) => (n === 1 ? "1 shape" : `${n} shapes`);

/** a shape's name; a text with none goes by its words */
function Name({ n, off, onSet }: { n: VectorNode; off: boolean; onSet(name: string | undefined): void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input className="v-name" aria-label="Its name" value={text ?? nameOf(n)} disabled={off} spellCheck={false} autoComplete="off" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} onBlur={() => {
      if (text !== null && text.trim() !== nameOf(n)) onSet(text.trim() || undefined);
      setText(null);
    }} />
  );
}

// ---------- where, how large, which way ----------

function Place({ nodes, base, picked, mine, one, art, off, put }: InspectorProps & { mine: VectorNode[]; one?: VectorNode; off: boolean }) {
  const [kept, setKept] = useState(false);
  const [apart, setApart] = useState(false);
  const boxes = (list: VectorNode[]) => {
    const places = vectorPlaces(list);
    const ids = picked.filter((id) => places.has(id));
    const all = unionOf(ids.map((id) => places.get(id)!.box))!;
    const n = one && list.find((k) => k.id === one.id);
    return { places, all, own: n ? ownBox(list, n) : all, n };
  };
  const now = useMemo(() => boxes(nodes), [nodes, picked]); // eslint-disable-line react-hooks/exhaustive-deps
  const was = useMemo(() => boxes(base), [base, picked]); // eslint-disable-line react-hooks/exhaustive-deps
  const size = (to: { w?: number; h?: number }, live: boolean) => {
    const { own } = was;
    const k = to.w !== undefined ? to.w / own.w : to.h! / own.h;
    const next = { ...own, ...(kept ? { w: own.w * k, h: own.h * k } : to) };
    put(was.n ? resizeTo(base, was.n, next) : resizeAll(base, picked, own, next), live);
  };
  const angle = only(shared(mine, angleOf));
  const middle = ({ x, y, w, h }: VectorBox): [number, number] => [x + w / 2, y + h / 2];
  // one about its own middle, several that stand alike about the middle of them all
  const turn = (deg: number, live: boolean) => {
    const from = angleOf(base.find((n) => n.id === mine[0]!.id)!);
    put(turnBy(base, picked, ((deg - from) * Math.PI) / 180, was.n ? through(was.places.get(was.n.id)!.m, ...middle(was.own)) : middle(was.all)), live);
  };
  const round = mine.filter((n) => n.type === "rect" || n.type === "frame" || n.type === "image" || n.type === "paint");
  const radii = round.length ? shared(round, (n) => (Array.isArray(n.radius) ? n.radius : ([0, 0, 0, 0].fill(n.radius ?? 0) as [number, number, number, number]))) : undefined;
  const even = radii && !radii.mixed && radii.v.every((r) => r === radii.v[0]) ? radii.v[0] : undefined;
  const setRadius = (to: (r: [number, number, number, number]) => VectorNode["radius"], live: boolean) =>
    put(base.filter((n) => round.some((k) => k.id === n.id)).map((n) => ({ ...n, radius: to(Array.isArray(n.radius) ? n.radius : [n.radius ?? 0, n.radius ?? 0, n.radius ?? 0, n.radius ?? 0]) || undefined })), live);
  const words = mine.filter((n) => n.text);
  const manner = words.length ? shared(words, (n) => (!n.text!.wrap ? "grow" : textOf(n).fixed ? "fixed" : "wrap")) : undefined;
  const frames = mine.filter((n) => n.type === "frame");
  return (
    <>
      <Part name="Position" acts={!off && <><IconBtn icon="front" name="To the front" tip="To the front  ⇧]" onClick={() => put(reorder(base, picked, "front"))} /><IconBtn icon="back" name="To the back" tip="To the back  ⇧[" onClick={() => put(reorder(base, picked, "back"))} /></>}>
        {!off && (
          <div className="v-pair">
            <Acts name="Line up across" of={ACROSS.map((a) => ({ ...a, act: () => put(alignTo(base, picked, a.side, art)) }))} />
            <Acts name="Line up down" of={DOWN.map((a) => ({ ...a, act: () => put(alignTo(base, picked, a.side, art)) }))} />
          </div>
        )}
        <div className="v-pair">
          <Num word="X" name="Left" value={now.all.x} off={off} onSet={(v, live) => put(moveBy(base, picked, v - was.all.x, 0), live)} />
          <Num word="Y" name="Top" value={now.all.y} off={off} onSet={(v, live) => put(moveBy(base, picked, 0, v - was.all.y), live)} />
        </div>
        <div className="v-turn">
          <Dial name="Turned" value={angle} off={off || angle === undefined} onSet={turn} />
          <div>
            <Num mark="angle" name="Turned, in degrees" value={angle} unit="°" off={off || angle === undefined} onSet={turn} />
            {!off && (
              <Acts name="Turn it over" of={[
                { icon: "quarter", name: "Turn a quarter", act: () => put(turnBy(base, picked, Math.PI / 2, middle(was.all))) },
                { icon: "flipAcross", name: "Flip across", act: () => put(flip(base, picked, "across")) },
                { icon: "flipDown", name: "Flip down", act: () => put(flip(base, picked, "down")) },
              ]} />
            )}
          </div>
        </div>
      </Part>
      <Part name="Size">
        {manner && (
          <Seg name="How its box is held" value={manner.v} mixed={manner.mixed} off={off} of={HOLDS} onSet={(to) => put(base.filter((n) => n.text && picked.includes(n.id)).map((n) => {
            const t = { ...textOf(n), wrap: to === "grow" ? undefined : true, fixed: to === "grow" ? undefined : to === "fixed", ...(to === "grow" || !n.text!.wrap ? { breaks: undefined } : {}) };
            return refit(n, t);
          }))} />
        )}
        <div className="v-sizes">
          <Num word="W" name="Width" value={now.own.w} min={0.1} off={off || !was.own.w} onSet={(w, live) => size({ w }, live)} />
          <IconBtn icon="ratio" name="Keep its shape" tip={kept ? "Keeps its shape" : "Keep its shape"} on={kept} off={off} onClick={() => setKept(!kept)} />
          <Num word="H" name="Height" value={now.own.h} min={0.1} off={off || !was.own.h} onSet={(h, live) => size({ h }, live)} />
        </div>
        {radii && (
          <div className="v-with">
            <Slide name="Corners" value={even} min={0} max={Math.max(1, Math.round(Math.min(...round.map((n) => Math.min(n.w, n.h))) / 2))} rest={0} off={off} onSet={(v, live) => setRadius(() => v, live)} />
            <IconBtn icon="corners" name="Each corner by itself" on={apart || even === undefined} off={off} onClick={() => setApart(!apart)} />
          </div>
        )}
        {radii && (apart || even === undefined) && (
          <div className="v-corners">
            {([0, 1, 3, 2] as const).map((i) => <Num key={i} mark="corner" name={CORNERS[i]} value={shared(round, (n) => (Array.isArray(n.radius) ? n.radius[i] : n.radius)).mixed ? undefined : radii.v[i]} min={0} off={off} onSet={(v, live) => setRadius((r) => r.map((x, k) => (k === i ? v : x)) as [number, number, number, number], live)} />)}
          </div>
        )}
        {frames.length > 0 && <Switch name="Cut what it holds to its edge" on={!!frames[0]!.clip} mixed={shared(frames, (n) => !!n.clip).mixed} off={off} onSet={(clip) => put(base.filter((n) => frames.some((k) => k.id === n.id)).map((n) => ({ ...n, clip: clip || undefined })))} />}
      </Part>
    </>
  );
}
const HOLDS: ReadonlyArray<Option<"grow" | "wrap" | "fixed">> = [
  { value: "grow", icon: "autoWidth", name: "As wide as its words", word: "Grow" },
  { value: "wrap", icon: "autoHeight", name: "Wraps, as tall as its lines", word: "Wrap" },
  { value: "fixed", icon: "fixedBox", name: "Wraps in a box that stays as it is", word: "Fixed" },
];

// ---------- words ----------

const WEIGHTS = ([[100, "Thin"], [200, "Extra light"], [300, "Light"], [400, "Regular"], [500, "Medium"], [600, "Semibold"], [700, "Bold"], [800, "Extra bold"], [900, "Black"]] as const).map(([w, name]) => [w as number, name] as const);
/** a line's height when the text doesn't say, in hundredths of its size */
const AUTO = 121;

function Words({ base, mine, picked, typing, off, put, onOpen }: InspectorProps & { mine: VectorNode[]; off: boolean }) {
  const [font, setFont] = useState<HTMLElement | null>(null);
  const words = mine.filter((n) => n.text);
  const still = base.filter((n) => n.text && picked.includes(n.id));
  // what is selected in the words being typed; otherwise, all of them
  const reach = (n: VectorNode): [number, number] => (typing?.id === n.id && typing.a !== typing.b ? [typing.a, typing.b] : [0, n.text!.chars.length]);
  const looks = words.map((n) => lookOf(n.text!, ...reach(n)));
  const look = looks[0]!.look;
  const mixed = (k: keyof Look) => looks.some((l) => l.mixed.has(k) || l.look[k] !== look[k]);
  const setLook = (to: Look, live = false) => put(still.map((n) => refit(n, dress(textOf(n), ...reach(n), to, n.w))), live);
  // these are a whole text's, however little of it is selected
  const setText = (to: (t: VectorText) => Partial<VectorText>, live = false) => put(still.map((n) => { const t = textOf(n); return refit(n, { ...t, ...to(t) }); }), live);
  const t = words[0]!.text!;
  const line = shared(words, ({ text }) => (text!.line ? Math.round((text!.line / text!.size) * 100) : AUTO));
  const auto = !line.mixed && !t.line;
  const letter = shared(words, ({ text }) => Math.round(((text!.letter ?? 0) / text!.size) * 1000) / 10);
  const some = typing && typing.a !== typing.b && typing.b - typing.a < typing.text.chars.length ? typing.b - typing.a : 0;
  const one = words.length === 1 ? words[0] : undefined;
  const face = mixed("font") ? undefined : look.font;
  const pickFont = (f: string, live = false) => setLook({ font: f === OWN_FACE ? (some ? OWN_FACE : undefined) : f }, live);
  const marks = [
    { icon: "bold", name: "Bold", tip: `Bold  ${keys("mod+B")}`, on: !mixed("weight") && look.weight! >= 600, set: () => setLook({ weight: !mixed("weight") && look.weight! >= 600 ? 400 : 700 }) },
    { icon: "italic", name: "Italic", tip: `Italic  ${keys("mod+I")}`, on: !mixed("italic") && !!look.italic, set: () => setLook({ italic: mixed("italic") || !look.italic }) },
    { icon: "underline", name: "Underline", tip: `Underline  ${keys("mod+U")}`, on: !mixed("underline") && !!look.underline, set: () => setLook({ underline: mixed("underline") || !look.underline }) },
    { icon: "strike", name: "Struck through", on: !mixed("strike") && !!look.strike, set: () => setLook({ strike: mixed("strike") || !look.strike }) },
  ] as const;
  return (
    <Part name="Text" note={some ? `${some === 1 ? "1 letter" : `${some} letters`} selected` : undefined} acts={!off && one && !typing && <IconBtn icon="edit" name="Edit the words" tip="Edit the words  ⏎" onClick={() => onOpen(one)} />}>
      <button type="button" className="v-font" aria-label={`Font: ${mixed("font") ? "Mixed" : (face ?? OWN_FACE)}`} aria-haspopup="dialog" aria-expanded={!!font} disabled={off} onClick={(e) => setFont(font ? null : e.currentTarget)}>
        <b style={wearing(face)} aria-hidden>Ag</b>
        <span style={wearing(face)}>{mixed("font") ? "Mixed" : (face ?? OWN_FACE)}</span>
        <Icon of="down" />
      </button>
      {face && !hasFont(face) && <p className="v-warn"><Icon of="warn" />This computer doesn’t have {face}, so its words are drawn in another font.</p>}
      {font && <FontPop from={font} value={face} used={[...new Set(base.flatMap((n) => (n.text ? fontsOf(n.text) : [])))].filter((f): f is string => !!f)} onTry={(f) => (f ? pickFont(f, true) : put([], true))} onPick={(f) => (pickFont(f), setFont(null))} onShut={() => (put([], true), setFont(null))} />}
      <div className="v-pair">
        <Pick name="Weight" value={look.weight} mixed={mixed("weight")} of={WEIGHTS} off={off} onSet={(weight) => setLook({ weight })} />
        <Marks name="Letters" of={marks} off={off} />
      </div>
      <Slide name="Size" value={mixed("size") ? undefined : (look.size ?? t.size)} min={4} max={400} log off={off} onSet={(v, live) => setLook({ size: Math.max(1, v) }, live)} />
      <Slide name="Line height" value={line.mixed ? undefined : line.v} min={60} max={300} rest={AUTO} show={(v) => (auto ? "Auto" : per(v))} off={off} onSet={(v, live) => setText((x) => ({ line: v === AUTO ? undefined : (x.size * Math.max(1, v)) / 100 }), live)} />
      <Slide name="Spacing" value={only(letter)} min={-10} max={50} step={0.5} rest={0} show={per} off={off} onSet={(v, live) => setText((x) => ({ letter: v ? (x.size * v) / 100 : undefined, breaks: undefined }), live)} />
      <div className="v-pair">
        <Seg name="Lines stand" value={t.align} mixed={shared(words, (n) => n.text!.align).mixed} off={off} of={ALIGN} onSet={(align) => setText(() => ({ align }))} />
        <Seg name="Words stand in the box" value={t.valign} mixed={shared(words, (n) => n.text!.valign).mixed} off={off || !words.some((n) => textOf(n).fixed)} of={VALIGN} onSet={(valign) => setText(() => ({ valign }))} />
      </div>
    </Part>
  );
}
const ALIGN: ReadonlyArray<Option<VectorText["align"]>> = [{ value: undefined, icon: "textLeft", name: "Left" }, { value: "center", icon: "textCentre", name: "Centre" }, { value: "right", icon: "textRight", name: "Right" }];
const VALIGN: ReadonlyArray<Option<VectorText["valign"]>> = [{ value: undefined, icon: "textTop", name: "At the top" }, { value: "middle", icon: "textMiddle", name: "In the middle" }, { value: "bottom", icon: "textBottom", name: "At the bottom" }];

/** the colour of the letters that are selected; the rest of the text has its fill */
function Letters({ n, base, typing, put, off }: { n: VectorNode; base: VectorNode[]; typing: Typing; put: InspectorProps["put"]; off: boolean }) {
  const { look, mixed } = lookOf(n.text!, typing.a, typing.b);
  const fill = n.fills?.find((f) => f.kind === "solid");
  const color = look.color ?? (fill?.kind === "solid" ? fill.color : VECTOR_INK);
  const own = base.find((k) => k.id === n.id)!;
  return (
    <Part name="Fill" note={mixed.has("color") ? "They differ" : "The letters selected"}>
      <Paints name="Letters" paints={[{ kind: "solid", color }]} plain colors={colorsOf(base)} off={off} onSet={([p], live) => p?.kind === "solid" && put([refit(own, dress(textOf(own), typing.a, typing.b, { color: p.color }, own.w))], live)} />
    </Part>
  );
}

// ---------- paints ----------

const PAINT = { linear: "Linear gradient", radial: "Radial gradient", solid: "Colour", image: "Picture" } as const;
const FITS = [["cover", "Fills it"], ["contain", "Fits whole"]] as const;

/** a pile of paints, the top one first, each with its colour, how much of it shows, and a way to be rid of it */
function Paints({ name, paints, plain, colors, off, onSet }: { name: string; paints: VectorPaint[]; /** one colour, all of it, that can't be taken away */ plain?: boolean; colors: readonly string[]; off: boolean; onSet(p: VectorPaint[], live: boolean): void }) {
  const [open, setOpen] = useState<{ i: number; el: HTMLElement } | null>(null);
  const on = open && paints[open.i];
  const put = (i: number, p: VectorPaint, live = false) => onSet(paints.map((q, k) => (k === i ? p : q)), live);
  return (
    <>
      {paints.map((p, i) => ({ p, i })).reverse().map(({ p, i }) => (
        <div key={i} className="v-paint">
          {p.kind === "image" ? <Chip paint={p} /> : (
            <button type="button" className="v-paint-chip" aria-label={`${name}: ${p.kind === "solid" ? p.color : PAINT[p.kind]}. Choose another`} aria-haspopup="dialog" aria-expanded={open?.i === i} data-tip="Choose a colour" disabled={off} onClick={(e) => setOpen(open?.i === i ? null : { i, el: e.currentTarget })}>
              <Chip paint={p} />
            </button>
          )}
          {p.kind === "solid" ? (
            <Hex name={`${name} colour`} value={p.color} off={off} onSet={(color) => put(i, { ...p, color })} />
          ) : p.kind === "image" ? (
            <Pick name="How the picture fits" value={p.fit} of={p.m ? [...FITS, ["crop", "Cropped"] as const] : FITS} off={off} onSet={(fit) => put(i, { ...p, fit, ...(fit === "crop" ? {} : { m: undefined }) })} />
          ) : (
            <span className="v-paint-kind">{PAINT[p.kind]}</span>
          )}
          {!plain && <Typed className="v-paint-share" name={`${name}, how much shows`} value={Math.round((p.a ?? 1) * 100)} show={(v) => `${v}%`} min={0} max={100} off={off} onSet={(v, live) => put(i, { ...p, a: v >= 100 ? undefined : v / 100 }, live)} />}
          {!plain && !off && <IconBtn icon="minus" name={`Take the ${name.toLowerCase()} away`} tip="Take it away" onClick={() => (setOpen(null), onSet(paints.filter((_, k) => k !== i), false))} />}
        </div>
      ))}
      {open && on && <PaintPop from={open.el} name={name} paint={on} colors={colors} plain={plain} onSet={(p, live) => put(open.i, p, live)} onShut={() => setOpen(null)} />}
    </>
  );
}
const DIFFER = <p className="v-note">These differ. Press + to give them all one.</p>;

function Fills({ drawn, each, colors, off }: { drawn: VectorNode[]; each: Each; colors: string[]; off: boolean }) {
  const { v, mixed } = shared(drawn, (n) => n.fills ?? []);
  const set = (fills: VectorPaint[], live = false) =>
    each((n) => ({ ...n, fills: fills.length ? fills : undefined, ...(n.text?.runs ? { text: dress(n.text, 0, n.text.chars.length, { color: undefined }, n.w) } : {}) }), live, (n) => n.type !== "group" && n.type !== "paint");
  return (
    <Part name="Fill" acts={!off && <IconBtn icon="plus" name="Add a fill" onClick={() => set([...(mixed ? [] : v), { kind: "solid", color: v.length && !mixed ? VECTOR_INK : VECTOR_FILL }])} />}>
      {mixed ? DIFFER : v.length > 0 && <Paints name="Fill" paints={v} colors={colors} off={off} onSet={set} />}
    </Part>
  );
}

const LIES: ReadonlyArray<Option<VectorStroke["align"]>> = [{ value: "inside", icon: "lineInside", name: "Inside the edge" }, { value: undefined, icon: "lineCentre", name: "On the edge" }, { value: "outside", icon: "lineOutside", name: "Outside the edge" }];
const ENDS: ReadonlyArray<Option<VectorStroke["cap"]>> = [{ value: undefined, icon: "endFlat", name: "Flat ends" }, { value: "round", icon: "endRound", name: "Round ends" }, { value: "square", icon: "endSquare", name: "Square ends" }];
const JOINS: ReadonlyArray<Option<VectorStroke["join"]>> = [{ value: undefined, icon: "joinSharp", name: "Sharp corners" }, { value: "round", icon: "joinRound", name: "Round corners" }, { value: "bevel", icon: "joinCut", name: "Cut corners" }];

function Line({ drawn, each, colors, off }: { drawn: VectorNode[]; each: Each; colors: string[]; off: boolean }) {
  const { v: line, mixed } = shared(drawn, (n) => n.stroke);
  const who = (n: VectorNode) => n.type !== "group" && n.type !== "paint" && n.type !== "text";
  const set = (to: Partial<VectorStroke>, live = false) => each((n) => ({ ...n, stroke: { ...(n.stroke ?? DEFAULT_LOOK.line), ...to } }), live, who);
  const get = <T,>(of: (s: VectorStroke | undefined) => T) => shared(drawn, (n) => of(n.stroke));
  const add = () => (mixed ? each((n) => ({ ...n, stroke: line ?? DEFAULT_LOOK.line }), false, who) : set({ paints: [...(line?.paints ?? []), { kind: "solid", color: VECTOR_INK }] }));
  const all = drawn.every((n) => n.stroke);
  const dash = get((s) => s?.dash ?? []);
  return (
    <Part name="Line" acts={!off && <IconBtn icon="plus" name="Add a line" onClick={add} />}>
      {mixed && !all && DIFFER}
      {line && all && (
        <>
          {get((s) => s?.paints).mixed ? DIFFER : <Paints name="Line" paints={line.paints} colors={colors} off={off} onSet={(paints, live) => (paints.length ? set({ paints }, live) : each((n) => ({ ...n, stroke: undefined }), false, who))} />}
          <Slide name="Width" value={only(get((s) => s!.w))} min={0.25} max={64} step={0.25} log off={off} onSet={(w, live) => set({ w: Math.max(0, w) }, live)} />
          <div className="v-pair">
            <Seg name="Where the line lies" value={line.align} mixed={get((s) => s?.align).mixed} of={LIES} off={off} onSet={(align) => set({ align })} />
            <Seg name="Its corners" value={line.join} mixed={get((s) => s?.join).mixed} of={JOINS} off={off} onSet={(join) => set({ join })} />
          </div>
          <div className="v-pair">
            <Seg name="Its ends" value={line.cap} mixed={get((s) => s?.cap).mixed} of={ENDS} off={off} onSet={(cap) => set({ cap })} />
            <div className="v-pair is-tight">
              <Num word="Dash" name="How long each dash is" value={dash.mixed ? undefined : (dash.v[0] ?? 0)} min={0} off={off} onSet={(d, live) => set({ dash: d ? [d, dash.v[1] || d] : undefined }, live)} />
              <Num word="Gap" name="How far apart the dashes are" value={dash.mixed ? undefined : (dash.v[1] ?? dash.v[0] ?? 0)} min={0} off={off || !dash.v[0]} onSet={(g, live) => set({ dash: [dash.v[0] || g, g] }, live)} />
            </div>
          </div>
        </>
      )}
    </Part>
  );
}

function Effects({ drawn, still, each, colors, off }: { drawn: VectorNode[]; still: VectorNode | undefined; each: Each; colors: string[]; off: boolean }) {
  const { v, mixed } = shared(drawn, (n) => n.effects ?? []);
  const set = (list: VectorEffect[], live = false) => each((n) => ({ ...n, effects: list.length ? list : undefined }), live, (n) => n.type !== "group" && n.type !== "paint");
  const put = (i: number, e: VectorEffect, live = false) => set(v.map((x, k) => (k === i ? e : x)), live);
  const have = mixed ? [] : v;
  const add = (e: React.MouseEvent<HTMLButtonElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    openContextMenu(b.left, b.bottom + 4, [
      { label: "Shadow", action: () => set([...have, { kind: "shadow", x: 0, y: 4, r: 12, color: VECTOR_INK, a: 0.25 }]) },
      { label: "Blur", disabled: have.some((x) => x.kind === "blur"), action: () => set([...have, { kind: "blur", r: 4 }]) },
    ], { kind: "Effects", el: e.currentTarget });
  };
  return (
    <Part name="Effects" acts={!off && <IconBtn icon="plus" name="Add an effect" onClick={add} />}>
      {mixed && DIFFER}
      {have.map((e, i) => {
        if (e.kind === "blur")
          return (
            <div key={i} className="v-with">
              <Slide name="Blur" value={e.r} min={0} max={100} off={off} onSet={(r, live) => put(i, { ...e, r: Math.max(0, r) }, live)} />
              {!off && <IconBtn icon="minus" name="Take the blur away" tip="Take it away" onClick={() => set(v.filter((_, k) => k !== i))} />}
            </div>
          );
        const stood = still?.effects?.[i];
        // how far the pad's edge is: twice what the shadow was thrown when it was taken hold of
        const reach = Math.max(24, stood?.kind === "shadow" ? Math.ceil(Math.max(Math.abs(stood.x), Math.abs(stood.y)) * 2) : 0);
        return (
          <div key={i} className="v-shadow">
            <Paints name="Shadow" paints={[{ kind: "solid", color: e.color, a: e.a }]} colors={colors} off={off} onSet={([p], live) => (p?.kind === "solid" ? put(i, { ...e, color: p.color, a: p.a ?? 1 }, live) : set(v.filter((_, k) => k !== i)))} />
            <div className="v-thrown">
              <Pad name="Where the shadow falls" x={e.x} y={e.y} reach={reach} off={off} onSet={([x, y], live) => put(i, { ...e, x, y }, live)} />
              <div>
                <Num word="X" name="Shadow across" value={e.x} off={off} onSet={(x, live) => put(i, { ...e, x }, live)} />
                <Num word="Y" name="Shadow down" value={e.y} off={off} onSet={(y, live) => put(i, { ...e, y }, live)} />
              </div>
            </div>
            <Slide name="Softness" value={e.r} min={0} max={100} off={off} onSet={(r, live) => put(i, { ...e, r: Math.max(0, r) }, live)} />
          </div>
        );
      })}
    </Part>
  );
}

// ---------- what it is all made of ----------

/** the colours these shapes wear: one changed is changed wherever it is */
function Colours({ name, list, off, put }: { name: string; /** as they stand, without what is being pulled */ list: VectorNode[]; off: boolean; put: InspectorProps["put"] }) {
  const [open, setOpen] = useState<{ color: string; now?: string; el: HTMLElement } | null>(null);
  const [all, setAll] = useState(false);
  const colors = useMemo(() => colorsOf(list), [list]);
  if (!colors.length) return null;
  const set = (p: VectorPaint, live: boolean) => {
    if (p.kind !== "solid" || !open) return;
    put(list.map((n) => recolor(n, (c) => (c === open.color ? p.color : c))).filter((n) => !list.includes(n)), live);
    setOpen({ ...open, ...(live ? { now: p.color } : { color: p.color, now: undefined }) });
  };
  const most = all ? colors.length : 14;
  return (
    <Part name={name} note={colors.length > 1 ? String(colors.length) : undefined}>
      <div className="v-colours">
        {colors.slice(0, most).map((c, i) => (
          <button key={i} type="button" aria-label={`${c}. Change it everywhere`} data-tip={c} disabled={off} aria-expanded={open?.color === c} onClick={(e) => setOpen(open?.color === c ? null : { color: c, el: e.currentTarget })}>
            <Chip paint={{ kind: "solid", color: (open?.color === c && open.now) || c }} />
          </button>
        ))}
        {colors.length > most && <button type="button" className="v-link" onClick={() => setAll(true)}>{colors.length - most} more</button>}
      </div>
      {open && colors.includes(open.color) && <PaintPop from={open.el} name="Everywhere it is worn" paint={{ kind: "solid", color: open.now ?? open.color }} plain colors={colors} onSet={set} onShut={() => setOpen(null)} />}
    </Part>
  );
}

/** the fonts these texts name: one changed is changed wherever it is, which is how a font this computer lacks is dealt with */
function Fonts({ list, off, put }: { list: VectorNode[]; off: boolean; put: InspectorProps["put"] }) {
  const [open, setOpen] = useState<{ font: string | undefined; el: HTMLElement } | null>(null);
  const texts = useMemo(() => list.filter((n) => n.text), [list]);
  const fonts = useMemo(() => {
    const worn = new Map<string | undefined, number>();
    for (const n of texts) for (const f of fontsOf(n.text!)) worn.set(f, (worn.get(f) ?? 0) + 1);
    return [...worn].sort((a, b) => Number(!!b[0] && !hasFont(b[0])) - Number(!!a[0] && !hasFont(a[0])) || b[1] - a[1]);
  }, [texts]);
  if (!fonts.length) return null;
  const set = (to: string, live = false) => put(texts.filter((n) => fontsOf(n.text!).includes(open!.font)).map((n) => refit(n, refont(textOf(n), open!.font, to === OWN_FACE ? undefined : to))), live);
  return (
    <Part name="Fonts">
      {fonts.map(([f, times]): ReactNode => (
        <button key={f ?? ""} type="button" className="v-font" aria-label={`${f ?? OWN_FACE}, in ${times === 1 ? "1 text" : `${times} texts`}. Change it everywhere`} aria-haspopup="dialog" aria-expanded={open?.font === f && !!open} disabled={off} onClick={(e) => setOpen(open && open.font === f ? null : { font: f, el: e.currentTarget })}>
          <b style={wearing(f)} aria-hidden>Ag</b>
          <span style={wearing(f)}>{f ?? OWN_FACE}{f && !hasFont(f) && <small><Icon of="warn" />Not on this computer</small>}</span>
          <em>{times}</em>
          <Icon of="down" />
        </button>
      ))}
      {open && <FontPop from={open.el} value={open.font} used={fonts.map(([f]) => f).filter((f): f is string => !!f)} onTry={(f) => (f ? set(f, true) : put([], true))} onPick={(f) => (set(f), setOpen(null))} onShut={() => (put([], true), setOpen(null))} />}
    </Part>
  );
}
