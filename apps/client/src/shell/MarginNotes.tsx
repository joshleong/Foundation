/**
 * Notes that stand open beside the card they are about (2026-12-23, the owner: "more notes from the agents should be on
 * the page and around … notes from designers"): the words in a short column, who wrote them under it, and a hairline to
 * the card or to the place on it they point at. No box and no colour of their own: the page is the paper, as round an
 * engineering drawing. Where each stands is lib/marginNotes.ts, worked out with the section's layout; drawn here inside
 * the card's own frame, so a note moves, scales and leaves with its card.
 *
 *  - Pressed (or Enter), it opens the card's thread in its place (CardNotes.tsx), where replies and the next note are.
 *  - Carried by a person to another side, it stands there if that side has room; let go on the card, it goes back in
 *    the card's pill. The arrow keys move the one that has the keyboard. A viewer only reads.
 *  - Far out it is a dot on its card's edge (`data-far`). Agents' marks off takes the agents' away (the room they stood
 *    in stays, so a person's own switch never moves the cards everyone shares).
 */

import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { NotePoint } from "@foundation/protocol";
import { openContextMenu } from "../components/ContextMenu";
import type { MenuItem } from "../components/menuLayout";
import { FLOWFORM } from "../backend/line";
import { dayWords } from "../lib/placedBy";
import { LEAD, leaderOf, shownWords, type Stand, type StandSide } from "../lib/marginNotes";
import { getObject, removeObject, setNoteAbout, setNoteBeside, sidesWithRoom, type NoteMeta } from "../state/store";
import { getUi } from "../state/ui";
import { NoteFace, openNotes, useNoteWriter, useThread } from "./CardNotes";
import { watchNoteScale } from "./noteScale";
import "./margin-notes.css";

const SIDE_WORDS: Record<StandSide, string> = { left: "On the left", above: "Above", below: "Below", right: "On the right" };
const SIDE_ICON: Record<StandSide, string> = { left: "←", above: "↑", below: "↓", right: "→" };
const ARROW: Record<string, StandSide> = { ArrowLeft: "left", ArrowUp: "above", ArrowDown: "below", ArrowRight: "right" };
/** a note this young came while the page was open: its line draws and its words settle, once */
const NEW_MS = 4000;

/** `still`: drawn from what it is given, nothing to press (the design page, a replay) */
export const MarginNotes = memo(function MarginNotes({ card, notes, stands, still }: { card: string; notes: NoteMeta[]; stands: Stand[]; still?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const t = useThread();
  const thread = !still && t?.card === card ? t : null;
  const section = still ? undefined : getObject(card)?.sectionId;
  useLayoutEffect(() => (section && root.current ? watchNoteScale(section, root.current) : undefined), [section]);
  const [carried, setCarried] = useState<Carried | null>(null);
  return (
    <div ref={root} className="mn-layer" data-margin-notes={card}>
      {stands.map((s) => {
        const note = notes.find((n) => n.id === s.id);
        return note && <MarginNote key={s.id} card={card} note={note} stand={s} still={still} open={thread?.from === s.id} onCarry={setCarried} />;
      })}
      {carried && <Places carried={carried} />}
      {thread?.at && <PointMark at={thread.at} />}
    </div>
  );
});

/** the place a note being written will point at */
export const PointMark = ({ at }: { at: NotePoint }) => <span className="mn-point" style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }} aria-hidden data-margin-point />;

type Carried = { sides: Map<StandSide, Stand>; over: StandSide | "pill" | null };
/** where a carried note could stand: a mark along each side with room, and its own place on the one under the hand */
function Places({ carried: { sides, over } }: { carried: Carried }) {
  return (
    <>
      {[...sides].map(([side, s]) => (
        <span key={side} className={`mn-place is-${side}${over === side ? " is-over" : ""}`} style={over === side ? { ...placeOf(s), width: s.w, height: s.h } : undefined} aria-hidden data-margin-place={side} />
      ))}
      {over === "pill" && <span className="mn-place is-pill" aria-hidden data-margin-place="pill" />}
    </>
  );
}

function MarginNote({ card, note, stand: s, still, open, onCarry }: { card: string; note: NoteMeta; stand: Stand; still?: boolean; open: boolean; onCarry(c: Carried | null): void }) {
  const viewer = still || FLOWFORM || getUi().role === "viewer";
  const { name, at } = useNoteWriter(note);
  const [fresh] = useState(() => !still && Date.now() - note.bornAt < NEW_MS);
  const line = leaderOf(s, { w: s.cw, h: s.ch });
  const end = line[line.length - 1];
  const d = `M${line.map(([x, y]) => `${round(x)} ${round(y)}`).join("L")}`;
  const edge = s.side === "right" || s.side === "left" ? { left: s.side === "right" ? "100%" : 0, top: line[0][1] } : { left: line[0][0], top: s.side === "below" ? "100%" : 0 };
  const carry = useCarry(note, onCarry);
  const words = shownWords(note.text);
  return (
    <div className={`mn is-${s.side}${fresh ? " is-new" : ""}${open ? " is-open" : ""}`} data-margin-stand={s.id} data-side={s.side} data-by={note.createdBy ? "agent" : "person"}>
      <svg className="mn-line" width={1} height={1} aria-hidden>
        {s.at && <path className="mn-under" d={d} />}
        <path className="mn-lead" d={d} pathLength={1} />
        <circle className="mn-end" cx={round(end[0])} cy={round(end[1])} r={s.at ? 3 : 2.25} />
      </svg>
      <span className="mn-far" style={edge} aria-hidden />
      <button
        type="button"
        className="mn-note"
        style={{ width: s.w, ["--mn-lines" as string]: s.lines, ...placeOf(s) }}
        aria-label={`${name}'s note: ${words}`}
        aria-expanded={still ? undefined : open}
        tabIndex={still ? -1 : undefined}
        data-tip={still || !at ? undefined : `${name} · ${dayWords(at)}`}
        onPointerDown={viewer ? (e) => e.stopPropagation() : carry}
        onClick={still ? undefined : () => openNotes(open ? null : card, false, { from: s.id })}
        onContextMenu={still ? undefined : (e) => noteMenu(e, card, note, viewer)}
        onKeyDown={(e) => {
          const side = ARROW[e.key];
          if (!side || viewer) return;
          e.preventDefault();
          e.stopPropagation();
          if (sidesWithRoom(note.id).has(side)) setNoteBeside(note.id, side);
        }}
      >
        <span className="mn-words">{words}</span>
        <span className="mn-by">
          <NoteFace note={note} size={16} />
          <span className="mn-name">{name}</span>
        </span>
      </button>
    </div>
  );
}

const round = (n: number) => Math.round(n * 10) / 10;
/** from the card's own edges, so it holds while the card is pulled to a size */
function placeOf(s: Stand): React.CSSProperties {
  if (s.side === "right") return { left: `calc(100% + ${LEAD.right}px)`, top: s.y };
  if (s.side === "left") return { right: `calc(100% + ${LEAD.left}px)`, top: s.y };
  if (s.side === "below") return { left: s.x, top: `calc(100% + ${LEAD.below}px)` };
  return { left: s.x, bottom: `calc(100% + ${LEAD.above}px)` };
}

/** pressed and moved, it is carried: over a side of its card it stands there, over the card it goes in the pill */
function useCarry(note: NoteMeta, onCarry: (c: Carried | null) => void) {
  const live = useRef<(() => void) | null>(null);
  useEffect(() => () => live.current?.(), []);
  return (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const from = { x: e.clientX, y: e.clientY };
    const tip = el.dataset.tip;
    // read once, as it is picked up: the camera is still while something is held
    const box = el.closest<HTMLElement>(".mn-layer")!.getBoundingClientRect();
    const scale = el.getBoundingClientRect().width / Math.max(1, el.offsetWidth) || 1;
    let sides: Map<StandSide, Stand> | null = null;
    let over: Carried["over"] = null;
    const move = (m: PointerEvent) => {
      const dx = m.clientX - from.x;
      const dy = m.clientY - from.y;
      if (!sides) {
        if (Math.hypot(dx, dy) < 5) return;
        sides = sidesWithRoom(note.id);
        el.classList.add("is-carried");
        // its label would come up again under the moving hand
        el.removeAttribute("data-tip");
      }
      el.style.translate = `${dx / scale}px ${dy / scale}px`;
      const next = sideUnder(m.clientX, m.clientY, box, [...sides.keys()]);
      if (next === over) return;
      over = next;
      onCarry({ sides, over });
    };
    const done = (keep: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      live.current = null;
      if (!sides) return;
      el.classList.remove("is-carried");
      if (tip) el.dataset.tip = tip;
      el.style.translate = "";
      onCarry(null);
      if (keep && over) setNoteBeside(note.id, over === "pill" ? null : over);
    };
    const up = () => {
      // the click that ends a carry isn't a press on the note
      if (sides) window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, true), 0);
      done(true);
    };
    const cancel = () => done(false);
    const key = (k: KeyboardEvent) => k.key === "Escape" && (k.stopPropagation(), done(false));
    live.current = cancel;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  };
}
const swallow = (e: MouseEvent) => (e.stopPropagation(), e.preventDefault());

/** the side of the card a point is out from (the one it is farthest past), if that side has room; on the card, the pill */
export function sideUnder(x: number, y: number, card: { left: number; right: number; top: number; bottom: number }, sides: readonly StandSide[]): StandSide | "pill" | null {
  const past: Array<[StandSide, number]> = [["right", x - card.right], ["left", card.left - x], ["below", y - card.bottom], ["above", card.top - y]];
  const [side, by] = past.reduce((a, b) => (b[1] > a[1] ? b : a));
  if (by <= 0) return "pill";
  return sides.includes(side) ? side : null;
}

function noteMenu(e: React.MouseEvent, card: string, note: NoteMeta, viewer: boolean) {
  e.preventDefault();
  e.stopPropagation();
  const room = viewer ? new Map() : sidesWithRoom(note.id);
  const items: MenuItem[] = [{ icon: "≡", label: "Open its thread", action: () => openNotes(card, false, { from: note.id }) }];
  if (!viewer)
    items.push(
      { heading: "Where it stands" },
      ...(["left", "above", "below", "right"] as const).map((side) => ({ row: "side", icon: SIDE_ICON[side], label: SIDE_WORDS[side], disabled: !room.has(side), on: note.beside === side, action: () => setNoteBeside(note.id, side) })),
      { row: "side", short: "Auto", label: "The side with room for it", on: note.beside === "auto", action: () => setNoteBeside(note.id, "auto") },
      { icon: "◦", label: "Put it in the pill", action: () => setNoteBeside(note.id, null) },
      { divider: true },
      { icon: "▤", label: "Keep as a card", action: () => setNoteAbout(note.id, null) },
      { icon: "🗑", label: "Remove", danger: true, action: () => removeObject(note.id) },
    );
  openContextMenu(e.clientX, e.clientY, items, { kind: "Note", el: e.currentTarget as HTMLElement });
}
