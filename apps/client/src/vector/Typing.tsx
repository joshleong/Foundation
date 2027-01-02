/**
 * Typing in a drawing's words (VectorEditor.tsx). The drawing goes on drawing them: what is typed is a draft of the
 * shape, laid out as it always is (text.ts), so nothing moves when a person starts, and what they see is what is kept.
 * A text box nobody sees takes the keys, so the system's own typing works (another script's, dictation, spelling); the
 * caret and what is selected are drawn over the words from the same layout. Written once, when the typing ends.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { through, type VectorMatrix, type VectorNode, type VectorText } from "@foundation/protocol";
import { formatKey, IS_MAC, keys } from "../lib/keys";
import { alongOf, caretAt, dress, indexOn, layText, lookOf, retype, type Look } from "./text";

export interface Typing {
  id: string;
  /** a text that isn't on the board yet: it goes there with its words */
  made?: VectorNode;
  /** the words as they are on the board, and as they are now */
  was: VectorText;
  text: VectorText;
  /** what is selected; the same, a caret. `back`: its start is the end that moves */
  a: number;
  b: number;
  back?: boolean;
  /** what the next letter wears (bold pressed with nothing selected) */
  next?: Look;
}
type Step = Pick<Typing, "text" | "a" | "b">;

export const FORMATS = { bold: `Bold  ${keys("mod+B")}`, italic: `Italic  ${keys("mod+I")}`, underline: `Underline  ${keys("mod+U")}` };

/** bold, italic or a line under, on or off: over what is selected, or for the next letter */
export function format(t: Typing, what: "bold" | "italic" | "underline" | "strike", w: number): Typing {
  const { look, mixed } = lookOf(t.text, t.a, t.b);
  const now = { ...look, ...t.next };
  const to: Look = what === "bold" ? { weight: mixed.has("weight") || (now.weight ?? 400) < 600 ? 700 : 400 } : { [what]: mixed.has(what) || !now[what] };
  return t.a === t.b ? { ...t, next: { ...t.next, ...to } } : { ...t, text: dress(t.text, t.a, t.b, to, w) };
}

export function TypeIn({ typing, n, place, input, onChange, onDone }: { typing: Typing; n: VectorNode; /** the shape's own space to the stage */ place: VectorMatrix; input: RefObject<HTMLTextAreaElement | null>; onChange(t: Typing): void; onDone(): void }) {
  const { text: t, a, b } = typing;
  const lines = useMemo(() => layText(t, n.w, n.h), [t, n.w, n.h]);
  const past = useRef<Step[]>([]);
  const ahead = useRef<Step[]>([]);
  const last = useRef<{ at: number; kind: string }>({ at: 0, kind: "" });
  /** how far along the line ↑ and ↓ started from */
  const along = useRef<number | null>(null);

  useEffect(() => input.current?.focus({ preventScroll: true }), [input]);
  // the box the keys go to follows what is selected, whoever selected it
  useLayoutEffect(() => {
    const el = input.current;
    if (el && (el.selectionStart !== a || el.selectionEnd !== b)) el.setSelectionRange(a, b, typing.back ? "backward" : "forward");
  });
  // and a key that moves its caret moves the drawn one, while it is held down too
  const moved = useRef(() => {});
  moved.current = () => {
    const el = input.current;
    if (!el || document.activeElement !== el || el.value !== t.chars || (el.selectionStart === a && el.selectionEnd === b)) return;
    along.current = null;
    onChange({ ...typing, a: el.selectionStart, b: el.selectionEnd, back: el.selectionDirection === "backward", next: undefined });
  };
  useEffect(() => {
    const on = () => moved.current();
    document.addEventListener("selectionchange", on);
    return () => document.removeEventListener("selectionchange", on);
  }, []);
  // a change of look, from the panel or a key, is a step of its own to undo
  const seen = useRef(t);
  useEffect(() => {
    if (seen.current !== t && seen.current.chars === t.chars) keep({ text: seen.current, a, b }, "look");
    seen.current = t;
  });

  const keep = (s: Step, kind: string) => {
    const now = performance.now();
    // a word at a time, not a letter
    if (kind === "look" || kind !== last.current.kind || now - last.current.at > 900) past.current.push(s);
    last.current = { at: now, kind };
    ahead.current = [];
  };
  const go = (from: Step[], to: Step[]) => {
    const s = from.pop();
    if (!s) return;
    to.push({ text: t, a, b });
    last.current = { at: 0, kind: "" };
    seen.current = s.text;
    onChange({ ...typing, ...s, back: undefined, next: undefined });
  };
  const typed = (el: HTMLTextAreaElement) => {
    const text = retype(t, el.value, { caret: el.selectionEnd, look: typing.next, w: n.w });
    if (text !== t) keep({ text: t, a, b }, el.value.length < t.chars.length ? "less" : /\s/.test(el.value[el.selectionEnd - 1] ?? "") ? `space ${el.selectionEnd}` : "more");
    seen.current = text;
    along.current = null;
    onChange({ ...typing, text, a: el.selectionStart, b: el.selectionEnd, back: undefined, next: undefined });
  };
  /** the moving end put somewhere else: with Shift the other end stays */
  const to = (i: number, shift: boolean) => {
    const still = typing.back ? b : a;
    onChange({ ...typing, a: shift ? Math.min(still, i) : i, b: shift ? Math.max(still, i) : i, back: shift && i < still, next: undefined });
  };
  const key = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // the grid under it has the same keys
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    const did = (() => {
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (e.key === "Escape" || (e.key === "Enter" && mod)) return onDone(), true;
      const f = formatKey(e);
      if (f) return onChange(format(typing, f, n.w)), true;
      if (mod && k === "z") return e.shiftKey ? go(ahead.current, past.current) : go(past.current, ahead.current), true;
      // all of them, whether or not the window around this has a menu that says so
      if (mod && k === "a") return onChange({ ...typing, a: 0, b: t.chars.length, back: undefined, next: undefined }), true;
      if (mod && k === "y") return go(ahead.current, past.current), true;
      // the lines are the drawing's, not the box's: up, down and the ends of a line go by what is drawn
      const head = typing.back ? a : b;
      const { line, x } = caretAt(t, lines, head, n.w);
      const step = e.altKey || mod ? 0 : e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
      if (step) {
        along.current ??= x;
        const next = lines[line + step];
        to(next ? indexOn(t, next, along.current, n.w) : step < 0 ? 0 : t.chars.length, e.shiftKey);
        return true;
      }
      along.current = null;
      const start = e.key === "Home" || (IS_MAC && e.metaKey && e.key === "ArrowLeft");
      const end = e.key === "End" || (IS_MAC && e.metaKey && e.key === "ArrowRight");
      if ((start || end) && !(e.ctrlKey && !IS_MAC)) return to(start ? lines[line]!.from : lines[line]!.end, e.shiftKey), true;
      return false;
    })();
    if (did) e.preventDefault();
  };

  // near the caret, so another script's own window opens beside it
  const spot = caretAt(t, lines, b, n.w);
  const [left, top] = through(place, spot.x, lines[spot.line]!.top);
  return (
    <textarea
      ref={input}
      className="vector-typing"
      aria-label="Words"
      data-vector-typing
      data-own-esc
      value={t.chars}
      wrap="off"
      spellCheck={false}
      autoCapitalize="off"
      onChange={(e) => typed(e.currentTarget)}
      onKeyDown={key}
      onKeyUp={() => moved.current()}
      onPointerDown={(e) => e.stopPropagation()}
      style={{ transform: `translate(max(0px, min(${Math.round(left)}px, 100cqw - 2px)), max(0px, min(${Math.round(top)}px, 100cqh - 24px)))` }}
    />
  );
}

/** the caret, or what is selected, over the drawn words */
export function TypeMarks({ typing, n, place, live }: { typing: Typing; n: VectorNode; place: VectorMatrix; /** the keys come here now */ live: boolean }) {
  const { a, b } = typing;
  // the shape's own words, which a slider being pulled may be changing
  const t = n.text!;
  const lines = useMemo(() => layText(t, n.w, n.h), [t, n.w, n.h]);
  const caret = caretAt(t, lines, b, n.w);
  const line = lines[caret.line]!;
  const { look } = lookOf(t, b, b);
  const size = typing.next?.size ?? look.size ?? t.size;
  // in the words' own colour, which stands out from whatever they are on: the accent doesn't, on a button of that colour
  const fill = n.fills?.find((f) => f.kind === "solid");
  const ink = look.color ?? (fill?.kind === "solid" ? fill.color : undefined);
  const [top, foot] = [Math.min(0, lines[0]!.top), Math.max(n.h, lines[lines.length - 1]!.top + lines[lines.length - 1]!.h)];
  return (
    <g transform={`matrix(${place.join(" ")})`} color={ink} data-vector-marks>
      <rect className="vector-words" x={0} y={top} width={n.w} height={foot - top} data-vector-words />
      {a !== b &&
        lines.map((l, i) => {
          if (a > l.to || b <= l.from) return null;
          const [from, to] = [alongOf(t, l, Math.max(a, l.from), n.w), alongOf(t, l, Math.min(b, l.end), n.w)];
          // a new line that is selected shows as a sliver past its end
          const past = b > l.to && t.chars[l.to] === "\n" ? t.size * 0.25 : 0;
          return to - from + past > 0 ? <rect key={i} className="vector-selected" x={from} y={l.top} width={to - from + past} height={l.h} /> : null;
        })}
      {a === b && <line key={`${b}.${t.chars.length}`} className="vector-caret" data-live={live || undefined} x1={caret.x} x2={caret.x} y1={line.y - size * 0.95} y2={line.y + size * 0.25} vectorEffect="non-scaling-stroke" data-vector-caret />}
    </g>
  );
}
