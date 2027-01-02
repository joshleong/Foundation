/** Choosing a paint: one colour or a gradient, by eye on a field, off the screen with a dropper, or by its name in figures. */
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { VECTOR_SWATCHES, type VectorMatrix, type VectorPaint, type VectorStop } from "@foundation/protocol";
import { toHex, toHsv, readHex, type Hsv } from "./read";
import { Hex, IconBtn, Num, pull, Seg, take, within, type Option, vars } from "./controls";
import { Pop } from "./Pop";

type Gradient = Extract<VectorPaint, { kind: "linear" | "radial" }>;
export type SetPaint = (p: VectorPaint, live: boolean) => void;

/** how a paint looks, small: its colours are the drawing's own */
export function paintLook(p: VectorPaint): CSSProperties {
  if (p.kind === "image") return { backgroundImage: `url("${p.src}")`, backgroundSize: "cover", opacity: p.a };
  if (p.kind === "solid") return { background: p.color, opacity: p.a };
  const stops = [...p.stops].sort((a, b) => a.at - b.at).map((s) => `color-mix(in srgb, ${s.color} ${Math.round((s.a ?? 1) * 100)}%, transparent) ${Math.round(s.at * 100)}%`);
  const list = (stops.length > 1 ? stops : [...stops, ...stops]).join(", ");
  return { background: p.kind === "linear" ? `linear-gradient(${Math.round(angleIn(p)) + 90}deg, ${list})` : `radial-gradient(circle, ${list})`, opacity: p.a };
}
/** a paint's square, over a chequer where it lets things through */
export const Chip = ({ paint }: { paint: VectorPaint }) => <span className="v-chip" aria-hidden><i style={paintLook(paint)} /></span>;

const angleIn = (p: Gradient) => (p.m ? (Math.atan2(p.m[1], p.m[0]) * 180) / Math.PI : 0);
/** a gradient across the box at an angle, about its middle */
const across = (deg: number): VectorMatrix => {
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return [c, s, -s, c, 0.5 - 0.5 * c + 0.5 * s, 0.5 - 0.5 * s - 0.5 * c].map((v) => Math.round(v * 1e6) / 1e6) as VectorMatrix;
};

export function PaintPop({ from, name, paint, colors, plain, onSet, onShut }: { from: HTMLElement; name: string; paint: VectorPaint; /** the drawing's own colours, to use again */ colors: readonly string[]; /** one colour, all of it (a shadow's, a word's) */ plain?: boolean; onSet: SetPaint; onShut(): void }) {
  const [stop, setStop] = useState(0);
  const grad = paint.kind === "linear" || paint.kind === "radial" ? paint : null;
  const on = grad ? (grad.stops[Math.min(stop, grad.stops.length - 1)] ?? null) : paint.kind === "solid" ? paint : null;
  const setOn = (to: { color?: string; a?: number }, live: boolean) => {
    const own = (o: { a?: number }) => ({ ...to, a: "a" in to ? (to.a! >= 0.995 ? undefined : to.a) : o.a });
    if (grad) onSet({ ...grad, stops: grad.stops.map((s) => (s === on ? { ...s, ...own(s) } : s)) }, live);
    else if (paint.kind === "solid") onSet({ ...paint, ...own(paint) }, live);
  };
  const setKind = (kind: "solid" | "linear" | "radial") => {
    if (kind === paint.kind) return;
    const color = on?.color ?? VECTOR_SWATCHES[2];
    if (kind === "solid") return onSet({ kind, color, a: paint.a }, false);
    onSet({ kind, stops: grad?.stops ?? [{ at: 0, color }, { at: 1, color, a: 0 }], m: kind === "linear" ? across(90) : undefined, a: paint.a }, false);
  };
  const kinds: Array<Option<VectorPaint["kind"]>> = [
    { value: "solid", icon: "solid", name: "One colour", word: "Solid" },
    { value: "linear", icon: "linear", name: "Along a line", word: "Linear" },
    { value: "radial", icon: "radial", name: "From the middle", word: "Radial" },
  ];
  return (
    <Pop from={from} name={name} onShut={onShut}>
      {!plain && <Seg name="Kind of paint" value={paint.kind} of={kinds} onSet={(k) => k !== "image" && setKind(k)} />}
      {grad && <Stops paint={grad} at={Math.min(stop, grad.stops.length - 1)} onAt={setStop} onSet={onSet} />}
      {on && <Field color={on.color} a={plain ? undefined : (on.a ?? 1)} onSet={setOn} />}
      {on && (
        <>
          <Swatches name="In this drawing" colors={colors} on={on.color} onPick={(color) => setOn({ color }, false)} />
          <Swatches name="Swatches" colors={VECTOR_SWATCHES} on={on.color} onPick={(color) => setOn({ color }, false)} />
        </>
      )}
    </Pop>
  );
}

function Swatches({ name, colors, on, onPick }: { name: string; colors: readonly string[]; on: string; onPick(c: string): void }) {
  if (!colors.length) return null;
  return (
    <div className="v-swatches" role="group" aria-label={name}>
      <h4>{name}</h4>
      <div>
        {colors.slice(0, 16).map((c) => <button key={c} type="button" aria-label={c} aria-pressed={c === on} data-tip={c} onClick={() => onPick(c)}><Chip paint={{ kind: "solid", color: c }} /></button>)}
      </div>
    </div>
  );
}

type Dropper = new () => { open(): Promise<{ sRGBHex: string }> };

/** the field (how much of the hue, how light), the hue, how much shows, and the colour in figures */
function Field({ color, a, onSet }: { color: string; a: number | undefined; onSet(to: { color?: string; a?: number }, live: boolean): void }) {
  // a grey has no hue of its own: the one it was picked at stays
  const [hsv, setHsv] = useState<Hsv>(() => toHsv(color));
  useEffect(() => setHsv((was) => (toHex(was) === color ? was : toHsv(color))), [color]);
  const put = (to: Partial<Hsv>, live: boolean) => {
    const next = { ...hsv, ...to };
    setHsv(next);
    onSet({ color: toHex(next) }, live);
  };
  const EyeDropper = (globalThis as { EyeDropper?: Dropper }).EyeDropper;
  const area = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    take(e.currentTarget);
    const r = e.currentTarget.getBoundingClientRect();
    const at = (ev: { clientX: number; clientY: number }) => ({ h: hsv.h, s: within((ev.clientX - r.left) / r.width, 0, 1), v: 1 - within((ev.clientY - r.top) / r.height, 0, 1) });
    let last = at(e);
    put(last, true);
    pull(e, (ev) => put((last = at(ev)), true), (kept) => (kept ? put(last, false) : onSet({ color }, true)));
  };
  return (
    <div className="v-field" style={vars({ "--hue": toHex({ h: hsv.h, s: 1, v: 1 }), "--own": color })}>
      <div className="v-area" role="application" tabIndex={0} aria-label={`Colour ${color}. The arrow keys make it stronger, paler, lighter and darker`} onPointerDown={area} onKeyDown={(e) => {
        const by = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
        if (!by) return;
        e.preventDefault();
        const k = e.shiftKey ? 0.1 : 0.01;
        put({ s: within(hsv.s + by[0]! * k, 0, 1), v: within(hsv.v + by[1]! * k, 0, 1) }, false);
      }}>
        <b style={vars({ "--along": hsv.s, "--down": 1 - hsv.v })} />
      </div>
      <div className="v-strips">
        {EyeDropper && <IconBtn icon="dropper" name="Take a colour off the screen" onClick={() => void new EyeDropper().open().then((r) => { const hex = readHex(r.sRGBHex); if (hex) onSet({ color: hex }, false); }, () => {})} />}
        <div>
          <Strip className="is-hue" name="Hue" value={hsv.h / 360} show={`${Math.round(hsv.h)}°`} onSet={(f, live) => put({ h: Math.min(359.9, f * 360) }, live)} />
          {a !== undefined && <Strip className="is-share" name="How much shows" value={a} show={`${Math.round(a * 100)}%`} onSet={(f, live) => onSet({ a: Math.round(f * 100) / 100 }, live)} />}
        </div>
      </div>
      <div className="v-figures">
        <Hex name="Colour in figures" value={color} onSet={(c) => onSet({ color: c }, false)} />
        {a !== undefined && <Num mark="blend" name="How much shows, typed" value={Math.round(a * 100)} unit="%" min={0} max={100} onSet={(v, live) => onSet({ a: v / 100 }, live)} />}
      </div>
    </div>
  );
}

function Strip({ className, name, value, show, onSet }: { className: string; name: string; value: number; show: string; onSet(f: number, live: boolean): void }) {
  return (
    <div className={`v-strip ${className}`} role="slider" tabIndex={0} aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-valuetext={show}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        take(e.currentTarget);
        const r = e.currentTarget.getBoundingClientRect();
        const at = (ev: { clientX: number }) => within((ev.clientX - r.left - 7) / (r.width - 14), 0, 1);
        let last = at(e);
        onSet(last, true);
        pull(e, (ev) => onSet((last = at(ev)), true), (kept) => onSet(kept ? last : value, !kept));
      }}
      onKeyDown={(e: KeyboardEvent) => {
        const by = { ArrowRight: 0.01, ArrowUp: 0.01, ArrowLeft: -0.01, ArrowDown: -0.01 }[e.key];
        if (!by) return;
        e.preventDefault();
        onSet(within(value + by * (e.shiftKey ? 10 : 1), 0, 1), false);
      }}>
      <b style={vars({ "--along": value })} />
    </div>
  );
}

/** a gradient's stops along it: pull one, press between them for another, pull one off (or ⌫) to take it away */
function Stops({ paint, at, onAt, onSet }: { paint: Gradient; at: number; onAt(i: number): void; onSet: SetPaint }) {
  const bar = useRef<HTMLDivElement>(null);
  const put = (stops: VectorStop[], live: boolean) => onSet({ ...paint, stops }, live);
  const drop = (i: number) => paint.stops.length > 2 && (put(paint.stops.filter((_, k) => k !== i), false), onAt(Math.max(0, i - 1)));
  const share = (e: { clientX: number }) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.round(within((e.clientX - r.left) / r.width, 0, 1) * 100) / 100;
  };
  const hold = (e: PointerEvent, i: number, stops: VectorStop[], fresh: boolean) => {
    onAt(i);
    let last = stops;
    let off = false;
    let moved = fresh;
    const r = bar.current!.getBoundingClientRect();
    pull(
      e,
      (ev) => {
        moved = true;
        off = stops.length > 2 && Math.abs(ev.clientY - r.top - r.height / 2) > 44;
        last = off ? stops.filter((_, k) => k !== i) : stops.map((s, k) => (k === i ? { ...s, at: share(ev) } : s));
        put(last, true);
      },
      (kept) => {
        if (off) onAt(0);
        if (moved) put(kept ? last : paint.stops, !kept);
      },
    );
  };
  return (
    <div className="v-stops">
      <div ref={bar} className="v-stops-bar" onPointerDown={(e) => {
        if (e.button !== 0 || (e.target as Element).closest("button") || paint.stops.length >= 12) return;
        e.preventDefault();
        const place = share(e);
        const order = [...paint.stops].sort((x, y) => x.at - y.at);
        const near = [...order].reverse().find((s) => s.at <= place) ?? order[0]!;
        const stops = [...paint.stops, { ...near, at: place }];
        put(stops, true);
        hold(e, stops.length - 1, stops, true);
      }}>
        <span className="v-chip"><i style={paintLook({ ...paint, kind: "linear", m: undefined, a: undefined })} /></span>
        {paint.stops.map((s, i) => (
          <button key={i} type="button" aria-label={`Stop ${i + 1}, at ${Math.round(s.at * 100)}%: ${s.color}`} aria-pressed={i === at} style={vars({ "--along": s.at })} onPointerDown={(e) => { if (e.button !== 0) return; e.preventDefault(); take(e.currentTarget); hold(e, i, paint.stops, false); }} onKeyDown={(e) => {
            const by = e.key === "ArrowRight" ? 0.01 : e.key === "ArrowLeft" ? -0.01 : 0;
            if (e.key === "Backspace" || e.key === "Delete") drop(i);
            else if (by) put(paint.stops.map((x, k) => (k === i ? { ...x, at: Math.round(within(x.at + by * (e.shiftKey ? 10 : 1), 0, 1) * 100) / 100 } : x)), false);
            else return;
            e.preventDefault();
            e.stopPropagation();
          }}><Chip paint={{ kind: "solid", color: s.color, a: s.a }} /></button>
        ))}
      </div>
      <div className="v-stops-foot">
        <Num word="At" name={`Where stop ${at + 1} is`} value={Math.round((paint.stops[at]?.at ?? 0) * 100)} unit="%" min={0} max={100} onSet={(v, live) => put(paint.stops.map((s, k) => (k === at ? { ...s, at: v / 100 } : s)), live)} />
        {paint.kind === "linear" && <Num mark="angle" name="Which way it runs" value={Math.round(angleIn(paint))} unit="°" min={-180} max={180} onSet={(v, live) => onSet({ ...paint, m: across(v) }, live)} />}
        <IconBtn icon="swap" name="Turn it about" onClick={() => put(paint.stops.map((s) => ({ ...s, at: Math.round((1 - s.at) * 100) / 100 })).reverse(), false)} />
        <IconBtn icon="minus" name="Take this stop away" off={paint.stops.length < 3} onClick={() => drop(at)} />
      </div>
    </div>
  );
}
