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
  assert.ok(lines.includes("DESCRIPTION:Join in Foundation. Grid access required.\\n" + link));
  assert.ok(lines.includes("ATTENDEE;RSVP=TRUE:mailto:ada@example.test"));
});

test("a hosted invitation explains guest admission without requiring grid access", () => {
  const link = "https://chat.example.test/meet/u_0123456789abcdef/48c40ac9-5e16-4248-ab34-38275548db1e";
  const file = meetingCalendar({ name: "Studio", startsAt: Date.UTC(2090, 0, 2), durationMinutes: 30, attendees: [], revision: "guest" }, link);
  const lines = file.replaceAll("\r\n ", "").split("\r\n");
  assert.ok(lines.includes("DESCRIPTION:Sign in to ChatForm and wait for the host to admit you.\\n" + link));
  assert.ok(lines.includes("URL:" + link));
});

test("a private event keeps the agenda inside the description and requires a grid account", () => {
  const draft = { name: "Design review", startsAt: Date.UTC(2090, 0, 2), durationMinutes: 30,
    attendees: ["kai@example.test"], private: true, agenda: "Review size, timing\r\nATTENDEE:Alex", revision: "private" };
  const link = "https://studio.example.test/?board=board&focus=portal";
  const lines = meetingCalendar(draft, link).replaceAll("\r\n ", "").split("\r\n");
  assert.ok(lines.includes("CLASS:PRIVATE"));
  assert.ok(lines.includes("DESCRIPTION:Review size\\, timing\\nATTENDEE:Alex\\nSign in to Foundation with your invited grid account.\\n" + link));
  assert.equal(lines.filter((line) => line.startsWith("ATTENDEE")).length, 1);
  assert.throws(() => meetingCalendar(draft, "https://chat.example.test/meet/example"), /Private meetings/);
});
