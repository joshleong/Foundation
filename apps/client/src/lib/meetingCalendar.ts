/** A portable calendar draft. Importing is separate from sending an invitation. */
const utc = (at: number) => new Date(at).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
const escapeText = (s: string) => s.replace(/[\\;,]/g, "\\$&").replace(/\r\n?|\n/g, "\\n");

function fold(line: string) {
  const encoder = new TextEncoder();
  let out = "";
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      out += "\r\n ";
      bytes = 1;
    }
    bytes += size;
    out += char;
  }
  return out;
}

export type MeetingDraft = {
  name: string; startsAt: number; durationMinutes: number; attendees: string[];
  agenda?: string; private?: boolean; revision: string;
};

export function meetingDescription(draft: MeetingDraft, link: string) {
  const guest = new URL(link).pathname.startsWith("/meet/");
  if (guest && draft.private) throw new Error("Private meetings need a shared Foundation grid.");
  const access = draft.private ? "Sign in to Foundation with your invited grid account." :
    guest ? "Sign in to ChatForm and wait for the host to admit you." : "Join in Foundation. Grid access required.";
  return [draft.agenda?.trim(), access, link].filter(Boolean).join("\n");
}

export function meetingCalendar(draft: MeetingDraft, link: string) {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Foundation//Grid Meeting//EN", "BEGIN:VEVENT",
    "UID:" + draft.revision + "@foundation", "DTSTAMP:" + utc(Date.now()),
    "DTSTART:" + utc(draft.startsAt), "DTEND:" + utc(draft.startsAt + draft.durationMinutes * 60000),
    "SUMMARY:" + escapeText(draft.name), "LOCATION:" + escapeText(link), "URL:" + link,
    ...(draft.private ? ["CLASS:PRIVATE"] : []),
    "DESCRIPTION:" + escapeText(meetingDescription(draft, link)),
    ...draft.attendees.map((email) => "ATTENDEE;RSVP=TRUE:mailto:" + encodeURIComponent(email).replace("%40", "@")),
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}
