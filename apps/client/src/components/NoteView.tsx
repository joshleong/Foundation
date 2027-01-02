import { memo, useEffect, useMemo, useRef, useState } from "react";
import { usePaperColor } from "../lib/cardPaper";
import type { MenuItem } from "./menuLayout";
import type { Placeholder } from "@foundation/protocol";
import { AgentPill } from "../characters/AgentPill";
import { Face } from "./Face";
import { usePlacedBy } from "../lib/placedBy";
import { ChannelNubs } from "./ChannelNubs";
import { FormatToggle } from "./FormatToggle";
import {
  NoteMeta,
  moveNote,
  setNoteBare,
  removeNote,
  renameNote,
  resizeNote,
  getState,
  liftOffPile,
  spreadPile,
  turnPile,
} from "../state/store";

import { activeBoard, onBoardChange, type BoardSync, type NoteCaret } from "../sync/board";
import { getUi, toast } from "../state/ui";

import { ObjectFrame } from "./ObjectFrame";
import { StackIndex } from "./StackIndex";
import { EditHint } from "./EditHint";
import { useEnterToEdit } from "../lib/enterToEdit";
import { stackDropFor } from "../lib/stackDrop";
import { pileUnderNote, placeInPile } from "../lib/notePile";
import "./note-pile.css";
import type { CaretSource, NoteEditorHandle } from "./noteEditor";
import { countRender } from "../state/renders";
import { RichNote, writeInNote } from "./RichText";
import { useNotePage } from "../notes/noteSync";
import { loadGrids, openGrid, useGrids } from "../lib/grids";
import { api } from "../lib/api";
import { FLOWFORM } from "../backend/line";
import { useStoreSlice } from "../state/slices";
import { readingOf, readingPx } from "./noteReading";

interface Props {
  note: NoteMeta;
  pos: { x: number; y: number };
  isActive: boolean;
  getScale(): number;
}

/**
 * CodeMirror is its own chunk (~100 kB gzipped), never in the first load. It
 * is fetched when a pointer rests on a note, or at idle once a board shows a
 * note (so a page that later loses its network can still open one), and a
 * failed fetch is tried again next time.
 */
let editorModule: Promise<typeof import("./noteEditor")> | null = null;
export const loadNoteEditor = () =>
  (editorModule ??= import("./noteEditor").catch((e: unknown) => {
    editorModule = null;
    throw e;
  }));
let warmed = false;
function warmNoteEditor() {
  if (warmed) return;
  warmed = true;
  const go = () => void loadNoteEditor().catch(() => (warmed = false));
  if (typeof requestIdleCallback === "function") requestIdleCallback(go, { timeout: 10_000 });
  else setTimeout(go, 3000);
}

/**
 * A note. There is one kind (2026-11-24, Josh: "the note object and the
 * markdown object should be the same object"): it is written as formatted
 * text, in place, with a toolbar (RichText.tsx), and it is kept as markdown in
 * the note's shared text.
 *
 * The pill opens formatting or the full editor. More holds the paper toggle,
 * page navigation and a Markdown view. CodeMirror mounts on demand and writes
 * to the same shared text. Each person chooses their own view and can undo
 * their own changes while everyone sees the shared words.
 */
export const NoteView = memo(function NoteView({ note, pos, isActive, getScale }: Props) {
  countRender("NoteView");
  const [source, setSource] = useState(false);
  const carets = useNoteCarets(note.id, note.text);
  const paper = usePaperColor(!note.bare);
  const canWrite = getUi().role !== "viewer";
  // a card showing a note page (docs/notes.md): the words are the page's, under the page's own role
  const pageRow = useGrids().find((b) => b.id === note.ref);
  const page = useNotePage(note.ref);
  const pageReadOnly = !pageRow || pageRow.role === "viewer" || page?.status === "locked";
  useEffect(() => {
    warmNoteEditor();
  }, []);
  // its name, changed on its bar (2026-12-04, Josh: "their name should be editable with double click"): a grid's own
  // note is renamed on the board; a card showing a page renames the page (the server checks who may)
  const rename = !canWrite
    ? undefined
    : !note.ref
      ? (name: string) => renameNote(note.id, name)
      : pageRow && pageRow.role !== "viewer"
        ? (name: string) =>
            void api(`/api/boards/${encodeURIComponent(note.ref!)}`, { method: "POST", json: { name } }).then(
              () => (void loadGrids(), window.dispatchEvent(new Event("foundation:boards"))),
              (e: Error) => toast(e.message, "bad"),
            )
        : undefined;

  // the notes lying under this one (lib/notePile.ts), read as one string so the slice is stable
  const under = useStoreSlice((st) => pileUnderNote(note.id, st.notes).map((n) => n.id).join(" "));
  const pile = under ? under.split(" ") : [];
  const dropOnto = useMemo(() => (canWrite && !FLOWFORM ? stackDropFor(note.id) : undefined), [note.id, canWrite]);
  const turn = (step: number) => turnPile(note.id, step);
  usePileKeys(isActive && canWrite && pile.length > 0, turn);
  const onTop = useStoreSlice((st) => (pile.length ? placeInPile([note.id, ...pile].map((id) => ({ id, bornAt: st.notes[id]?.bornAt }))) : 0));
  // picked up by its words, written in with a double-click or Enter (the Beta line writes with one press, as it did)
  const picks = canWrite && !FLOWFORM && !source;
  useEnterToEdit(picks && isActive, () => void writeInNote(document.querySelector(`.frame-card:has(> .frame-body [data-rich-note="${CSS.escape(note.id)}"])`)));

  const moreItems = (): MenuItem[] => [
    ...(canWrite && pile.length
      ? [
          { icon: "⇱", label: "Take this note off", action: () => void liftOffPile(note.id) },
          { mark: "spread" as const, icon: "⊞", label: `Spread the pile out (${pile.length + 1})`, action: () => spreadPile(note.id) },
          { divider: true as const },
        ]
      : []),
    ...(canWrite ? [{
      ...(FLOWFORM ? { face: <BareGlyph off={!!note.bare} /> } : { mark: note.bare ? ("showBack" as const) : ("hideBack" as const) }),
      label: note.bare ? "Show the background" : "Hide the background",
      action: () => setNoteBare(note.id, !note.bare),
    }] : []),
    ...(note.ref && pageRow ? [{ icon: "▤", label: `Open ${pageRow.name}`, action: () => openGrid(note.ref!) }] : []),
    ...(!note.ref
      ? [
          {
            icon: "M↓",
            label: source ? "Back to the formatted text" : canWrite ? "Write it as markdown" : "See its markdown",
            action: () => {
              void loadNoteEditor().catch(() => {});
              setSource((x) => !x);
            },
          },
        ]
      : []),
  ];

  // one short answer a line brought it: a figure the size of the card, until it is written in
  const answer = FLOWFORM || source || note.ref ? null : readingOf(note.text);
  const reading = useStoreSlice((st) => answer !== null && Object.values(st.links).some((l) => l.to.panel === note.id));

  const pageReadOnlyNote = !!note.ref && pageReadOnly;
  const placeholder = (note as { placeholder?: Placeholder }).placeholder;
  return (
    <ObjectFrame
      id={note.id}
      title={note.ref ? (pageRow?.name ?? note.name) : note.name}
      byline={!source && <NoteByline note={note} />}
      pos={pos}
      width={note.w}
      float={note.float}
      isActive={isActive}
      getScale={getScale}
      onMove={(x, y) => moveNote(note.id, x, y)}
      onResize={(dw, dh) => resizeNote(note.id, note.w + dw, note.h + dh)}
      onRemove={() => removeNote(note.id)}
      moreItems={moreItems}
      primary={
        <>
          {canWrite && pile.length > 0 && (
            <button type="button" className="stack-turn" data-pile-count={pile.length + 1} aria-label={`Note ${onTop + 1} of ${pile.length + 1}: turn to the next`} data-tip="Turn to the next (→)" onClick={() => turn(1)}>
              <StackIndex at={onTop} total={pile.length + 1} />
            </button>
          )}
          {canWrite && !source && (!note.ref || !pageReadOnly) && <FormatToggle onOpen={writeIn} />}
        </>
      }
      dropOnto={dropOnto}
      behind={pile.length > 0 && <NotePile ids={pile} />}
      peel={canWrite && !FLOWFORM && pile.length > 0 ? { label: "Take this note off: drag it off the pile", hint: "Drag off the pile", off: () => void liftOffPile(note.id) } : undefined}
      grabFace={picks}
      onOpen={picks ? (e) => void writeInNote(e.currentTarget, e) : undefined}
      onRename={rename}
      data={paper ? { "card-paper": paper } : undefined}
      bodyClass="note-body"
      overlay={
        <>
          <ChannelNubs id={note.id} />
          {picks && !pageReadOnlyNote && <EditHint />}
        </>
      }
      // schema 7: a card the migration kept but no client draws yet (floor plan, camera feed, board jump, …) is a
      // grayed-out note that says "To be implemented"; its original data stays on the card (protocol schema7.ts)
      cardClass={"note-card" + (note.bare ? " is-bare" : "") + (note.ref ? " is-page" : "") + (placeholder ? " is-tbi" : "")}
      farName={FLOWFORM && !note.bare}
    >
      <div style={{ ["--h" as string]: `${note.h}px`, ...(reading ? { ["--reading" as string]: `${readingPx(answer!, note.w, note.h)}px` } : {}) }} className="note-inner card-fill" data-reading={reading || undefined} data-size={note.size ?? "m"} data-tbi-kind={placeholder?.kind}>
        {!source && carets.length > 0 && (
          <div className="note-writers" aria-label="Writing here now">
            {dedupe(carets).map((c) => (
              <span key={c.clientId} className="note-writer" style={{ ["--peer" as string]: c.color }}>
                {c.name}
              </span>
            ))}
          </div>
        )}
        {note.ref ? (
          page?.status === "locked" ? (
            <div className="note-locked" role="note">
              A note page you can't open: it's members-only, or it isn't there any more.
            </div>
          ) : (
            <>
              {!pageRow && page?.status === "live" && <div className="note-page-gone">This note page was archived. Its words are kept, read-only.</div>}
              <RichNote note={note} selected={isActive} words={{ text: page?.text ?? "", write: (md) => page?.write(md), history: () => page?.history() ?? null, readOnly: pageReadOnly }} page={note.ref} />
            </>
          )
        ) : source ? (
          <NoteWriter noteId={note.id} text={note.text} readOnly={!canWrite} onDone={() => setSource(false)} />
        ) : (
          <RichNote note={note} selected={isActive} />
        )}
      </div>
    </ObjectFrame>
  );
});

/** a held pile turns with the arrow keys, while nothing is being typed */
function usePileKeys(on: boolean, turn: (step: number) => void) {
  const now = useRef(turn);
  now.current = turn;
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if ((t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) || getState().focusLevel !== "object") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      now.current(e.key === "ArrowRight" ? 1 : -1);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [on]);
}

/** the notes under the top one: three sheets at most, each at a tilt that is its own wherever it lies in the pile */
export function NotePile({ ids }: { ids: string[] }) {
  return (
    <span className="note-pile" aria-hidden>
      {ids.slice(0, 3).reverse().map((id) => (
        <i key={id} data-pile={id} data-turn={[...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % 4} />
      ))}
    </span>
  );
}

/**
 * Whose note it is (2026-12-12, Josh: "people notes that are associated with their identity and profile picture"): an
 * agent's, its pill in violet, as before; a person's, their face (their photo, or their initials on their colour) and
 * their name, quiet, at the same place. Who it is is the server's word (`placed`, from the session that put it here;
 * an agent's from its seat), never the note's own words.
 */
function NoteByline({ note }: { note: NoteMeta }) {
  const put = usePlacedBy(note.id);
  if (note.createdBy) return <AgentPill name={note.createdBy} tip={`Written by ${note.createdBy}, an agent`} />;
  if (!put) return null;
  return (
    <span className="card-maker has-face is-person" data-tip={`Written by ${put.name}`} data-note-by={put.name}>
      <Face who={{ kind: "person", id: put.by, name: put.name }} size={18} tip={false} />
      <span className="card-maker-name">{put.name}</span>
    </span>
  );
}

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** a note page: a sheet with its corner turned, and lines */
export function PageGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <path d="M3.5 1.8h4.6l2.4 2.4v8H3.5z" />
      <path d="M8 1.8v2.5h2.5M5.3 7h3.4M5.3 9.3h3.4" />
    </svg>
  );
}

/** the Markdown mark: an M and an arrow down, in a frame */
export function MarkdownGlyph() {
  return (
    <svg width="16" height="14" viewBox="0 0 16 14" aria-hidden {...stroke}>
      <rect x="1" y="2.5" width="14" height="9" rx="1.6" />
      <path d="M3.6 9V5l1.9 2.2L7.4 5v4M11.2 5v3.8M9.6 7.4l1.6 1.6 1.6-1.6" />
    </svg>
  );
}

/**
 * Seeing through a card to the section (2026-12-11, Josh: "should have a eye icon with dashed lines"): an eye, its lids
 * in the dashes a card without paper is drawn in; its pupil fills while the paper is away.
 */
export function BareGlyph({ off }: { off: boolean }) {
  return (
    <svg width="16" height="14" viewBox="0 0 16 14" aria-hidden {...stroke}>
      <path d="M1.2 7C2.9 4.1 5.2 2.6 8 2.6S13.1 4.1 14.8 7C13.1 9.9 10.8 11.4 8 11.4S2.9 9.9 1.2 7Z" strokeDasharray="2.1 1.75" />
      <circle cx="8" cy="7" r="1.9" fill={off ? "currentColor" : "none"} />
    </svg>
  );
}

/** a card's background, hidden and shown: the same eye as a note's More menu */
export function BareButton({ bare, onClick, ...data }: { bare: boolean; onClick(): void } & { [k: `data-${string}`]: string | boolean | undefined }) {
  return (
    <button type="button" className={"icon-btn note-bare-btn" + (bare ? " is-on" : "")} aria-pressed={bare} aria-label="No background" data-tip={bare ? "Show the background" : "Hide the background"} data-card-bare onClick={onClick} {...data}>
      <BareGlyph off={bare} />
    </button>
  );
}

/**
 * The note as its markdown: CodeMirror on the note's Y.Text. Until its code has loaded
 * (the first time, a few tens of ms) the note's text shows as it will in the
 * editor, so nothing jumps.
 */
function NoteWriter({ noteId, text, readOnly, onDone }: { noteId: string; text: string; readOnly: boolean; onDone(): void }) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    let handle: NoteEditorHandle | null = null;
    let gone = false;
    void loadNoteEditor().then((m) => {
      const board = activeBoard();
      const ytext = board?.noteYText(noteId);
      if (gone || !host.current) return;
      if (!board || !ytext) {
        toast("This note's markdown can't be opened until the board has loaded.", "warn");
        done.current();
        return;
      }
      handle = m.mountNoteEditor(host.current, {
        ytext,
        undoManager: board.noteUndoManager(noteId) ?? false,
        carets: boardCarets(board, noteId),
        onDone: () => done.current(),
        focus: !readOnly,
        readOnly,
        stay: true,
      });
      setReady(true);
    }, () => {
      if (gone) return;
      toast("The markdown editor couldn't load (offline?). Try again in a moment.", "warn");
      done.current();
    });
    return () => {
      gone = true;
      handle?.destroy();
    };
  }, [noteId, readOnly]);
  return (
    <div
      ref={host}
      className="note-cm"
      // the board's one-key shortcuts and the grid's keys stand down while writing
      onKeyDown={(e) => e.stopPropagation()}
    >
      {!ready && <div className="note-cm-waiting">{text}</div>}
    </div>
  );
}

/** the board's awareness as the editor's caret source */
function boardCarets(board: BoardSync, noteId: string): CaretSource {
  return {
    get: () => board.noteCarets(noteId),
    subscribe: (fn) => board.onNoteCarets(noteId, fn),
    publish: (sel) => (sel ? board.setCaret(noteId, sel.anchor, sel.head) : board.setCaret(null)),
  };
}

/** the caret into a note's words, at their end, if it isn't there already (opening the formatting shows it there) */
function writeIn(button: HTMLElement) {
  const card = button.closest(".frame-card");
  if (writeInNote(card)) return;
  const words = card?.querySelector<HTMLElement>(".rich-text[contenteditable=\"true\"]");
  if (!words || words.contains(document.activeElement)) return;
  words.focus({ preventScroll: true });
  const sel = window.getSelection();
  sel?.selectAllChildren(words);
  sel?.collapseToEnd();
}

/** other people's carets in this note; re-renders only when one moves or the text changes */
function useNoteCarets(noteId: string, text: string): NoteCaret[] {
  const [tick, setTick] = useState(0);
  const [board, setBoard] = useState(activeBoard);
  useEffect(() => onBoardChange(() => setBoard(activeBoard())), []);
  useEffect(() => board?.onNoteCarets(noteId, () => setTick((t) => t + 1)), [board, noteId]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => board?.noteCarets(noteId) ?? [], [board, noteId, text, tick]);
}

/** one chip per person (two tabs of one person show once) */
function dedupe(carets: NoteCaret[]) {
  const seen = new Set<string>();
  return carets.filter((c) => !seen.has(c.name) && seen.add(c.name));
}
