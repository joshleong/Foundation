/** A person links an event they already created. This is a snapshot of the details
 * they supplied, never a provider verification, a send or a live RSVP feed. */
import { z } from "zod";
import { db, one, run } from "./db.ts";
import { HttpError } from "./http.ts";
import type { MeetingDraft } from "./meetingAccess.ts";

db.exec("create table if not exists meeting_receipts (" +
  "board text not null, portal text not null, actor text not null, request_id text not null, event text not null," +
  "primary key(board,portal), unique(actor,request_id), foreign key(board,portal) references grid_meetings(board,portal))");

const section = "https://foundation-chatserver.vercel.app/grid/company/meetings";
// Only Google's event pages. No credentials, arbitrary query parameters, redirects or compose links.
const calendarEvent = /^https:\/\/(?:calendar|www)\.google\.com\/calendar\/(?:u\/\d{1,2}\/)?(?:event\?eid=|r\/eventedit\/)[A-Za-z0-9_-]+(?:=|%3D){0,2}$/;
const email = z.string().trim().email().max(254).toLowerCase();
const instant = z.string().max(50).datetime({ offset: true }).refine(s => Number.isFinite(Date.parse(s)));
const eventSchema = z.object({
  title: z.string().trim().min(1).max(120),
  start: instant,
  end: instant,
  location: z.string().max(2048),
  url: z.string().max(2048).regex(calendarEvent),
  organizer: email,
  guests: z.array(z.object({ email, response: z.enum(["needsAction", "accepted", "tentative", "declined"]) }).strict()).max(40),
  notified: z.boolean(),
}).strict();
const input = z.object({ request_id: z.string().trim().min(1).max(200), event: eventSchema }).strict();
type Receipt = z.infer<typeof eventSchema>;

/** Only the organizer may see the event reference, calendar account and replies. */
export function meetingReceipt(board: string, portal: string, actor: string) {
  const row = one<{ event: string | null }>(
    "select case when actor=? then event end as event from meeting_receipts where board=? and portal=?", actor, board, portal);
  return { linked: !!row, ...(row?.event ? { receipt: JSON.parse(row.event) as Receipt } : {}) };
}

type Review = { board: string; portal: string; user: { id: string }; draft: MeetingDraft | null; link: string; shareable: boolean };

export function linkMeetingReceipt({ board, portal, user, draft, link, shareable }: Review, body: unknown) {
  if (!draft) throw new HttpError(409, "Save this meeting first.");
  if (draft.organizerId !== user.id) throw new HttpError(403, "Only the organizer can link an existing event.");
  const parsed = input.safeParse(body);
  if (!parsed.success) throw new HttpError(400, "Provide the Google Calendar event, its guests and a request ID.");
  const { request_id, event } = parsed.data;
  if (!(shareable && event.location === link) && (draft.private || event.location !== section))
    throw new HttpError(400, "The event must use this meeting’s shared location.");
  const guests = new Set(event.guests.map(g => g.email));
  if (draft.name !== event.title || draft.startsAt !== Date.parse(event.start) ||
      draft.startsAt + draft.durationMinutes * 60000 !== Date.parse(event.end) ||
      guests.has(event.organizer) || guests.size !== event.guests.length ||
      guests.size !== draft.attendees.length || draft.attendees.some(address => !guests.has(address)))
    throw new HttpError(409, "Check the title, time and guest list against the scheduled meeting.");

  // One atomic reservation competes with edits and Calendar sends. Leave sent_at untouched.
  const saved = JSON.stringify(event);
  const result = run(
    "insert into meeting_receipts(board,portal,actor,request_id,event) " +
    "select board,portal,?,?,? from grid_meetings where board=? and portal=? and sent_at is null and sending is null " +
    "and json_extract(draft,'$.revision')=? and json_extract(draft,'$.organizerId')=? on conflict do nothing",
    user.id, request_id, saved, board, portal, draft.revision, user.id,
  );
  if (!result.changes && !one("select 1 from meeting_receipts where board=? and portal=? and actor=? and request_id=? and event=?",
    board, portal, user.id, request_id, saved))
    throw new HttpError(409, "The meeting changed or already has a calendar request. Check the schedule before continuing.");
  return { linked: true, receipt: event };
}
