/**
 * What agents did, on the cards themselves (2026-12-05, Josh: "showing a visualization of a trail of their work on
 * foundation"). Each card an agent read, changed or made carries a thin violet trace along its left edge and a chip in
 * that agent's colour: an eye, a pen or a spark, told apart by shape. Marks fade by age in steps (trailModel.ts,
 * `data-age`, one 60 s clock): nothing animates at rest. Several agents on one card: up to three chips, then "+n".
 * Rolled over, a chip says who did what and when; pressed, it draws that one run's steps in order through the cards it
 * touched (numbered, a dotted line, no arrows: an order, not a cause). Esc or a press elsewhere clears it.
 *
 * Notes on a card (protocol NoteDoc.about: a person's from its menu, an agent's leave_note) are a pill of faces and a
 * thread, drawn here with the marks (CardNotes.tsx).
 *
 * Drawn inside the card's own frame (ObjectFrame, TableView), under its chrome, so it moves, scales and is culled with
 * the card. Far out (the grid drawn small) only the edge trace shows.
 */

import { memo, useEffect, useMemo, useSyncExternalStore } from "react";
import type { TrailAct, TrailMark } from "@foundation/protocol";
import { getObject, getState, gridSize, objectWorldRect, standsBeside, subscribe, type NoteMeta } from "../state/store";
import { CardNotes, shownNotes, useNotesAbout, useThread } from "./CardNotes";
import { MarginNotes } from "./MarginNotes";
import type { Stand } from "../lib/marginNotes";
import { openTrail } from "../trail/state";
import { EyeGlyph, PenGlyph } from "./glyphs";
import { useFullGridServer } from "../lib/capabilities";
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

// ---------- on a card ----------

const NO_MARKS: TrailMark[] = [];
const NO_NOTES: NoteMeta[] = [];
const NO_STANDS: Stand[] = [];

/** a card's marks and margin notes; nothing at all when it has none (marks off: a person's notes still show) */
export const CardTrail = memo(function CardTrail({ id }: { id: string }) {
  const marks = useCardMarks(id);
  const all = useNotesAbout(id);
  const on = useTrail((s) => s.on);
  const open = useThread()?.card === id;
  const notes = useMemo(() => shownNotes(all, on), [all, on]);
  // the ones standing open beside the card (lib/marginNotes.ts); hidden with the agents' marks when they are an agent's
  const beside = useSyncExternalStore(subscribe, () => standsBeside(id));
  const stands = useMemo(() => beside.filter((s) => notes.some((n) => n.id === s.id)), [beside, notes]);
  const shown = on ? marks : NO_MARKS;
  if (!shown.length && !notes.length && !open) return null;
  return <CardTrailView card={id} marks={shown} notes={notes} stands={stands} />;
});

/** drawn from what it is given (the design page draws it with marks and notes of its own) */
export function CardTrailView({ card, marks, notes = NO_NOTES, stands = NO_STANDS, notesOpen }: { card?: string; marks: TrailMark[]; notes?: NoteMeta[]; /** those of them that stand open beside the card, and where */ stands?: Stand[]; /** the design page: the notes drawn open */ notesOpen?: boolean }) {
  const open = useThread()?.card === card && !!card;
  const now = useTrail((s) => s.now);
  const far = useTrail((s) => s.far);
  const live = useMemo(() => marks.filter((m) => ageStep(m.at, now)), [marks, now]);
  const { shown, more } = cardChips(live);
  const newest = shown[0];
  if (!newest && !notes.length && !open && !notesOpen) return null;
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
      {card && (stands.length > 0 || open) && <MarginNotes card={card} notes={notes} stands={stands} />}
      {card && <CardNotes card={card} notes={notes} stands={stands} far={far} open={notesOpen} />}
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

// ---------- the grid: this window follows the marks, and one run's path ----------

/** GridViewport: follows the open grid's marks, and draws the path of the run whose chip was pressed */
export function TrailLayer() {
  const board = useActiveBoard();
  const id = useFullGridServer() ? board?.boardId : undefined;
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
