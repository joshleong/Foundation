import assert from "node:assert/strict";
import { test } from "node:test";
import { GRID_PLACE, type PostedAgent } from "@foundation/protocol";
import { meetingCouncil, workSection } from "../src/panels/meetingCouncil";

const board = { boardId: "company", isReadOnly: false };
const panel = { panel: "huddle", sectionId: "section", meeting: { startsAt: 0, durationMinutes: 30 } } as const;
const agent: PostedAgent = {
  key: "claude", name: "Claude", provider: "claude", where: "cloud", service: "Claude",
  tools: true, by: "member", byName: "Person", at: 0,
};
const ready = { loaded: true, agents: [{ key: agent.key, ready: true }] };

test("Grid actions are scoped to this live meeting’s editable native Grid", () => {
  assert.equal(workSection("company", board, panel), "section");
  assert.equal(workSection("company", board, { ...panel, meeting: undefined }), "section");
  assert.equal(workSection("company", null, panel), undefined);
  assert.equal(workSection("elsewhere", board, panel), undefined);
  assert.equal(workSection("company", { ...board, isReadOnly: true }, panel), undefined);
  assert.equal(workSection("company", board), undefined);
  assert.equal(workSection("company", board, { ...panel, panel: "agent" }), undefined);
  assert.equal(workSection("company", board, { ...panel, transcriptOf: "live" }), undefined);
  assert.equal(workSection("company", board, { ...panel, home: "chat" }), undefined);
  assert.equal(workSection("chat", { ...board, boardId: "chat" }, panel), undefined);
  for (const key of ["private", "teamSection"] as const) {
    assert.equal(workSection("company", board, { ...panel, meeting: { ...panel.meeting, [key]: true } }), undefined);
  }
});

test("the meeting offers section seats first, then Grid seats, retaining aliases and older seat keys", () => {
  const rows = meetingCouncil("section", {
    elsewhere: [{ ...agent, id: "other", alias: "Elsewhere" }],
    [GRID_PLACE]: [agent],
    section: [{ ...agent, id: "first", alias: "Wren" }, { ...agent, id: "second", alias: "Jay" }],
  }, ready, []);
  assert.deepEqual(rows.map(({ name, place, seatId, status }) => [name, place, seatId, status]), [
    ["Wren", "section", "first", "Ready"], ["Jay", "section", "second", "Ready"], ["Claude", GRID_PLACE, "claude", "Ready"],
  ]);
});

test("unavailable and Council-only agents are distinct from duplicate names and renamed seats already present", () => {
  const posted = { section: [
    { ...agent, id: "alice", alias: "Alice" },
    { ...agent, id: "bob", alias: "Bob" },
    { ...agent, id: "other", alias: "Renamed" },
    { ...agent, key: "t3:old" },
    { ...agent, kind: "t3" as const },
    { ...agent, tools: false },
    { ...agent, key: "missing" },
    { ...agent, key: "offline" },
  ] };
  const rows = meetingCouncil("section", posted, { loaded: true, agents: [...ready.agents, { key: "offline", ready: false }] }, [
    { name: "ALICE", state: "listening", by: "Person" },
    { name: "Former", state: "listening", by: "Person", council: { place: "section", seatId: "other" } },
  ]);
  assert.deepEqual(rows.map((r) => r.status), ["In call", "Ready", "In call", "Council only", "Council only", "Council only", "Unavailable", "Unavailable"]);
  assert.equal(meetingCouncil("section", posted, { loaded: false, agents: [] }, [])[0]?.status, "Checking…");
});
