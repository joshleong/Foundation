/**
 * The emoji picker: a field that finds by name or word, the groups as tabs, what this person uses most, then every
 * emoji this system can draw (chat/emojiSet.ts, loaded as it opens), and at its foot the one under the pointer with
 * its name, and the skin tone. Raised paper, pane radius; a press outside or Esc puts it away.
 *
 * The keys never leave the field: arrows move through the cells, Enter takes the marked one (or the first found).
 * Only the rows in view are in the page, so two thousand emoji open and scroll as eighty do.
 *
 * Where a server takes only some emoji (`only`: flowform-server's 100 reactions), and on the Flowform line, it is the
 * small curated set in its groups, as it was.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { FLOWFORM } from "../backend/line";
import { EMOJI_GROUPS, loadRecents, matchEmoji, saveRecent, type Emoji } from "./emoji";
import { emojiUses, noteUse, oftenUsed, setEmojiTone, useEmojiSet, useEmojiTone } from "./emojiUse";
import { getUi } from "../state/ui";
import { companyEmojiHere, loadCompanyEmoji, offered, useCompanyEmoji } from "./companyEmoji";
import { searchCompanyEmoji } from "./companyEmojiText";
import { CompanyEmojiDialog } from "./CompanyEmojiDialog";
import { EmojiMark } from "./EmojiMark";
import { useAway, usePlaced } from "./placed";
import "./emoji-picker.css";
import "./media.css";

export interface EmojiPickerProps {
  onPick(char: string): void;
  /** by Esc ("key") or a press outside it ("away") */
  onClose(how: "key" | "away"): void;
  className?: string;
  /** the button it hangs from: the picker then lives on the page (chat/placed.ts), not in the message */
  anchor?: HTMLElement | null;
  /** the emoji a server takes: the picker offers just those, any the curated set lacks under "More" */
  only?: readonly string[];
  /** where the company's own emoji are drawn (chat): they are offered, and can be added and removed from here */
  company?: boolean;
  /** the design page: it doesn't take the caret */
  still?: boolean;
}

export function EmojiPicker({ company, ...p }: EmojiPickerProps) {
  /** the company's emoji, being added to, in the picker's place: it comes back after it */
  const [ours, setOurs] = useState(false);
  if (ours) return <CompanyEmojiDialog onClose={() => setOurs(false)} />;
  return <Picker {...p} onOurs={company && companyEmojiHere() ? () => setOurs(true) : undefined} />;
}

function Picker({ onPick, onClose, className = "", anchor, only, still, onOurs }: Omit<EmojiPickerProps, "company"> & { onOurs?(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const at = usePlaced(box, anchor);
  /** the skin tones, open at the foot: Esc closes them first */
  const [tones, setTones] = useState(false);
  const inner = useCallback(() => (tones ? (setTones(false), true) : false), [tones]);
  useAway(box, onClose, anchor, inner);
  const small = !!only || FLOWFORM;
  // the caret goes to its field once it has its place: until then a hung one is hidden, and can't be given it
  const placed = !anchor || at;
  useEffect(() => {
    if (placed && !small && !still) box.current?.querySelector("input")?.focus({ preventScroll: true });
  }, [placed, small, still]);
  const picker = (
    <motion.div
      ref={box}
      className={`chat-emoji-picker${small ? "" : " is-full"}${anchor ? " is-on-page" : ""} ${className}`}
      initial={{ opacity: 0, y: 4, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 520, damping: 38 }}
      onKeyDown={(e) => e.stopPropagation()}
      role="dialog"
      aria-label="Pick an emoji"
    >
      {small ? <Curated only={only} onPick={onPick} onClose={onClose} /> : <Full onPick={onPick} tones={tones} setTones={setTones} onOurs={onOurs} />}
    </motion.div>
  );
  return anchor ? createPortal(picker, document.body) : picker;
}

// ---------------------------------------------------------------- the whole set

interface Cell {
  id: string;
  /** what is picked */
  char: string;
  name: string;
  label?: string;
}
type Row = { head: string; group: string; y: number; h: number } | { cells: Cell[]; first: number; group: string; y: number; h: number };

// the stylesheet sizes them (emoji-picker.css): the same numbers, there and here
const HEAD_H = 28;
/** a finger's cells are bigger, and one fewer to a row */
const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
const COLS = coarse ? 8 : 9;
const ROW_H = coarse ? 42 : 36;
const VIEW_H = ROW_H * 8;
const OVER = ROW_H * 8; // rows kept ready above and below the view
const HANDS = ["✋", "✋🏻", "✋🏼", "✋🏽", "✋🏾", "✋🏿"];
const TONE_NAMES = ["No skin tone", "Light", "Medium light", "Medium", "Medium dark", "Dark"];

function Full({ onPick, tones, setTones, onOurs }: { onPick(char: string): void; tones: boolean; setTones(on: boolean): void; /** opens the company's own; absent where they aren't drawn */ onOurs?(): void }) {
  const [q, setQ] = useState("");
  const [failed, setFailed] = useState(false);
  const set = useEmojiSet(true);
  const tone = useEmojiTone();
  /** as they were when it opened, so a cell never moves under the pointer */
  const [used] = useState(() => ({ often: oftenUsed(), uses: emojiUses() }));
  const field = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  /** the marked cell: by the arrows, or the pointer */
  const [mark, setMark] = useState(-1);
  useEffect(() => {
    // a chunk that never came (offline, an old page): the small set, and it is said
    if (set) return setFailed(false);
    const t = setTimeout(() => setFailed(true), 6000);
    return () => clearTimeout(t);
  }, [set]);

  const known = useCompanyEmoji();
  const own = useMemo(() => (onOurs ? offered(known) : []), [known, onOurs]);
  useEffect(() => {
    if (onOurs) void loadCompanyEmoji().catch(() => {});
    // once, as it opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const words = q.trim();
  const groups = useMemo((): Array<{ id: string; name: string; cells: Cell[] }> => {
    if (!set) {
      const cells = (words ? matchEmoji(words, 40) : EMOJI_GROUPS.flatMap((g) => g.emoji)).map((e) => ({ id: e.char, char: e.char, name: `:${e.names[0]}:` }));
      const often = words ? [] : used.often.slice(0, COLS * 2).map((c) => ({ id: `often ${c}`, char: c, name: c }));
      if (!words && !failed) return often.length ? [{ id: "often", name: "Frequently used", cells: often }] : [];
      return [...(often.length ? [{ id: "often", name: "Frequently used", cells: often }] : []), { id: "few", name: "", cells }];
    }
    const cell = (e: (typeof all)[number], from = ""): Cell => ({ id: `${from}${e.char}`, char: set.withTone(e, tone), name: `:${e.names[0]}:`, label: e.label });
    const { groups: here, all } = set.drawnHere();
    const ownCell = (e: { name: string; by: { name: string } }, from = "own"): Cell => ({ id: `${from} ${e.name}`, char: `:${e.name}:`, name: `added by ${e.by.name}`, label: `:${e.name}:` });
    if (words) return [{ id: "found", name: "", cells: [...searchCompanyEmoji(words, own).map((e) => ownCell(e)), ...set.searchEmoji(words, { uses: used.uses, from: all, limit: 90 }).map((e) => cell(e))] }];
    const often = used.often
      .flatMap((c): Cell[] => {
        const mine = c.startsWith(":") && own.find((e) => `:${e.name}:` === c);
        if (mine) return [ownCell(mine, "often")];
        const e = set.emojiOf(c);
        return e && set.drawn(c) ? [{ id: `often ${c}`, char: c, name: `:${e.names[0]}:`, label: e.label }] : [];
      })
      .slice(0, COLS * 2);
    return [...(often.length ? [{ id: "often", name: "Frequently used", cells: often }] : []), ...(onOurs ? [{ id: "company", name: "Company", cells: own.map((e) => ownCell(e)) }] : []), ...here.map((g) => ({ id: g.id, name: g.name, cells: g.emoji.map((e) => cell(e)) }))];
  }, [set, words, tone, used, failed, own, onOurs]);

  const { rows, flat, height } = useMemo(() => {
    const rows: Row[] = [];
    const flat: Cell[] = [];
    let y = 0;
    for (const g of groups) {
      if (g.name) {
        rows.push({ head: g.name, group: g.id, y, h: HEAD_H });
        y += HEAD_H;
      }
      for (let i = 0; i < g.cells.length; i += COLS) {
        const cells = g.cells.slice(i, i + COLS);
        rows.push({ cells, first: flat.length, group: g.id, y, h: ROW_H });
        flat.push(...cells);
        y += ROW_H;
      }
    }
    return { rows, flat, height: y };
  }, [groups]);

  // a new question starts at the top, on its first answer
  useEffect(() => {
    scroll.current?.scrollTo({ top: 0 });
    setTop(0);
    setMark(words ? 0 : -1);
  }, [words]);

  const pick = (c: Cell | undefined) => {
    if (!c) return;
    noteUse(c.char);
    onPick(c.char);
  };
  const reveal = (r: Row) => {
    const el = scroll.current;
    if (!el) return;
    // a group's first row brings its heading with it
    const lead = rows[rows.indexOf(r) - 1];
    const from = lead && "head" in lead ? lead.y : r.y;
    if (from < el.scrollTop) el.scrollTop = from;
    else if (r.y + r.h > el.scrollTop + el.clientHeight) el.scrollTop = r.y + r.h - el.clientHeight;
  };
  const move = (dx: number, dy: number) => {
    if (!flat.length) return;
    const lines = rows.filter((r): r is Extract<Row, { cells: Cell[] }> => "cells" in r);
    let to = 0;
    if (mark >= 0 && dx) to = Math.max(0, Math.min(flat.length - 1, mark + dx));
    else if (mark >= 0) {
      const at = lines.findIndex((r) => mark < r.first + r.cells.length);
      const next = lines[at + dy];
      if (!next) return;
      to = next.first + Math.min(mark - lines[at].first, next.cells.length - 1);
    }
    setMark(to);
    reveal(lines.find((r) => to < r.first + r.cells.length)!);
  };

  const seen = rows.filter((r) => r.y + r.h > top - OVER && r.y < top + VIEW_H + OVER);
  // the rows in the page stand where they would if all of them were
  const list = useRef<HTMLDivElement>(null);
  const above = seen[0]?.y ?? 0;
  useLayoutEffect(() => {
    if (!list.current) return;
    list.current.style.height = `${height}px`;
    list.current.style.paddingTop = `${above}px`;
  }, [height, above]);
  const now = [...rows].reverse().find((r) => r.y <= top + 4)?.group;
  const marked = flat[mark];

  return (
    <>
      <input
        ref={field}
        className="chat-emoji-search"
        placeholder="Find an emoji"
        aria-label="Find an emoji"
        role="combobox"
        aria-expanded
        aria-controls="chat-emoji-cells"
        aria-activedescendant={marked ? `chat-emoji-${mark}` : undefined}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          const go = { ArrowDown: [0, 1], ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] }[e.key];
          // left and right are the text's own until a cell is marked
          if (go && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (go[1] || (mark >= 0 && (!q || mark > 0 || go[0] > 0)))) {
            e.preventDefault();
            move(go[0], go[1]);
          } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            pick(marked ?? (words ? flat[0] : undefined));
          }
        }}
      />
      {!words && (
        <div className="chat-emoji-tabs" role="toolbar" aria-label="Groups">
          {groups.filter((g) => g.name).map((g) => (
            <button
              key={g.id}
              type="button"
              className={`chat-emoji-tab${now === g.id ? " is-on" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const r = rows.find((x) => x.group === g.id);
                if (r && scroll.current) scroll.current.scrollTop = r.y;
                setMark(-1);
              }}
              data-tip={g.name}
              aria-label={g.name}
              aria-pressed={now === g.id}
              data-emoji-group={g.id}
            >
              <GroupGlyph id={g.id} />
            </button>
          ))}
        </div>
      )}
      <div ref={scroll} className="chat-emoji-scroll is-tall" onScroll={(e) => setTop(e.currentTarget.scrollTop)} onPointerLeave={() => !words && setMark(-1)} tabIndex={-1}>
        <div id="chat-emoji-cells" role="listbox" aria-label="Emoji" className="chat-emoji-rows" ref={list}>
          {seen.map((r) =>
            "head" in r ? (
              <h4 key={`h ${r.group}`}>
                {r.head}
                {r.group === "company" && onOurs && (
                  <button type="button" className="chat-emoji-ours" onClick={onOurs} data-emoji-ours>
                    {getUi().role === "viewer" ? "See all" : own.length ? "Add or remove" : "Add one"}
                  </button>
                )}
              </h4>
            ) : (
              <div key={`${r.group} ${r.first}`} role="presentation" className="chat-emoji-row">
                {r.cells.map((c, i) => (
                  <button
                    key={c.id}
                    id={`chat-emoji-${r.first + i}`}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={mark === r.first + i}
                    aria-label={c.label ?? c.name}
                    className={`chat-emoji-cell${mark === r.first + i ? " is-marked" : ""}`}
                    onPointerMove={() => mark !== r.first + i && setMark(r.first + i)}
                    onClick={() => pick(c)}
                    data-emoji={c.char}
                  >
                    <EmojiMark emoji={c.char} />
                  </button>
                ))}
              </div>
            ),
          )}
        </div>
        {words && !flat.length && <p className="chat-emoji-none">No emoji for “{words}”</p>}
        {!set && failed && <p className="chat-emoji-none" role="alert">The rest couldn't be loaded. Close this and open it again to try once more.</p>}
      </div>
      <Foot marked={marked} tone={tone} tones={tones} setTones={setTones} back={field} />
    </>
  );
}

/** the marked one, big, with its name; and the skin tone, which opens in its place */
function Foot({ marked, tone, tones, setTones, back }: { marked?: Cell; tone: number; tones: boolean; setTones(on: boolean): void; back: RefObject<HTMLInputElement | null> }) {
  if (tones)
    return (
      <div className="chat-emoji-foot is-tones" role="radiogroup" aria-label="Skin tone">
        {HANDS.map((h, i) => (
          <button
            key={h}
            type="button"
            role="radio"
            aria-checked={tone === i}
            autoFocus={tone === i}
            className={`chat-emoji-tone${tone === i ? " is-on" : ""}`}
            onClick={() => {
              setEmojiTone(i);
              setTones(false);
              back.current?.focus();
            }}
            onKeyDown={(e) => {
              const to = e.key === "ArrowRight" ? e.currentTarget.nextElementSibling : e.key === "ArrowLeft" ? e.currentTarget.previousElementSibling : null;
              (to as HTMLElement | null)?.focus();
            }}
            data-tip={TONE_NAMES[i]}
            aria-label={TONE_NAMES[i]}
          >
            {h}
          </button>
        ))}
      </div>
    );
  return (
    <div className="chat-emoji-foot">
      {marked ? (
        <>
          <span className="chat-emoji-big" aria-hidden><EmojiMark emoji={marked.char} /></span>
          <span className="chat-emoji-name">
            <b className={marked.char.startsWith(":") ? "is-own" : undefined}>{marked.label ?? marked.name}</b>
            {marked.label && <span>{marked.name}</span>}
          </span>
        </>
      ) : (
        <span className="chat-emoji-name is-hint">Type a name, or a word for it</span>
      )}
      <button type="button" className="chat-emoji-tone" onClick={() => setTones(true)} data-tip={`Skin tone: ${TONE_NAMES[tone].toLowerCase()}`} aria-label={`Skin tone: ${TONE_NAMES[tone].toLowerCase()}`} data-emoji-tone>
        {HANDS[tone]}
      </button>
    </div>
  );
}

const GLYPHS: Record<string, string> = {
  often: "M8 4.5V8l2.3 1.6M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0Z",
  company: "M2.5 13.5h11M4 13.5v-9l4-2v11M8 5.5h4v8M5.8 6.5v.1M5.8 9v.1M10 8v.1M10 10.5v.1",
  smileys: "M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0ZM5.6 9.4c.5 1 1.4 1.5 2.4 1.5s1.9-.5 2.4-1.5M6 6.3v.2M10 6.3v.2",
  people: "M10.5 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM3.5 13.5c0-2.4 2-4 4.5-4s4.5 1.6 4.5 4",
  nature: "M3 13C2.6 7 6 3 13 3c.3 6.6-3.2 10.3-8.6 9.4M3 13c1.5-3 3.5-5 6.5-6.5",
  food: "M4.5 2.5v11M2.5 2.5v3a2 2 0 0 0 4 0v-3M11.5 13.5v-11c-1.7.6-2.5 2.3-2.5 4.3 0 1.2.8 2 2.5 2",
  activities: "M5 2.5h6v4a3 3 0 0 1-6 0v-4ZM5 3.8H2.8c0 2 .8 3 2.4 3.2M11 3.8h2.2c0 2-.8 3-2.4 3.2M8 9.5v2M5.5 13.5h5M6.5 13.5c0-1.2.5-2 1.5-2s1.5.8 1.5 2",
  travel: "M3 9l1.3-3.7A1.2 1.2 0 0 1 5.4 4.5h5.2c.5 0 .9.3 1.1.8L13 9M3 9h10v2.8H3V9ZM4.3 11.8v1.4M11.7 11.8v1.4M5.3 10.4h.1M10.7 10.4h.1",
  objects: "M6 12.5h4M6.7 14h2.6M6 10.5C4.7 9.7 4 8.4 4 7a4 4 0 1 1 8 0c0 1.4-.7 2.7-2 3.5v.2H6v-.2Z",
  symbols: "M8 13.3 3.2 8.6a2.9 2.9 0 0 1 0-4.2 2.9 2.9 0 0 1 4.1 0L8 5.1l.7-.7a2.9 2.9 0 0 1 4.1 0 2.9 2.9 0 0 1 0 4.2L8 13.3Z",
  flags: "M3.5 14V2.5M3.5 3c1.5-.8 3-.8 4.5 0s3 .8 4.5 0v6c-1.5.8-3 .8-4.5 0s-3-.8-4.5 0",
};

function GroupGlyph({ id }: { id: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={GLYPHS[id] ?? GLYPHS.symbols} />
    </svg>
  );
}

// ---------------------------------------------------------------- the small set

function Curated({ only, onPick, onClose }: { only?: readonly string[]; onPick(char: string): void; onClose(how: "key" | "away"): void }) {
  const [q, setQ] = useState("");
  const bare = (c: string) => c.replace(/\uFE0F/g, "");
  const allowed = useMemo(() => (only ? new Set(only.map(bare)) : null), [only]);
  const ok = (c: string) => !allowed || allowed.has(bare(c));
  const groups = useMemo(() => {
    if (!only) return EMOJI_GROUPS;
    const seen = new Set<string>();
    const out = EMOJI_GROUPS.map((g) => ({ ...g, emoji: g.emoji.filter((e) => ok(e.char) && !seen.has(bare(e.char)) && (seen.add(bare(e.char)), true)) })).filter((g) => g.emoji.length);
    const more = only.filter((c) => !seen.has(bare(c))).map((c) => ({ char: c, names: [c] }));
    return more.length ? [...out, { id: "more", name: "More", emoji: more }] : out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [only]);
  const [recent] = useState(() => loadRecents().filter(ok));
  const found = useMemo(() => (q.trim() ? matchEmoji(q.trim(), 40).filter((e) => ok(e.char)) : null), [q, allowed]);
  const pick = (char: string) => {
    saveRecent(char);
    onPick(char);
  };
  const cell = (em: Emoji) => (
    <button key={em.char} type="button" className="chat-emoji-cell" onClick={() => pick(em.char)} data-tip={`:${em.names[0]}:`} aria-label={em.names[0]}>
      {em.char}
    </button>
  );
  return (
    <>
      <input
        className="chat-emoji-search"
        autoFocus
        placeholder="Find an emoji"
        aria-label="Find an emoji"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && found?.[0]) pick(found[0].char);
          if (e.key === "Escape") onClose("key");
        }}
      />
      <div className="chat-emoji-scroll">
        {found ? (
          found.length ? <div className="chat-emoji-grid">{found.map(cell)}</div> : <p className="chat-emoji-none">No emoji by that name</p>
        ) : (
          <>
            {recent.length > 0 && (
              <section>
                <h4>Used lately</h4>
                <div className="chat-emoji-grid">{recent.map((c) => cell({ char: c, names: [EMOJI_GROUPS.flatMap((g) => g.emoji).find((x) => x.char === c)?.names[0] ?? c] }))}</div>
              </section>
            )}
            {groups.map((g) => (
              <section key={g.id}>
                <h4>{g.name}</h4>
                <div className="chat-emoji-grid">{g.emoji.map(cell)}</div>
              </section>
            ))}
          </>
        )}
      </div>
    </>
  );
}
