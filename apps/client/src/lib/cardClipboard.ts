/**
 * Copy, cut and paste of cards on the grid (2026-11-25, Josh: CAD cards an agent pulls out of an app are cut or
 * copied and pasted elsewhere to keep working on them apart).
 *
 *   ⌘C / Ctrl+C   copy the selected card
 *   ⌘X / Ctrl+X   copy it and remove it, the way Delete does (⌘Z puts it back; a card that asks first still asks)
 *   ⌘D / Ctrl+D   a copy of the selected card beside it; the clipboard keeps what it has
 *   ⌘V / Ctrl+V   paste copies (new ids, no wires) into the section under the pointer, else the one you're in
 *
 * The copy is held here and in localStorage. The OS clipboard gets its words and a marker, `foundation-cards:<n>`.
 * A newer file on the clipboard goes to UploadTray. Where the
 * browser fires no copy or paste event (nothing selected, on some webviews) the keys fall back to the async
 * clipboard, and when that can't be read either, to the cards if they were the last thing copied in Foundation.
 *
 * The keys are the grid's only when nothing else has them: a field, a note's editor, a table's cells, a machine's
 * shell keep their own. Viewers copy; they don't cut or paste.
 *
 * On a Mac (2026-12-04, Josh: "make sure we can copy paste things here on the mac using the standard mac shortcuts"):
 *  - a click on a card leaves the keys with the shell's <main> (it takes focus for the skip link): that's the grid's
 *  - ⌘C in a note you're writing in, with no words picked, copies the note (a word processor's ⌘C has nothing to
 *    take there); with words picked it's the words, as always
 *  - ⌘C / ⌘X copy from the key itself, with a copy the page starts (`execCommand("copy")`): the Mac app's WebKit only
 *    fires a copy for the Edit menu when it thinks there's something to copy, and a picked card isn't text to it. For
 *    the same reason the before-events are answered, so Edit → Copy, Cut and Paste in the menu bar are on for a card
 *  - the OS clipboard gets the card's words as plain text too (a note's markdown), so ⌘V in a text box, here or in
 *    another app, pastes what the card says; the marker rides along as its own type
 *
 * A note's words (2026-12-04, Josh: "copy and paste keyboard shortcuts to work on notes and other primitives"): a
 * press on a note puts the caret in its words, so the keys would never reach its card. ⌘V there pastes cards when
 * cards are what is on the clipboard (their marker would otherwise be typed into the note); anything else pastes
 * into the note as it always did. ⌘X in a note's words is the words' alone.
 *
 * The same three are on a card's menu and a section's (Copy, Cut, Paste), through `clipActs` (cardMenu.ts).
 */

import { parseYouTube } from "./youtube";
import { openUrlAsPanel } from "../shell/CommandBar";
import { activeBoard } from "../sync/board";
import { getObject, getState, leafSection, pileOrder, putCards, revealInFlow, sectionAtWorld, sectionById, sectionCardRect, sectionFit, uid, CONTENT_PAD, SECTION_HEADER, type AnyObject, type MediaMeta } from "../state/store";
import { camera, toWorld } from "../state/camera";
import { getUi, toast } from "../state/ui";
import { IMG_PREFIX, workbook } from "../engine/workbook";
import { clipOf, markerOf, parseMarker, pasteCards, type Clip, type ClipCard, type Pasted } from "../state/cardClip";
import { vectorFiles, type VectorNode } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { clipActs, kindWord, removeCard } from "../components/cardMenu";
import { liftToFront } from "./flowCarry";
import { gridPointAt } from "./ingest";
import { holdsKeys } from "./keysHeld";
import { keys } from "./keys";

const KEY = "foundation.cardclip.v1";

let held: Clip | null = null;
/** something else was copied in Foundation since (text in a note, a link): the cards are no longer the last copy */
let superseded = false;
/** the plain text the last card copy put on the OS clipboard beside its marker */
let lastWords: string | null = null;
/** pastes the cards took from text being written in (a note's ⌘⇧V fallback asks: RichText.tsx) */
let wordPastes = 0;
export const cardPastesInWords = () => wordPastes;

function readStored(): Clip | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Clip | null;
    return v && typeof v.n === "number" && Array.isArray(v.cards) ? v : null;
  } catch {
    return null;
  }
}
function store(c: Clip) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* too big or storage off: this window still has it */
  }
}

/** something that takes typing has the keys (a field, a note's editor, a rich text box) */
function textHas(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.closest) return false;
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !!el.closest(".cm-editor, .rich-text, [contenteditable]:not([contenteditable='false']), .xterm");
}

/** the page, the grid or a card's own frame has the keys, not a control inside a card that keeps its own (a table's cells) */
export function gridOrCard(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || el === document.body || el === document.documentElement) return true;
  // the shell's <main> takes focus from a click on anything in it that takes none itself (a card's bar, the grid)
  if (el.matches?.(".grid-viewport, .grid-world, #main-content")) return true;
  // a model's own gizmo and sliders take the arrow keys and Enter, never a copy (2026-12-27, Josh: "CAD objects and most
  // objects should be copyable with keyboard shortcuts"): turning a part left it with a card no key could copy
  if (el.closest?.(".cad-gizmo, .cad-stage, [role='slider']")) return true;
  // looked for inside the card only: <main> takes focus too, and counting it left every button on a card without the keys
  const card = el.closest?.(".frame-anchor");
  const keeps = el.closest?.("[tabindex]:not(.frame-anchor), iframe");
  return !!card && !(keeps && card.contains(keeps));
}

/** what is highlighted on the page belongs to another card than this element's: nobody is about to copy it */
function letGoOfWords(pressed: Element) {
  const s = window.getSelection();
  const n = s && !s.isCollapsed ? s.anchorNode : null;
  const from = n instanceof Element ? n : n?.parentElement;
  if (!s || !from) return;
  const card = pressed.closest("[data-obj-id]");
  if (!card || !card.contains(from)) s.removeAllRanges();
}

/** text the person selected on the page: ⌘C is for that */
function textSelected(): boolean {
  const s = typeof window !== "undefined" ? window.getSelection?.() : null;
  return !!s && !s.isCollapsed && s.toString().trim().length > 0;
}

/** the caret is in a note's formatted words, on its card on the grid (not its markdown editor, not a page's field) */
function inNoteWords(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el?.closest?.(".frame-anchor .rich-text") && !el.closest(".cm-editor");
}

/** `words`: a note's words count as the grid's too (the caller checks that cards are what's pasted) */
function free(t: EventTarget | null, onGrid: () => boolean, words = false): boolean {
  const ui = getUi();
  if (!onGrid() || ui.command || ui.presenting || holdsKeys(t)) return false;
  if (textHas(t)) return words && inNoteWords(t);
  return gridOrCard(t);
}

function selected(): AnyObject | null {
  const st = getState();
  return st.focusLevel === "object" && st.activeObjectId ? getObject(st.activeObjectId) : null;
}

/** the caret is in the words of the note that's selected, with none of them picked: ⌘C is the note's */
function inSelectedNote(t: EventTarget | null, onGrid: () => boolean): boolean {
  const el = t as HTMLElement | null;
  const o = selected();
  if (!o || !("text" in o) || !el?.closest || !onGrid() || textSelected()) return false;
  const ui = getUi();
  if (ui.command || ui.presenting) return false;
  const slot = el.closest<HTMLElement>("[data-obj-id]");
  // the formatted words only: in the markdown, CodeMirror's ⌘C with nothing picked copies the line, as editors do
  return slot?.dataset.objId === o.id && !!el.closest(".rich-text");
}

/** a copy of the selected card is what this key or event would do */
function copiesCard(t: EventTarget | null, onGrid: () => boolean, cut: boolean): boolean {
  if (textSelected() || !selected()) return false;
  return free(t, onGrid) || (!cut && inSelectedNote(t, onGrid));
}

/** what the OS clipboard's plain text says for a card: a note's markdown, a table's name, a link's address… */
function wordsOf(o: AnyObject): string {
  if ("text" in o && typeof o.text === "string" && o.text.trim()) return o.text;
  const u = (o as { url?: unknown }).url;
  if (typeof u === "string" && u) return u;
  return o.name || kindWord(o);
}

/**
 * where a paste really goes: a browser aims it at text that still holds a selection after it lost focus (a note left
 * with Esc, a table's cell after a press on the paper beside it); the keys are elsewhere by then, so the paste is
 * whatever has focus's
 */
function aimOf(t: EventTarget | null): EventTarget | null {
  const el = t as HTMLElement | null;
  const box = el?.closest?.<HTMLElement>("[contenteditable]:not([contenteditable='false']), input, textarea, [tabindex]");
  if (!box || box.contains(document.activeElement)) return t;
  return document.activeElement ?? document.body;
}

/** the type the marker rides in beside the plain text (WebKit and Chrome keep a page's own types for its origin) */
export const MARKER_TYPE = "application/x-foundation-cards";

/**
 * A picture copied out of a table's cell (2026-12-14, Josh: "be copyable so that I can copy an image and paste it in a
 * table cell or in the section again"): held as a picture card, so ⌘V on the grid puts it in a section as one, while
 * the cell's own text (`img::…`) goes beside it for another cell. Returns the marker for the OS clipboard.
 */
export function holdPicture(name: string, src: string, size: { w: number; h: number }): string {
  const scale = Math.min(1, 560 / size.w, 460 / size.h);
  const card: MediaMeta = {
    id: "",
    sectionId: "",
    name,
    x: 0,
    y: 0,
    w: Math.max(180, Math.round(size.w * scale)),
    h: Math.max(120, Math.round(size.h * scale)),
    src,
    media: "image",
    autoplay: false,
    muted: true,
    float: false,
    bornAt: Date.now(),
  };
  const clip: Clip = { n: Date.now(), board: activeBoard()?.boardId ?? "", cards: [{ kind: "media", card }] };
  held = clip;
  superseded = false;
  lastWords = null;
  store(clip);
  return markerOf(clip.n);
}

/** a copied picture card, as a table's cell holds it (`img::<name>::<src>`), when one picture is what's held under that marker */
export function heldPictureRaw(marker: string | null | undefined): string | null {
  const n = parseMarker(marker);
  const clip = n === null ? null : clipFor(n);
  const one = clip?.cards.length === 1 ? clip.cards[0] : null;
  if (one?.kind !== "media" || one.card.media !== "image" || !/^(\/files\/|data:image\/)/.test(one.card.src)) return null;
  if (clip!.board && clip!.board !== (activeBoard()?.boardId ?? "")) return null; // its file is that grid's
  return `${IMG_PREFIX}${one.card.name.replace(/::/g, ":") || "picture"}::${one.card.src}`;
}

/** a drawing or a picture copied on this grid, for the drawing editor's paste (vector/clip.ts) */
export function heldForDrawing(text: string): { kind: "shapes"; nodes: VectorNode[]; art: unknown } | { kind: "picture"; src: string; w: number; h: number } | null {
  const n = parseMarker(text);
  const clip = n === null ? sameWords(text) : clipFor(n);
  const one = clip?.cards.length === 1 ? clip.cards[0]! : null;
  if (!one || (clip!.board && clip!.board !== (activeBoard()?.boardId ?? ""))) return null;
  if (one.kind === "panel" && one.shapes?.length) return { kind: "shapes", nodes: one.shapes, art: one.card.art };
  return one.kind === "media" && one.card.media === "image" && one.card.src.startsWith("/files/") ? { kind: "picture", src: one.card.src.split("?")[0]!, w: one.card.w, h: one.card.h } : null;
}

/** the card, and the notes lying under it, as clips (the top one last), or why it can't be copied */
function clipsOf(o: AnyObject): { cards: ClipCard[]; under: string[] } | { refuse: string } {
  const cells: Record<string, string> = {};
  if ("cols" in o) for (const [k, c] of workbook.getTable(o.id)?.cells ?? []) if (c.raw) cells[k] = c.raw;
  const r = clipOf(o, cells, activeBoard()?.cadNotes(o.id), activeBoard()?.vectorNodes(o.id));
  if ("refuse" in r) return r;
  const under = "text" in o ? pileOrder(o.id).slice(1) : [];
  const beneath = under.flatMap((id) => {
    const n = getObject(id);
    const c = n && clipOf(n);
    return c && "clip" in c ? [c.clip] : [];
  });
  return { cards: [...beneath, r.clip], under };
}

/** what was drawn on a pasted card, or is the card, goes in once the card is there */
function bringDrawings(pasted: Pasted[]) {
  for (const p of pasted) {
    if (p.drawn) activeBoard()?.bringCadNotes(p.card.id, p.drawn);
    if (p.shapes) activeBoard()?.putVectors(p.card.id, p.shapes, [], false);
  }
}

/** a copy of the card beside it, the way a paste puts one there, without touching the clipboard */
function duplicate(o: AnyObject) {
  if (getUi().role === "viewer") return toast("View only: copies need someone who can edit this board", "warn");
  const r = clipsOf(o);
  if ("refuse" in r) return toast(r.refuse, "warn");
  activeBoard()?.gridStep();
  const pasted = pasteCards(r.cards, { sectionId: o.sectionId, at: null }, { round: 1, now: Date.now(), id: uid, tableNames: Object.values(getState().tables).map((t) => t.name) });
  putCards(pasted, o.sectionId);
  bringDrawings(pasted);
  const mine = pasted[pasted.length - 1]!.card;
  liftToFront(mine.id);
  revealInFlow(mine.id);
}

/** copy a card into Foundation's clipboard (cut: and remove it); the marker and its words, or null */
function copyCard(o: AnyObject | null, cut: boolean): { marker: string; words: string } | null {
  if (!o) return null;
  if (cut && getUi().role === "viewer") {
    toast("View only: you can copy cards here, not cut them", "warn");
    return null;
  }
  // a pile of notes is copied whole
  const r = clipsOf(o);
  if ("refuse" in r) {
    toast(r.refuse, "warn");
    return null;
  }
  const clip: Clip = { n: Date.now(), board: activeBoard()?.boardId ?? "", cards: r.cards };
  held = clip;
  superseded = false;
  store(clip);
  const name = o.name || kindWord(o);
  const words = wordsOf(o);
  lastWords = words;
  if (cut) {
    activeBoard()?.gridStep();
    const gone = removeCard(o.id);
    if (gone) for (const id of r.under) removeCard(id);
    toast(gone ? `Cut ${name} · ${keys("mod+V")} pastes it, ${keys("mod+Z")} puts it back` : `Copied ${name}: it asks before it goes`);
  } else toast(`Copied ${name} · ${keys("mod+V")} pastes it`);
  return { marker: markerOf(clip.n), words };
}

/** the clip a marker names: this window's, or one another window of the app left in storage */
function clipFor(n: number): Clip | null {
  if (held?.n === n) return held;
  const s = readStored();
  if (s?.n === n) {
    held = s;
    lastWords = null;
    return s;
  }
  return null;
}

/** an engine that dropped the marker's own type: the words alone are the cards while they're still the last copy */
function sameWords(text: string): Clip | null {
  return held && !superseded && lastWords !== null && text === lastWords ? held : null;
}

type Point = { x: number; y: number };
let pointer: Point | null = null;
const pointerTarget = () => pointer ? gridPointAt(pointer.x, pointer.y) : null;
let lastPaste: { n: number; section: string; at: Point | null; round: number } | null = null;

/** paste the held cards where the pointer is (or the section you're in, or the one they came from) */
function paste(clip: Clip, at = pointerTarget()) {
  if (getUi().role === "viewer") {
    toast("View only: pasting needs someone who can edit this board", "warn");
    return;
  }
  // a file or a picture is the grid's own record of its bytes: on another grid it would be a card nobody there can open
  // (the card's menu sends it, and the server gives that grid its own record)
  const here = activeBoard()?.boardId ?? "";
  if (clip.board && clip.board !== here && clip.cards.some((c) => c.kind === "media" || (c.kind === "panel" && (c.card.fileId || c.card.loop || c.card.panel === "file" || (c.shapes && vectorFiles(c.shapes).length > 0))))) {
    toast("A file card pastes on the grid it came from. To put it on this one, use Send to grid on its menu.", "warn");
    return;
  }
  const st = getState();
  const under = at ? sectionAtWorld(at.x, at.y) : null;
  const first = clip.cards[0]?.card;
  let sec = under ?? st.sections[st.activeSectionId] ?? (first ? sectionById(first.sectionId) : undefined);
  if (!sec) {
    toast("Point at a section, then paste", "warn");
    return;
  }
  let local: { x: number; y: number } | null = null;
  const leaf = leafSection(sec.id);
  if (leaf !== sec.id) sec = sectionById(leaf) ?? sec;
  else if (under && at) {
    // the content point under the pointer, as a card dropped there lands (store.placeAtWorld)
    const card = sectionCardRect(st.grid, sec);
    const s = sectionFit(sec.id);
    local = { x: (at.x - card.x - 1) / s - CONTENT_PAD - 24, y: (at.y - card.y - 1 - SECTION_HEADER) / s - CONTENT_PAD - 16 };
  }
  const round = lastPaste?.n === clip.n && lastPaste.section === sec.id && lastPaste.at?.x === at?.x && lastPaste.at?.y === at?.y
    ? lastPaste.round + 1 : 1;
  lastPaste = { n: clip.n, section: sec.id, at, round };
  activeBoard()?.gridStep();
  const pasted = pasteCards(clip.cards, { sectionId: sec.id, at: local }, {
    round,
    now: Date.now(),
    id: uid,
    tableNames: Object.values(getState().tables).map((t) => t.name),
  });
  putCards(pasted, sec.id);
  for (const p of pasted) {
    liftToFront(p.card.id);
    revealInFlow(p.card.id);
    bringDrawings([p]);
  }
  const one = pasted.length === 1 || clip.cards.some((c) => c.kind === "note" && c.card.under) ? pasted[pasted.length - 1]!.card : null;
  toast(`Pasted ${one ? one.name || kindWord(one) : `${pasted.length} cards`}${clip.cards.some((c) => c.kind === "panel" && c.card.feed) ? " · unlinked from its app: it keeps its last model" : ""}`);
}

/** bind the keys and the clipboard events; `onGrid` says whether a grid is what's on screen. Returns the unbinding. */
export function installCardClipboard(onGrid: () => boolean): () => void {
  const move = (e: PointerEvent) => {
    pointer = { x: e.clientX, y: e.clientY };
  };

  let forcing: { card: AnyObject; cut: boolean } | null = null;
  let pastes = 0;

  // the clipboard events: the marker goes on the OS clipboard with the copy, and a paste reads it back
  const onCopy = (e: ClipboardEvent, cut: boolean) => {
    if (forcing === null && (e.defaultPrevented || !copiesCard(e.target, onGrid, cut))) {
      // a copy of anything else in Foundation: the cards stop being the last thing copied
      superseded = true;
      return;
    }
    const requested = forcing;
    forcing = null;
    const got = requested ? copyCard(requested.card, requested.cut) : copyCard(selected(), cut);
    e.preventDefault();
    e.stopPropagation();
    if (!got || !e.clipboardData) return;
    e.clipboardData.setData("text/plain", got.words);
    try {
      e.clipboardData.setData(MARKER_TYPE, got.marker);
    } catch {
      /* an engine without a page's own types: the marker is the plain text instead */
      e.clipboardData.setData("text/plain", got.marker);
    }
  };
  const copy = (e: ClipboardEvent) => onCopy(e, false);
  const cut = (e: ClipboardEvent) => onCopy(e, true);
  const onPaste = (e: ClipboardEvent) => {
    pastes++;
    const aim = aimOf(e.target);
    if (e.defaultPrevented || !free(aim, onGrid, true)) return;
    const cd = e.clipboardData;
    if (!cd) return;
    const words = textHas(aim);
    const n = parseMarker(cd.getData(MARKER_TYPE)) ?? parseMarker(cd.getData("text/plain"));
    // in a note's words, only a card copy is ours: anything else (its own words too) is the note's to paste
    if (words && n === null) return;
    // files on the clipboard are newer than any card copy: they're UploadTray's
    if (cd.files.length || [...cd.items].some((i) => i.kind === "file")) {
      superseded = true;
      return;
    }
    const clip = n === null ? sameWords(cd.getData("text/plain")) : clipFor(n);
    if (!clip) {
      superseded = true;
      // a YouTube link pasted on the grid is its video, in the section in use (components/YouTubeCard.tsx)
      const text = cd.getData("text/plain").trim();
      if (!words && !/\s/.test(text) && parseYouTube(text) && getUi().role !== "viewer") {
        e.preventDefault();
        void openUrlAsPanel(text, "link");
      }
      // shapes copied in a drawing, or an SVG from another program, land as a drawing
      else if (!words && !FLOWFORM && /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(text) && getUi().role !== "viewer") {
        e.preventDefault();
        const [shapes, spot] = [cd.getData("application/x-foundation-shapes"), pointerTarget()];
        void import("../vector/drawings").then((m) => m.drawingFromPaste(text, shapes, spot));
      }
      return;
    }
    e.preventDefault();
    // the note under the caret doesn't type the marker; words it was aimed at but aren't written in don't get it
    if (words) {
      wordPastes++;
      e.stopImmediatePropagation();
    }
    else if (aim !== e.target) e.stopPropagation();
    paste(clip);
  };
  // WebKit (the Mac app) asks these before it turns Edit → Copy, Cut and Paste on: a picked card says yes
  const beforeCopy = (e: Event) => {
    if (copiesCard(e.target, onGrid, e.type === "beforecut")) e.preventDefault();
  };
  const beforePaste = (e: Event) => {
    if ((held || readStored()) && free(aimOf(e.target), onGrid)) e.preventDefault();
  };

  // The keyboard and the menu both put the card's words and its marker on the clipboard in one write.
  const copyObject = (card: AnyObject | null, cut: boolean) => {
    if (!card) return;
    forcing = { card, cut };
    try {
      document.execCommand("copy");
    } catch {
      /* no copy command here: below */
    }
    if (!forcing) return;
    forcing = null;
    const got = copyCard(card, cut);
    if (got) void navigator.clipboard?.writeText?.(got.marker).catch(() => {});
  };

  const onCopyKey = (e: KeyboardEvent) => {
    const mod = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
    if (!mod || e.repeat || e.defaultPrevented) return;
    const k = e.key.toLowerCase();
    if (k === "c" || k === "x") {
      const isCut = k === "x";
      if (!copiesCard(e.target, onGrid, isCut)) return;
      e.preventDefault();
      copyObject(selected(), isCut);
    }
  };
  // A second key must never re-arm the previous key's fallback after its native paste arrived.
  const readPaste = (at: Point | null, menu: boolean) => {
    const board = activeBoard();
    const mine = held;
    const seen = pastes;
    const current = () => seen === pastes && held === mine && board === activeBoard() && (menu ? onGrid() : free(document.activeElement, onGrid));
    const read = async () => {
      if (!current()) return;
      const text = await navigator.clipboard?.readText?.().catch(() => undefined);
      if (!current()) return;
      if (text === undefined) {
        const last = mine ?? (menu ? readStored() : null);
        if (last && !superseded) paste(last, at);
        else if (menu) toast("Nothing copied from a grid is on the clipboard", "warn");
        return;
      }
      const n = parseMarker(text);
      const clip = n === null ? sameWords(text) : clipFor(n);
      if (clip) paste(clip, at);
      else if (menu) toast("The clipboard holds something else now: copy the card again", "warn");
    };
    if (menu) void read();
    else setTimeout(read, 0);
  };
  // Ctrl+A on the grid used to paint every word on the page, and that highlight then took every ⌘C after it
  const onAll = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "a" && !e.defaultPrevented && free(e.target, onGrid)) e.preventDefault();
  };
  // ⌘D / Ctrl+D: a copy beside it, and what is on the clipboard stays there
  const onDouble = (e: KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.repeat || e.defaultPrevented || e.key.toLowerCase() !== "d") return;
    const o = selected();
    if (!o || !free(e.target, onGrid)) return;
    e.preventDefault();
    duplicate(o);
  };
  const onPress = (e: PointerEvent) => {
    const t = e.target instanceof Element ? e.target : null;
    if (e.button === 0 && t?.closest(".grid-viewport")) letGoOfWords(t);
  };
  const onKey = (e: KeyboardEvent) => {
    const mod = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
    if (!mod || e.repeat || e.defaultPrevented || e.key.toLowerCase() !== "v") return;
    if (!held || getUi().role === "viewer" || !free(e.target, onGrid)) return;
    readPaste(pointerTarget(), false);
  };

  // a card's menu and a section's (cardMenu.ts, sectionMenu.ts): the same copy, cut and paste, by hand
  clipActs.copy = (id, cut) => copyObject(getObject(id), cut);
  clipActs.canPaste = () => getUi().role !== "viewer" && !!(held ?? readStored());
  clipActs.paste = (at) => {
    // The fading menu can still cover the original click during hit testing.
    readPaste(at ? toWorld(at.x - camera.left, at.y - camera.top) : pointerTarget(), true);
  };

  window.addEventListener("pointermove", move, { passive: true });
  window.addEventListener("copy", copy, true);
  window.addEventListener("cut", cut, true);
  window.addEventListener("paste", onPaste, true);
  window.addEventListener("beforecopy", beforeCopy, true);
  window.addEventListener("beforecut", beforeCopy, true);
  window.addEventListener("beforepaste", beforePaste, true);
  window.addEventListener("keydown", onCopyKey, true);
  window.addEventListener("keydown", onKey);
  window.addEventListener("keydown", onAll);
  window.addEventListener("keydown", onDouble);
  window.addEventListener("pointerdown", onPress, true);
  clipActs.duplicate = (id) => {
    const o = getObject(id);
    if (o) duplicate(o);
  };
  return () => {
    clipActs.copy = clipActs.paste = clipActs.canPaste = clipActs.duplicate = undefined;
    window.removeEventListener("keydown", onAll);
    window.removeEventListener("keydown", onDouble);
    window.removeEventListener("pointerdown", onPress, true);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("copy", copy, true);
    window.removeEventListener("cut", cut, true);
    window.removeEventListener("paste", onPaste, true);
    window.removeEventListener("beforecopy", beforeCopy, true);
    window.removeEventListener("beforecut", beforeCopy, true);
    window.removeEventListener("beforepaste", beforePaste, true);
    window.removeEventListener("keydown", onCopyKey, true);
    window.removeEventListener("keydown", onKey);
  };
}
