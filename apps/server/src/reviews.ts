/**
 * Review cards (2026-12-06, docs/reviews.md): a review film made by Creation, on a grid, where the creative team marks
 * each timed note "to fix" or "resolved", and Creation reads the statuses back. Creation pulls; Foundation makes no
 * outgoing call.
 *
 * - The card is a "review" panel: Creation's review id, title, round, length, shots and the film (an archived upload on
 *   this grid). One card per review id per grid: the `reviews` table links them, so a second push finds the first card.
 * - The notes are the board's `reviews` map (card id → events), written here alone (boards.ts SERVER_MAPS): a socket
 *   can't forge a note or a status. Events are Creation's NoteEvent shape, merged by id as a union, never edited.
 * - Who made a note or set a status on Foundation is the session's (audit.ts actorScope), never the request's; such an
 *   event says `via: "foundation"`. A push carries Creation's own record, so its events keep their `by` only when they
 *   say `via: "creation"`, and a pushed event claiming to be Foundation's is refused.
 * - Every tool goes through runTool (tools.ts): request_id replay, the viewer refusal and the audit row apply.
 */

import { z } from "zod";
import {
  boardMaps,
  foldReviewNotes,
  mergeReviewEvents,
  REVIEW_STATUSES,
  reviewCounts,
  reviewShotAt,
  uid,
  type PanelDoc,
  type PanelKind,
  type Port,
  type ReviewDoc,
  type ReviewEvent,
  type ReviewPerson,
  type ReviewStatus,
} from "@foundation/protocol";
import { editBoard, getBoard } from "./boards.ts";
import { actorScope } from "./audit.ts";
import { one, run } from "./db.ts";
import { HttpError } from "./http.ts";
import type { BoardTool, ToolCtx } from "./tools.ts";

const id = z.string().min(1).max(120);
const iso = z.string().min(10).max(40).refine((s) => !Number.isNaN(Date.parse(s)), "an ISO time");
const person = z.object({ name: z.string().min(1).max(120), id: z.string().max(120).nullable() });
const seconds = z.number().finite().min(0).max(24 * 3600);
const via = z.enum(["creation", "foundation"]);

const eventSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("note"), id, note: id, at: seconds, shot: z.number().int().min(0).nullable(), text: z.string().min(1).max(4000), by: person, on: iso, via }),
  z.object({ kind: z.literal("status"), id, note: id, status: z.enum(REVIEW_STATUSES), by: person, on: iso, via }),
]);

const reviewSchema = z.object({
  source: z.literal("creation").default("creation"),
  reviewId: id,
  title: z.string().min(1).max(200),
  round: z.string().max(80).default(""),
  seconds,
  fps: z.number().positive().max(240),
  filmFileId: z.string().max(120).optional(),
  filmSrc: z.string().url().max(2000).refine((u) => /^https?:\/\//i.test(u), "an http(s) address").optional(),
  shots: z.array(z.object({ index: z.number().int().min(0), start: seconds, end: seconds, app: z.string().max(80), label: z.string().max(200) })).max(2000),
  sections: z.array(z.object({ app: z.string().max(80), start: seconds, end: seconds })).max(200).optional(),
});

const MAX_EVENTS = 20_000;

interface Helpers {
  addPanel(ctx: ToolCtx, p: { section?: string; panel: PanelKind; name: string; ports?: Array<Omit<Port, "id"> & { id?: string }>; review?: ReviewDoc }): PanelDoc;
  touch(ctx: ToolCtx, objectId: string | undefined, text: string): void;
}

/** who is acting, as the session says (never the request): a person by name and id, an agent by its session-given name */
function actingPerson(ctx: ToolCtx): ReviewPerson {
  const a = actorScope.getStore();
  if (a?.kind === "person") return { name: a.name, id: a.id ?? ctx.userId };
  if (a) return { name: a.name, id: null };
  return { name: ctx.actor, id: null };
}

/** a review card on this grid, and its events */
function reviewCard(boardId: string, cardId: string): { card: PanelDoc & { review: ReviewDoc }; events: ReviewEvent[] } {
  const m = boardMaps(getBoard(boardId).doc);
  const o = m.objects.get(cardId);
  if (o?.kind !== "panel" || o.panel !== "review" || !o.review) throw new HttpError(404, `no review card ${cardId} on this board`);
  return { card: o as PanelDoc & { review: ReviewDoc }, events: m.reviews.get(cardId) ?? [] };
}

/** the card a review id has on this grid, if it is still there */
function cardOfReview(boardId: string, reviewId: string): string | null {
  const row = one<{ card_id: string }>("select card_id from reviews where board_id = ? and review_id = ?", boardId, reviewId);
  if (!row) return null;
  const o = boardMaps(getBoard(boardId).doc).objects.get(row.card_id);
  return o?.kind === "panel" && o.panel === "review" ? row.card_id : null;
}

/** what read_review and the writes answer: the card, its review, its events and its notes as they stand */
function answer(cardId: string, review: ReviewDoc, events: ReviewEvent[]) {
  const notes = foldReviewNotes(events);
  return { card: cardId, review, events, notes, counts: reviewCounts(notes) };
}

/** add events to a card's list (the server's own write: the map is in SERVER_MAPS) */
function appendEvents(boardId: string, cardId: string, more: ReviewEvent[]): { events: ReviewEvent[]; added: number } {
  return editBoard(boardId, "agent", (doc) => {
    const m = boardMaps(doc);
    const out = mergeReviewEvents(m.reviews.get(cardId) ?? [], more);
    if (out.events.length > MAX_EVENTS) throw new HttpError(413, `a review keeps at most ${MAX_EVENTS} events`);
    if (out.added) m.reviews.set(cardId, out.events);
    return out;
  });
}

export function reviewTools({ addPanel, touch }: Helpers): BoardTool[] {
  return [
    {
      name: "push_review",
      description:
        "Put a review film from Creation on this grid as a review card, or update the card it already has (one per review id), and merge note events into it by event id. `review.filmFileId` is a file uploaded to this grid (POST /api/files?board=). Events are Creation's record: each must say via \"creation\" and keeps its own `by`; an event claiming via \"foundation\" is refused. Returns the card id, every event and the notes as they stand.",
      schema: z.object({ review: reviewSchema, events: z.array(eventSchema).max(MAX_EVENTS).default([]), section: z.string().max(120).optional(), request_id: z.string().optional() }),
      write: true,
      run: async (ctx: ToolCtx, i: { review: z.infer<typeof reviewSchema>; events: ReviewEvent[]; section?: string }) => {
        const forged = i.events.filter((e) => e.via !== "creation");
        if (forged.length) throw new HttpError(403, `A push carries Creation's own record: ${forged.length} event${forged.length === 1 ? " claims" : "s claim"} to be made on Foundation (via "foundation"). A note or status made on Foundation is the session's: use add_review_note or set_review_note.`);
        const review: ReviewDoc = { ...i.review, source: "creation" };
        if (review.filmFileId) {
          const f = one<{ board_id: string | null; archived_at: number | null }>("select board_id, archived_at from files where id = ?", review.filmFileId);
          if (!f || f.board_id !== ctx.boardId || f.archived_at) throw new HttpError(404, `no file ${review.filmFileId} on this grid: upload the film with POST /api/files?board=${ctx.boardId}`);
        }
        for (const k of Object.keys(review) as Array<keyof ReviewDoc>) if (review[k] === undefined) delete review[k];
        let cardId = cardOfReview(ctx.boardId, review.reviewId);
        const created = !cardId;
        if (cardId) {
          const had = cardId;
          editBoard(ctx.boardId, "agent", (doc) => {
            const m = boardMaps(doc);
            const o = m.objects.get(had) as PanelDoc;
            m.objects.set(had, { ...o, review });
          });
        } else {
          const card = addPanel(ctx, { section: i.section, panel: "review", name: review.round ? `${review.title} · ${review.round}` : review.title, review });
          cardId = card.id;
          run("insert or replace into reviews (board_id, review_id, card_id, created_at) values (?, ?, ?, ?)", ctx.boardId, review.reviewId, cardId, Date.now());
        }
        const { events, added } = appendEvents(ctx.boardId, cardId, i.events);
        touch(ctx, cardId, created ? `shared the review “${review.title}”` : added ? `added ${added} review event${added === 1 ? "" : "s"} to “${review.title}”` : `updated the review “${review.title}”`);
        return { ...answer(cardId, review, events), created, added };
      },
    },
    {
      name: "read_review",
      description: "Read a review card: its film, its shots, every note event (merged by id) and each note as it stands (its latest status, who set it and when). Name the card, or Creation's review id.",
      schema: z.object({ card: z.string().max(120).optional(), review_id: z.string().max(120).optional() }).refine((i) => i.card || i.review_id, "name the card or the review_id"),
      run: async (ctx: ToolCtx, i: { card?: string; review_id?: string }) => {
        const cardId = i.card ?? cardOfReview(ctx.boardId, i.review_id!);
        if (!cardId) throw new HttpError(404, `no review ${i.review_id} on this board`);
        const { card, events } = reviewCard(ctx.boardId, cardId);
        return answer(card.id, card.review, events);
      },
    },
    {
      name: "set_review_note",
      description: "Mark a note on a review card \"to_fix\" or \"resolved\" (or back to \"open\"). It is recorded as whoever is signed in, with the time; nothing is overwritten, the latest status wins.",
      schema: z.object({ card: z.string().max(120), note: id, status: z.enum(REVIEW_STATUSES), request_id: z.string().optional() }),
      write: true,
      run: async (ctx: ToolCtx, i: { card: string; note: string; status: ReviewStatus }) => {
        const { card, events: had } = reviewCard(ctx.boardId, i.card);
        if (!had.some((e) => e.kind === "note" && e.note === i.note)) throw new HttpError(404, `no note ${i.note} on this review`);
        const e: ReviewEvent = { kind: "status", id: uid("rvs"), note: i.note, status: i.status, by: actingPerson(ctx), on: new Date().toISOString(), via: "foundation" };
        const { events } = appendEvents(ctx.boardId, card.id, [e]);
        touch(ctx, card.id, `marked a note on “${card.review.title}” ${i.status === "to_fix" ? "to fix" : i.status}`);
        return { ...answer(card.id, card.review, events), event: e };
      },
    },
    {
      name: "add_review_note",
      description: "Add a timed note to a review card at `at` seconds into the film. It is recorded as whoever is signed in; the shot on screen then is worked out from the card.",
      schema: z.object({ card: z.string().max(120), at: seconds, text: z.string().trim().min(1).max(4000), request_id: z.string().optional() }),
      write: true,
      run: async (ctx: ToolCtx, i: { card: string; at: number; text: string }) => {
        const { card } = reviewCard(ctx.boardId, i.card);
        const at = Math.round(Math.min(i.at, card.review.seconds) * 10) / 10;
        const e: ReviewEvent = { kind: "note", id: uid("rve"), note: uid("rvn"), at, shot: reviewShotAt(card.review.shots, at)?.index ?? null, text: i.text, by: actingPerson(ctx), on: new Date().toISOString(), via: "foundation" };
        const { events } = appendEvents(ctx.boardId, card.id, [e]);
        touch(ctx, card.id, `left a note on “${card.review.title}”`);
        return { ...answer(card.id, card.review, events), event: e };
      },
    },
  ] as unknown as BoardTool[];
}
