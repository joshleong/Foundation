/** Only the time and the reference to the portal travel on the grid. Guests and
 * the exact invitation a person approved stay outside the editable document. */
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { boardMaps, findSection } from "@foundation/protocol";
import { config } from "./config.ts";
import { all, db, one, run } from "./db.ts";
import { editBoard, getBoard } from "./boards.ts";
import { huddleArchive, hasHuddleConnections } from "./huddles.ts";
import { isPrivateMeeting, mayEnterMeeting, meetingDraft, type MeetingDraft as Draft } from "./meetingAccess.ts";
import { linkMeetingReceipt, meetingReceipt } from "./meetingReceipt.ts";
import { requirePerson, requireUser } from "./auth.ts";
import { requireBoard } from "./members.ts";
import { requireWriter } from "./roles.ts";
import { HttpError, readJson, type Req, type Router } from "./http.ts";
import { audit } from "./audit.ts";
import { calendarAccess, calendarRoutes, calendarStatus, sharedHttps } from "./calendar.ts";

export const meetingInput = z.object({
  section: z.string().optional(),
  huddle: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(120).regex(/^[^\u0000-\u001f\u007f]+$/),
  starts_at: z.string().datetime({ offset: true }).refine((v) => Number.isFinite(Date.parse(v)), "Use an ISO time with timezone"),
  duration_minutes: z.number().int().min(5).max(720).optional(),
  attendees: z.array(z.string().trim().email().max(254)).max(40).optional(),
  agenda: z.string().trim().max(500).regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/).optional(),
  private: z.boolean().optional(),
  request_id: z.string().min(1).max(200),
});

db.exec(`create table if not exists meeting_links (
  board text, portal text, actor text, origin text, host text, room text unique, request_id text,
  primary key (board,portal,actor), unique(actor,request_id)
)`);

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

export function meetingLink(board: string, portal: string, actor?: string) {
  if (actor && !sharedHttps(config.clientUrl) && !isPrivateMeeting(board, portal)) {
    const share = one<{ origin: string; host: string; room: string }>(
      "select origin,host,room from meeting_links where board=? and portal=? and actor=?", board, portal, actor);
    if (share && share.origin === meetingOrigin()) return share.origin + "/meet/" + share.host + "/" + share.room;
  }
  const u = new URL("/", config.clientUrl);
  u.username = u.password = "";
  u.searchParams.set("board", board);
  u.searchParams.set("focus", portal);
  return u.href;
}

function meetingOrigin() {
  // A desktop never takes the destination of a shared invitation from a card.
  const local = process.env.FOUNDATION_TEST_CHAT_ORIGIN ?? "";
  if (config.devLogin && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(local)) return local;
  return "https://foundation-chatserver.vercel.app";
}

export function saveMeeting(board: string, portal: string, input: z.infer<typeof meetingInput>, actor: string) {
  const previous = meetingDraft(board, portal);
  const restricted = input.private ?? previous?.private ?? false;
  const organizerId = previous?.organizerId ?? actor;
  const attendees = [...new Set((input.attendees ?? previous?.attendees ?? []).map((s) => s.toLowerCase()))];
  if (restricted || previous?.private) {
    if (actor !== organizerId || !one("select 1 from users where id=?", actor))
      throw new HttpError(403, "Only the organizer can change a private meeting.");
    // Existing participants, recordings and transcripts must never acquire a different audience.
    if ((!!previous?.private !== restricted || attendees.length !== previous?.attendees.length ||
         attendees.some(email => !previous?.attendees.includes(email))) &&
        (hasHuddleConnections(board, portal) || one("select 1 from huddle_sessions where board_id=? and huddle_id=?", board, portal)))
      throw new HttpError(409, "Create a new meeting to change access after the room has opened.");
  }
  const time = { startsAt: Date.parse(input.starts_at), durationMinutes: input.duration_minutes ?? 30, ...(restricted ? { private: true } : {}) };
  const draft: Draft = { ...time, name: input.name, organizerId, attendees, agenda: input.agenda ?? previous?.agenda ?? "", revision: randomUUID() };
  const result = run(
    "insert into grid_meetings (board,portal,draft) values (?,?,?) on conflict(board,portal) do update set draft=excluded.draft " +
    "where sent_at is null and sending is null and not exists (select 1 from meeting_receipts r where r.board=grid_meetings.board and r.portal=grid_meetings.portal)",
    board, portal, JSON.stringify(draft),
  );
  if (!result.changes) throw new HttpError(409, "This invitation has already been submitted. Create a new meeting instead.");
  return { meeting: time, revision: draft.revision };
}

export function review(req: Req) {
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
  if (draft?.private && draft.organizerId !== user.id) throw new HttpError(403, "Only the organizer can review this private invitation.");
  const gridName = one<{ name: string }>("select name from boards where id=?", board)?.name ?? board;
  const sectionName = findSection(doc, p.sectionId)!.name;
  const linkedEvent = meetingReceipt(board, portal, user.id);
  const link = linkedEvent.receipt?.location ?? meetingLink(board, portal, user.id);
  const shareable = sharedHttps(link);
  const calendar = calendarStatus(user);
  const canSend = !linkedEvent.linked && shareable && (calendar.managed || (calendar.available && calendar.connected));
  return { user, board, portal, gridName, sectionName, draft, link, shareable, canSend, canConnect: calendar.available, sentAt: row?.sent_at ?? null, sending: (row?.sending ?? 0) > Date.now() - 60000, ...linkedEvent };
}

async function googleEvent(board: string, portal: string, draft: Draft, link: string, access: string) {
  // The same portal has one provider event id, even after a lost response or a server restart.
  const id = createHash("sha256").update(JSON.stringify([board, portal, link])).digest("hex");
  const event = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { Authorization: "Bearer " + access, "Content-Type": "application/json" },
    body: JSON.stringify({
      id, summary: draft.name, location: link, ...(draft.private ? { visibility: "private", guestsCanSeeOtherGuests: false } : {}),
      description: (draft.agenda ? draft.agenda.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;") + "\n\n" : "") +
        (draft.private ? "Only invited Grid members can join. " : new URL(link).pathname.startsWith("/meet/")
        ? "Sign in to ChatForm and wait for the host to admit you. " : "Join in Foundation (grid access required): ") + link.replaceAll("&", "&amp;"),
      start: { dateTime: new Date(draft.startsAt).toISOString() },
      end: { dateTime: new Date(draft.startsAt + draft.durationMinutes * 60000).toISOString() },
      guestsCanInviteOthers: false, attendees: draft.attendees.map((email) => ({ email })),
    }),
  });
  if (event.status === 409) {
    const existing = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${id}`, {
      method: "GET", redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { Authorization: "Bearer " + access },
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
  calendarRoutes(r);
  const path = "/api/boards/:id/meetings/:portal";
  r.post(path + "/receipt", async (req) => {
    const body = await readJson(req);
    const context = review(req);
    const result = linkMeetingReceipt(context, body);
    if (result.receipt.location === meetingOrigin() + "/grid/company/meetings") {
      editBoard(context.board, "meeting", (doc) => {
        const {objects} = boardMaps(doc);
        const panel = objects.get(context.portal);
        if (panel?.kind === "panel" && panel.meeting && !panel.meeting.teamSection)
          objects.set(panel.id, { ...panel, meeting: { ...panel.meeting, teamSection: true } });
      });
    }
    return result;
  });
  r.post(path + "/link", async (req) => {
    const input = z.object({ origin: z.string(), host: z.string().regex(/^u_[0-9a-f]{16}$/), request_id: z.string().uuid() }).safeParse(await readJson(req));
    if (!input.success || input.data.origin !== meetingOrigin()) throw new HttpError(400, "Use the team’s ChatForm server for meeting links.");
    const { board, portal, user, sentAt, sending, draft, linked } = review(req);
    if (draft?.private) throw new HttpError(403, "Private meetings require a shared Grid and an invited account.");
    if (linked || sharedHttps(config.clientUrl) || sentAt || sending) throw new HttpError(409, "Keep the existing meeting link.");
    const { origin, host, request_id } = input.data;
    run("insert or ignore into meeting_links(board,portal,actor,origin,host,room,request_id) values (?,?,?,?,?,?,?)",
      board, portal, user.id, origin, host, randomUUID(), request_id);
    const link = meetingLink(board, portal, user.id);
    if (!link.startsWith(origin + "/meet/" + host + "/")) throw new HttpError(409, "Use the ChatForm account that created this link.");
    return { link, shareable: sharedHttps(link) };
  });
  // A grid session belongs to this board even if the original portal was removed.
  // The separate ChatForm namespace is never a source for a grid transcript.
  r.get(path + "/transcript", (req) => {
    const { id, portal } = req.params;
    const user = requireUser(req);
    requireBoard(user, id);
    if (!mayEnterMeeting(user, id, portal)) throw new HttpError(403, "Only invited Grid members can read this meeting.");
    if (id === "chat") throw new HttpError(404, "No grid meeting here.");
    const s = huddleArchive(user, id, portal, 1)[0];
    return { session: s && s.home !== "chat" ? { started_at: s.started_at, ended_at: s.ended_at, lines: s.lines } : null };
  });
  r.get(path, (req) => {
    const { draft, link, gridName, sectionName, canSend, canConnect, shareable, sentAt, sending, linked, receipt } = review(req);
    // A match is limited to the organizer's saved addresses. Other members get no guest data.
    const receiptProfiles = receipt && all<{ id: string; name: string; email: string }>(
      "select id,name,email from users where lower(email) in (select value from json_each(?))",
      JSON.stringify(receipt.guests.map(g => g.email.toLowerCase())),
    );
    return { draft: linked && !receipt ? null : draft, link, gridName, sectionName, canSend, canConnect, shareable, sentAt, sending, linked, ...(receipt ? { receipt, receiptProfiles } : {}) };
  });
  r.post(path + "/send", async (req) => {
    const input = z.object({ confirm: z.literal(true), revision: z.string().uuid(), request_id: z.string().min(1).max(200), link: z.string() }).safeParse(await readJson(req));
    if (!input.success) throw new HttpError(400, "Review and confirm the invitation first.");
    const { user, board, portal, draft, link, canSend, sentAt, linked } = review(req);
    if (linked) throw new HttpError(409, "An existing calendar event is already linked to this meeting.");
    if (!canSend) throw new HttpError(403, "Connect Google Calendar and use a shared HTTPS address first.");
    if (!draft || draft.revision !== input.data.revision || link !== input.data.link)
      throw new HttpError(409, "This invitation changed. Open Schedule again to review it.");
    if (sentAt) return { sentAt };
    const now = Date.now();
    if (draft.startsAt <= now) throw new HttpError(400, "Choose a future start time first.");
    if (!run("update grid_meetings set sending=? where board=? and portal=? and sent_at is null and (sending is null or sending<?) " +
      "and json_extract(draft,'$.revision')=? and not exists (select 1 from meeting_receipts r where r.board=grid_meetings.board and r.portal=grid_meetings.portal)",
      now, board, portal, now - 60000, draft.revision).changes)
      throw new HttpError(409, "This invitation is already being sent.");
    let sent = false;
    try {
      await googleEvent(board, portal, draft, link, await calendarAccess(user));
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
