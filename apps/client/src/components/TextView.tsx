import { inkWords } from "../ink/surface";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { usePaperColor } from "../lib/cardPaper";
import { createPortal, flushSync } from "react-dom";
import { onLook } from "@foundation/ui";
import { MARK_TONES, TEXT_PX, type MarkTone, type TextFont, type TextFx, type TextList, type TextVoice } from "@foundation/protocol";
import { moveNote, removeNote, setTextLook, takeFreshNote, updateNoteText, type NoteMeta } from "../state/store";
import { getUi } from "../state/ui";
import { countRender } from "../state/renders";
import { ObjectFrame } from "./ObjectFrame";
import { EditHint } from "./EditHint";
import { MenuGlyph } from "./menuGlyphs";
import { useEnterToEdit } from "../lib/enterToEdit";
import { FLOWFORM } from "../backend/line";
import { CardButton, CardMore, CardPill } from "./CardChrome";
import { ExpandGlyph } from "./Fullscreen";
import { ChannelNubs } from "./ChannelNubs";
import { EmojiPicker } from "../chat/EmojiPicker";
import { FONT_LABEL, INK_LABEL, LIST_LABEL, VOICE_LABEL } from "./textFormat";
import "./text-view.css";
import "./format-menus.css";

/** text set under this is a bar once its section is drawn small, on Foundation Beta (far-detail.css) */
const FAR_SMALL_TEXT = 28;

interface Props {
  note: NoteMeta;
  pos: { x: number; y: number };
  isActive: boolean;
  getScale(): number;
}

/** what each effect is called in its menu */
export const FX_LABEL: Record<TextFx, string> = {
  wave: "Wave",
  rise: "Rise",
  shimmer: "Shimmer",
  type: "Typewriter",
  sparkle: "Sparkle",
  embers: "Embers",
  confetti: "Confetti",
};
const PARTICLE_FX = new Set<TextFx>(["sparkle", "embers", "confetti"]);

/** the words' letters, an emoji (or a family of them) kept whole */
function graphemes(s: string): string[] {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter;
  if (!Seg) return [...s];
  return [...new Seg(undefined, { granularity: "grapheme" }).segment(s)].map((g) => g.segment);
}

/** an emoji letter: painted in its own colours even where the words' ink is a clipped gradient (shimmer) */
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

function Runs({ letters, fx }: { letters: string[]; fx: TextFx | null }) {
  // Explicit breaks stay in the text flow, outside the animated inline blocks.
  if (fx && fx !== "shimmer") return letters.map((g, i) =>
    g === "\n" ? g : (
      <span key={i} className="text-letter" style={{ ["--i" as string]: i, ["--n" as string]: letters.length }} aria-hidden>
        {g === " " ? " " : g}
      </span>
    ),
  );
  // Each emoji gets its own span so shimmer's clipped gradient doesn't turn it into a silhouette.
  const out: (string | { e: string })[] = [];
  for (const g of letters) {
    if (EMOJI.test(g)) out.push({ e: g });
    else if (typeof out[out.length - 1] === "string") out[out.length - 1] += g;
    else out.push(g);
  }
  return <>{out.map((r, i) => (typeof r === "string" ? r : <span key={i} className="text-emoji">{r.e}</span>))}</>;
}

/**
 * The words' ink, read from the type itself (a canvas set in the same face): how far the letters rise above their
 * baseline and fall below it, and how far past their start and end they reach. The box hugs this, not the line's
 * box, whose leading would leave a band above the capitals and below the baseline.
 */
let inkCtx: CanvasRenderingContext2D | null = null;
function inkOf(lines: string[], el: HTMLElement) {
  inkCtx ??= document.createElement("canvas").getContext("2d");
  if (!inkCtx) return null;
  const cs = getComputedStyle(el);
  inkCtx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  if ("letterSpacing" in inkCtx) (inkCtx as unknown as { letterSpacing: string }).letterSpacing = cs.letterSpacing;
  let ascent = inkCtx.measureText("H").actualBoundingBoxAscent;
  let descent = 0, left = 0, right = 0;
  for (const [i, line] of lines.entries()) {
    const m = inkCtx.measureText(line);
    if (i === 0) ascent = Math.max(ascent, m.actualBoundingBoxAscent);
    if (i === lines.length - 1) descent = Math.max(0, m.actualBoundingBoxDescent);
    left = Math.max(left, m.actualBoundingBoxLeft);
    right = Math.max(right, m.actualBoundingBoxRight);
  }
  return { ascent, descent, left, right };
}
/**
 * the air between the ink and its outline, as a share of the type's size, and the least of it (2026-12-20, Josh:
 * "the selector box around it is too cramped as well around the text box"; it was a tenth, 3 px at least)
 */
const TEXT_AIR = 0.28;
const TEXT_AIR_MIN = 8;
/** Texts given a voice are set together (a headline over its sentence over a list), so they share one left edge */
const VOICE_AIR = 12;
const airOf = (px: number, voice?: TextVoice) => (voice ? VOICE_AIR : Math.max(TEXT_AIR_MIN, Math.round(px * TEXT_AIR)));
/** room past the last letter for the caret, as a share of the type's size */
const FIELD_SPILL = 0.1;

/** a list's dots or numbers, a line each, in a column of their own beside the words */
function Marks({ list, n, at }: { list: TextList; n: number; at?: Ref<HTMLSpanElement> }) {
  return (
    <span ref={at} className="text-marks" data-list={list} aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <span key={i}>{list === "number" ? `${i + 1}.` : "•"}</span>
      ))}
    </span>
  );
}

const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A Text shares its words through noteText. Explicit breaks set the lines. Pulling a corner or an edge
 * scales the type while keeping those breaks in place.
 * The selection pill formats (face, colour, list) and inserts emoji. More holds effects and background options.
 */
export const TextView = memo(function TextView({ note, pos, isActive, getScale }: Props) {
  countRender("TextView");
  const paper = usePaperColor(!!note.paper);
  const canWrite = getUi().role !== "viewer";
  const px = note.px ?? TEXT_PX;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note.text);
  const input = useRef<HTMLTextAreaElement>(null);
  const twin = useRef<HTMLSpanElement>(null);
  const marks = useRef<HTMLSpanElement>(null);
  const baseline = useRef<HTMLElement>(null);
  const lastBaseline = useRef<HTMLElement>(null);
  const caret = useRef<number | null>(null);
  const [picker, setPicker] = useState<HTMLElement | null>(null);
  const [fxMenu, setFxMenu] = useState<HTMLElement | null>(null);
  const [fmtMenu, setFmtMenu] = useState<HTMLElement | null>(null);
  const list = note.list;
  // the effect plays again when it's chosen (a typewriter types its words out again)
  const [replay, setReplay] = useState(0);

  // a new Text: its maker's caret goes in it
  useEffect(() => {
    if (canWrite && takeFreshNote(note.id)) setEditing(true);
  }, [note.id, canWrite]);
  // someone else's typing lands while this one isn't writing
  useEffect(() => {
    if (!editing) setDraft(note.text);
  }, [note.text, editing]);
  useEffect(() => {
    if (!editing) return;
    const el = input.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const at = caret.current ?? el.value.length;
    el.setSelectionRange(at, at);
    caret.current = null;
  }, [editing]);

  const shown = (editing ? draft : note.text) || "Text";
  const lines = useMemo(() => shown.split("\n"), [shown]);
  // its box hugs its words' ink (2026-12-12, Josh: "The text object doesn't outline the actual text well, and
  // doesn't grow when you add text"): the advance is measured from a twin set in the same type, the rise and fall
  // of the letters from the type itself (inkOf), and the line is set inside so its ink sits TEXT_AIR from each edge
  const [box, setBox] = useState({ w: note.w, h: note.h, top: 0, left: 0, adv: note.w });
  useLayoutEffect(() => {
    const el = twin.current;
    const base = baseline.current;
    const last = lastBaseline.current;
    if (!el || !base || !last) return;
    const measure = () => {
      const ink = inkOf(lines, el);
      const air = airOf(px, note.voice);
      const adv = Math.ceil(el.offsetWidth);
      const column = marks.current?.offsetWidth ?? 0;
      // Marks on the first and last baselines keep even a trailing empty line in the box.
      const line = base.offsetTop;
      const ascent = ink ? ink.ascent : line;
      const descent = ink ? ink.descent : Math.max(0, el.offsetHeight - last.offsetTop);
      const left = ink && !column ? ink.left : 0;
      const w = Math.ceil(left + column + Math.max(adv, ink ? ink.right : adv)) + air * 2;
      const h = Math.ceil(ascent + last.offsetTop - line + descent) + air * 2;
      // set inside its 1 px edge
      const next = { w, h, top: Math.round(air - 1 + ascent - line), left: Math.round(air - 1 + left), adv };
      setBox((b) => (b.w === next.w && b.h === next.h && b.top === next.top && b.left === next.left && b.adv === next.adv ? b : next));
    };
    measure();
    // the face may still be on its way: measured again once it has come
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    fonts?.addEventListener?.("loadingdone", measure);
    return () => fonts?.removeEventListener?.("loadingdone", measure);
  }, [lines, px, note.font, note.voice, list]);
  // the section's flow reads `w` and `h`: whoever is writing in it (or just sized it) keeps them up to date, so the
  // cards around it make room as it grows
  const mine = useRef(false);
  useEffect(() => {
    if (!canWrite || !(editing || mine.current)) return;
    if (Math.abs(note.w - box.w) > 1 || Math.abs(note.h - box.h) > 1) setTextLook(note.id, { w: box.w, h: box.h });
    else mine.current = false;
  }, [box, note.id, note.w, note.h, canWrite, editing]);

  const write = (text: string) => {
    setDraft(text);
    mine.current = true;
    updateNoteText(note.id, text);
  };
  const done = () => setEditing(false);
  useEnterToEdit(!FLOWFORM && canWrite && isActive && !editing && !fmtMenu && !fxMenu && !picker, () => setEditing(true));

  // pulling the corner or an edge scales the words (the box follows them), as a slide's text box does
  const onResize = (dw: number, dh: number) => {
    const rw = dw ? (box.w + dw) / box.w : 1;
    const rh = dh ? (box.h + dh) / box.h : 1;
    const k = Math.abs(rh - 1) >= Math.abs(rw - 1) ? rh : rw;
    if (!(k > 0) || k === 1) return;
    mine.current = true;
    setTextLook(note.id, { px: (note.px ?? TEXT_PX) * k });
  };

  const insertEmoji = (char: string) => {
    const el = input.current;
    const base = editing ? draft : note.text;
    const at = editing && el ? (el.selectionStart ?? base.length) : base.length;
    const end = editing && el ? (el.selectionEnd ?? at) : at;
    const next = base.slice(0, at) + char + base.slice(end);
    const after = at + char.length;
    if (!editing) {
      write(next);
      caret.current = after;
      setEditing(true);
      return;
    }
    // the caret goes after it at once: put there a frame later, it jumped back over what had been typed meanwhile
    flushSync(() => write(next));
    input.current?.setSelectionRange(after, after);
  };

  // a face or a list changes its box: whoever chose it keeps its size up to date
  const format = (look: { px?: number; paper?: boolean; font?: TextFont | null; voice?: TextVoice | null; ink?: MarkTone | null; list?: TextList | null }) => {
    mine.current = true;
    setTextLook(note.id, look);
  };

  const letters = useMemo(() => graphemes(note.text), [note.text]);
  const letterFx = note.fx && !PARTICLE_FX.has(note.fx) ? note.fx : null;
  const particles = note.fx && PARTICLE_FX.has(note.fx) ? (note.fx as keyof typeof KINDS) : null;

  return (
    <ObjectFrame
      id={note.id}
      title={note.name}
      pos={pos}
      width={box.w}
      float={note.float}
      isActive={isActive || editing}
      getScale={getScale}
      onMove={(x, y) => moveNote(note.id, x, y)}
      onResize={canWrite ? onResize : undefined}
      onRemove={() => removeNote(note.id)}
      onOpen={canWrite && !editing ? () => setEditing(true) : undefined}
      chrome="icons"
      primary={canWrite && (
        <>
          <CardButton className="text-format-btn" label="Format: font, colour, list" aria-haspopup="menu" aria-expanded={!!fmtMenu} onClick={(e) => setFmtMenu(fmtMenu ? null : e.currentTarget)}>
            <span className="text-format-glyph" aria-hidden>Aa</span>
          </CardButton>
          <CardButton className="text-emoji-btn" label="Add an emoji" onClick={(e) => setPicker(picker ? null : e.currentTarget)}>
            ☺
          </CardButton>
        </>
      )}
      moreItems={(button) => canWrite ? [
        { icon: "✦", label: "Effect", sub: note.fx ? FX_LABEL[note.fx] : undefined, action: () => setFxMenu(button) },
        { mark: note.paper ? "hideBack" : "showBack", icon: "▭", label: note.paper ? "Hide the background" : "Show the background", action: () => setTextLook(note.id, { paper: !note.paper }) },
      ] : []}
      bodyClass="text-body"
      overlay={
        <>
          <ChannelNubs id={note.id} />
          {canWrite && !FLOWFORM && !editing && <EditHint below />}
        </>
      }
      cardClass={"text-card" + (note.paper ? " has-paper" : "") + (editing ? " is-editing" : "") + (!note.text && !editing ? " is-empty" : "")}
      data={{ text: note.id, ...(paper && { "card-paper": paper }) }}
    >
      <div
        // letters that move by themselves are the page's at every size
        ref={letterFx ? undefined : inkWords}
        className="text-inner"
        data-font={note.font}
        data-voice={note.voice}
        data-ink={note.ink}
        data-far-small={px < FAR_SMALL_TEXT ? "" : undefined}
        style={{ ["--text-px" as string]: `${px}px`, height: box.h - 2 }}
        data-tip={canWrite && !note.text && !editing ? "Double-click to write" : undefined}
      >
        <span className="text-sizer" aria-hidden>
          {list && <Marks list={list} n={lines.length} at={marks} />}
          <span ref={twin} className="text-twin">
            <i ref={baseline} className="text-baseline" />
            {shown}
            <i ref={lastBaseline} className="text-baseline" />
          </span>
        </span>
        <div className="text-line" style={{ top: box.top, left: box.left }}>
        {list && <Marks list={list} n={lines.length} />}
        {editing ? (
          <textarea
            ref={input}
            className="text-field"
            rows={lines.length}
            wrap="off"
            style={{ width: box.adv + Math.ceil(px * FIELD_SPILL), height: `calc(${lines.length}lh + ${FIELD_SPILL}em)` }}
            value={draft}
            aria-label={`${note.name}: its words`}
            spellCheck={false}
            placeholder="Text"
            onChange={(e) => write(e.target.value)}
            onPointerDown={(e) => e.stopPropagation()}
            onBlur={(e) => {
              // a press on its own format or emoji button, or what they open, keeps it open
              if ((e.relatedTarget as Element | null)?.closest?.(".text-format-btn, .text-emoji-btn, .chat-emoji-picker, .text-fx-menu")) return;
              if (picker || fmtMenu) return;
              done();
            }}
            onKeyDown={(e) => {
              // the grid's one-key shortcuts stand down while typing
              e.stopPropagation();
              if (e.nativeEvent.isComposing) return;
              if ((e.key === "Enter" && (e.metaKey || e.ctrlKey)) || e.key === "Escape") {
                e.preventDefault();
                done();
              }
            }}
          />
        ) : (
          <span key={replay} className={"text-words" + (letterFx ? ` fx-${letterFx}` : "")} data-fx={note.fx} aria-label={note.text || undefined}>
            {!note.text ? (
              <span className="text-placeholder">{canWrite ? "Text" : ""}</span>
            ) : (
              <Runs letters={letters} fx={letterFx} />
            )}
          </span>
        )}
        </div>
        {particles && <Particles kind={particles} id={note.id} px={px} />}
      </div>
      {picker && (
          <EmojiPicker
            anchor={picker}
            className="text-emoji-picker"
            onPick={(c) => {
              insertEmoji(c);
              setPicker(null);
            }}
            onClose={() => setPicker(null)}
          />
        )}
      {fmtMenu &&
        createPortal(
          <TextPop anchor={fmtMenu} label="Format" onClose={() => setFmtMenu(null)}>
            {FLOWFORM ? (
              <FormatRows font={note.font} voice={note.voice} onVoice={(voice) => format({ voice })} ink={note.ink} list={list} onFont={(font) => format({ font })} onInk={(ink) => format({ ink })} onList={(to) => format({ list: to })} />
            ) : (
              <FormatSheet font={note.font} voice={note.voice} px={px} ink={note.ink} list={list} paper={note.paper} onLook={format} />
            )}
          </TextPop>,
          document.body,
        )}
      {fxMenu &&
        createPortal(
          <TextPop anchor={fxMenu} label="Effect" onClose={() => setFxMenu(null)}>
            <FxRows
              current={note.fx}
              onPick={(fx) => {
                setTextLook(note.id, { fx });
                setReplay((r) => r + 1);
                setFxMenu(null);
              }}
            />
          </TextPop>,
          document.body,
        )}
    </ObjectFrame>
  );
});

/** A small menu a Text's pill opens (Format, Effect). It flips up near the bottom of the window. */
function TextPop({ anchor, label, onClose, children }: { anchor: HTMLElement; label: string; onClose(): void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const a = anchor.getBoundingClientRect();
    const w = box.current?.offsetWidth ?? 200;
    const h = box.current?.offsetHeight ?? 0;
    const top = a.bottom + 8 + h <= innerHeight - 8 ? a.bottom + 8 : Math.max(8, a.top - h - 8);
    setAt({ left: Math.max(8, Math.min(a.left, innerWidth - w - 8)), top });
  }, [anchor]);
  useLayoutEffect(() => {
    if (at) box.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
  }, [at]);
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as Element;
      // its own button closes it with the click
      if (!box.current?.contains(t) && !anchor.contains(t)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        anchor.focus({ preventScroll: true });
      }
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [anchor, onClose]);
  return (
    <div ref={box} className="text-fx-menu" role="menu" aria-label={label} style={at ? { left: at.left, top: at.top } : { visibility: "hidden" }} onPointerDown={(e) => e.stopPropagation()}>
      {children}
    </div>
  );
}

/** the Format menu: the face, the colour, and whether it is a list (the menu, and #/design's still copy of it) */
export function FormatRows({ font, voice, onVoice, ink, list, onFont, onInk, onList }: { font?: TextFont; voice?: TextVoice; onVoice?(v: TextVoice | null): void; ink?: MarkTone; list?: TextList; onFont?(f: TextFont | null): void; onInk?(t: MarkTone | null): void; onList?(l: TextList | null): void }) {
  return (
    <>
      <div className="text-fx-eyebrow">Font</div>
      <div className="text-format-faces" role="group" aria-label="Font">
        {FONT_LABEL.map(([f, name]) => (
          <button key={name} type="button" role="menuitemradio" aria-checked={(font ?? null) === f} className={"text-format-face" + ((font ?? null) === f ? " is-on" : "")} data-font={f ?? undefined} onClick={() => onFont?.(f)}>
            <span className="text-format-sample" aria-hidden>
              Ag
            </span>
            <span className="text-format-name">{name}</span>
          </button>
        ))}
      </div>
      <div className="text-fx-eyebrow">Voice</div>
      <div className="text-format-lists" role="group" aria-label="Voice">
        {VOICE_LABEL.map(([v, name]) => (
          <button key={name} type="button" role="menuitemradio" aria-checked={(voice ?? null) === v} className={"text-format-list" + ((voice ?? null) === v ? " is-on" : "")} onClick={() => onVoice?.(v)}>
            {name}
          </button>
        ))}
      </div>
      <div className="text-fx-eyebrow">Colour</div>
      <div className="fmt-swatches text-format-inks" role="group" aria-label="Colour">
        <button type="button" className={"fmt-swatch is-none" + (!ink ? " is-on" : "")} aria-pressed={!ink} aria-label="Colour: ink" data-tip="Ink" onClick={() => onInk?.(null)} />
        {MARK_TONES.map((t) => (
          <button key={t} type="button" className={"fmt-swatch is-ink" + (ink === t ? " is-on" : "")} data-tone={t} aria-pressed={ink === t} aria-label={`Colour: ${INK_LABEL[t]}`} data-tip={INK_LABEL[t]} onClick={() => onInk?.(t)} />
        ))}
      </div>
      <div className="text-fx-eyebrow">List</div>
      <div className="text-format-lists" role="group" aria-label="List">
        {LIST_LABEL.map(([l, name, glyph]) => (
          <button key={name} type="button" role="menuitemradio" aria-checked={(list ?? null) === l} className={"text-format-list" + ((list ?? null) === l ? " is-on" : "")} onClick={() => onList?.(l)}>
            <span aria-hidden>{glyph}</span>
            {name}
          </button>
        ))}
      </div>
    </>
  );
}

/** the sizes the menu offers, in px: a label, a line, the size a Text starts at, a headline, a banner */
const SIZES: [string, number][] = [["Small", 20], ["Medium", 32], ["Large", TEXT_PX], ["Larger", 80], ["Huge", 128]];

type Look = { px?: number; paper?: boolean; font?: TextFont | null; voice?: TextVoice | null; ink?: MarkTone | null; list?: TextList | null };

/** one part of the sheet: its name, what it is now, and the choices */
function FormatPart({ name, now, children }: { name: string; now: string; children: ReactNode }) {
  return (
    <section className="format-part">
      <div className="format-part-head">
        {name}
        <span>{now}</span>
      </div>
      <div className="format-choices" role="group" aria-label={name}>
        {children}
      </div>
    </section>
  );
}

const lineGlyph = { fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round", strokeLinejoin: "round" } as const;
/** a list as it will look: lines of words, each behind its mark */
function ListMark({ list }: { list: TextList | null }) {
  return (
    <svg viewBox="0 0 18 18" aria-hidden {...lineGlyph}>
      {list === null && <path d="M3 5h12M3 9h12M3 13h8" />}
      {list === "bullet" && <path d="M7.5 5H15M7.5 9H15M7.5 13H12M3.5 5h.01M3.5 9h.01M3.5 13h.01" />}
      {list === "bullet" && <path d="M3.5 5h.01M3.5 9h.01M3.5 13h.01" strokeWidth="2.6" />}
      {list === "number" && <path d="M8 5h7M8 9h7M8 13h4M2.8 4.2L4 3.4v3.4M2.8 10.2c0-1.4 2.2-1.4 2.2-.1 0 .9-2.2 1.7-2.2 2.9H5" />}
    </svg>
  );
}

/**
 * The Format sheet (2026-12-28, Josh: "the text box formatting menu is old and tired"): its face, size, voice, colour,
 * list and ground, each part under a line of its own, every choice drawn as what it gives. A choice is made at once and
 * the sheet stays, so one can be tried after another.
 */
export function FormatSheet({ font, voice, px = TEXT_PX, ink, list, paper, onLook }: { font?: TextFont; voice?: TextVoice; px?: number; ink?: MarkTone; list?: TextList; paper?: boolean; onLook?(look: Look): void }) {
  const named = <T,>(rows: readonly (readonly [T, string, ...unknown[]])[], v: T) => rows.find(([k]) => k === v)?.[1] ?? "";
  const size = SIZES.find(([, n]) => n === px)?.[0];
  const pick = (on: boolean, cls = "") => ({ type: "button" as const, role: "menuitemradio", "aria-checked": on, className: `format-choice${cls}${on ? " is-on" : ""}` });
  return (
    <>
      <FormatPart name="Font" now={named(FONT_LABEL, font ?? null)}>
        {FONT_LABEL.map(([f, name]) => (
          <button key={name} {...pick((font ?? null) === f, " text-format-face is-tall")} data-font={f ?? undefined} onClick={() => onLook?.({ font: f })}>
            <span className="text-format-sample" aria-hidden>
              Ag
            </span>
            <span className="text-format-name">{name}</span>
          </button>
        ))}
      </FormatPart>
      <FormatPart name="Size" now={size ?? `${Math.round(px)} px`}>
        {SIZES.map(([name, n], i) => (
          <button key={name} {...pick(px === n)} aria-label={`Size: ${name.toLowerCase()}`} data-tip={name} onClick={() => onLook?.({ px: n })}>
            <span className="format-size" data-step={i} aria-hidden>
              A
            </span>
          </button>
        ))}
      </FormatPart>
      <FormatPart name="Voice" now={named(VOICE_LABEL, voice ?? null)}>
        {VOICE_LABEL.map(([v, name]) => (
          <button key={name} {...pick((voice ?? null) === v, " text-format-list")} onClick={() => onLook?.({ voice: v })}>
            <span className="format-voice" data-voice={v ?? undefined}>
              {name}
            </span>
          </button>
        ))}
      </FormatPart>
      <FormatPart name="Colour" now={ink ? INK_LABEL[ink] : "Ink"}>
        {[null, ...MARK_TONES].map((t) => (
          <button key={t ?? "ink"} type="button" className={"format-ink" + ((ink ?? null) === t ? " is-on" : "")} data-tone={t ?? undefined} aria-pressed={(ink ?? null) === t} aria-label={`Colour: ${t ? INK_LABEL[t] : "ink"}`} data-tip={t ? INK_LABEL[t] : "Ink"} onClick={() => onLook?.({ ink: t })}>
            <span aria-hidden>A</span>
          </button>
        ))}
      </FormatPart>
      <FormatPart name="List" now={named(LIST_LABEL, list ?? null)}>
        {LIST_LABEL.map(([l, name]) => (
          <button key={name} {...pick((list ?? null) === l, " text-format-list")} aria-label={name} data-tip={name} onClick={() => onLook?.({ list: l })}>
            <ListMark list={l} />
          </button>
        ))}
      </FormatPart>
      <FormatPart name="Background" now={paper ? "Paper" : "None"}>
        {[false, true].map((on) => (
          <button key={String(on)} {...pick(!!paper === on)} aria-label={on ? "Background: paper" : "Background: none"} onClick={() => onLook?.({ paper: on })}>
            <MenuGlyph mark={on ? "showBack" : "hideBack"} />
          </button>
        ))}
      </FormatPart>
    </>
  );
}

/** the effect menu's rows: None, then the letters' and the particles' (the menu, and #/design's still copy of it) */
export function FxRows({ current, onPick }: { current?: TextFx; onPick?(fx: TextFx | null): void }) {
  const row = (fx: TextFx | null, label: string, hint: string) => (
    <button key={fx ?? "none"} type="button" role="menuitemradio" aria-checked={(current ?? null) === fx} className={"text-fx-row" + ((current ?? null) === fx ? " is-on" : "")} onClick={() => onPick?.(fx)}>
      <span className="text-fx-name">{label}</span>
      <span className="text-fx-hint">{hint}</span>
    </button>
  );
  return (
    <>
      {row(null, "None", "still")}
      <div className="text-fx-eyebrow">Letters</div>
      {row("wave", FX_LABEL.wave, "a swell runs along them")}
      {row("rise", FX_LABEL.rise, "each rises into place")}
      {row("shimmer", FX_LABEL.shimmer, "light passes over")}
      {row("type", FX_LABEL.type, "typed out, once")}
      <div className="text-fx-eyebrow">Particles</div>
      {row("sparkle", FX_LABEL.sparkle, "glints around it")}
      {row("embers", FX_LABEL.embers, "rise from it")}
      {row("confetti", FX_LABEL.confetti, "falls over it")}
    </>
  );
}

/**
 * A Text held still, for #/design: the grid's own markup (ObjectFrame's, chrome "icons") and the same letters and
 * particles, with nothing that writes.
 */
export function TextSpecimen({ text, px = TEXT_PX, fx, font, voice, ink, list, paper, active, editing }: { text: string; px?: number; fx?: TextFx; font?: TextFont; voice?: TextVoice; ink?: MarkTone; list?: TextList; paper?: boolean; active?: boolean; editing?: boolean }) {
  const letters = useMemo(() => graphemes(text), [text]);
  const letterFx = fx && !PARTICLE_FX.has(fx) ? fx : null;
  const particles = fx && PARTICLE_FX.has(fx) ? (fx as keyof typeof KINDS) : null;
  return (
    <div className="frame-anchor chrome-icons chrome-demo oncall-static">
      <div className={"frame-card text-card" + (active ? " ctx-active" : "") + (paper ? " has-paper" : "") + (editing ? " is-editing" : "")}>
        <div className="frame-body text-body">
          <div className="text-inner" data-font={font} data-voice={voice} data-ink={ink} data-far-small={px < FAR_SMALL_TEXT ? "" : undefined} style={{ ["--text-px" as string]: `${px}px`, padding: airOf(px, voice) }}>
            <div className="text-specimen-line">
            {list && <Marks list={list} n={text.split("\n").length} />}
            {editing ? (
              <textarea className="text-field" readOnly value={text} aria-label="A Text's words" rows={text.split("\n").length} wrap="off" />
            ) : (
              <span className={"text-words" + (letterFx ? ` fx-${letterFx}` : "")} aria-label={text}>
                <Runs letters={letters} fx={letterFx} />
              </span>
            )}
            </div>
            {particles && <Particles kind={particles} id="design" px={px} />}
          </div>
        </div>
        {active && (
          <CardPill full={<CardButton label="Full screen"><ExpandGlyph /></CardButton>}>
            <CardButton className="text-format-btn" label="Format: font, colour, list">
              <span className="text-format-glyph" aria-hidden>Aa</span>
            </CardButton>
            <CardButton className="text-emoji-btn" label="Add an emoji">☺</CardButton>
            <CardMore />
          </CardPill>
        )}
        <div className="map-resize" data-tip="Resize" />
      </div>
    </div>
  );
}

interface P {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  c: number;
  spin: number;
  a: number;
}

/** how many of each, and how they move */
const KINDS = {
  sparkle: { n: 36, gravity: 0, drag: 0.96 },
  embers: { n: 44, gravity: -0.035, drag: 0.985 },
  confetti: { n: 64, gravity: 0.05, drag: 0.99 },
} as const;

/** the colours a token resolves to now (a canvas can't read `var()`) */
function resolveColors(el: HTMLElement, kind: keyof typeof KINDS): string[] {
  const names =
    kind === "sparkle"
      ? ["--color-pulse", "--color-warn", "--color-frost"]
      : kind === "embers"
        ? ["--color-warn", "--color-bad", "--viz-3"]
        : ["--viz-1", "--viz-2", "--viz-3", "--viz-4", "--viz-5", "--viz-6", "--viz-7", "--viz-8"];
  const was = el.style.color;
  const out = names.map((n) => {
    el.style.color = `var(${n})`;
    return getComputedStyle(el).color;
  });
  el.style.color = was;
  return out;
}

/**
 * Particles around a Text: drawn on a canvas that runs past the words on every side. They shy from the pointer and
 * bounce off the other cards in the section (read every half second). The loop runs only while the Text is on screen
 * and the window is shown, and not at all for someone who asked for less motion.
 */
function Particles({ kind, id, px }: { kind: keyof typeof KINDS; id: string; px: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || reducedMotion()) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const spec = KINDS[kind];
    let colors = resolveColors(cv, kind);
    const offLook = onLook(() => (colors = resolveColors(cv, kind)));
    let W = 0;
    let H = 0;
    let dpr = 1;
    const fit = () => {
      dpr = Math.min(2, devicePixelRatio || 1);
      W = cv.offsetWidth;
      H = cv.offsetHeight;
      cv.width = Math.max(1, Math.round(W * dpr));
      cv.height = Math.max(1, Math.round(H * dpr));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(cv);
    // the words' own box inside the canvas (the canvas runs a margin past them)
    const inner = () => {
      const m = parseFloat(getComputedStyle(cv).getPropertyValue("--fx-pad")) || 0;
      return { x: m, y: m, w: Math.max(1, W - 2 * m), h: Math.max(1, H - 2 * m) };
    };
    const ps: P[] = [];
    const spawn = (p?: P): P => {
      const b = inner();
      const q = p ?? ({} as P);
      q.c = Math.floor(Math.random() * colors.length);
      q.spin = (Math.random() - 0.5) * 0.3;
      q.a = Math.random() * Math.PI * 2;
      q.life = 0;
      if (kind === "sparkle") {
        q.x = b.x + Math.random() * b.w;
        q.y = b.y + Math.random() * b.h;
        q.vx = (Math.random() - 0.5) * 0.6;
        q.vy = (Math.random() - 0.5) * 0.6;
        q.max = 50 + Math.random() * 70;
        q.size = Math.max(2, px * (0.04 + Math.random() * 0.06));
      } else if (kind === "embers") {
        q.x = b.x + Math.random() * b.w;
        q.y = b.y + b.h * (0.4 + Math.random() * 0.6);
        q.vx = (Math.random() - 0.5) * 0.5;
        q.vy = -0.3 - Math.random() * 0.8;
        q.max = 80 + Math.random() * 80;
        q.size = Math.max(1.5, px * (0.02 + Math.random() * 0.04));
      } else {
        q.x = Math.random() * W;
        q.y = -10 - Math.random() * H * 0.5;
        q.vx = (Math.random() - 0.5) * 1.2;
        q.vy = 0.5 + Math.random() * 1.2;
        q.max = 160 + Math.random() * 120;
        q.size = Math.max(3, px * (0.06 + Math.random() * 0.06));
      }
      return q;
    };
    for (let i = 0; i < spec.n; i++) {
      const p = spawn();
      p.life = Math.random() * p.max; // already under way
      ps.push(p);
    }

    // the pointer, and the other cards, in the canvas's own pixels (the grid's zoom undone)
    let pointer: { x: number; y: number } | null = null;
    const onMove = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      const k = r.width / Math.max(1, W);
      const x = (e.clientX - r.left) / k;
      const y = (e.clientY - r.top) / k;
      pointer = x > -80 && y > -80 && x < W + 80 && y < H + 80 ? { x, y } : null;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    let others: { x: number; y: number; w: number; h: number }[] = [];
    let othersAt = 0;
    const readOthers = () => {
      const r = cv.getBoundingClientRect();
      const k = r.width / Math.max(1, W);
      const scope = cv.closest(".section-content, [data-text-stage]") ?? document;
      others = [];
      scope.querySelectorAll<HTMLElement>(".frame-anchor").forEach((a) => {
        if (a.dataset.text === id || a.contains(cv)) return;
        const c = (a.querySelector(".frame-card") ?? a).getBoundingClientRect();
        if (c.right < r.left || c.left > r.right || c.bottom < r.top || c.top > r.bottom) return;
        others.push({ x: (c.left - r.left) / k, y: (c.top - r.top) / k, w: c.width / k, h: c.height / k });
      });
    };

    let raf = 0;
    let shown = true;
    const io = new IntersectionObserver(([e]) => {
      shown = e.isIntersecting;
      if (shown && !raf && !document.hidden) raf = requestAnimationFrame(tick);
    });
    io.observe(cv);
    const onVis = () => {
      if (!document.hidden && shown && !raf) raf = requestAnimationFrame(tick);
    };
    document.addEventListener("visibilitychange", onVis);

    function tick(t: number) {
      raf = 0;
      if (!shown || document.hidden || !ctx) return;
      if (t - othersAt > 500) {
        othersAt = t;
        readOthers();
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      for (const p of ps) {
        p.life++;
        if (p.life > p.max || p.y > H + 20 || p.y < -40 || p.x < -40 || p.x > W + 40) {
          spawn(p);
          continue;
        }
        // shy from the pointer
        if (pointer) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const d2 = dx * dx + dy * dy;
          const R = Math.max(60, px * 1.2);
          if (d2 < R * R && d2 > 0.01) {
            const d = Math.sqrt(d2);
            const f = ((R - d) / R) * 0.9;
            p.vx += (dx / d) * f;
            p.vy += (dy / d) * f;
          }
        }
        p.vy += spec.gravity;
        if (kind === "sparkle") {
          p.vx += (Math.random() - 0.5) * 0.08;
          p.vy += (Math.random() - 0.5) * 0.08;
        } else if (kind === "embers") p.vx += Math.sin((p.life + p.a * 30) * 0.05) * 0.02;
        p.vx *= spec.drag;
        p.vy *= spec.drag;
        const nx = p.x + p.vx;
        const ny = p.y + p.vy;
        // bounce off the cards beside it
        for (const o of others) {
          if (nx > o.x && nx < o.x + o.w && ny > o.y && ny < o.y + o.h) {
            const wasIn = (x: number, y: number) => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h;
            if (!wasIn(p.x, ny)) p.vy = -p.vy * 0.7;
            else if (!wasIn(nx, p.y)) p.vx = -p.vx * 0.7;
            else (p.vx = -p.vx), (p.vy = -p.vy);
            break;
          }
        }
        p.x += p.vx;
        p.y += p.vy;
        p.a += p.spin;
        const k = p.life / p.max;
        const alpha = kind === "confetti" ? Math.min(1, (1 - k) * 3) : Math.sin(Math.PI * k);
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.fillStyle = colors[p.c % colors.length];
        if (kind === "sparkle") {
          // a four-pointed glint
          const s = p.size * (0.6 + 0.4 * Math.sin(Math.PI * k));
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.a * 0.2);
          ctx.beginPath();
          ctx.moveTo(0, -s);
          ctx.quadraticCurveTo(0, 0, s, 0);
          ctx.quadraticCurveTo(0, 0, 0, s);
          ctx.quadraticCurveTo(0, 0, -s, 0);
          ctx.quadraticCurveTo(0, 0, 0, -s);
          ctx.fill();
          ctx.restore();
        } else if (kind === "embers") {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1 - k * 0.6), 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.a);
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, (p.size / 2) * Math.abs(Math.cos(p.a * 1.7)) + 1);
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      offLook();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [kind, id, px]);
  return <canvas ref={ref} className={`text-particles is-${kind}`} aria-hidden style={{ ["--fx-pad" as string]: `${Math.round(Math.max(40, px * 0.9))}px` }} />;
}
