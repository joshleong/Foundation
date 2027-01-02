/**
 * The controls a drawing's panel is made of (`#/design`, *A drawing's controls*): a number to type or pull, a notched
 * slider, a dial, a pad, a row of icons to choose from. In the family of Vision's (its range slider, ADR-203: a well
 * with a name, a notched scale and a value in columns; the notches rise round the needle and are inked behind it),
 * written here on Foundation's tokens.
 *
 * Every one of them says what it is set to twice: `onSet(v, true)` while it is pulled, for the drawing to show, and
 * `onSet(v, false)` once, when it is let go or typed, which is what is written. `undefined` is several shapes that differ.
 */
import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { openContextMenu } from "../components/ContextMenu";
import { readHex, readNumber } from "./read";
import { Icon, type IconName } from "./icons";
import "./controls.css";

export type OnSet = (v: number, live: boolean) => void;
const MIXED = "Mixed";
const round = (v: number, step: number) => Number((Math.round(v / step) * step).toFixed(6));
export const within = (v: number, min = -1e6, max = 1e6) => Math.min(max, Math.max(min, v));
export const plain = (v: number) => String(Math.round(v * 100) / 100);

/** where a control's parts stand, for its styles to place them by */
export const vars = (of: Record<`--${string}`, string | number>) => of as CSSProperties;

/** a control takes the keys when it is pressed. While words are being typed (`data-keep-keys`) they keep them, and only a figure being typed is let go of */
export const take = (el: HTMLElement) => {
  if (!el.closest("[data-keep-keys]")) return el.focus({ preventScroll: true });
  const on = document.activeElement;
  if (on instanceof HTMLInputElement) on.blur();
};

/** a value's own field, typed in place: Enter or leaving keeps it, Esc puts it back, ↑ and ↓ step it */
export function Typed({ name, value, show = plain, min, max, step = 1, off, className, onSet }: { name: string; value: number | undefined; show?(v: number): string; min?: number; max?: number; step?: number; off?: boolean; className?: string; onSet: OnSet }) {
  const [text, setText] = useState<string | null>(null);
  const dropped = useRef(false);
  const shown = value === undefined ? "" : show(value);
  const keep = () => {
    const v = text === null || dropped.current ? null : readNumber(text);
    dropped.current = false;
    setText(null);
    if (v !== null && (value === undefined || plain(within(v, min, max)) !== plain(value))) onSet(within(v, min, max), false);
  };
  return (
    <input
      className={className}
      aria-label={name}
      inputMode="decimal"
      autoComplete="off"
      data-own-esc
      value={text ?? shown}
      placeholder={value === undefined ? MIXED : undefined}
      disabled={off}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={keep}
      onKeyDown={(e) => {
        const by = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
        if (e.key === "Escape") {
          e.stopPropagation();
          dropped.current = true;
        }
        if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
        else if (by && value !== undefined) {
          e.preventDefault();
          setText(null);
          onSet(within(round(value + by * step * (e.shiftKey ? 10 : 1), step / 100), min, max), false);
        }
      }}
    />
  );
}

/** follow a press until it lets go; a press taken away puts things back */
export function pull(e: PointerEvent, move: (e: globalThis.PointerEvent) => void, done: (kept: boolean) => void) {
  const { pointerId } = e;
  const on = (ev: globalThis.PointerEvent) => ev.pointerId === pointerId && move(ev);
  const off = (ev: globalThis.PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    removeEventListener("pointermove", on);
    removeEventListener("pointerup", off);
    removeEventListener("pointercancel", off);
    done(ev.type === "pointerup");
  };
  addEventListener("pointermove", on);
  addEventListener("pointerup", off);
  addEventListener("pointercancel", off);
}

/** a number: typed, or pulled along by its mark (Shift by tens, Alt by tenths) */
export function Num({ mark, word, name, value, min, max, step = 1, unit = "", off, onSet }: { mark?: IconName; /** in place of an icon: X, W */ word?: string; name: string; value: number | undefined; min?: number; max?: number; step?: number; unit?: string; off?: boolean; onSet: OnSet }) {
  const [held, setHeld] = useState(false);
  const still = off || value === undefined;
  return (
    // a press on the mark pulls, and only one that went nowhere goes on to the figure: ⌘Z after a pull is the drawing's
    <label className="v-num" data-held={held || undefined} data-off={off || undefined} onClick={(e) => !(e.target instanceof HTMLInputElement) && e.preventDefault()}>
      <span
        className="v-num-mark"
        data-tip={name}
        data-still={still || undefined}
        aria-hidden
        onPointerDown={(e) => {
          if (still || e.button !== 0) return;
          e.preventDefault();
          if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
          setHeld(true);
          const field = e.currentTarget.parentElement?.querySelector("input");
          let [at, x, moved] = [value, e.clientX, false];
          pull(
            e,
            (ev) => {
              at += (ev.clientX - x) * step * (ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1);
              x = ev.clientX;
              moved = true;
              onSet(within(round(at, ev.altKey ? step / 10 : step), min, max), true);
            },
            (kept) => {
              setHeld(false);
              if (!moved) field?.focus();
              if (moved) onSet(kept ? within(round(at, step / 10), min, max) : value, !kept);
            },
          );
        }}
      >
        {mark ? <Icon of={mark} /> : word}
      </span>
      <Typed name={name} value={value} show={(v) => plain(v) + unit} min={min} max={max} step={step} off={off} onSet={onSet} />
    </label>
  );
}

/** a slider in a well: its name, a notched scale, its value. `log` gives small values as much room as large ones; a double press goes to `rest` */
export function Slide({ name, value, min, max, step = 1, log, rest, show = plain, off, onSet }: { name: string; value: number | undefined; min: number; max: number; step?: number; log?: boolean; rest?: number; show?(v: number): string; off?: boolean; onSet: OnSet }) {
  const scale = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState(false);
  const to = (v: number) => within(log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min), 0, 1);
  const from = (f: number) => within(round(log ? min * (max / min) ** f : min + f * (max - min), step), min, max);
  const notches = useMemo(() => {
    const at = Array.from({ length: 21 }, (_, i) => i / 20);
    const own = rest === undefined ? null : to(rest);
    return at.map((f) => ({ f, tall: f === 0 || f === 0.5 || f === 1, own: false })).filter((n) => own === null || Math.abs(n.f - own) > 0.02).concat(own === null ? [] : [{ f: own, tall: true, own: true }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [min, max, log, rest]);
  const at = value === undefined ? undefined : to(value);
  const press = (e: PointerEvent<HTMLDivElement>) => {
    if (off || e.button !== 0) return;
    e.preventDefault();
    take(e.currentTarget);
    const r = scale.current!.getBoundingClientRect();
    let f = within((e.clientX - r.left) / r.width, 0, 1);
    let x = e.clientX;
    let last = from(f);
    setHeld(true);
    onSet(last, true);
    pull(
      e,
      (ev) => {
        // Shift: a tenth of the way the hand goes
        f = ev.shiftKey ? within(f + (ev.clientX - x) / r.width / 10, 0, 1) : within((ev.clientX - r.left) / r.width, 0, 1);
        x = ev.clientX;
        last = from(f);
        onSet(last, true);
      },
      (kept) => {
        setHeld(false);
        if (kept) onSet(last, false);
        else if (value !== undefined) onSet(value, true);
      },
    );
  };
  const key = (e: KeyboardEvent) => {
    if (off || value === undefined) return;
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    const next = e.key === "Home" ? min : e.key === "End" ? max : by ? value + by * step * (e.shiftKey ? 10 : 1) : null;
    if (next === null) return;
    e.preventDefault();
    onSet(within(round(next, step), min, max), false);
  };
  return (
    <div className="v-slide" data-held={held || undefined} data-off={off || undefined} style={vars({ "--at": at ?? -1 })}>
      <span className="v-slide-name" aria-hidden>{name}</span>
      <div
        ref={scale}
        className="v-slide-scale"
        role="slider"
        tabIndex={off ? -1 : 0}
        aria-label={name}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value ?? min}
        aria-valuetext={value === undefined ? MIXED : show(value)}
        aria-disabled={off || undefined}
        onPointerDown={press}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty("--ghost", String(within((e.clientX - r.left) / r.width, 0, 1)));
        }}
        onDoubleClick={() => !off && rest !== undefined && onSet(rest, false)}
        onKeyDown={key}
      >
        {at !== undefined && <span className="v-slide-fill" />}
        {notches.map((n) => <i key={n.f} data-tall={n.tall || undefined} data-rest={n.own || undefined} style={vars({ "--f": n.f })} />)}
        <span className="v-slide-ghost" />
        {at !== undefined && <b className="v-slide-needle" />}
      </div>
      <Typed className="v-slide-value" name={`${name}, typed`} value={value} show={show} step={step} min={Math.min(min, 0)} off={off} onSet={onSet} />
    </div>
  );
}

/** an angle on a dial, up when it is straight as the handle on the sheet is: turned by hand, Shift by fifteens; a double press sets it straight */
export function Dial({ name, value, off, onSet }: { name: string; value: number | undefined; off?: boolean; onSet: OnSet }) {
  const [held, setHeld] = useState(false);
  const turn = (v: number) => ((((v + 180) % 360) + 360) % 360) - 180;
  const at = turn(value ?? 0);
  const press = (e: PointerEvent<HTMLDivElement>) => {
    if (off || e.button !== 0) return;
    e.preventDefault();
    take(e.currentTarget);
    const r = e.currentTarget.getBoundingClientRect();
    const angle = (ev: { clientX: number; clientY: number }) => (Math.atan2(ev.clientY - r.top - r.height / 2, ev.clientX - r.left - r.width / 2) * 180) / Math.PI;
    // by how far the hand goes round, so taking hold of it turns nothing
    let [was, now, moved] = [angle(e), at, false];
    setHeld(true);
    const say = (ev: { shiftKey: boolean }) => round(turn(now), ev.shiftKey ? 15 : 1);
    let last = at;
    pull(
      e,
      (ev) => {
        const a = angle(ev);
        now += turn(a - was);
        was = a;
        moved = true;
        onSet((last = say(ev)), true);
      },
      (kept) => {
        setHeld(false);
        if (moved) onSet(kept ? last : at, !kept);
      },
    );
  };
  return (
    <div
      className="v-dial"
      role="slider"
      tabIndex={off ? -1 : 0}
      aria-label={name}
      aria-valuemin={-180}
      aria-valuemax={180}
      aria-valuenow={at}
      aria-valuetext={value === undefined ? MIXED : `${plain(value)}°`}
      aria-disabled={off || undefined}
      data-tip={name}
      data-held={held || undefined}
      onPointerDown={press}
      onDoubleClick={() => !off && onSet(0, false)}
      onKeyDown={(e) => {
        const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
        if (off || (!by && e.key !== "Home")) return;
        e.preventDefault();
        onSet(by ? turn(at + by * (e.shiftKey ? 15 : 1)) : 0, false);
      }}
    >
      <svg viewBox="-32 -32 64 64" aria-hidden>
        <circle r="31" className="v-dial-face" />
        {Array.from({ length: 24 }, (_, i) => <line key={i} className="v-dial-notch" data-tall={i % 6 === 0 || undefined} x1={i % 6 ? 26 : 23.5} x2="28.5" transform={`rotate(${i * 15})`} />)}
        {value !== undefined && at !== 0 && <path className="v-dial-swept" transform="rotate(-90)" d={`M0 0L20 0A20 20 0 0 ${at > 0 ? 1 : 0} ${20 * Math.cos((at * Math.PI) / 180)} ${20 * Math.sin((at * Math.PI) / 180)}Z`} />}
        {value !== undefined && (
          <g transform={`rotate(${at - 90})`}>
            <line className="v-dial-needle" x1="6" x2="26" />
          </g>
        )}
        <circle r="3" className="v-dial-hub" />
      </svg>
    </div>
  );
}

/** a direction and how far: a shadow's light, moved by its dot. The pad's edge is `reach` away */
export function Pad({ name, x, y, reach, off, onSet }: { name: string; x: number; y: number; reach: number; off?: boolean; onSet(to: [number, number], live: boolean): void }) {
  const pad = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState(false);
  const share = (v: number) => within(v / reach, -1, 1) * 42 + 50;
  const press = (e: PointerEvent) => {
    if (off || e.button !== 0) return;
    e.preventDefault();
    take(pad.current!);
    const r = pad.current!.getBoundingClientRect();
    const at = (ev: { clientX: number; clientY: number }): [number, number] => {
      const of = (p: number, start: number, long: number) => {
        const v = Math.round(within(((p - start) / long - 0.5) / 0.42, -1, 1) * reach);
        // straight down and straight across are easy to hit
        return Math.abs(v) <= reach * 0.05 ? 0 : v;
      };
      return [of(ev.clientX, r.left, r.width), of(ev.clientY, r.top, r.height)];
    };
    let last = at(e);
    setHeld(true);
    onSet(last, true);
    pull(e, (ev) => onSet((last = at(ev)), true), (kept) => (setHeld(false), onSet(kept ? last : [x, y], !kept)));
  };
  return (
    <div
      ref={pad}
      className="v-pad"
      role="application"
      tabIndex={off ? -1 : 0}
      aria-label={`${name}: ${plain(x)} across, ${plain(y)} down. The arrow keys move it`}
      data-held={held || undefined}
      data-off={off || undefined}
      onPointerDown={press}
      onKeyDown={(e) => {
        const by = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
        if (!by || off) return;
        e.preventDefault();
        onSet([x + by[0]! * (e.shiftKey ? 10 : 1), y + by[1]! * (e.shiftKey ? 10 : 1)], false);
      }}
    >
      <svg viewBox="0 0 100 100" aria-hidden>
        <path className="v-pad-cross" d="M50 6V94M6 50H94" />
        <line className="v-pad-arm" x1="50" y1="50" x2={share(x)} y2={share(y)} />
        <circle className="v-pad-dot" cx={share(x)} cy={share(y)} r="8" />
      </svg>
    </div>
  );
}

export interface Option<T> {
  value: T;
  icon?: IconName;
  name: string;
  /** said beside the icon, where there is room */
  word?: string;
  tip?: string;
}
/** one of a few, all in sight. `undefined` in `value` with `mixed` is none of them */
export function Seg<T extends string | number | undefined>({ name, value, mixed, of, off, onSet }: { name: string; value: T; mixed?: boolean; of: ReadonlyArray<Option<T>>; off?: boolean; onSet(v: T): void }) {
  const at = mixed ? -1 : of.findIndex((o) => o.value === value);
  return (
    <div className="v-seg" role="radiogroup" aria-label={name} data-off={off || undefined} onKeyDown={(e) => {
      const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!by || off) return;
      e.preventDefault();
      const next = (Math.max(0, at) + by + of.length) % of.length;
      (e.currentTarget.children[next] as HTMLElement).focus();
      onSet(of[next]!.value);
    }}>
      {of.map((o, i) => (
        <button key={o.name} type="button" role="radio" aria-checked={i === at} aria-label={o.name} tabIndex={i === Math.max(0, at) ? 0 : -1} disabled={off} data-tip={o.word === o.name ? undefined : (o.tip ?? o.name)} onClick={() => i !== at && onSet(o.value)}>
          {o.icon && <Icon of={o.icon} />}
          {o.word && <span>{o.word}</span>}
        </button>
      ))}
    </div>
  );
}

/** things that are each on or off, side by side */
export function Marks({ name, of, off }: { name: string; of: ReadonlyArray<{ icon: IconName; name: string; tip?: string; on: boolean; set(): void }>; off?: boolean }) {
  return (
    <div className="v-seg is-marks" role="group" aria-label={name} data-off={off || undefined}>
      {of.map((o) => (
        <button key={o.name} type="button" aria-pressed={o.on} aria-label={o.name} disabled={off} data-tip={o.tip ?? o.name} onClick={o.set}>
          <Icon of={o.icon} />
        </button>
      ))}
    </div>
  );
}
/** things to do, side by side */
export function Acts({ name, of }: { name: string; of: ReadonlyArray<{ icon: IconName; name: string; tip?: string; act(): void }> }) {
  return (
    <div className="v-seg is-acts" role="group" aria-label={name}>
      {of.map((o) => (
        <button key={o.name} type="button" aria-label={o.name} data-tip={o.tip ?? o.name} onClick={o.act}>
          <Icon of={o.icon} />
        </button>
      ))}
    </div>
  );
}

/** on or off, said in words, the whole row its button */
export function Switch({ name, on, mixed, off, onSet }: { name: string; on: boolean; mixed?: boolean; off?: boolean; onSet(on: boolean): void }) {
  return (
    <button type="button" className="v-switch" role="switch" aria-checked={on && !mixed} disabled={off} onClick={() => onSet(mixed || !on)}>
      <span>{name}</span>
      {mixed && <small>{MIXED}</small>}
      <i aria-hidden />
    </button>
  );
}

/** a colour in figures: "fc3" and "#325BB4" both; kept on Enter or leaving */
export function Hex({ name, value, off, onSet }: { name: string; value: string; off?: boolean; onSet(color: string): void }) {
  const [text, setText] = useState<string | null>(null);
  const dropped = useRef(false);
  const keep = () => {
    const hex = text === null || dropped.current ? null : readHex(text);
    dropped.current = false;
    setText(null);
    if (hex && hex !== value) onSet(hex);
  };
  return (
    <input className="vector-hex" aria-label={name} value={text ?? value} disabled={off} spellCheck={false} autoComplete="off" data-own-esc onFocus={(e) => e.currentTarget.select()} onChange={(e) => setText(e.target.value)} onBlur={keep} onKeyDown={(e) => {
      if (e.key !== "Enter" && e.key !== "Escape") return;
      dropped.current = e.key === "Escape";
      e.stopPropagation();
      e.currentTarget.blur();
    }} />
  );
}

/** one of many, from the app's own menu */
export function Pick<T extends string | number | undefined>({ name, value, mixed, of, icon, off, onSet }: { name: string; value: T; mixed?: boolean; of: ReadonlyArray<readonly [T, string]>; icon?: IconName; off?: boolean; onSet(v: T): void }) {
  const shown = mixed ? MIXED : (of.find(([v]) => v === value)?.[1] ?? String(value));
  return (
    <button
      type="button"
      className="v-pick"
      aria-label={`${name}: ${shown}`}
      aria-haspopup="menu"
      data-tip={name}
      disabled={off}
      onClick={(e) => {
        const b = e.currentTarget.getBoundingClientRect();
        openContextMenu(b.left, b.bottom + 4, of.map(([v, label]) => ({ label, icon: !mixed && v === value ? "✓" : "", action: () => onSet(v) })), { kind: name, el: e.currentTarget });
      }}
    >
      {icon && <Icon of={icon} />}
      <span>{shown}</span>
      <Icon of="down" />
    </button>
  );
}

export function IconBtn({ icon, name, tip, on, off, danger, onClick }: { icon: IconName; name: string; tip?: string; on?: boolean; off?: boolean; danger?: boolean; onClick(e: React.MouseEvent<HTMLButtonElement>): void }) {
  return (
    <button type="button" className={`v-icon${danger ? " is-danger" : ""}`} aria-label={name} aria-pressed={on} disabled={off} data-tip={tip ?? name} onClick={onClick}>
      <Icon of={icon} />
    </button>
  );
}

/** a part of the panel: its name, what can be done to all of it, and its rows. With no rows it is one quiet line */
export function Part({ name, note, acts, children }: { name: string; note?: ReactNode; acts?: ReactNode; children?: ReactNode }) {
  return (
    <section className="v-part" aria-label={name}>
      <header>
        <h3>{name}</h3>
        {note && <span className="v-part-note">{note}</span>}
        {acts && <span className="v-part-acts">{acts}</span>}
      </header>
      {children}
    </section>
  );
}
