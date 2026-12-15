/**
 * A review card (2026-12-06; the shape is packages/protocol/src/reviews.ts, the server apps/server/src/reviews.ts,
 * docs/reviews.md): a review film made by Creation, with its timed notes. The film plays from its archived file; the
 * notes are in film order with their timecode, shot, words and author; a press on a note's time plays the film from
 * there. Each note is Open, To fix or Resolved, with who set it and when. The notes and statuses are the server's (the
 * board's `reviews` map): a press asks the server (set_review_note, add_review_note), which records it as whoever is
 * signed in. A viewer sees the same card without its controls.
 */

import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { boardMaps, foldReviewNotes, REVIEW_STATUSES, reviewCounts, reviewShotAt, reviewTimecode, uid, type ReviewDoc, type ReviewEvent, type ReviewNote, type ReviewStatus } from "@foundation/protocol";
import type { PanelMeta } from "../state/store";
import { useActiveBoard } from "../shell/Presence";
import { toast, useUi } from "../state/ui";
import { api } from "../lib/api";
import { useFileSrc } from "../lib/fileSrc";
import "./review.css";

const NONE: ReviewEvent[] = [];

/** the card's events (the board's `reviews` map), kept up to date */
function useReviewEvents(id: string): ReviewEvent[] {
  const board = useActiveBoard();
  const sub = useCallback(
    (fn: () => void) => {
      if (!board) return () => {};
      const m = boardMaps(board.doc).reviews;
      const on = (e: { keysChanged: Set<string> }) => e.keysChanged.has(id) && fn();
      m.observe(on);
      return () => m.unobserve(on);
    },
    [board, id],
  );
  return useSyncExternalStore(sub, () => (board ? (boardMaps(board.doc).reviews.get(id) ?? NONE) : NONE));
}

/** a review card on the grid: its film, the server's notes, and the person's presses */
export function ReviewBody({ panel }: { panel: PanelMeta }) {
  const events = useReviewEvents(panel.id);
  const board = useActiveBoard();
  const viewer = useUi().role === "viewer";
  const film = panel.review?.filmFileId ? `/files/${panel.review.filmFileId}` : panel.review?.filmSrc;
  const filmUrl = useFileSrc(film);
  if (!panel.review) return null;
  const call = async (tool: string, input: Record<string, unknown>) => {
    try {
      await api(`/api/boards/${encodeURIComponent(board?.boardId ?? "company")}/tools/${tool}`, { method: "POST", json: { card: panel.id, ...input, request_id: uid("rv") } });
    } catch (e) {
      toast((e as Error).message, "bad");
    }
  };
  return (
    <ReviewFace
      review={panel.review}
      events={events}
      filmUrl={filmUrl}
      readOnly={viewer}
      onStatus={(note, status) => void call("set_review_note", { note, status })}
      onAdd={(at, text) => call("add_review_note", { at, text })}
    />
  );
}

const STATUS_WORD: Record<ReviewStatus, string> = { open: "Open", to_fix: "To fix", resolved: "Resolved" };

/** "6 Dec, 14:30", in the reader's own time */
const whenOf = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

export interface ReviewFaceProps {
  review: ReviewDoc;
  events: readonly ReviewEvent[];
  /** the film's address, once it can be played (the design page has none) */
  filmUrl?: string;
  readOnly?: boolean;
  onStatus?: (note: string, status: ReviewStatus) => void;
  onAdd?: (at: number, text: string) => Promise<void> | void;
  /** the design page's playhead */
  at?: number;
}

/** what a review card shows, from its review and its events (the design page draws it with made-up ones) */
export function ReviewFace({ review, events, filmUrl, readOnly, onStatus, onAdd, at: fixedAt }: ReviewFaceProps) {
  const notes = foldReviewNotes(events);
  const counts = reviewCounts(notes);
  const video = useRef<HTMLVideoElement>(null);
  const [playhead, setPlayhead] = useState(0);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  const at = fixedAt ?? playhead;
  const seek = (n: ReviewNote) => {
    const v = video.current;
    if (v) {
      v.currentTime = n.at;
      v.pause();
    }
    setPlayhead(n.at);
  };
  const add = async () => {
    const text = draft.trim();
    if (!text || !onAdd) return;
    setAdding(true);
    try {
      await onAdd(at, text);
      setDraft("");
    } finally {
      setAdding(false);
    }
  };
  const shotLabel = (n: ReviewNote) => (n.shot === null ? "Between shots" : (review.shots.find((s) => s.index === n.shot)?.label ?? `Shot ${n.shot + 1}`));
  const current = notes.reduce<ReviewNote | null>((best, n) => (n.at <= at + 0.05 ? n : best), null);
  return (
    <div className="review-card" data-review={review.reviewId} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <div className="review-head">
        <span className="review-glyph" aria-hidden>
          ▶
        </span>
        <span className="review-title" title={review.title}>
          {review.title}
        </span>
        {review.round && <span className="review-round">{review.round}</span>}
        <span className="review-from">from Creation</span>
      </div>
      <div className="review-film">
        {filmUrl ? (
          <video ref={video} src={filmUrl} controls preload="metadata" playsInline onTimeUpdate={(e) => setPlayhead(e.currentTarget.currentTime)} onSeeked={(e) => setPlayhead(e.currentTarget.currentTime)} />
        ) : (
          <div className="review-film-none">{review.filmFileId || review.filmSrc ? "Loading the film…" : "No film was shared with this review"}</div>
        )}
      </div>
      <div className="review-strip" aria-hidden>
        {review.shots.map((s) => (
          <span key={s.index} className="review-shot" style={{ left: `${(s.start / review.seconds) * 100}%`, width: `${((s.end - s.start) / review.seconds) * 100}%` }} />
        ))}
        {notes.map((n) => (
          <span key={n.id} className="review-tick" data-status={n.status} style={{ left: `${(n.at / review.seconds) * 100}%` }} />
        ))}
        <span className="review-playhead" style={{ left: `${(Math.min(at, review.seconds) / review.seconds) * 100}%` }} />
      </div>
      <div className="review-counts" data-review-counts>
        {REVIEW_STATUSES.map((s) => (
          <span key={s} className="review-count" data-status={s}>
            <b>{counts[s]}</b> {STATUS_WORD[s].toLowerCase()}
          </span>
        ))}
        <span className="review-meta">
          {reviewTimecode(review.seconds)} · {review.shots.length} shots
        </span>
      </div>
      <ol className="review-notes">
        {notes.length === 0 && <li className="review-empty">No notes yet.{readOnly ? "" : " Pause the film where something needs work and add one below."}</li>}
        {notes.map((n) => (
          <li key={n.id} className="review-note" data-status={n.status} data-note={n.id} aria-current={current?.id === n.id || undefined}>
            <button className="review-time" onClick={() => seek(n)} title="Play from here">
              {reviewTimecode(n.at)}
            </button>
            <div className="review-note-body">
              <div className="review-note-shot">{shotLabel(n)}</div>
              <div className="review-note-text">{n.text}</div>
              <div className="review-note-by">
                {n.by.name}
                {n.via === "foundation" ? " · here" : ""}
                {n.status !== "open" || n.statusOn !== n.on ? (
                  <span className="review-note-set">
                    {" "}
                    · {STATUS_WORD[n.status]} by {n.statusBy.name}, {whenOf(n.statusOn)}
                  </span>
                ) : null}
              </div>
            </div>
            {readOnly ? (
              <span className="review-status-word" data-status={n.status}>
                {STATUS_WORD[n.status]}
              </span>
            ) : (
              <span className="review-status" role="group" aria-label="Status">
                {REVIEW_STATUSES.map((s) => (
                  <button key={s} className="review-status-opt" data-status={s} aria-pressed={n.status === s} onClick={() => n.status !== s && onStatus?.(n.id, s)}>
                    {STATUS_WORD[s]}
                  </button>
                ))}
              </span>
            )}
          </li>
        ))}
      </ol>
      {!readOnly && (
        <form
          className="review-add"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <span className="review-add-at">{reviewTimecode(at)}</span>
          {reviewShotAt(review.shots, at) && <span className="review-add-shot">{reviewShotAt(review.shots, at)!.label}</span>}
          <input value={draft} placeholder="Add a note at the current time" maxLength={4000} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.stopPropagation()} disabled={adding} />
          <button className="review-add-go" type="submit" disabled={!draft.trim() || adding}>
            Add note
          </button>
        </form>
      )}
    </div>
  );
}
