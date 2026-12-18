import { test } from "node:test";
import assert from "node:assert/strict";
import { FORM_CHAT_SERVER } from "../src/chat/serverLogic";
import { sharedHuddleLink, sharedEvent, localTime } from "../src/lib/sharedMeeting";
import { meetingCalendar } from "../src/lib/meetingCalendar";

test("a shared link names the exact Grid card on the configured service only", () => {
  const root = FORM_CHAT_SERVER.origin;
  assert.equal(sharedHuddleLink(root, "a-B1", "pnl_x"), root + "/grid/huddle/a-B1/pnl_x");
  for (const id of ["", "..", "a/b", "a b", "p%20", "x#h", "a?ticket=b", "a".repeat(81)]) {
    assert.equal(sharedHuddleLink(root, id, "pnl"), undefined);
    assert.equal(sharedHuddleLink(root, "grid", id), undefined);
  }
  for (const origin of [root + ".example.test", root + "/extra", "http://localhost:31440", "https://other.example.test"])
    assert.equal(sharedHuddleLink(origin, "grid", "pnl"), undefined);
  assert.equal(sharedHuddleLink("http://127.0.0.1:26555", "a", "b", true), "http://127.0.0.1:26555/grid/huddle/a/b");
});

test("each preview is a local calendar draft with deduplicated guests and an unchanged room", () => {
  const data = new FormData();
  const now = Date.UTC(2026, 11, 1);
  const time = now + 86400000;
  data.set("name", "  Model review  ");
  data.set("start", localTime(time));
  data.set("duration", "45");
  data.set("guests", "one@example.test;\nONE@example.test two@example.test");
  data.set("agenda", "One, two\nBEGIN:VEVENT");
  const draft = sharedEvent(data, now);
  assert.equal(draft.name, "Model review");
  assert.equal(draft.startsAt, time);
  assert.equal(draft.durationMinutes, 45);
  assert.deepEqual(draft.attendees, ["one@example.test", "two@example.test"]);
  const link = sharedHuddleLink(FORM_CHAT_SERVER.origin, "a", "pnl_1")!;
  const ics = meetingCalendar(draft, link).replaceAll("\r\n ", "");
  assert.ok(ics.includes("LOCATION:" + link + "\r\n"));
  assert.equal(ics.match(/\r\nBEGIN:VEVENT\r\n/g)?.length, 1);
  assert.equal(ics.match(/ATTENDEE;/g)?.length, 2);
  assert.throws(() => sharedEvent(data, time), /future/);
  for (const [k, bad] of [["guests", "not-an-address"], ["duration", "0"], ["start", "2026-02-31T12:00"], ["name", " "], ["name", "Title\r\nDESCRIPTION:"]]) {
    const old = String(data.get(k));
    data.set(k, bad);
    assert.throws(() => sharedEvent(data, now));
    data.set(k, old);
  }
});
