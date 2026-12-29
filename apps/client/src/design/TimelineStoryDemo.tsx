/** The tall timeline on `#/design`: every kind of stop, from fixtures, so it shows before any server answers. */

import { useMemo } from "react";
import type { TimelineEvent, TimelineSlice } from "@foundation/protocol";
import { DEMO_FIGURE } from "../chat/SideMenuDesign";
import { Playhead, type Timeline } from "../timeline/model";
import { TimelineBand } from "../timeline/TimelineBar";
import { TimelineSamples } from "../timeline/Who";

const MIN = 60_000;
const PICTURE = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100"><rect width="160" height="100" fill="silver"/><circle cx="80" cy="50" r="38" fill="dimgray"/><circle cx="80" cy="50" r="13" fill="silver"/></svg>');
const WORDS = { n1: "Fan shroud, rev C\nWall 2 mm, PETG\nClearance to blade tip 1.5 mm", n2: "Decision: 3 mm at the root", n9: "First sketch: the duct bends too early" };
const CELLS = [["Run", "Root", "Holds"], ["1", "2 mm", "no"], ["2", "3 mm", "yes"], ["3", "3 mm", "yes"]];

function events(now: number): TimelineEvent[] {
  const ada = { kind: "person" as const, name: "Ada Lovelace", color: "var(--viz-1)" };
  const kai = { kind: "person" as const, name: "Kai Moreno", color: "var(--viz-3)" };
  const wren = { kind: "agent" as const, name: "Wren", for: "Kai Moreno" };
  let i = 0;
  const e = (ago: number, kind: string, actor: TimelineEvent["actor"], text: string, more: Partial<TimelineEvent> = {}): TimelineEvent => ({ id: `s${i++}`, board: "b_demo", section: "s1", at: now - ago * MIN, kind, actor, text, ...more });
  return [
    e(232, "person.here", ada, "was on the grid", { end: now - 20 * MIN }),
    e(228, "card.add", ada, "added a note “Brief”", { object: "n1", data: { card: "note", name: "Brief" } }),
    e(214, "card.add", ada, "added a picture “Printed shroud”", { object: "p1", data: { card: "image", name: "Printed shroud" } }),
    e(201, "section.add", kai, "added the section “Tests”", { data: { name: "Tests", track: "row" } }),
    e(196, "section.mode", kai, "set the section “Tests” to Flow", { data: { name: "Tests", mode: "flow", was: "grid" } }),
    e(188, "card.add", wren, "added a table “Rig results”", { object: "t1", data: { card: "table", name: "Rig results" } }),
    e(181, "wire.add", wren, "wired “Rig results” to “Strength”", { data: { from: "t1", to: "c1" } }),
    e(170, "huddle", ada, "a huddle with Ada Lovelace, Kai Moreno, Mei Tanaka, Ivo Marsh", { end: now - 140 * MIN, data: { name: "Fit check", people: ["Ada Lovelace", "Kai Moreno", "Mei Tanaka", "Ivo Marsh"], startedAt: now - 170 * MIN, endedAt: now - 140 * MIN } }),
    e(163, "huddle.join", kai, "joined the huddle “Fit check”", { data: { name: "Fit check" } }),
    e(132, "card.pile", ada, "put “Decision” on “Brief”", { object: "n2", data: { card: "note", name: "Decision", how: "on", count: 1 } }),
    e(120, "card.unpile", kai, "took “Decision” off its pile", { object: "n2", data: { card: "note", name: "Decision", how: "off", count: 1 } }),
    e(101, "chat.message", kai, "wrote in #fan-shroud", { ref: { type: "chat", id: "m1", within: "c1" }, data: { channelName: "#fan-shroud", seq: 4, body: "Rev D is on the printer. Rig numbers tonight." } }),
    e(92, "chat.answer", wren, "answered", { withheld: "Wren's answer read files beyond this grid: only Kai sees it" }),
    e(80, "note.audio", ada, "left a voice note", { data: { note: { fileId: "f", mime: "audio/webm", ms: 23_000, peaks: Array.from({ length: 40 }, (_, k) => 0.25 + 0.7 * Math.abs(Math.sin(k / 3.1))) } } }),
    e(70, "terminal", wren, "ran a command in Bench: exit 0", { end: now - 69 * MIN, data: { command: "npm test -w shroud", exit: 0 } }),
    ...[60, 59, 58, 57].map((ago, k) => e(ago, "card.add", wren, "added a card", { object: `x${k}`, data: k === 0 ? { card: "file", name: "shroud-revD.3mf" } : k === 1 ? { card: "map", name: "Suppliers" } : { card: "file", name: `rig-${k}.pdf` } })),
    e(44, "section.resize", ada, "resized the section “Shroud”", { data: { name: "Shroud" } }),
    e(38, "grid.track", ada, "added a column to the grid", { section: null, data: { track: "column" } }),
    e(26, "card.remove", ada, "removed a note “First sketch”", { object: "n9", data: { card: "note", name: "First sketch" } }),
    e(12, "section.archive", kai, "archived the section “Sketches”", { data: { name: "Sketches" } }),
  ];
}

export function TimelineStoryDemo() {
  const tl = useMemo<Timeline>(() => {
    const now = Date.now();
    const from = now - 240 * MIN;
    const list = events(now);
    const slice: TimelineSlice = { board: "b_demo", section: null, from, to: now, start: from, now, events: list, density: [], sections: [{ id: "s1", name: "Shroud" }] };
    const head = new Playhead();
    head.window = { from, to: now, start: from };
    head.t = now - 170 * MIN;
    return { key: "design:story", scope: "grid", sectionId: null, board: "b_demo", section: null, childName: null, range: "day", head, detached: false, from, to: now, slice, sliceState: "ok", sliceWhy: null, player: null, historyHead: null, historyState: "idle", historyWhy: null, skew: 0 };
  }, []);
  return (
    <TimelineSamples.Provider value={{ agent: DEMO_FIGURE, picture: PICTURE, words: WORDS, cells: CELLS }}>
      <div data-tl-story-demo>
        <TimelineBand tl={tl} still sampleSize="tall" />
      </div>
    </TimelineSamples.Provider>
  );
}
