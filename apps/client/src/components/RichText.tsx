/**
 * A note, as it is written: formatted text. What you see is what's kept: bold
 * is bold, a heading is a heading, and a toolbar along the card's foot does
 * what a word processor's does (style, text size, bold, italic, underline,
 * strike, lists, quote, link, clear). No markup on screen.
 *
 * Under it is the note's markdown in the note's shared text, so search,
 * agents, Rune and "send to another board" read what was written, an agent's
 * `add_note` is edited the same way, and the card's Markdown button shows
 * that markdown itself (NoteView.tsx). The page's own editing
 * (contenteditable) holds the formatted text; after each change it is written
 * back as markdown (`htmlToMarkdown`), and the board's sync turns that into
 * the smallest edit, so someone else's words in another paragraph survive
 * yours. A note that is only looked at, or clicked in and left, is never
 * rewritten: markdown an agent or a person wrote by hand stays as they wrote
 * it until someone changes the words.
 *
 * Click in it to write (no double-click). Esc, or a click anywhere else, puts
 * the toolbar away. A viewer reads it; links open.
 *
 * The toolbar sits just outside the card's foot, under it, and rises a few px
 * into place (2026-11-25, Josh: "should actually animate up, not moving the
 * text down, keep it steady"): it is drawn into the card itself, outside the
 * clipped body, so the words keep their padding and their scroll while it
 * shows and every line stays in view.
 */

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { NOTE_SIZES, type NoteSize } from "@foundation/protocol";
import { setNoteSize, takeFreshNote, updateNoteText, type NoteMeta } from "../state/store";
import { floorInsets, getUi, toast } from "../state/ui";
import { activeBoard } from "../sync/board";
import { uploadFile } from "../lib/api";
import { focusBeforeMenu, openContextMenu, type MenuItem } from "./ContextMenu";
import { cardMenuItems } from "./cardMenu";
import { cardPastesInWords } from "../lib/cardClipboard";
import { formatKey, IS_MAC, keys } from "../lib/keys";
import { renderNote } from "../notes/blocks";
import { NoteBlocks } from "../notes/BlockUi";
import { openExternal } from "../utils/media";
import { escapeText } from "../utils/markdown";
import { useSlackSection } from "./SlackMark";
import { EmojiPicker } from "../chat/EmojiPicker";
import { shortcodeAt } from "../chat/emoji";
import { useFormatBarOpen } from "../lib/formatBar";

// ---------- formatted text → markdown ----------

const BLOCKS = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "HR", "TABLE"]);

/** wrap what's inside a mark, keeping the spaces at its ends outside it (`** x**` isn't bold) */
function mark(inner: string, open: string, close = open): string {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
  if (!m || !m[2]) return inner;
  // one mark per line: a mark can't span a line break in the note's markdown
  return m[1] + m[2].split("\n").map((l) => (l.trim() ? open + l + close : l)).join("\n") + m[3];
}

function inlineOf(n: Node): string {
  if (n.nodeType === Node.TEXT_NODE) return (n.textContent ?? "").replace(/ /g, " ").replace(/​/g, "").replace(/\s*\n\s*/g, " ");
  if (!(n instanceof HTMLElement)) return "";
  const tag = n.tagName;
  if (tag === "BR") return "\n";
  // what renderMarkdown adds around the words (utils/markdown.ts) goes back as the markdown it came from:
  // a link's host is shown beside it, not written; a picture (loaded, or waiting for a press) is its ![alt](address)
  if (n.dataset.md === "host") return "";
  if (n.dataset.md === "remote-img") return `![${n.dataset.alt ?? ""}](${n.dataset.src ?? ""})`;
  if (tag === "IMG" && n.classList.contains("md-img")) return `![${n.getAttribute("alt") ?? ""}](${n.getAttribute("src") ?? ""})`;
  const inner = [...n.childNodes].map(inlineOf).join("");
  const st = n.style;
  if (tag === "STRONG" || tag === "B" || Number(st.fontWeight) >= 600 || st.fontWeight === "bold") return mark(inner, "**");
  if (tag === "EM" || tag === "I" || st.fontStyle === "italic") return mark(inner, "_");
  if (tag === "U" || st.textDecorationLine === "underline") return mark(inner, "<u>", "</u>");
  if (tag === "S" || tag === "STRIKE" || tag === "DEL" || st.textDecorationLine === "line-through") return mark(inner, "~~");
  if (tag === "MARK") return mark(inner, "==");
  if (tag === "CODE") return inner.trim() ? `\`${inner}\`` : inner;
  if (tag === "A") {
    const href = n.getAttribute("href") ?? "";
    return /^https?:\/\//.test(href) && inner.trim() ? `[${inner.trim()}](${href})` : inner;
  }
  return inner;
}

/** the lines of a block's own text (a <br> inside it starts a new line) */
const linesOf = (n: Node) => inlineOf(n).split("\n").map((l) => l.trim()).filter(Boolean);

/**
 * What a text box holds, as the note's markdown. Reads the editing surface's
 * own tree: headings, paragraphs, lists (flat, as the note renders them),
 * quotes, code blocks, rules, tables and the marks inside them.
 */
export function htmlToMarkdown(root: HTMLElement): string {
  const out: string[] = [];
  let run: Node[] = [];
  const flush = () => {
    if (!run.length) return;
    const wrap = document.createElement("span");
    for (const n of run) wrap.appendChild(n.cloneNode(true));
    out.push(...linesOf(wrap));
    run = [];
  };
  const block = (el: HTMLElement) => {
    const tag = el.tagName;
    // the blocks a note page writes (notes/blocks.ts says what each is kept as)
    if (el.classList.contains("md-page") && el.dataset.note) {
      const title = (el.querySelector(".md-page-title")?.textContent ?? "").replace(/[[\]\n]/g, "").trim();
      out.push(`[${title}](note:${el.dataset.note})`);
      return;
    }
    if (el.classList.contains("md-embed") && el.dataset.url) {
      out.push(el.dataset.url);
      return;
    }
    if (el.classList.contains("md-callout")) {
      const kind = (el.dataset.kind ?? "note").toUpperCase();
      const lines = [...el.children].flatMap((c) => linesOf(c));
      out.push([`> [!${kind}]${lines[0] ? ` ${lines[0]}` : ""}`, ...lines.slice(1).map((l) => `> ${l}`)].join("\n"));
      return;
    }
    if (el.classList.contains("md-toggle")) {
      const head = el.querySelector(":scope > .md-toggle-head");
      const body = el.querySelector(":scope > .md-toggle-body") as HTMLElement | null;
      const inner = body ? htmlToMarkdown(body) : "";
      out.push(`<details${el.dataset.open === "true" ? " open" : ""}>\n<summary>${head ? linesOf(head).join(" ") : ""}</summary>${inner ? `\n\n${inner}\n` : ""}\n</details>`);
      return;
    }
    if (/^H[1-6]$/.test(tag)) {
      const lvl = Math.min(4, Number(tag[1]));
      for (const l of linesOf(el)) out.push(`${"#".repeat(lvl)} ${l}`);
    } else if (tag === "UL" || tag === "OL") {
      let i = 0;
      const items = (list: HTMLElement, depth: number) => {
        const todos = list.classList.contains("md-todos");
        for (const li of list.children) {
          if (!(li instanceof HTMLElement)) continue;
          if (li.tagName === "UL" || li.tagName === "OL") {
            items(li, depth + 1);
            continue;
          }
          // a list inside an item: its items follow, a level in
          const own = li.cloneNode(true) as HTMLElement;
          own.querySelectorAll("ul, ol").forEach((x) => x.remove());
          const text = linesOf(own).join(" ");
          const lead = "  ".repeat(Math.min(4, depth + Number(li.dataset.indent ?? 0)));
          const todo = todos || li.classList.contains("md-todo");
          // an empty to-do is still a to-do (the box is there to be filled in)
          if (todo) out.push(`${lead}- [${li.dataset.checked === "true" ? "x" : " "}] ${text}`.trimEnd());
          else if (text) out.push(`${lead}${tag === "OL" ? `${++i}.` : "-"} ${text}`);
          li.querySelectorAll(":scope > ul, :scope > ol").forEach((x) => items(x as HTMLElement, depth + 1));
        }
      };
      const lines = out.length;
      items(el, 0);
      // a list is one block: its items on consecutive lines
      const made = out.splice(lines);
      if (made.length) out.push(made.join("\n"));
    } else if (tag === "BLOCKQUOTE") {
      const lines = linesOf(el);
      if (lines.length) out.push(lines.map((l) => `> ${l}`).join("\n"));
    } else if (tag === "PRE") {
      out.push("```" + (el.dataset.lang ?? "") + "\n" + (el.textContent ?? "").replace(/\n+$/, "") + "\n```");
    } else if (tag === "HR") {
      out.push("---");
    } else if (tag === "TABLE") {
      const rows = [...el.querySelectorAll("tr")].map((tr) => [...tr.children].map((c) => linesOf(c).join(" ").replace(/\|/g, "/")));
      if (rows.length) {
        const row = (r: string[]) => `| ${r.join(" | ")} |`;
        out.push([row(rows[0]), row(rows[0].map(() => "---")), ...rows.slice(1).map(row)].join("\n"));
      }
    } else if ([...el.children].some((c) => BLOCKS.has(c.tagName))) {
      // a wrapper around blocks (a pasted <div>, the table's scroller): its children, in order
      walk(el);
    } else {
      out.push(...linesOf(el));
    }
  };
  const walk = (parent: HTMLElement) => {
    for (const n of parent.childNodes) {
      if (n instanceof HTMLElement && BLOCKS.has(n.tagName)) {
        flush();
        block(n);
      } else run.push(n);
    }
    flush();
  };
  walk(root);
  return out.join("\n\n");
}

// ---------- formatted text from the clipboard ----------

/**
 * What was copied with its formatting, as these words would hold it (2026-12-04, Josh: "copying text as well from
 * one note to the other should carry its formatting"). The clipboard's HTML is never put on the page: it is parsed
 * apart from it (nothing in it runs or loads), read as the note's markdown, which keeps only what a note can say
 * (bold, italic, underline, strike, code, links, headings, lists, quotes, tables), and drawn the way a note draws
 * its own. One plain paragraph comes back as its inside, so it joins the line the caret is on. Null when there is
 * nothing in it to keep.
 */
export function pastedHtml(html: string): string | null {
  if (!html.trim() || typeof DOMParser === "undefined") return null;
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, style, meta, link, title, template, noscript, iframe, object, embed").forEach((n) => n.remove());
  const md = htmlToMarkdown(doc.body).trim();
  if (!md) return null;
  const drawn = new DOMParser().parseFromString(surfaceHtml(md), "text/html").body;
  const only = drawn.children.length === 1 ? drawn.children[0] : null;
  return only && only.tagName === "P" ? only.innerHTML : drawn.innerHTML;
}

// ---------- the caret, across a re-render ----------

/** how many characters of text come before the caret */
function caretOffset(root: HTMLElement): number | null {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !root.contains(sel.anchorNode)) return null;
  const r = document.createRange();
  r.selectNodeContents(root);
  r.setEnd(sel.focusNode!, sel.focusOffset);
  return r.toString().length;
}

function placeCaret(root: HTMLElement, offset: number) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let left = offset;
  let last: Text | null = null;
  for (let t = walker.nextNode() as Text | null; t; t = walker.nextNode() as Text | null) {
    last = t;
    if (left <= t.length) {
      window.getSelection()?.collapse(t, left);
      return;
    }
    left -= t.length;
  }
  if (last) window.getSelection()?.collapse(last, last.length);
  else window.getSelection()?.collapse(root, 0);
}

/**
 * Where a caret goes when the text around it changed under it: characters
 * written before it push it along, characters written after it leave it be
 * (the change is what lies between the longest shared start and end).
 */
export function mapCaret(at: number, before: string, after: string): number {
  const max = Math.min(before.length, after.length);
  let p = 0;
  while (p < max && before.charCodeAt(p) === after.charCodeAt(p)) p++;
  let s = 0;
  while (s < max - p && before.charCodeAt(before.length - 1 - s) === after.charCodeAt(after.length - 1 - s)) s++;
  if (at <= p) return at;
  if (at >= before.length - s) return at + (after.length - before.length);
  return Math.min(after.length - s, Math.max(p, at));
}

/** the note's markdown as the editing surface holds it: no line breaks between blocks, so its text is only its words */
const surfaceHtml = (md: string) => renderNote(md).replace(/>\n</g, "><");

// ---------- the toolbar ----------

type Style = "p" | "h1" | "h2" | "h3" | "pre";
interface Marks {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  ul: boolean;
  ol: boolean;
  quote: boolean;
  style: Style;
  /** inside `code` words, a highlight, a checklist (2026-12-06, plan note-format-menu; optional for older callers) */
  code?: boolean;
  highlight?: boolean;
  todo?: boolean;
}
const NO_MARKS: Marks = { bold: false, italic: false, underline: false, strike: false, ul: false, ol: false, quote: false, style: "p" };

/** the nearest element round the caret with this tag, inside the words being written */
function caretIn(tag: string, within = ".rich-text"): HTMLElement | null {
  const n = window.getSelection()?.anchorNode;
  const el = n instanceof HTMLElement ? n : n?.parentElement;
  const hit = el?.closest<HTMLElement>(tag) ?? null;
  return hit && hit.closest(within) ? hit : null;
}

function readMarks(): Marks {
  const q = (c: string) => {
    try {
      return document.queryCommandState(c);
    } catch {
      return false;
    }
  };
  let block = "";
  try {
    block = String(document.queryCommandValue("formatBlock")).toLowerCase();
  } catch { /* not editing */ }
  const todo = !!caretIn("ul.md-todos, li.md-todo");
  return {
    bold: q("bold"),
    italic: q("italic"),
    underline: q("underline"),
    strike: q("strikeThrough"),
    ul: q("insertUnorderedList") && !todo,
    ol: q("insertOrderedList"),
    quote: block === "blockquote",
    style: block === "h1" || block === "h2" || block === "h3" || block === "pre" ? block : "p",
    code: !!caretIn("code"),
    highlight: !!caretIn("mark"),
    todo,
  };
}

/**
 * What a line of the words is, as the style picker offers it (2026-12-05, Josh: "the body, heading drop down is not
 * rendered thoughtful with icons"): each drawn as itself beside its mark, the styles and then the blocks a note
 * keeps (a quote, a code block, a checklist, the two lists). `cmd` is what the words' `command` does for it.
 */
export type BlockKind = "p" | "h1" | "h2" | "h3" | "quote" | "pre" | "todo" | "ul" | "ol";
export const BLOCK_KINDS: Array<{ id: BlockKind; label: string; short: string; hint: string; cmd: [string, string?] }> = [
  { id: "p", label: "Body", short: "¶", hint: "Plain words", cmd: ["formatBlock", "p"] },
  { id: "h1", label: "Title", short: "H1", hint: "The note's title", cmd: ["formatBlock", "h1"] },
  { id: "h2", label: "Heading", short: "H2", hint: "A part's heading", cmd: ["formatBlock", "h2"] },
  { id: "h3", label: "Subheading", short: "H3", hint: "A smaller heading", cmd: ["formatBlock", "h3"] },
  { id: "quote", label: "Quote", short: "❝", hint: "Someone's words, set in", cmd: ["quote"] },
  { id: "pre", label: "Code block", short: "{}", hint: "Lines kept as typed, in mono", cmd: ["codeBlock"] },
  { id: "todo", label: "Checklist", short: "☐", hint: "Boxes to tick", cmd: ["checklist"] },
  { id: "ul", label: "Bulleted list", short: "•", hint: "Points, in no order", cmd: ["insertUnorderedList"] },
  { id: "ol", label: "Numbered list", short: "1.", hint: "Steps, in order", cmd: ["insertOrderedList"] },
];

/** which block the caret is in, as the picker names it */
export function blockOf(m: Marks): BlockKind {
  if (m.todo) return "todo";
  if (m.ul) return "ul";
  if (m.ol) return "ol";
  if (m.quote) return "quote";
  return m.style;
}

/**
 * `code` or a highlight round the selection, or off again when the caret is already in one. Done on the page's tree,
 * not with the engine's insertHTML: Chrome turns an inserted <mark> into a span with its colour written on it and
 * drops a space at its end (found 2026-12-06). The spaces at the selection's ends stay outside the mark.
 */
function wrapInline(tag: "code" | "mark") {
  const sel = window.getSelection();
  const on = caretIn(tag);
  if (on) {
    const parent = on.parentNode!;
    const first = on.firstChild;
    const last = on.lastChild;
    while (on.firstChild) parent.insertBefore(on.firstChild, on);
    parent.removeChild(on);
    if (first && last && sel) {
      const r = document.createRange();
      r.setStartBefore(first);
      r.setEndAfter(last);
      sel.removeAllRanges();
      sel.addRange(r);
    }
    parent.normalize();
    return;
  }
  if (!sel?.rangeCount || sel.isCollapsed) return;
  const range = sel.getRangeAt(0);
  const said = range.toString();
  const lead = said.length - said.trimStart().length;
  const tail = said.length - said.trimEnd().length;
  if (!said.trim()) return;
  // the spaces at either end stay outside: move the range's ends in over them, where they are in text
  if (lead && range.startContainer instanceof Text && range.startOffset + lead <= range.startContainer.length) range.setStart(range.startContainer, range.startOffset + lead);
  if (tail && range.endContainer instanceof Text && range.endOffset - tail >= 0) range.setEnd(range.endContainer, range.endOffset - tail);
  const el = document.createElement(tag);
  if (tag === "code") el.textContent = range.toString();
  else el.appendChild(range.cloneContents());
  range.deleteContents();
  range.insertNode(el);
  const r = document.createRange();
  r.selectNodeContents(el);
  sel.removeAllRanges();
  sel.addRange(r);
}

/**
 * What a formatting press does to the words with the caret (a note's, a character's): the engine's own commands, and
 * the ones a note keeps that the engine has no command for (2026-12-06, plan note-format-menu). A quote, a code block
 * and a checklist go on and off; inline code and a highlight wrap the selection or come off it; a divider is a rule.
 */
export function richCommand(cmd: string, value?: string): void {
  const ex = (c: string, v?: string) => document.execCommand(c, false, v);
  const m = readMarks();
  if (cmd === "quote") ex("formatBlock", m.quote ? "p" : "blockquote");
  else if (cmd === "codeBlock") ex("formatBlock", m.style === "pre" ? "p" : "pre");
  else if (cmd === "checklist") {
    // off: the list goes; on: a list (or the one the caret is in) becomes boxes to tick
    if (m.todo) return void ex("insertUnorderedList");
    if (!m.ul) ex("insertUnorderedList");
    const ul = caretIn("ul");
    if (!ul) return;
    ul.classList.add("md-todos");
    for (const li of ul.children) {
      if (!(li instanceof HTMLElement) || li.tagName !== "LI") continue;
      li.classList.add("md-todo");
      if (!li.dataset.checked) li.dataset.checked = "false";
    }
  } else if (cmd === "inlineCode") wrapInline("code");
  else if (cmd === "highlight") wrapInline("mark");
  else if (cmd === "divider") ex("insertHorizontalRule");
  else ex(cmd, value);
}

/** what each text size is called */
export const SIZE_NAMES: Record<NoteSize, string> = { s: "Small", m: "Normal", l: "Large", xl: "Extra large", xxl: "Huge" };

/**
 * The toolbar alone, for the note, a character's words and the design page.
 * With `size` it carries the text size: the whole note's, a step smaller or
 * larger (markdown has no sizes of its own, so it is the card's, not a word's).
 */
export function RichToolbar({ marks, size, onCommand, onLink, onSize, onEmoji, onEmojiAway, onImage, linkAsk = 0, emojiAsk = 0 }: { marks: Marks; size?: NoteSize; onCommand?: (cmd: string, value?: string) => void; /** kept for older callers: a style is a command now (BLOCK_KINDS) */ onStyle?: (s: Style) => void; /** with it, the bar has a Picture button: a picture from this computer goes in at the caret */ onImage?: () => void; onLink?: (url: string) => void; onSize?: (s: NoteSize) => void; /** with it, the bar has an Emoji button: the picked one goes in at the caret */ onEmoji?: (char: string) => void; /** the picker was put away with Esc (the caret goes back to the words) */ onEmojiAway?: () => void; /** bumped to open the link field (the right-click menu's Link…) */ linkAsk?: number; /** bumped to open the emoji picker (the right-click menu's Emoji…) */ emojiAsk?: number }) {
  const [linking, setLinking] = useState(false);
  /** the Emoji button the picker hangs from, while it shows */
  const [emojiAt, setEmojiAt] = useState<HTMLElement | null>(null);
  const [url, setUrl] = useState("https://");
  useEffect(() => {
    if (linkAsk) setLinking(true);
  }, [linkAsk]);
  const emojiRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (emojiAsk && emojiRef.current) setEmojiAt(emojiRef.current);
  }, [emojiAsk]);
  const btn = (cmd: string, glyph: React.ReactNode, tip: string, on: boolean, kbd?: string, cls = "") => (
    <button
      type="button"
      className={`rich-btn${on ? " is-on" : ""} ${cls}`}
      aria-pressed={on}
      aria-label={tip}
      data-tip={tip}
      data-kbd={kbd}
      // the selection stays in the text while a button is pressed
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onCommand?.(cmd)}
    >
      {glyph}
    </button>
  );
  const step = NOTE_SIZES.indexOf(size ?? "m");
  const sizeBtn = (by: -1 | 1) => {
    const to = NOTE_SIZES[step + by] as NoteSize | undefined;
    const tip = by < 0 ? "Smaller text" : "Larger text";
    return (
      <button
        type="button"
        className={`rich-btn rich-size ${by < 0 ? "is-down" : "is-up"}`}
        disabled={!to}
        aria-label={tip}
        data-tip={to ? `${tip}: ${SIZE_NAMES[to].toLowerCase()}` : `${tip}: this is the ${by < 0 ? "smallest" : "largest"}`}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => to && onSize?.(to)}
      >
        <span aria-hidden>A</span>
      </button>
    );
  };
  const items: Array<{ key: string; sep?: true; node: React.ReactNode }> = [
    { key: "style", node: <BlockPicker current={blockOf(marks)} onPick={(k) => onCommand?.(...k.cmd)} /> },
    ...(size
      ? [
          {
            key: "size",
            node: (
              <span className="rich-sizes" role="group" aria-label={`Text size: ${SIZE_NAMES[size].toLowerCase()}`} data-size={size}>
                {sizeBtn(-1)}
                {sizeBtn(1)}
              </span>
            ),
          },
        ]
      : []),
    { key: "sep1", sep: true, node: <span className="rich-sep" /> },
    { key: "bold", node: btn("bold", <b>B</b>, "Bold", marks.bold, "mod+B") },
    { key: "italic", node: btn("italic", <i>I</i>, "Italic", marks.italic, "mod+I") },
    { key: "underline", node: btn("underline", <u>U</u>, "Underline", marks.underline, "mod+U") },
    { key: "strike", node: btn("strikeThrough", <s>S</s>, "Strikethrough", marks.strike) },
    { key: "highlight", node: btn("highlight", <HighlightGlyph />, "Highlight the selected words", !!marks.highlight) },
    { key: "code", node: btn("inlineCode", <CodeGlyph />, "Code: the selected words in mono", !!marks.code) },
    { key: "sep2", sep: true, node: <span className="rich-sep" /> },
    { key: "ul", node: btn("insertUnorderedList", <ListGlyph />, "Bulleted list", marks.ul) },
    { key: "ol", node: btn("insertOrderedList", <ListGlyph numbered />, "Numbered list", marks.ol) },
    { key: "todo", node: btn("checklist", <ChecklistGlyph />, "Checklist", !!marks.todo) },
    { key: "sep3", sep: true, node: <span className="rich-sep" /> },
    {
      key: "link",
      node: (
        <button type="button" className="rich-btn" aria-label="Link" data-tip="Link the selected words" onMouseDown={(e) => e.preventDefault()} onClick={() => setLinking(true)}>
          <LinkGlyph />
        </button>
      ),
    },
    ...(onImage
      ? [
          {
            key: "image",
            node: (
              <button type="button" className="rich-btn" aria-label="Picture" data-tip="A picture from this computer, at the caret (or paste or drop one)" onMouseDown={(e) => e.preventDefault()} onClick={onImage}>
                <ImageGlyph />
              </button>
            ),
          },
        ]
      : []),
    { key: "divider", node: btn("divider", <DividerGlyph />, "Divider: a line across", false) },
    { key: "clear", node: btn("removeFormat", <ClearGlyph />, "Clear formatting", false) },
  ];
  const { barRef, fit, more, setMore, moreUp } = useToolbarFit(items.map((i) => i.key), linking);
  /** Emoji is pinned at the line's right end, never folded under More (a note is usually too narrow for every item) */
  const emojiBtn = onEmoji && (
    <button
      ref={emojiRef}
      type="button"
      data-rich-pin
      className={"rich-btn rich-emoji-btn" + (emojiAt ? " is-on" : "")}
      aria-label="Emoji"
      aria-haspopup="dialog"
      aria-expanded={!!emojiAt}
      data-tip="Emoji, or type :name:"
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        const at = e.currentTarget;
        setEmojiAt((was) => (was ? null : at));
      }}
    >
      <EmojiGlyph />
    </button>
  );
  // one line: what doesn't fit goes under "More", last first; a line never ends on a divider
  let shown = items.slice(0, fit);
  while (shown.length && shown[shown.length - 1].sep) shown = shown.slice(0, -1);
  const rest = items.slice(fit).filter((i) => !i.sep);
  return (
    <div ref={barRef} className="rich-bar" role="toolbar" aria-label="Text formatting" onPointerDown={(e) => e.stopPropagation()}>
      {linking ? (
        <form
          className="rich-link"
          onSubmit={(e) => {
            e.preventDefault();
            if (/^https?:\/\/\S+\.\S+/.test(url.trim())) onLink?.(url.trim());
            setLinking(false);
          }}
        >
          <input
            className="rich-link-field"
            autoFocus
            value={url}
            spellCheck={false}
            aria-label="Link address"
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") setLinking(false);
            }}
          />
          <button type="submit" className="rich-btn is-word">
            Link
          </button>
          <button type="button" className="rich-btn is-word" onClick={() => setLinking(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <>
          {shown.map((i) => (
            <Fragment key={i.key}>{i.node}</Fragment>
          ))}
          {emojiBtn}
          {rest.length > 0 && (
            <>
              <button
                type="button"
                className={"rich-btn rich-more" + (more ? " is-on" : "")}
                data-rich-more
                aria-label="More formatting"
                aria-haspopup="true"
                aria-expanded={more}
                data-tip="More formatting"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setMore((m) => !m)}
              >
                <MoreGlyph />
              </button>
              {more && (
                <div className={"rich-more-menu" + (moreUp ? " is-up" : "")} role="group" aria-label="More formatting">
                  {rest.map((i) => (
                    <Fragment key={i.key}>{i.node}</Fragment>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
      {emojiAt && onEmoji && (
        // on the page, not in the card: the grid's zoom doesn't shrink it and the card doesn't clip it
        <EmojiPicker
          className="rich-emoji"
          anchor={emojiAt}
          onPick={(c) => {
            setEmojiAt(null);
            onEmoji(c);
          }}
          onClose={(how) => {
            setEmojiAt(null);
            if (how === "key") onEmojiAway?.();
          }}
        />
      )}
    </div>
  );
}

/** each block's mark in the style picker and the right-click menu: the line drawn as itself, small */
export function BlockGlyph({ kind }: { kind: BlockKind }) {
  if (kind === "quote") return <QuoteGlyph />;
  if (kind === "ul") return <ListGlyph />;
  if (kind === "ol") return <ListGlyph numbered />;
  if (kind === "todo") return <ChecklistGlyph />;
  if (kind === "pre") return <CodeBlockGlyph />;
  const k = BLOCK_KINDS.find((b) => b.id === kind)!;
  return <span className={`rich-kind-short is-${kind}`} aria-hidden>{k.short}</span>;
}

/**
 * The style picker (2026-12-05, Josh: "the body, heading drop down is not rendered thoughtful with icons"): the
 * caret's block as its mark and name, and a menu of every block a note keeps, each beside its mark and written in
 * its own look (a title large, code in mono) with a line on what it's for. Arrows move, Enter picks, Esc goes back
 * to the words; the selection in the words stays where it was throughout.
 */
/** the style menu's rows: each block beside its mark, written in its own look, with a line on what it's for */
export function BlockKindRows({ current, at = -1, onAt, onPick }: { current: BlockKind; at?: number; onAt?: (i: number) => void; onPick?: (k: (typeof BLOCK_KINDS)[number]) => void }) {
  return (
    <>
      {BLOCK_KINDS.map((k, i) => (
        <button
          key={k.id}
          type="button"
          role="menuitemradio"
          aria-checked={k.id === current}
          data-kind={k.id}
          className={"rich-kind-row" + (k.id === current ? " is-on" : "") + (i === at ? " is-at" : "")}
          onMouseDown={(e) => e.preventDefault()}
          onPointerEnter={() => onAt?.(i)}
          onClick={() => onPick?.(k)}
        >
          <span className="rich-kind-mark">
            <BlockGlyph kind={k.id} />
          </span>
          <span className="rich-kind-words">
            <span className={`rich-kind-label is-${k.id}`}>{k.label}</span>
            <span className="rich-kind-hint">{k.hint}</span>
          </span>
        </button>
      ))}
    </>
  );
}

/** the style menu's height (nine rows of 35 and its padding), to tell whether it fits under its button */
const MENU_H = 9 * 35 + 12;

function BlockPicker({ current, onPick }: { current: BlockKind; onPick: (k: (typeof BLOCK_KINDS)[number]) => void }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  /**
   * Where the menu hangs: on the page, not in the card (the bar's slide clips above it and the grid's zoom would
   * shrink it), under the button, or over it when there isn't room under it (the floor's tools, the window's foot)
   */
  const btnRef = useRef<HTMLButtonElement>(null);
  const [place, setPlace] = useState<React.CSSProperties | null>(null);
  useLayoutEffect(() => {
    if (!open || !btnRef.current) return setPlace(null);
    const r = btnRef.current.getBoundingClientRect();
    const room = window.innerHeight - floorInsets().bottom - 8;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - 240));
    setPlace(r.bottom + 4 + MENU_H > room ? { left, bottom: window.innerHeight - r.top + 4 } : { left, top: r.bottom + 4 });
  }, [open]);
  const now = BLOCK_KINDS.find((k) => k.id === current) ?? BLOCK_KINDS[0];
  useEffect(() => {
    if (!open) return;
    setAt(Math.max(0, BLOCK_KINDS.findIndex((k) => k.id === current)));
    const away = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest(".rich-kinds, .rich-kind-btn")) setOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open, current]);
  const pick = (k: (typeof BLOCK_KINDS)[number]) => {
    setOpen(false);
    onPick(k);
  };
  return (
    <span className="rich-kind">
      <button
        ref={btnRef}
        type="button"
        className={"rich-btn rich-kind-btn" + (open ? " is-on" : "")}
        aria-label={`Text style: ${now.label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        data-tip="Text style"
        data-kind={now.id}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(true);
            return;
          }
          if (!open) return;
          e.stopPropagation();
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setAt((i) => (i + (e.key === "ArrowDown" ? 1 : BLOCK_KINDS.length - 1)) % BLOCK_KINDS.length);
          } else if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            pick(BLOCK_KINDS[at]);
          } else if (e.key === "Escape") {
            e.preventDefault();
            setOpen(false);
          }
        }}
      >
        <BlockGlyph kind={now.id} />
        <span className="rich-kind-name">{now.label}</span>
        <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden {...stroke}>
          <path d="M1.5 3l2.5 2.5L6.5 3" />
        </svg>
      </button>
      {open && place && createPortal(
        <div className="rich-kinds" style={place} role="menu" aria-label="Text style" onPointerDown={(e) => e.stopPropagation()}>
          <BlockKindRows current={current} at={at} onAt={setAt} onPick={pick} />
        </div>,
        document.body,
      )}
    </span>
  );
}

/**
 * Keeps the toolbar to one line (2026-11-26, Josh: "the format bar itself should collapse into a drop down of
 * more options, it should try to keep within one line"). Each item's width is measured as it's drawn (offsetWidth:
 * the grid's zoom doesn't change it), and the line holds as many as fit its holder; the rest wait under "More".
 */
function useToolbarFit(keys: string[], paused: boolean) {
  const barRef = useRef<HTMLDivElement>(null);
  const widths = useRef(new Map<string, number>());
  const [fit, setFit] = useState(keys.length);
  const [more, setMore] = useState(false);
  const [moreUp, setMoreUp] = useState(false);
  const sig = keys.join(",");
  const fitRef = useRef(fit);
  fitRef.current = fit;

  const measure = useCallback(() => {
    const bar = barRef.current;
    const holder = bar?.parentElement;
    if (!bar || !holder || paused) return;
    const ks = sig.split(",");
    // what's on the line now, in order (the More button, its menu, last)
    const kids = Array.from(bar.children) as HTMLElement[];
    // the line is always the first items, in order
    // an item's room on the line is its box and its margins (a separator's 3 + 3, the size picker's 3): without
    // them a narrow note's line ran a few px past the card's edge (2026-11-27, e2e/card-chrome.spec)
    const span = (el: HTMLElement) => {
      const cs = getComputedStyle(el);
      return el.offsetWidth + (parseFloat(cs.marginLeft) || 0) + (parseFloat(cs.marginRight) || 0);
    };
    kids.forEach((el, i) => {
      if (i < ks.length && !el.matches("[data-rich-more], .rich-more-menu, [data-rich-pin]")) widths.current.set(ks[i], span(el));
    });
    const bs = getComputedStyle(bar);
    const hs = getComputedStyle(holder);
    const gap = parseFloat(bs.columnGap) || 0;
    const chrome = parseFloat(bs.paddingLeft) + parseFloat(bs.paddingRight) + parseFloat(bs.borderLeftWidth) + parseFloat(bs.borderRightWidth);
    // a button pinned at the line's end (Emoji) is always there: the items share what's left
    const pinned = Array.from(bar.querySelectorAll<HTMLElement>(":scope > [data-rich-pin]")).reduce((s, el) => s + span(el) + gap, 0);
    const room = holder.clientWidth - parseFloat(hs.paddingLeft) - parseFloat(hs.paddingRight) - chrome - pinned;
    const w = (key: string) => widths.current.get(key) ?? (key.startsWith("sep") ? 7 : 32);
    const all = ks.reduce((s, key) => s + w(key), 0) + gap * (ks.length - 1);
    let n = ks.length;
    if (all > room) {
      const moreEl = bar.querySelector<HTMLElement>("[data-rich-more]");
      const moreW = (moreEl ? span(moreEl) : 32) + gap;
      let used = 0;
      n = 0;
      while (n < ks.length) {
        const next = used + (n ? gap : 0) + w(ks[n]);
        if (next > room - moreW) break;
        used = next;
        n++;
      }
      n = Math.max(1, n);
    }
    if (n !== fitRef.current) setFit(n);
  }, [sig, paused]);

  useLayoutEffect(measure);
  useEffect(() => {
    const holder = barRef.current?.parentElement;
    if (!holder || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(holder);
    return () => ro.disconnect();
  }, [measure]);

  // everything fits again: nothing to show under More
  useEffect(() => {
    if (fit >= keys.length) setMore(false);
  }, [fit, keys.length]);

  // the menu opens down, unless the bar is near the window's foot (a note full screen); a press elsewhere, or Esc, closes it
  useLayoutEffect(() => {
    if (!more) return;
    const r = barRef.current?.getBoundingClientRect();
    setMoreUp(!!r && window.innerHeight - r.bottom < 120);
    const away = (e: PointerEvent) => {
      if (!barRef.current?.contains(e.target as Node)) setMore(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMore(false);
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [more]);

  return { barRef, fit, more, setMore, moreUp };
}

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round", strokeLinejoin: "round" } as const;
function ListGlyph({ numbered = false }: { numbered?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <path d="M5.5 3.5h6M5.5 7h6M5.5 10.5h6" />
      {numbered ? <path d="M2 2.6l.9-.5v2.8M1.9 8.6c0-.9 1.5-.9 1.5 0 0 .6-1.5 1.3-1.5 2h1.6" strokeWidth="1" /> : <path d="M2.4 3.5h.01M2.4 7h.01M2.4 10.5h.01" strokeWidth="2" />}
    </svg>
  );
}
function QuoteGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <path d="M2.5 2.5v9M5.5 4h6M5.5 7h6M5.5 10h4" />
    </svg>
  );
}
function LinkGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <path d="M6 8a2.5 2.5 0 0 0 3.5 0l2-2A2.5 2.5 0 0 0 8 2.5l-.8.8M8 6a2.5 2.5 0 0 0-3.5 0l-2 2A2.5 2.5 0 0 0 6 11.5l.8-.8" />
    </svg>
  );
}
function MoreGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <path d="M2.6 5.6h.01M7 5.6h.01M11.4 5.6h.01" strokeWidth="2.2" />
      <path d="M5 9.6l2 1.6 2-1.6" />
    </svg>
  );
}
function EmojiGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <circle cx="7" cy="7" r="5.4" />
      <path d="M4.9 8.4c.5.8 1.2 1.2 2.1 1.2s1.6-.4 2.1-1.2M5.2 5.6h.01M8.8 5.6h.01" />
    </svg>
  );
}
function HighlightGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <path d="M4 9.2l4.8-6.6 2.2 1.6-4.8 6.6H4.2z" />
      <path d="M2 12.4h10" strokeWidth="2" opacity="0.55" />
    </svg>
  );
}
function CodeGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <path d="M4.6 3.8L1.8 7l2.8 3.2M9.4 3.8L12.2 7l-2.8 3.2M8 2.6L6 11.4" />
    </svg>
  );
}
function CodeBlockGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <rect x="1.4" y="1.8" width="11.2" height="10.4" rx="1.6" />
      <path d="M5.4 5.4L3.8 7l1.6 1.6M8.6 5.4L10.2 7 8.6 8.6" />
    </svg>
  );
}
function ChecklistGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <rect x="1.6" y="2" width="3.4" height="3.4" rx="0.8" />
      <path d="M2.3 9.9l.9.9 1.7-1.9M7 3.7h5.4M7 10h5.4" />
    </svg>
  );
}
function ImageGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <rect x="1.6" y="2.4" width="10.8" height="9.2" rx="1.4" />
      <path d="M1.8 10l3.2-3.2 2.6 2.6 1.6-1.6 3 3M9.4 5.3h.01" />
    </svg>
  );
}
function DividerGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <path d="M1.6 7h10.8M4 3.6h6M4 10.4h6" />
    </svg>
  );
}
function ClearGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <path d="M3 3h7M6.5 3l-1.5 8M9 8.5l3 3M12 8.5l-3 3" />
    </svg>
  );
}

// ---------- the note's formatted text ----------

export function RichNote({ note, words, page }: { note: NoteMeta; /** a card showing a note page (docs/notes.md): its words are the page's, written to the page's board */ words?: { text: string; write(md: string): void; readOnly: boolean }; /** this is a note page's body (a page block made in it goes inside it) */ page?: string | null }) {
  const text = words ? words.text : note.text;
  const el = useRef<HTMLDivElement>(null);
  const wordsRef = useRef(words);
  wordsRef.current = words;
  /** the surface, once drawn, for the blocks beside it (notes/BlockUi.tsx) */
  const [surface, setSurface] = useState<HTMLDivElement | null>(null);
  /** the markdown the surface shows: what we last wrote, or last drew */
  const shown = useRef<string | null>(null);
  /**
   * What the surface reads back as, as it was drawn (taken when the caret arrives), and whether anything has
   * been written since. Markdown written by hand rarely reads back letter for letter (`*x*` comes back `_x_`,
   * a nested list flat), so until the words themselves change, nothing is written.
   */
  const drawn = useRef<string | null>(null);
  const wrote = useRef(false);
  /** the paste on its way is the words alone (Shift was down with the V) */
  const plainPaste = useRef(false);
  /** pastes the words have taken: ⌘⇧V waits one turn for its paste event */
  const pastes = useRef(0);
  const [focused, setFocused] = useState(false);
  const [marks, setMarks] = useState<Marks>(NO_MARKS);
  const [linkAsk, setLinkAsk] = useState(0);
  const [emojiAsk, setEmojiAsk] = useState(0);
  const canWrite = getUi().role !== "viewer" && !words?.readOnly;
  /** the card the toolbar is drawn into, under its foot (outside the body, which clips); none: in place, as before */
  const [card, setCard] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setCard(el.current?.closest<HTMLElement>(".frame-card") ?? null), []);
  /**
   * A note Foundation keeps for a Slack channel (the Slack board: its section follows the channel) is read far more
   * than written (2026-12-01, Josh: "Slack card should not show formatting until you roll over it"): its toolbar
   * waits for the pointer on the card, even with the caret in it, and goes when the pointer leaves.
   */
  const slack = useSlackSection(note.sectionId);
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!slack || !card) return;
    const on = () => setOver(true);
    const off = () => setOver(false);
    card.addEventListener("pointerenter", on);
    card.addEventListener("pointerleave", off);
    setOver(card.matches(":hover"));
    return () => {
      card.removeEventListener("pointerenter", on);
      card.removeEventListener("pointerleave", off);
    };
  }, [slack, card]);
  // folded (2026-12-15, Josh: "make that menu collapsible to maintain the minimal look"; lib/formatBar.ts), the words
  // are written with no row under them: the keys and the right-click menu still format
  const barOpen = useFormatBarOpen();
  const barShown = focused && canWrite && barOpen && (!slack || over);
  // the card knows its formatting is out from the moment it is asked for until it is put away, so its one ring and
  // its square corners move on the slide's own clock (App.css .is-writing-bar), not when the slide has finished
  useLayoutEffect(() => {
    if (!card || !barShown) return;
    card.classList.add("is-writing-bar");
    return () => card.classList.remove("is-writing-bar");
  }, [card, barShown]);
  /** where the caret was in the text, for a toolbar control that takes the focus (the style picker, the link field) */
  const range = useRef<Range | null>(null);
  const restore = () => {
    const host = el.current;
    if (!host) return;
    host.focus({ preventScroll: true });
    const sel = window.getSelection();
    if (range.current && sel && host.contains(range.current.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(range.current);
    }
  };

  // draw the note's text, unless it's what the surface already holds (our own typing coming back)
  useLayoutEffect(() => {
    const host = el.current;
    if (!host || shown.current === text) return;
    const at = document.activeElement === host ? caretOffset(host) : null;
    const before = host.textContent ?? "";
    host.innerHTML = surfaceHtml(text);
    shown.current = text;
    wrote.current = false;
    drawn.current = at !== null ? htmlToMarkdown(host) : null;
    // someone else wrote while the caret was here: it stays with the words it was among
    if (at !== null) placeCaret(host, mapCaret(at, before, host.textContent ?? ""));
  }, [text]);

  // a note you just made is ready to type in (it arrives on everyone else's board without taking their caret)
  useEffect(() => {
    if (takeFreshNote(note.id) && canWrite) el.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const commit = useCallback(() => {
    const host = el.current;
    if (!host) return;
    const md = htmlToMarkdown(host);
    if (md === shown.current) return;
    // still what was drawn: the caret came and went, or a mark was put on and taken off again
    if (!wrote.current && md === drawn.current) return;
    wrote.current = true;
    shown.current = md;
    if (wordsRef.current) wordsRef.current.write(md);
    else updateNoteText(note.id, md);
  }, [note.id]);

  useEffect(() => {
    if (!focused) return;
    const read = () => {
      const sel = window.getSelection();
      if (!sel?.rangeCount || !el.current?.contains(sel.anchorNode)) return;
      range.current = sel.getRangeAt(0).cloneRange();
      setMarks(readMarks());
    };
    read();
    document.addEventListener("selectionchange", read);
    return () => document.removeEventListener("selectionchange", read);
  }, [focused]);

  /** the `:name:` the caret has just closed, as its emoji (chat/emoji.ts `shortcodeAt` says which ones count) */
  const emojiFromShortcode = () => {
    const sel = window.getSelection();
    const node = sel?.focusNode;
    if (!sel?.isCollapsed || !(node instanceof Text) || !el.current?.contains(node)) return;
    const hit = shortcodeAt(node.data.slice(0, sel.focusOffset));
    if (!hit) return;
    const r = document.createRange();
    r.setStart(node, sel.focusOffset - hit.length);
    r.setEnd(node, sel.focusOffset);
    sel.removeAllRanges();
    sel.addRange(r);
    document.execCommand("insertText", false, hit.char);
  };

  const command = useCallback(
    (cmd: string, value?: string, live = false) => {
      if (!el.current) return;
      // a key is pressed with the selection as it is now; a toolbar press has taken it away, so it's put back
      if (!live) restore();
      richCommand(cmd, value);
      commit();
      setMarks(readMarks());
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [commit],
  );

  /**
   * Pictures put in the words (2026-12-05, Josh: "the insert of images in line"): picked, pasted or dropped. Each is
   * uploaded to the board's archive (an upload, never deleted) and goes in at the caret as Foundation's own file, kept
   * in the markdown as `![name](/files/…)`; the note never fetches an address from elsewhere (utils/markdown OWN_IMAGE).
   */
  const putPictures = async (files: File[]) => {
    const pics = files.filter((f) => PICTURE.test(f.type));
    for (const f of pics) {
      try {
        const up = await uploadFile(f, activeBoard()?.boardId ?? "company");
        restore();
        const alt = escapeText(f.name.replace(/\.[^.]+$/, "").replace(/[[\]]/g, ""));
        document.execCommand("insertHTML", false, `<img class="md-img" src="/files/${up.id}" alt="${alt}">`);
        commit();
      } catch (e) {
        toast(`${f.name} didn't go in: ${(e as Error).message}`, "warn");
      }
    }
    return pics.length > 0;
  };
  const pickPictures = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/gif,image/webp,image/avif";
    input.multiple = true;
    input.onchange = () => void putPictures([...(input.files ?? [])]);
    input.click();
  };

  /**
   * Right-click in the words (2026-11-26, Josh: "you should be able to right click format selections, in addition
   * to other things to the note"): the selection's formatting, the clipboard, the text's size, and the note's own
   * card menu (frame it, full screen, float, copy a link, remove). A reader gets the card's menu only.
   *
   * Short (2026-12-04, Josh: "The formatting right context menu for notes is too long … also clean up what happens
   * after you dismiss it without action"): each kind of thing is one line of buttons that name themselves on
   * roll-over, the way a section's grid actions are: the marks and the link, the blocks and lists, the clipboard
   * and the size, then the card's own. Its tab says it's the words' menu, and which words. Closed with nothing
   * chosen, the note is as it was: being written in, with the same selection, or not, with nothing selected.
   */
  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const words = el.current;
    const sel = window.getSelection();
    // the selection in these words, or none (never one left over from before)
    range.current = sel?.rangeCount && words?.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
    const card = cardMenuItems(note.id, { x: e.clientX, y: e.clientY }) ?? [];
    const name = note.name || "Note";
    if (!canWrite) return openContextMenu(e.clientX, e.clientY, card, { kind: "Note", name, el: words?.closest(".frame-card") ?? words });
    // writing before the press (the press itself may have put the caret here on its way to the menu)
    const writing = !!words && focusBeforeMenu() === words;
    const before = writing ? range.current : null;
    const m = readMarks();
    const picked = !!range.current && !range.current.collapsed;
    const said = picked ? range.current!.toString().replace(/\s+/g, " ").trim() : "";
    const mod = (k: string) => `  ${keys(`mod+${k}`)}`;
    const pasteFrom = (plain: boolean) => {
      const put = (html: string | null, text: string) => {
        restore();
        if (html) document.execCommand("insertHTML", false, html);
        else document.execCommand("insertText", false, text);
        commit();
      };
      const asText = () => void navigator.clipboard.readText().then((t) => put(null, t), () => toastPaste());
      if (plain || !navigator.clipboard.read) return asText();
      void navigator.clipboard.read().then(async (items) => {
        const rich = items.find((i) => i.types.includes("text/html"));
        const text = items.find((i) => i.types.includes("text/plain"));
        const html = rich ? pastedHtml(await (await rich.getType("text/html")).text()) : null;
        put(html, text ? await (await text.getType("text/plain")).text() : "");
      }, asText);
    };
    const fmt = (row: string, label: string, cmd: string, on: boolean, look: Partial<MenuItem>): MenuItem => ({ row, label, on, action: () => command(cmd), ...look });
    const step = NOTE_SIZES.indexOf(note.size ?? "m");
    const smaller = NOTE_SIZES[step - 1] as NoteSize | undefined;
    const larger = NOTE_SIZES[step + 1] as NoteSize | undefined;
    const kind = blockOf(m);
    /** a menu line the caret's selection needs: says so when there is none */
    const needs = (label: string) => (picked ? label : `${label}: select some words first`);
    const items: MenuItem[] = [
      fmt("marks", `Bold${mod("B")}`, "bold", m.bold, { glyph: <b>B</b> }),
      fmt("marks", `Italic${mod("I")}`, "italic", m.italic, { glyph: <i>I</i> }),
      fmt("marks", `Underline${mod("U")}`, "underline", m.underline, { glyph: <u>U</u> }),
      fmt("marks", "Strikethrough", "strikeThrough", m.strike, { glyph: <s>S</s> }),
      { row: "marks", glyph: <HighlightGlyph />, label: m.highlight ? "Highlight off" : needs("Highlight"), on: !!m.highlight, disabled: !picked && !m.highlight, action: () => command("highlight") },
      { row: "marks", glyph: <CodeGlyph />, label: m.code ? "Code off" : needs("Code"), on: !!m.code, disabled: !picked && !m.code, action: () => command("inlineCode") },
      // the styles, each as its own mark (the toolbar's picker draws them in their own look)
      ...BLOCK_KINDS.filter((k) => k.id === "p" || k.id === "h1" || k.id === "h2" || k.id === "h3" || k.id === "quote" || k.id === "pre").map(
        (k): MenuItem => ({ row: "blocks", glyph: <BlockGlyph kind={k.id} />, label: `${k.label}: ${k.hint.toLowerCase()}`, on: kind === k.id, action: () => command(...k.cmd) }),
      ),
      ...BLOCK_KINDS.filter((k) => k.id === "ul" || k.id === "ol" || k.id === "todo").map(
        (k): MenuItem => ({ row: "lists", glyph: <BlockGlyph kind={k.id} />, label: k.label, on: kind === k.id, action: () => command(...k.cmd) }),
      ),
      { row: "lists", gap: true, glyph: <DividerGlyph />, label: "Divider: a line across", action: () => command("divider") },
      // what can be put in at the caret
      {
        row: "insert",
        glyph: <EmojiGlyph />,
        label: "Emoji…  or type :name:",
        action: () => {
          restore();
          setFocused(true);
          setEmojiAsk((n) => n + 1);
        },
      },
      { row: "insert", glyph: <ImageGlyph />, label: "Picture from this computer…", action: () => (restore(), pickPictures()) },
      {
        row: "insert",
        glyph: <LinkGlyph />,
        label: needs("Link the selected words…"),
        disabled: !picked,
        action: () => {
          restore();
          setFocused(true);
          setLinkAsk((n) => n + 1);
        },
      },
      { row: "insert", glyph: <ClearGlyph />, label: needs("Clear formatting"), disabled: !picked, action: () => command("removeFormat") },
      { row: "clip", short: "Cut", label: `Cut${mod("X")}`, disabled: !picked, action: () => (restore(), document.execCommand("cut"), commit()) },
      { row: "clip", short: "Copy", label: `Copy${mod("C")}`, disabled: !picked, action: () => (restore(), document.execCommand("copy")) },
      { row: "clip", short: "Paste", label: `Paste${mod("V")}`, action: () => pasteFrom(false) },
      { row: "clip", short: "Plain", label: `Paste without formatting  ${keys("mod+shift+V")}`, action: () => pasteFrom(true) },
      { row: "clip", gap: true, short: "A−", label: smaller ? `Smaller text: ${SIZE_NAMES[smaller].toLowerCase()}` : "Smaller text: this is the smallest", disabled: !smaller, action: () => smaller && setNoteSize(note.id, smaller) },
      { row: "clip", short: "A+", label: larger ? `Larger text: ${SIZE_NAMES[larger].toLowerCase()}` : "Larger text: this is the largest", disabled: !larger, action: () => larger && setNoteSize(note.id, larger) },
    ];
    // the card itself (framing, its neuron view, full screen, remove) is on its bar and in a right-click on its edge
    // or bar, not here: this menu is the words' (DESIGN §5 Card chrome rule 9, plan note-format-menu)
    openContextMenu(e.clientX, e.clientY, items, {
      kind: picked ? "Selected text" : "Text",
      name: picked ? `“${said.length > 28 ? `${said.slice(0, 27)}…` : said}”` : name,
      el: words,
      onDismiss: () => {
        const w = el.current;
        if (!w) return;
        if (writing) {
          // still writing, the caret or the selection where it was
          if (document.activeElement !== w) w.focus({ preventScroll: true });
          range.current = before;
          restore();
          return;
        }
        // not writing before: nothing the press put here stays (the caret, a word it selected)
        const s = window.getSelection();
        if (s?.anchorNode && w.contains(s.anchorNode)) s.removeAllRanges();
        if (document.activeElement === w) w.blur();
      },
    });
  };

  return (
    <>
      <div
        ref={(n) => {
          el.current = n;
          if (n !== surface) setSurface(n);
        }}
        className={`note-rendered rich-text${focused ? " is-writing" : ""}`}
        onContextMenu={onContextMenu}
        contentEditable={canWrite}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline
        aria-label={note.name}
        data-placeholder={canWrite ? "Type here" : ""}
        data-rich-note={note.id}
        spellCheck
        onFocus={() => {
          setFocused(true);
          if (!wrote.current && el.current) drawn.current = htmlToMarkdown(el.current);
          try {
            document.execCommand("defaultParagraphSeparator", false, "p");
          } catch { /* an old engine: it makes <div>s, which read the same */ }
        }}
        onBlur={(e) => {
          // the toolbar is part of the box: pressing it isn't leaving
          // nor is its emoji picker (on the page, apart from the card)
          if ((e.relatedTarget as HTMLElement | null)?.closest(".rich-bar, .rich-emoji")) return;
          commit();
          setFocused(false);
          // WebKit keeps the selection in the words after they lose focus, and sends the next ⌘V to them: a note
          // nobody is writing in holds no selection (2026-12-04, found pasting a card after Esc on the Mac's engine)
          const sel = window.getSelection();
          if (sel?.anchorNode && e.currentTarget.contains(sel.anchorNode)) sel.removeAllRanges();
        }}
        onInput={(e) => {
          // `:tada:` becomes 🎉 as its second colon is typed (one undo step, like any typing)
          if ((e.nativeEvent as InputEvent).data?.endsWith(":")) emojiFromShortcode();
          commit();
        }}
        // the board's one-key shortcuts and the grid's keys stand down while writing
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") (e.currentTarget as HTMLElement).blur();
          // ⌘B / ⌘I / ⌘U (2026-12-04, Josh: "command b to bold in text mode"): ours, not the engine's. Chrome does
          // them itself, but the Mac app's WebKit only through a Format menu it doesn't have, so they did nothing there
          const fmtKey = formatKey(e);
          if (fmtKey) {
            e.preventDefault();
            command(fmtKey, undefined, true);
          }
          // ⌘⇧V / Ctrl+Shift+V: the paste that follows is the words alone
          if (e.key.toLowerCase() === "v" && (e.metaKey || e.ctrlKey) && !e.altKey) {
            plainPaste.current = e.shiftKey;
            if (e.shiftKey) {
              // on a Mac ⌘⇧V is the Edit menu's Paste and Match Style: where there is no such menu (a browser
              // without one, the app's WebKit) no paste follows the key, so the words are read from the clipboard
              const box = e.currentTarget as HTMLElement;
              const seen = pastes.current + cardPastesInWords();
              setTimeout(() => {
                if (pastes.current + cardPastesInWords() !== seen || document.activeElement !== box) return;
                plainPaste.current = false;
                void navigator.clipboard?.readText?.().then(
                  (t) => {
                    if (!t || document.activeElement !== box) return;
                    document.execCommand("insertText", false, t);
                    commit();
                  },
                  () => toastPaste(),
                );
              }, 0);
            }
          }
        }}
        onKeyUp={(e) => e.stopPropagation()}
        onPaste={(e) => {
          // only while it's written in (a paste WebKit aims at the words after they've lost focus is the grid's)
          if (document.activeElement !== e.currentTarget) return;
          pastes.current++;
          // a picture on the clipboard (a screenshot, a copied image) goes in as one, at the caret
          const files = [...e.clipboardData.files];
          if (files.some((f) => PICTURE.test(f.type))) {
            e.preventDefault();
            e.stopPropagation();
            void putPictures(files);
            return;
          }
          // what was copied keeps its formatting, as far as a note can hold it (pastedHtml); with Shift, or when
          // there's none, the words alone, in the formatting of where they land
          e.preventDefault();
          const plain = plainPaste.current;
          plainPaste.current = false;
          const html = plain ? null : pastedHtml(e.clipboardData.getData("text/html"));
          if (html) document.execCommand("insertHTML", false, html);
          else document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
        }}
        onDragOver={(e) => {
          if (canWrite && [...e.dataTransfer.items].some((i) => i.kind === "file" && PICTURE.test(i.type))) {
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = "copy";
          }
        }}
        onDrop={(e) => {
          // a picture dropped on the words goes in where it fell, not as a card of its own on the section
          const files = [...e.dataTransfer.files];
          if (!canWrite || !files.some((f) => PICTURE.test(f.type))) return;
          e.preventDefault();
          e.stopPropagation();
          const at = document.caretRangeFromPoint?.(e.clientX, e.clientY);
          if (at && el.current?.contains(at.startContainer)) range.current = at;
          void putPictures(files);
        }}
        onClick={(e) => {
          const a = (e.target as HTMLElement).closest("a[href]") as HTMLAnchorElement | null;
          // a link opens for a reader, and with ⌘/Ctrl for a writer (a plain click places the caret)
          if (a && (!canWrite || e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void openExternal(a.href);
          }
        }}
      />
      <NoteBlocks surface={surface} canWrite={canWrite} commit={commit} page={page} />
      {portalTo(
        card,
        <AnimatePresence>
          {barShown && (
            <motion.div
              key="bar"
              className={`rich-bar-slot${card ? " is-under" : ""}`}
              // the box grows down to hold it: it slides down out from behind the card's foot, no fade, and back the
              // same way (DESIGN §5 Card chrome: --dur-quick, ease-out-soft). Full screen it floats inside (App.css).
              // Its clip opens outward as it goes, as the carrier's rim grows beside it (2026-12-06).
              initial={card ? { y: "-100%", clipPath: "inset(100% 4px -6px 4px)" } : { opacity: 0, y: 6 }}
              // once out, the clip opens below so the More menu can hang under the bar
              animate={card ? { y: 0, clipPath: "inset(0% 0px -6px 0px)", transitionEnd: { clipPath: "inset(0% -6px -400px -6px)" }, transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] } } : { opacity: 1, y: 0, transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] } }}
              // it goes after the chrome's 140 ms linger, as the bar does, so the ring and it go back together
              exit={card ? { y: "-100%", clipPath: "inset(100% 4px -6px 4px)", transition: { duration: 0.16, delay: 0.14, ease: [0.22, 1, 0.36, 1] } } : { opacity: 0, y: 6, transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] } }}
              onBlur={(e) => {
                // leaving the toolbar for anywhere but the text puts it away
                const to = e.relatedTarget as HTMLElement | null;
                if (to && (to === el.current || to.closest(".rich-bar, .rich-emoji"))) return;
                if (!to && e.currentTarget.contains(document.activeElement)) return;
                setFocused(false);
              }}
            >
              <RichToolbar
                marks={marks}
                size={note.size ?? "m"}
                onSize={(s) => setNoteSize(note.id, s)}
                linkAsk={linkAsk}
                emojiAsk={emojiAsk}
                onImage={pickPictures}
                onEmoji={(c) => {
                  // in at the caret (or over the selection), kept in the markdown as the character itself
                  restore();
                  document.execCommand("insertText", false, c);
                  commit();
                }}
                onEmojiAway={restore}
                onCommand={command}
                onLink={(url) => {
                  restore();
                  document.execCommand("createLink", false, url);
                  commit();
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>,
      )}
    </>
  );
}

/** the pictures a note takes in its words (what utils/markdown shows from Foundation's files) */
const PICTURE = /^image\/(?:png|jpe?g|gif|webp|avif)$/;

/** the browser keeps the clipboard from a page that wasn't given it: the keys still paste */
function toastPaste() {
  toast(`The browser keeps the clipboard from menus here: press ${IS_MAC ? "⌘" : "Ctrl+"}V to paste.`, "warn");
}

const portalTo = (to: HTMLElement | null, node: React.ReactNode) => (to ? createPortal(node, to) : node);
