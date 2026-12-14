import { test } from "node:test";
import assert from "node:assert/strict";
import { meetingCalendar } from "../src/lib/meetingCalendar.ts";

test("a portable invitation preserves timezone, participants, the portal link and non-ASCII titles", () => {
  const name = "設計会議".repeat(12) + ", A;B";
  const link = "https://studio.example.test/?board=board&focus=portal";
  const file = meetingCalendar({ name, startsAt: Date.parse("2090-04-01T09:00:00-10:00"), durationMinutes: 45, attendees: ["ada@example.test"], revision: "sample" }, link);
  assert.ok(file.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));
  const lines = file.replaceAll("\r\n ", "").split("\r\n");
  assert.ok(lines.includes("DTSTART:20900401T190000Z"));
  assert.ok(lines.includes("DTEND:20900401T194500Z"));
  assert.ok(lines.includes("SUMMARY:" + name.replace(",", "\\,").replace(";", "\\;")));
  assert.ok(lines.includes("URL:" + link));
  assert.ok(lines.includes("ATTENDEE;RSVP=TRUE:mailto:ada@example.test"));
});
