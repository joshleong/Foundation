/** A local paste becomes a preview first. Only the selected fields cross to the Grid.
 * "notified" came from the imported event, never a request to send invitations. */
export type LinkedEvent = {
  title: string; start: string; end: string; location: string; url: string; organizer: string;
  guests: { email: string; response: "accepted" | "tentative" | "declined" | "needsAction" }[];
  notified: boolean;
};
export type MeetingBrief = {
  section: string; title: string; agenda: string; event?: LinkedEvent;
  source?: string; checks?: string[];
};

function line(value: unknown, limit = 120) {
  if (typeof value !== "string" || !value.trim() || value.length > limit || /[\x00-\x1f]/.test(value))
    throw new Error("Check the title, section and length of each line.");
  return value.trim();
}

const mail = (v: unknown) => {
  const email = line(v, 254).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Check the event’s email addresses.");
  return email;
};
function eventDetails(v: LinkedEvent): LinkedEvent {
  const start = line(v.start), end = line(v.end);
  const minutes = (Date.parse(end) - Date.parse(start)) / 60000;
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 720 ||
      [start, end].some(s => !/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(s)))
    throw new Error("Use an event with time zones and a duration of 5 minutes to 12 hours.");
  const url = line(v.url, 2048);
  if (!/^https:\/\/(?:calendar|www)\.google\.com\/calendar\/(?:u\/\d{1,2}\/)?(?:event\?eid=|r\/eventedit\/)[A-Za-z0-9_-]+(?:=|%3D){0,2}$/.test(url) ||
      v.location !== "https://foundation-chatserver.vercel.app/grid/company/meetings")
    throw new Error("Use a Google Calendar event for the Form Industries Meetings section.");
  if (!Array.isArray(v.guests) || v.guests.length > 40 || typeof v.notified !== "boolean")
    throw new Error("Check the event’s guest list and notification status.");
  const organizer = mail(v.organizer);
  const seen = new Set([organizer]);
  const guests = v.guests.map(g => {
    const email = mail(g?.email);
    if (seen.has(email) || !["accepted", "tentative", "declined", "needsAction"].includes(g.response))
      throw new Error("Check for duplicate guests or missing replies.");
    seen.add(email);
    return { email, response: g.response };
  });
  return { title: line(v.title), start, end, url, location: v.location, organizer, guests, notified: v.notified };
}

export function parseMeetingBrief(text: string): MeetingBrief {
  if (text.length > 24000) throw new Error("Choose a shorter meeting brief.");
  const data = JSON.parse(text);
  const event = data?.event ? eventDetails(data.event) : undefined;
  const items = data?.checks;
  if (items != null && (!Array.isArray(items) || !items.length || items.length > 20))
    throw new Error("Include between one and twenty checklist items.");
  return {
    title: event?.title ?? line(data?.title), section: line(data?.section ?? "Meetings"),
    agenda: data?.agenda ? line(data.agenda, 500) : "",
    ...(event ? { event } : {}),
    ...(items ? { source: line(data.source, 200), checks: items.map((s: unknown) => line(s, 400)) } : {}),
  };
}
