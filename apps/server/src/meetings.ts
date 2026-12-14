/** Only the time and the reference to the portal travel on the grid. Guests and
 * the exact invitation a person approved stay outside the editable document. */
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { boardMaps, findSection } from "@foundation/protocol";
import { config } from "./config.ts";
import { db, one, run } from "./db.ts";
import { getBoard } from "./boards.ts";
import { huddleArchive } from "./huddles.ts";
import { requirePerson, requireUser } from "./auth.ts";
import { requireBoard } from "./members.ts";
import { requireWriter } from "./roles.ts";
import { HttpError, readJson, type Req, type Router } from "./http.ts";
import { audit } from "./audit.ts";

export const meetingInput = z.object({
  section: z.string().optional(),
  huddle: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(120).regex(/^[^\u0000-\u001f\u007f]+$/),
  starts_at: z.string().datetime({ offset: true }).refine((v) => Number.isFinite(Date.parse(v)), "Use an ISO time with timezone"),
  duration_minutes: z.number().int().min(5).max(720).optional(),
  attendees: z.array(z.string().trim().email().max(254)).max(40).optional(),
  request_id: z.string().min(1).max(200),
});

db.exec("create table if not exists grid_meetings (board text, portal text, draft text not null, sent_at integer, sending integer, primary key(board,portal))");

type MeetingResult = { id: string; transcript: string; section: string; link: string; invitation: string; revision: string };
db.exec("create table if not exists grid_meeting_requests (board text, person text, request_id text, result text, primary key(board,person,request_id))");

/** The claim, draft and board update log commit together; a replay never enters the mutator. */
export function scheduleOnce(board: string, person: string, requestId: string, create: () => MeetingResult): MeetingResult {
  db.exec("begin immediate");
  try {
    const prior = one<{ result: string }>("select result from grid_meeting_requests where board=? and person=? and request_id=?", board, person, requestId);
    if (prior) {
      db.exec("commit");
      return JSON.parse(prior.result) as MeetingResult;
    }
    run("insert into grid_meeting_requests (board,person,request_id) values (?,?,?)", board, person, requestId);
    const result = create();
    run("update grid_meeting_requests set result=? where board=? and person=? and request_id=?", JSON.stringify(result), board, person, requestId);
    db.exec("commit");
    return result;
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}

export function meetingLink(board: string, portal: string) {
  const u = new URL("/", config.clientUrl);
  u.username = u.password = "";
  u.searchParams.set("board", board);
  u.searchParams.set("focus", portal);
  return u.href;
}

export function saveMeeting(board: string, portal: string, input: z.infer<typeof meetingInput>) {
  const time = { startsAt: Date.parse(input.starts_at), durationMinutes: input.duration_minutes ?? 30 };
  const draft = { ...time, name: input.name, attendees: [...new Set((input.attendees ?? []).map((s) => s.toLowerCase()))], revision: randomUUID() };
  const result = run(
    "insert into grid_meetings (board,portal,draft) values (?,?,?) on conflict(board,portal) do update set draft=excluded.draft where sent_at is null and sending is null",
    board, portal, JSON.stringify(draft),
  );
  if (!result.changes) throw new HttpError(409, "This invitation has already been submitted. Create a new meeting instead.");
  return { meeting: time, revision: draft.revision };
}

type Draft = { startsAt: number; durationMinutes: number; name: string; attendees: string[]; revision: string };
function review(req: Req) {
  const user = requirePerson(req, "Reviewing a calendar invitation");
  const { id: board, portal } = req.params;
  requireBoard(user, board);
  requireWriter(user, board);
  const doc = getBoard(board).doc;
  const p = boardMaps(doc).objects.get(portal);
  if (p?.kind !== "panel" || p.panel !== "huddle" || p.home === "chat" || p.transcriptOf || !findSection(doc, p.sectionId))
    throw new HttpError(404, "Choose a grid huddle in an active section.");
  const row = one<{ draft: string; sent_at: number | null; sending: number | null }>("select * from grid_meetings where board=? and portal=?", board, portal);
  const draft: Draft | null = row ? JSON.parse(row.draft) : null;
  const link = meetingLink(board, portal);
  const u = new URL(link);
  const shareable = u.protocol === "https:" && !/^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(u.hostname);
  const { FOUNDATION_CALENDAR_ORGANIZER: organizer, GOOGLE_CALENDAR_CLIENT_ID, GOOGLE_CALENDAR_CLIENT_SECRET, GOOGLE_CALENDAR_REFRESH_TOKEN } = process.env;
  const canSend = Boolean(shareable && organizer && organizer.toLowerCase() === user.email.toLowerCase() && GOOGLE_CALENDAR_CLIENT_ID && GOOGLE_CALENDAR_CLIENT_SECRET && GOOGLE_CALENDAR_REFRESH_TOKEN);
  return { user, board, portal, draft, link, shareable, canSend, sentAt: row?.sent_at ?? null, sending: (row?.sending ?? 0) > Date.now() - 60000 };
}

async function googleEvent(board: string, portal: string, draft: Draft, link: string) {
  const token = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
    body: new URLSearchParams({
      grant_type: "refresh_token", client_id: process.env.GOOGLE_CALENDAR_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CALENDAR_CLIENT_SECRET!, refresh_token: process.env.GOOGLE_CALENDAR_REFRESH_TOKEN!,
    }),
  });
  if (!token.ok) throw new HttpError(502, "Could not connect to Google Calendar. Check the calendar credentials.");
  const { access_token } = await token.json() as { access_token?: string };
  if (!access_token) throw new HttpError(502, "Google Calendar did not authorize this invitation.");
  // The same portal has one provider event id, even after a lost response or a server restart.
  const id = createHash("sha256").update(JSON.stringify([board, portal, link])).digest("hex");
  const event = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { Authorization: "Bearer " + access_token, "Content-Type": "application/json" },
    body: JSON.stringify({
      id, summary: draft.name, location: link, description: "Join in Foundation (grid access required): " + link.replaceAll("&", "&amp;"),
      start: { dateTime: new Date(draft.startsAt).toISOString() },
      end: { dateTime: new Date(draft.startsAt + draft.durationMinutes * 60000).toISOString() },
      guestsCanInviteOthers: false, attendees: draft.attendees.map((email) => ({ email })),
    }),
  });
  if (event.status === 409) {
    const existing = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${id}`, {
      method: "GET", redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { Authorization: "Bearer " + access_token },
    });
    const parsed = existing.ok ? z.object({
      summary: z.string(), location: z.string(), status: z.string().optional(),
      start: z.object({ dateTime: z.string() }), end: z.object({ dateTime: z.string() }),
      attendees: z.array(z.object({ email: z.string() })).default([]),
    }).safeParse(await existing.json()) : null;
    if (parsed?.success) {
      const found = parsed.data;
      const guests = found.attendees.map((a) => a.email.toLowerCase()).sort();
      if (found.status !== "cancelled" && found.summary === draft.name && found.location === link &&
          Date.parse(found.start.dateTime) === draft.startsAt &&
          Date.parse(found.end.dateTime) === draft.startsAt + draft.durationMinutes * 60000 &&
          JSON.stringify(guests) === JSON.stringify([...draft.attendees].sort())) return;
    }
    throw new HttpError(502, "The existing calendar event could not be verified against this invitation. Check Google Calendar.");
  }
  if (!event.ok) throw new HttpError(502, "Calendar did not confirm the invitation. Check Google Calendar.");
}

export function meetingRoutes(r: Router) {
  const path = "/api/boards/:id/meetings/:portal";
  // A grid session belongs to this board even if the original portal was removed.
  // The separate ChatForm namespace is never a source for a grid transcript.
  r.get(path + "/transcript", (req) => {
    const { id, portal } = req.params;
    requireBoard(requireUser(req), id);
    if (id === "chat") throw new HttpError(404, "No grid meeting here.");
    const s = huddleArchive(requireUser(req), id, portal, 1)[0];
    return { session: s && s.home !== "chat" ? { started_at: s.started_at, lines: s.lines } : null };
  });
  r.get(path, (req) => {
    const { draft, link, canSend, shareable, sentAt, sending } = review(req);
    return { draft, link, canSend, shareable, sentAt, sending };
  });
  r.post(path + "/send", async (req) => {
    const input = z.object({ confirm: z.literal(true), revision: z.string().uuid(), request_id: z.string().min(1).max(200), link: z.string() }).safeParse(await readJson(req));
    if (!input.success) throw new HttpError(400, "Review and confirm the invitation first.");
    const { user, board, portal, draft, link, canSend, sentAt } = review(req);
    if (!canSend) throw new HttpError(403, "Sending requires the configured organizer and a shared HTTPS client.");
    if (!draft || draft.revision !== input.data.revision || link !== input.data.link)
      throw new HttpError(409, "This invitation changed. Open Schedule again to review it.");
    if (sentAt) return { sentAt };
    const now = Date.now();
    if (!draft.attendees.length || draft.startsAt <= now) throw new HttpError(400, "Add guests and a future start time first.");
    if (!run("update grid_meetings set sending=? where board=? and portal=? and sent_at is null and (sending is null or sending<?)", now, board, portal, now - 60000).changes)
      throw new HttpError(409, "This invitation is already being sent.");
    let sent = false;
    try {
      await googleEvent(board, portal, draft, link);
      const sentAt = Date.now();
      run("update grid_meetings set sent_at=?, sending=null where board=? and portal=?", sentAt, board, portal);
      sent = true;
      return { sentAt };
    } catch (e) {
      run("update grid_meetings set sending=null where board=? and portal=?", board, portal);
      throw e instanceof HttpError ? e : new HttpError(502, "No confirmation received. Check Google Calendar before retrying.");
    } finally {
      audit({ actor_kind: "person", actor_id: user.id, actor_name: user.name, board_id: board, door: "route", action: "meeting.send", target: portal, approved_by: user.id, decision: "allowed", service: "Google Calendar", provenance: "external", result: sent ? "ok" : "error" });
    }
  });
}
