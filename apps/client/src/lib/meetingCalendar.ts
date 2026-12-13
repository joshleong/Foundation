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

export function meetingCalendar(draft: { name: string; startsAt: number; durationMinutes: number; attendees: string[]; revision: string }, link: string) {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Foundation//Grid Meeting//EN", "BEGIN:VEVENT",
    "UID:" + draft.revision + "@foundation", "DTSTAMP:" + utc(Date.now()),
    "DTSTART:" + utc(draft.startsAt), "DTEND:" + utc(draft.startsAt + draft.durationMinutes * 60000),
    "SUMMARY:" + escapeText(draft.name), "LOCATION:" + escapeText(link), "URL:" + link,
    "DESCRIPTION:" + escapeText("Join in Foundation. Grid access required.\n" + link),
    ...draft.attendees.map((email) => "ATTENDEE;RSVP=TRUE:mailto:" + encodeURIComponent(email).replace("%40", "@")),
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}
