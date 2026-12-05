/**
 * What agents did, on the cards themselves (2026-12-05, Josh: "showing a visualization of a trail of their work on
 * foundation"). Each card an agent read, changed or made carries a thin violet trace along its left edge and a chip in
 * that agent's colour: an eye, a pen or a spark, told apart by shape. Marks fade by age in steps (trailModel.ts,
 * `data-age`, one 60 s clock): nothing animates at rest. Several agents on one card: up to three chips, then "+n".
 * Rolled over, a chip says who did what and when; pressed, it draws that one run's steps in order through the cards it
 * touched (numbered, a dotted line, no arrows: an order, not a cause). Esc or a press elsewhere clears it.
 *
 * A margin note (protocol NoteDoc.about, an agent's leave_note) is a small violet tab on the card's right edge with
 * its first words; pressed, it opens in place: its words, and Keep as a note (it joins the flow) or Remove.
 *
 * Drawn inside the card's own frame (ObjectFrame, TableView), under its chrome, so it moves, scales and is culled with
 * the card. Far out (the grid drawn small) only the edge trace shows.
 */

import { memo, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { TrailAct, TrailMark } from "@foundation/protocol";
import { getObject, getState, gridSize, objectWorldRect, removeObject, setNoteAbout, subscribe, type NoteMeta } from "../state/store";
import { openTrail } from "../trail/state";
import { EyeGlyph, PenGlyph } from "./glyphs";
import { useActiveBoard } from "./Presence";
import { polyline, type P } from "./wireGeometry";
import { ageStep, cardChips, markWords, runPath } from "./trailModel";
import { followTrailMarks, setTrailMarksOn, showPath, useCardMarks, useTrail } from "./trailStore";
import "./trailmarks.css";

/** a card it made: a spark */
export function SparkGlyph({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 2.2l1.4 4.4 4.4 1.4-4.4 1.4L8 13.8l-1.4-4.4L2.2 8l4.4-1.4z" />
    </svg>
  );
}

export function ActGlyph({ act, size = 12 }: { act: TrailAct; size?: number }) {
  return act === "read" ? <EyeGlyph size={size} /> : act === "write" ? <PenGlyph size={size} /> : <SparkGlyph size={size} />;
}

const tone = (crew: number) => ({ ["--trail-tone" as string]: `var(--color-crew-${((crew % 6) + 6) % 6})` });

// ---------- margin notes, by the card they are about ----------

const NO_NOTES: NoteMeta[] = [];
let marginOf: { notes: Record<string, NoteMeta>; by: Map<string, NoteMeta[]> } | null = null;
function marginNotes(card: string): NoteMeta[] {
  const notes = getState().notes;
  if (marginOf?.notes !== notes) {
    const by = new Map<string, NoteMeta[]>();
    for (const n of Object.values(notes)) if (n.about) by.set(n.about, [...(by.get(n.about) ?? []), n]);
    marginOf = { notes, by };
  }
  return marginOf.by.get(card) ?? NO_NOTES;
}
const useMarginNotes = (card: string) => useSyncExternalStore(subscribe, () => marginNotes(card));

// ---------- on a card ----------

/** a card's marks and margin notes; nothing at all when it has none or marks are off */
export const CardTrail = memo(function CardTrail({ id }: { id: string }) {
  const marks = useCardMarks(id);
  const notes = useMarginNotes(id);
  const on = useTrail((s) => s.on);
  if (!on || (!marks.length && !notes.length)) return null;
  return <CardTrailView marks={marks} notes={notes} />;
});

/** drawn from what it is given (the design page draws it with marks of its own) */
export function CardTrailView({ marks, notes = NO_NOTES, openNote }: { marks: TrailMark[]; notes?: NoteMeta[]; /** the design page: this margin note drawn open */ openNote?: string }) {
  const now = useTrail((s) => s.now);
  const far = useTrail((s) => s.far);
  const live = useMemo(() => marks.filter((m) => ageStep(m.at, now)), [marks, now]);
  const { shown, more } = cardChips(live);
  const newest = shown[0];
  if (!newest && !notes.length) return null;
  return (
    <div className="trail-marks" data-trail-card>
      {newest && <span className="trail-edge" data-age={ageStep(newest.at, now)} style={tone(newest.crew)} aria-hidden />}
      {!far && shown.length > 0 && (
        <div className="trail-chips">
          {shown.map((m) => (
            <Chip key={`${m.agent}:${m.act}`} m={m} now={now} />
          ))}
          {more > 0 && (
            <span className="trail-more" aria-label={`and ${more} more agent${more === 1 ? "" : "s"}`}>
              +{more}
            </span>
          )}
        </div>
      )}
      {!far && notes.length > 0 && (
        <div className="trail-margin">
          {notes.map((n) => (
            <MarginTab key={n.id} note={n} crew={marks.find((m) => m.agent === n.createdBy)?.crew ?? 0} opened={openNote === n.id} />
          ))}
        </div>
      )}
    </div>
  );
}

function Chip({ m, now }: { m: TrailMark; now: number }) {
  const words = markWords(m, now);
  const pathOn = useTrail((s) => s.path?.run === m.run && !!m.run);
  const path = () => m.run && showPath(pathOn ? null : { run: m.run, agent: m.agent, crew: m.crew });
  return (
    <span className="trail-chip-wrap">
      <button type="button" className={`trail-chip${pathOn ? " is-path" : ""}`} data-act={m.act} data-age={ageStep(m.at, now)} data-agent={m.agent} style={tone(m.crew)} aria-label={words} onClick={path} onPointerDown={(e) => e.stopPropagation()}>
        <ActGlyph act={m.act} />
      </button>
      <span className="trail-tip" role="tooltip" style={tone(m.crew)} onPointerDown={(e) => e.stopPropagation()}>
        <b>{words}</b>
        {m.what && <span className="trail-tip-what">{m.what}</span>}
        <span className="trail-tip-acts">
          {m.run && (
            <button type="button" className="f-pill" onClick={path} data-trail-path-open>
              {pathOn ? "Hide the path" : "Show this agent's path"}
            </button>
          )}
          {m.mine && (
            <button type="button" className="f-pill" onClick={() => openTrail({ crew: m.run ?? null, name: m.agent })} data-trail-run>
              See the run
            </button>
          )}
        </span>
      </span>
    </span>
  );
}

function MarginTab({ note, crew, opened = false }: { note: NoteMeta; crew: number; opened?: boolean }) {
  const [open, setOpen] = useState(opened);
  const who = note.createdBy ?? "Someone";
  const words = note.text.replace(/[#*_>`-]/g, " ").replace(/\s+/g, " ").trim();
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const away = (e: PointerEvent) => !(e.target as Element | null)?.closest?.(".trail-note") && setOpen(false);
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", away, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", away, true);
    };
  }, [open]);
  return (
    <span className={`trail-note${open ? " is-open" : ""}`} style={tone(crew)} data-margin-note={note.id}>
      <button type="button" className="trail-note-tab" aria-expanded={open} aria-label={`A note from ${who}: ${words}`} onClick={() => setOpen(!open)} onPointerDown={(e) => e.stopPropagation()}>
        <span className="trail-note-who" aria-hidden>
          {who.slice(0, 1)}
        </span>
        <span className="trail-note-first">{words}</span>
      </button>
      {open && (
        <span className="trail-note-open" role="dialog" aria-label={`${who}'s note`} onPointerDown={(e) => e.stopPropagation()}>
          <b>{who}</b>
          <span className="trail-note-words">{note.text}</span>
          <span className="trail-tip-acts">
            <button type="button" className="f-pill" onClick={() => setNoteAbout(note.id, null)} data-margin-keep>
              Keep as a note
            </button>
            <button type="button" className="f-pill" onClick={() => removeObject(note.id)} data-margin-remove>
              Remove
            </button>
          </span>
        </span>
      )}
    </span>
  );
}

// ---------- the grid: this window follows the marks, and one run's path ----------

/** GridViewport: follows the open grid's marks, and draws the path of the run whose chip was pressed */
export function TrailLayer() {
  const board = useActiveBoard();
  const id = board?.boardId;
  useEffect(() => (id ? followTrailMarks(id) : undefined), [id]);
  const path = useTrail((s) => s.path);
  return path ? <TrailPath run={path.run} agent={path.agent} crew={path.crew} /> : null;
}

/** where a card stands on the grid now: the stop sits on its top edge, just in from the corner its chips hang beside */
function stopOf(card: string): P | null {
  const o = getObject(card);
  // a margin note is drawn on its card, not as a card of its own: no stop
  if (o && "about" in o && o.about && getObject(o.about)) return null;
  const r = o && objectWorldRect(o);
  return r ? { x: r.x + 14 * r.s, y: r.y } : null;
}

function TrailPath({ run, agent, crew }: { run: string; agent: string; crew: number }) {
  const marks = useTrail((s) => s.marks);
  // the cards move: read again when the board does (only while a path is drawn)
  const st = useSyncExternalStore(subscribe, getState);
  const cards = useMemo(() => runPath(marks, run), [marks, run]);
  const stops = cards.map((c) => ({ card: c, at: stopOf(c) })).filter((s): s is { card: string; at: P } => !!s.at);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && showPath(null);
    const away = (e: PointerEvent) => !(e.target as Element | null)?.closest?.(".trail-chip-wrap, .trail-path-stop") && showPath(null);
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", away, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", away, true);
    };
  }, []);
  const size = gridSize(st.grid);
  return (
    <svg className="port-layer port-over trail-path" width={size.w} height={size.h} style={{ overflow: "visible", ...tone(crew) }} role="img" aria-label={`${agent}'s steps in one run, in the order it took them: ${stops.length}`} data-trail-path={run}>
      {stops.length > 1 && <path className="trail-path-line" d={polyline(stops.map((s) => s.at))} />}
      {stops.map((s, i) => (
        <g key={s.card} className="trail-path-stop" transform={`translate(${s.at.x} ${s.at.y})`} data-step={i + 1} data-card={s.card}>
          <circle r={10} />
          <text dy="0.35em">{i + 1}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------- the switch ----------

/** this person's switch, in the grid's ⓘ pane: Agents' marks on or off */
export function TrailMarksSwitch() {
  const on = useTrail((s) => s.on);
  return (
    <span className="trail-switch" role="group" aria-label="Agents' marks">
      {([true, false] as const).map((v) => (
        <button key={String(v)} type="button" className={`f-pill${on === v ? " is-accent" : ""}`} aria-pressed={on === v} onClick={() => setTrailMarksOn(v)} data-trail-switch={v ? "on" : "off"}>
          {v ? "On" : "Off"}
        </button>
      ))}
    </span>
  );
}
