import { FORM_CHAT_SERVER } from "../chat/serverLogic";
import type { MeetingDraft } from "./meetingCalendar";

// Native Huddle links target this service only. Never put the device address,
// session, guest list, title or transient call ID in an invitation.
export function sharedHuddleLink(origin: string, board: string, portal: string, dev = false) {
  if (origin !== FORM_CHAT_SERVER.origin && !(dev && /^http:\/\/(?:127\.0\.0\.1|localhost):\d{1,5}$/.test(origin))) return;
  if (![board, portal].every(id => /^[a-zA-Z0-9_-]{1,80}$/.test(id))) return;
  return origin + "/grid/huddle/" + board + "/" + portal;
}

export const localTime = (time: number) => new Date(time - new Date(time).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

/** This form stays on the organizer's device. Only opening the draft in Google
 * or downloading the calendar file takes the event outside this component. */
export function sharedEvent(form: FormData, now = Date.now()): MeetingDraft {
  const start = String(form.get("start") ?? "");
  const startsAt = new Date(start).getTime();
  const name = String(form.get("name") ?? "").trim();
  const agenda = String(form.get("agenda") ?? "").trim();
  const durationMinutes = Number(form.get("duration"));
  if (!name || name.length > 120 || /[\r\n]/.test(name)) throw Error("Give this event a name.");
  if (!Number.isFinite(startsAt) || startsAt <= now || localTime(startsAt) !== start) throw Error("Choose a valid start time in the future.");
  if (!Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 720) throw Error("Choose a duration between 5 and 720 minutes.");
  if (agenda.length > 500) throw Error("Keep the agenda to 500 characters.");
  const attendees = [...new Set(String(form.get("guests") ?? "").toLowerCase().split(/[,;\s]+/).filter(Boolean))];
  if (attendees.length > 40) throw Error("Enter up to 40 guest addresses.");
  if (!attendees.every(email => email.length <= 254 && /^[^<>,;@\s\x00-\x1f]+@[^<>,;@\s\x00-\x1f]+\.[^<>,;@\s\x00-\x1f]+$/.test(email)))
    throw Error("Check each guest email address.");
  return { name, agenda, startsAt, durationMinutes, attendees, revision: crypto.randomUUID() };
}
