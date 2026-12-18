import { test } from "node:test";
import assert from "node:assert/strict";
import { savedHistory, type SavedHuddles } from "../src/timeline/savedHuddles";
import { spokenRows } from "../src/lib/spokenRows";
import { savedLineOffset, savedPauses, savedVoice } from "../src/timeline/savedVoice";

const start = Date.UTC(2026, 11, 15);
const now = start + 20_000;
const session: SavedHuddles["sessions"][number] = {
  id: "review", board_id: "b", huddle_id: "h", name: "Design review", sectionId: "child",
  started_at: start, ended_at: start + 5_000, people: ["Ada", "Sage", "Piper"],
  lines: [
    { id: "last", speaker: "Piper", text: "What's next?", source: "agent", at: start + 5_000 },
    { id: "first", speaker: "Sage", text: "What did we decide?", source: "agent", at: start },
    { id: "h", speaker: "Ada", text: "Let's try both.", source: "speech", at: start + 800 },
  ],
};
test("shared meeting history fits the Grid or section without inventing recorded media", () => {
  const data = { now, sessions: [
    { ...session, id: "another", sectionId: "other" }, session, { ...session, board_id: "other", id: "different" },
    { ...session, id: "previous", started_at: start - 7_200_000, ended_at: start - 7_199_000, lines: [] },
  ] };
  const sections = { child: { name: "Model", parent: "s" }, other: { name: "Other", parent: "other" } };
  const recent = savedHistory(data, "b", "s", "hour", sections);
  assert.deepEqual(recent.slice.events.map(e => e.ref), [{ type: "huddle", id: "review" }]);
  assert.deepEqual(recent.slice.events[0].object, "h");
  const t = recent.saved.get("review")!;
  assert.deepEqual(t.lines.map(l => l.id), ["first", "h", "last"]);
  assert.deepEqual(t.agents, ["Sage", "Piper"]);
  assert.deepEqual([t.media, t.recordings, t.takes], [[], [], []]);
  assert.equal(savedHistory(data, "b", null, undefined, sections).saved.size, 3);
  assert.equal(savedHistory(data, "b", "none", undefined, sections).saved.size, 0);
});

test("a personal take and an explicit Grid save have one replay on this device only", () => {
  const device = { ...session, sectionId: "child", id: "device_1", scope: "editor", owner: "Ada",
    sharedId: session.id, agents: ["Sage"], changes: 1, clips: 1, finished: true };
  const ended = [{ portal: "h", section: "child", name: "Design review", at: session.ended_at }];
  const history = savedHistory({ now, sessions: [session] }, "b", "child", "all", {}, now, [device], ended);
  assert.equal(history.slice.events.length, 1);
  assert.match(history.slice.events[0].text, /Device recording · 1 Grid change ·/);
  assert.equal(history.saved.get("review")?.deviceId, "device_1");
  assert.equal(savedHistory({ now, sessions: [session] }, "b", null, "all", {}).saved.get("review")?.deviceId, undefined);
  const past = savedHistory({ now, sessions: [] }, "b", "child", "all", {}, now, [], ended);
  assert.equal(past.saved.size, 0);
  assert.equal(past.slice.events.length, 1);
  assert.equal(past.slice.events[0].ref, undefined);
  assert.match(past.slice.events[0].text, /Ended without a recording/);
  assert.equal(savedHistory({ now, sessions: [] }, "b", "other", "all", {}, now, [device], ended).slice.events.length, 0);
});

test("a saved call identifies its day and distinct agent cards without quoting its contents", () => {
  const lines = [
    { ...session.lines[0], cardId: "tbl_sample" },
    { ...session.lines[1], cardId: "tbl_sample" },
    { ...session.lines[2], cardId: "note_other" },
  ];
  const summary = (now: number) => savedHistory({ now, sessions: [{ ...session, lines }] }, "b", null, "all", {}).slice.events[0].text;
  assert.equal(summary(now), "3 saved lines · 1 card · Sage, Piper");
  const date = new Date(start).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  assert.equal(summary(now + 2 * 86_400_000), date + " · " + summary(now));
});

test("a last-line jump waits at the final answer for a cold local voice, without reading earlier replies", () => {
  const t = savedHistory({ now, sessions: [session] }, "b", null, "all", {}).saved.get("review")!;
  const duration = session.ended_at - session.started_at;
  const offset = savedLineOffset(t.lines.at(-1)!.at - session.started_at, duration);
  assert.equal(offset, duration - 1);
  const waiting = savedVoice(t, duration, undefined);
  waiting.reset(offset);
  assert.equal(waiting.advance(duration), offset);
  assert.equal(waiting.advance(duration), offset);
  assert.equal(waiting.speaking, undefined);
  const played: string[] = [];
  const ready = savedVoice(t, duration, who => {
    played.push(who);
    return () => {};
  });
  ready.reset(offset);
  assert.equal(ready.advance(duration), offset);
  assert.deepEqual(played, ["Piper"]);
});

test("voice discovery lets the prompt run, holds only at an agent and respects seeks", () => {
  const t = savedHistory({ now, sessions: [session] }, "b", null, "all", {}).saved.get("review")!;
  const waiting = savedVoice(t, 5_000, undefined);
  assert.equal(waiting.advance(16), 0);
  waiting.reset(savedLineOffset(800, 5_000));
  assert.equal(waiting.advance(1_500), 1_500);
  assert.equal(waiting.advance(5_000), 4_999);
  waiting.reset(0);
  assert.equal(waiting.advance(50), 0);
});

test("a slow local voice finishes before the next starts, even at the last timestamp", () => {
  const t = savedHistory({ now, sessions: [session] }, "b", null, "all", {}).saved.get("review")!;
  const played: string[] = [];
  let stopCount = 0;
  let end: () => void = () => {};
  const voice = savedVoice(t, 5_000, (who, _, done) => {
    played.push(who);
    end = done;
    return () => { stopCount++; };
  });
  assert.equal(voice.advance(10), 10);
  assert.ok(voice.advance(5_000) < 5_000);
  assert.deepEqual(played, ["Sage"]);
  end();
  assert.ok(voice.advance(5_000) < 5_000);
  assert.deepEqual(played, ["Sage", "Piper"]);
  end();
  assert.equal(voice.advance(5_000), 5_000);
  voice.reset(0);
  voice.advance(100);
  const old = end;
  voice.reset(4_000);
  assert.equal(stopCount, 1);
  assert.ok(voice.advance(5_000) < 5_000);
  old();
  assert.ok(voice.advance(5_000) < 5_000, "the previous request cannot release this one");
  voice.reset(0);
  assert.equal(stopCount, 2);
  assert.deepEqual(played, ["Sage", "Piper", "Sage", "Piper"]);
});

test("pausing a long answer cancels synthesis and resuming restarts only the unfinished phrase", () => {
  const text = "A design choice. ".repeat(75).trim();
  const line = { ...session.lines[1], text };
  const t = savedHistory({ now, sessions: [{ ...session, lines: [line] }] }, "b", null, "all", {}).saved.get("review")!;
  const heard: string[] = [];
  let end: () => void = () => {};
  const voice = savedVoice(t, 5_000, (_, chunk, done) => {
    assert.ok(chunk.length <= 600);
    heard.push(chunk);
    end = done;
    return () => {};
  });
  voice.advance(50);
  end();
  voice.advance(70);
  voice.pause();
  assert.equal(voice.speaking, undefined);
  voice.advance(90);
  assert.equal(voice.speaking, line.id);
  assert.equal(heard[1], heard[2]);
  end();
  voice.advance(120);
  assert.equal(heard.filter((_, i) => i !== 1).join(" "), text);
});

test("saved notes shorten quiet gaps, keep the time axis and respect seeks in either direction", () => {
  const data = { now, sessions: [session] };
  const original = savedHistory(data, "b", null, "all", {}).saved.get("review")!;
  assert.equal(savedPauses(original), undefined);
  const hour = 3_600_000;
  const lines = original.lines.map((l, i) => ({ ...l, at: start + i * hour }));
  const jump = savedPauses({ ...original, lines })!;
  assert.equal(jump(3_999), 3_999);
  assert.equal(jump(4_000), hour);
  assert.equal(jump(hour + 1_000), hour + 1_000);
  assert.equal(jump(hour + 40_000), 2 * hour);
  assert.equal(jump(2 * hour), 2 * hour);
  assert.equal(jump(0), 0);
  assert.equal(jump(35_000), hour);
  assert.deepEqual(lines.map(l => l.at), [start, start + hour, start + hour * 2]);
});

test("agent speech reads the cells without spelling out Markdown separators", () => {
  assert.equal(spokenRows("- [ ] Compare the two views.\n- [ ] Mark the hinge"), "Compare the two views. Mark the hinge.");
  assert.equal(spokenRows("| Part | Status |\n| --- | :---: |\n| Hinge | Open |"), "Part, Status. Hinge, Open.");
  assert.equal(spokenRows("What does A | B mean?"), "What does A | B mean?");
});
