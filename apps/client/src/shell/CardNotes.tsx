/**
 * Notes on a card (protocol NoteDoc.about): a person's from the card's menu, an agent's from leave_note
 * (2026-12-09, Josh: "never ever use those cards with the slight color accent to the left … a pill notification at
 * the bottom right of the image, that has my profile head there, add those notes notifications to the context menu of
 * the stack, allow this feature to be noted on all the media primitives").
 *
 *  - The pill: a small glass pill with the faces of who left notes (up to three, overlapping) and how many there are.
 *    On a picture, a pile, a video, a voice or video note, a sound or an embed it sits inside the card at its bottom
 *    right, over the media; on any other card it hangs under the card's bottom edge at the right. A dot on it: a note
 *    from someone else this person hasn't opened yet (remembered on this computer).
 *  - The thread: pressed, the pill opens a glass sheet under the card: each note with its face, who and when (the
 *    server's word, lib/placedBy.ts; never the note's), its words, and Keep as a card or Remove on roll-over; at its foot
 *    this person's own face and a line to write the next one (Enter keeps it, Esc closes). Nothing in it wears a
 *    coloured edge: who left a note is their face.
 *  - The menus: the card's right-click and a picture's or a pile's More list the notes (face, first words, who) and
 *    Add a note…; picking one opens the thread.
 *
 *  - A note can stand open beside its card instead (MarginNotes.tsx): the pill then holds only the others, and pressing
 *    the note opens this thread in its place. "Beside" on a row stands one there, "In the pill" puts it back.
 *
 * One thread is open at a time. A person's notes show whether Agents' marks is on or off; an agent's go with its marks.
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { NotePoint, PlacedDoc, UserInfo } from "@foundation/protocol";
import { MARGIN_NOTE_CHARS } from "@foundation/protocol";
import { colorOf } from "../backend/mapping";
import { AgentFigure } from "../chat/AgentFigure";
import { Face } from "../components/Face";
import { dayWords, isMe, placedBy, usePlacedBy } from "../lib/placedBy";
import { FLOWFORM } from "../backend/line";
import { LEAD, type Stand } from "../lib/marginNotes";
import { addNoteAbout, getState, removeObject, setNoteAbout, setNoteBeside, subscribe, type NoteMeta } from "../state/store";
import { getUi } from "../state/ui";
import { activeBoard } from "../sync/board";
import type { MenuItem } from "../components/menuLayout";
import { MeAvatar } from "./Profile";
import { trailState, useTrail } from "./trailStore";
import "./cardnotes.css";

// ---------- notes, by the card they are about ----------

const NO_NOTES: NoteMeta[] = [];
let byCard: { notes: Record<string, NoteMeta>; by: Map<string, NoteMeta[]> } | null = null;
/** every note about this card, oldest first */
export function notesAbout(card: string): NoteMeta[] {
  const notes = getState().notes;
  if (byCard?.notes !== notes) {
    const by = new Map<string, NoteMeta[]>();
    for (const n of Object.values(notes)) if (n.about) by.set(n.about, [...(by.get(n.about) ?? []), n]);
    for (const list of by.values()) list.sort((a, b) => (a.bornAt || 0) - (b.bornAt || 0));
    byCard = { notes, by };
  }
  return byCard.by.get(card) ?? NO_NOTES;
}
export const useNotesAbout = (card: string) => useSyncExternalStore(subscribe, () => notesAbout(card));

/** the ones shown: a person's always, an agent's while Agents' marks is on */
export const shownNotes = (notes: NoteMeta[], marksOn: boolean) => (marksOn ? notes : notes.filter((n) => !n.createdBy));

// ---------- the open thread (one at a time) ----------

/** `from`: the note beside the card it was opened from (it stands in its place); `at`: the place on the card the next note points at */
type Thread = { card: string; compose: boolean; from?: string; at?: NotePoint } | null;
let thread: Thread = null;
const threadListeners = new Set<() => void>();
function setThread(next: Thread) {
  if (thread?.card === next?.card && thread?.compose === next?.compose && thread?.from === next?.from && thread?.at === next?.at) return;
  thread = next;
  for (const fn of threadListeners) fn();
}
const subscribeThread = (fn: () => void) => (threadListeners.add(fn), () => void threadListeners.delete(fn));
export const useThread = () => useSyncExternalStore(subscribeThread, () => thread);

/** open a card's notes (`compose`: with the line to write one taking the keys), or close them (null) */
export function openNotes(card: string | null, compose = false, more: { from?: string; at?: NotePoint } = {}) {
  setThread(card ? { card, compose, ...more } : null);
}
/** the card menu's Add a note…: the card's notes open, the line to write one taking the keys */
export const writeMarginNote = (card: string | null) => openNotes(card, true);

// ---------- seen, on this computer ----------

const SEEN_KEY = "foundation:notes-seen";
let seen: Set<string> = (() => {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
})();
const seenListeners = new Set<() => void>();
function markSeen(ids: string[]) {
  const fresh = ids.filter((id) => !seen.has(id));
  if (!fresh.length) return;
  seen = new Set([...seen, ...fresh]);
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-500)));
  } catch {
    /* private mode: it is remembered for this window */
  }
  for (const fn of seenListeners) fn();
}
const useSeen = () => useSyncExternalStore((fn) => (seenListeners.add(fn), () => void seenListeners.delete(fn)), () => seen);

// ---------- who ----------

/** the signed-in person, and who put each note here, lent by the design page (no board is open there) */
let lentMe: UserInfo | null = null;
let lentPlaced: Record<string, PlacedDoc> = {};
export function lendWho(user: UserInfo | null, placed: Record<string, PlacedDoc> = {}) {
  lentMe = user;
  lentPlaced = placed;
}
/** the same for another specimen's notes, kept beside what lendWho lent */
const lentToo: Record<string, PlacedDoc> = {};
export const lendPlaced = (placed: Record<string, PlacedDoc>) => void Object.assign(lentToo, placed);
const me = (): UserInfo | null => activeBoard()?.user ?? lentMe;
const placedOr = (id: string, put: PlacedDoc | null) => put ?? lentPlaced[id] ?? lentToo[id] ?? null;
const usePut = (id: string) => placedOr(id, usePlacedBy(id));

/** who left a note: an agent names itself (its run's seat, server-made); a person is the server's word */
function whoOf(note: NoteMeta, found = placedBy(note.id)) {
  if (note.createdBy) return { key: `agent:${note.createdBy}`, name: note.createdBy, mine: false };
  const put = placedOr(note.id, found);
  const mine = !!put && (isMe(put.by) || put.by === lentMe?.id);
  return { key: put ? `person:${put.by}` : `note:${note.id}`, name: mine ? "You" : (put?.name ?? "Someone"), mine };
}

/** who wrote a note, by name (yours too: what stands on the page is read by everyone), and when */
export function useNoteWriter(note: NoteMeta): { name: string; at?: number } {
  const put = usePut(note.id);
  return { name: note.createdBy ?? put?.name ?? "Someone", at: put?.at ?? (note.bornAt || undefined) };
}

/** a note's face: yours is your photo (or your initials on your colour), another person's theirs too (2026-12-12), an agent's its figure */
export function NoteFace({ note, size = 20 }: { note: NoteMeta; size?: number }) {
  const put = usePut(note.id);
  const who = whoOf(note, put);
  const style = { width: size, height: size, fontSize: Math.max(8, Math.round(size * 0.42)) };
  if (note.createdBy) return <AgentFigure name={note.createdBy} size={size} className="cn-face is-agent" />;
  const self = who.mine ? me() : null;
  if (self) return <MeAvatar user={self} size={size} className="cn-face" />;
  if (put) return <Face who={{ kind: "person", id: put.by, name: put.name }} size={size} tip={false} />;
  return (
    <span className="cn-face" style={{ ...style, background: colorOf(note.id) }} aria-hidden>
      ?
    </span>
  );
}

const firstWords = (text: string, n = 48) => {
  const w = text.replace(/[#*_>`]/g, " ").replace(/\s+/g, " ").trim();
  return w.length > n ? `${w.slice(0, n - 1).trimEnd()}…` : w;
};

// ---------- the pill and its thread ----------

/** the faces on the pill: one per person or agent, the newest first, three at most */
function faces(notes: NoteMeta[]): NoteMeta[] {
  const out: NoteMeta[] = [];
  const had = new Set<string>();
  for (const n of [...notes].reverse()) {
    const k = whoOf(n).key;
    if (had.has(k)) continue;
    had.add(k);
    out.push(n);
    if (out.length === 3) break;
  }
  return out;
}

/** where the thread stands when it was opened from a note beside the card: over that note, its corner on the note's */
function besideStyle(s: Stand): React.CSSProperties {
  const out = (n: number) => `calc(100% + ${n - 12}px)`;
  const none = { left: "auto", right: "auto", top: "auto", bottom: "auto" };
  if (s.side === "right") return { ...none, left: out(LEAD.right), top: s.y - 8 };
  if (s.side === "left") return { ...none, right: out(LEAD.left), top: s.y - 8 };
  return { ...none, left: s.x - 12, [s.side === "below" ? "top" : "bottom"]: out(LEAD[s.side]) };
}

/**
 * A card's notes: the pill, and its thread when open (`open`: the design page draws it open). `stands`: the ones
 * standing open beside the card, which the pill doesn't count again.
 */
export function CardNotes({ card, notes: all, open: lent, far, stands = NO_STANDS }: { card: string; notes: NoteMeta[]; open?: boolean; far?: boolean; stands?: Stand[] }) {
  const t = useThread();
  const open = lent || t?.card === card;
  const notes = stands.length ? all.filter((n) => !stands.some((s) => s.id === n.id)) : all;
  const from = !lent && open && t?.from ? stands.find((s) => s.id === t.from) : undefined;
  const seenNow = useSeen();
  const unseen = notes.some((n) => !seenNow.has(n.id) && !whoOf(n).mine);
  useEffect(() => {
    if (open && !lent) markSeen(all.map((n) => n.id));
  }, [open, lent, all]);
  if (!notes.length && !open) return null;
  if (far && !open) return null;
  const shown = faces(notes);
  const words = notes.length === 1 ? `A note from ${whoOf(notes[0]).name}` : `${notes.length} notes`;
  const sheet = open && <NotesThread card={card} notes={all} compose={lent ? false : !!t?.compose} at={lent ? undefined : t?.at} lent={!!lent} />;
  if (from)
    return (
      <div className="cn is-open is-beside" style={besideStyle(from)} data-card-notes={card} onPointerDown={(e) => e.stopPropagation()}>
        {sheet}
      </div>
    );
  return (
    <div className={`cn${open ? " is-open" : ""}`} data-card-notes={card} onPointerDown={(e) => e.stopPropagation()}>
      {notes.length > 0 && (
        <button
          type="button"
          className="cn-pill"
          aria-expanded={open}
          aria-label={`${words}${unseen ? ", new" : ""}: open`}
          data-tip={open ? undefined : notes.length === 1 ? firstWords(notes[0].text, 60) : words}
          data-notes-pill={notes.length}
          onClick={() => openNotes(open ? null : card)}
        >
          <span className="cn-faces" data-n={shown.length}>
            {shown.map((n) => (
              <NoteFace key={n.id} note={n} size={20} />
            ))}
          </span>
          <span className="cn-count">{notes.length}</span>
          {unseen && <span className="cn-new" data-notes-new aria-hidden />}
        </button>
      )}
      {sheet}
    </div>
  );
}

const NO_STANDS: Stand[] = [];

function NotesThread({ card, notes, compose, at, lent }: { card: string; notes: NoteMeta[]; compose: boolean; at?: NotePoint; lent: boolean }) {
  const viewer = getUi().role === "viewer";
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (lent) return;
    // Esc closes the thread and goes no further: the grid's own Esc would move the view out
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), openNotes(null));
    const away = (e: PointerEvent) => !(e.target as Element | null)?.closest?.(`[data-card-notes="${CSS.escape(card)}"], [data-margin-notes="${CSS.escape(card)}"] .mn-note`) && openNotes(null);
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", away, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", away, true);
    };
  }, [card, lent]);
  // a new note shows at the foot of the list
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [notes.length]);
  return (
    <div className="cn-thread" role="dialog" aria-label="Notes on this" data-notes-thread={card}>
      {notes.length > 0 && (
        <>
          <div className="cn-thread-head">
            <b>Notes</b>
            <span>{notes.length}</span>
          </div>
          <ol className="cn-list" ref={list}>
            {notes.map((n) => (
              <NoteRow key={n.id} note={n} viewer={viewer} />
            ))}
          </ol>
        </>
      )}
      {!viewer && <Composer card={card} focus={compose} at={at} first={!notes.length} />}
    </div>
  );
}

function NoteRow({ note, viewer }: { note: NoteMeta; viewer: boolean }) {
  const put = usePut(note.id);
  const who = whoOf(note, put);
  const when = put?.at ?? (note.bornAt || undefined);
  return (
    <li className="cn-note" data-margin-note={note.id} data-by={note.createdBy ? "agent" : "person"} data-placed-by={put?.by}>
      <NoteFace note={note} size={24} />
      <div className="cn-note-body">
        <div className="cn-note-head">
          <b data-margin-who>{who.name}</b>
          {when && <span className="cn-when">{dayWords(when)}</span>}
          {!viewer && (
            <span className="cn-acts">
              {!FLOWFORM && (
                <button type="button" className="cn-act" onClick={() => setNoteBeside(note.id, note.beside ? null : "auto")} data-margin-beside={note.beside ? "off" : "on"} data-tip={note.beside ? "Fold it into the card's pill" : "Stand it open beside the card, where there is room"}>
                  {note.beside ? "In the pill" : "Beside"}
                </button>
              )}
              <button type="button" className="cn-act" onClick={() => setNoteAbout(note.id, null)} data-margin-keep data-tip="Put it in the section as a note of its own">
                Keep as a card
              </button>
              <button type="button" className="cn-act" onClick={() => removeObject(note.id)} data-margin-remove>
                Remove
              </button>
            </span>
          )}
        </div>
        <div className="cn-words">{note.text}</div>
      </div>
    </li>
  );
}

/** this person's next note: Enter keeps it (and the thread stays open for another), Esc closes; a press elsewhere keeps what was written */
function Composer({ card, focus, at, first }: { card: string; focus: boolean; at?: NotePoint; first: boolean }) {
  const [text, setText] = useState("");
  const latest = useRef(text);
  latest.current = text;
  const box = useRef<HTMLTextAreaElement>(null);
  const self = useMemo(me, []);
  useEffect(() => {
    if (!focus) return;
    box.current?.focus();
    // the menu that opened it may hand focus back as it closes
    const again = requestAnimationFrame(() => box.current?.focus());
    return () => cancelAnimationFrame(again);
  }, [focus]);
  // a press elsewhere keeps what was written
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.(`[data-card-notes="${CSS.escape(card)}"]`)) return;
      const words = latest.current.trim();
      if (words) addNoteAbout(card, words.slice(0, MARGIN_NOTE_CHARS), at);
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [card, at]);
  // the line grows with its words, to five lines
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 5 * 20 + 8)}px`;
  }, [text]);
  const keep = () => {
    const words = text.trim().slice(0, MARGIN_NOTE_CHARS);
    if (words) addNoteAbout(card, words, at);
    setText("");
    // a note left at a place stands there now: the thread it was written in is done
    if (words && at) openNotes(null);
  };
  const near = text.length > MARGIN_NOTE_CHARS * 0.8;
  return (
    <div className={`cn-compose${first ? " is-first" : ""}`} data-margin-draft={card}>
      {self ? <MeAvatar user={self} size={24} className="cn-face" /> : <span className="cn-face is-blank" aria-hidden />}
      <textarea
        ref={box}
        className="cn-input"
        rows={1}
        maxLength={MARGIN_NOTE_CHARS}
        value={text}
        placeholder={at ? "A note on this spot…" : first ? "Leave a note on this…" : "Add a note…"}
        aria-label="Your note"
        data-margin-input
        onChange={(e) => setText(e.target.value.slice(0, MARGIN_NOTE_CHARS))}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            keep();
          } else if (e.key === "Escape") {
            e.preventDefault();
            openNotes(null);
          }
        }}
      />
      {near ? (
        <span className="cn-left" aria-live="polite">
          {MARGIN_NOTE_CHARS - text.length}
        </span>
      ) : (
        text.trim() && (
          <button type="button" className="cn-send" aria-label="Keep this note (Enter)" data-tip="Keep it (Enter)" onClick={keep}>
            <svg width={12} height={12} viewBox="0 0 12 12" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 10V2M2.5 5.5L6 2l3.5 3.5" />
            </svg>
          </button>
        )
      )}
    </div>
  );
}

// ---------- the menus ----------

/**
 * The notes on a card, for its menus: each one (face, first words, who · when), then Add a note…, and, when the menu was
 * opened at a place on the card (`at`), a note that points there and stands open beside it (MarginNotes.tsx).
 */
export function noteMenuItems(card: string, viewer: boolean, at?: NotePoint | null): MenuItem[] {
  const notes = shownNotes(notesAbout(card), trailState().on);
  const items: MenuItem[] = [];
  if (notes.length) {
    items.push({ heading: notes.length === 1 ? "1 note" : `${notes.length} notes` });
    const newest = [...notes].reverse();
    for (const n of newest.slice(0, 3)) {
      const put = placedOr(n.id, placedBy(n.id));
      const who = whoOf(n, put);
      const when = put?.at ?? (n.bornAt || undefined);
      items.push({ face: <NoteFace note={n} size={18} />, label: firstWords(n.text, 34), sub: when ? `${who.name} · ${dayWords(when)}` : who.name, action: () => openNotes(card) });
    }
    if (notes.length > 3) items.push({ icon: "…", label: `All ${notes.length} notes`, action: () => openNotes(card) });
  }
  if (!viewer) items.push({ icon: "✎", label: notes.length ? "Add a note…" : "Leave a note…", action: () => writeMarginNote(card) });
  if (!viewer && at && !FLOWFORM) items.push({ icon: "⌖", label: "Note this spot…", hint: "Stands open beside the card, with a line to this place", action: () => openNotes(card, true, { at }) });
  return items;
}

/** read while drawing the trail: whether Agents' marks is on */
export const useMarksOn = () => useTrail((s) => s.on);
