import assert from "node:assert/strict";
import { test } from "node:test";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from "y-protocols/awareness";
import { Doc, encodeStateAsUpdate } from "yjs";
import { gridOffsets, shareGridOffset, utcLabel } from "../src/lib/gridOffset";
import { agentActivity, inviteActivity, presenceOf } from "../src/panels/meetingActivity";

const member = { id: "seat-a", name: "Claude", alias: "Mira", key: "claude" };
const crew = {
  user: { name: "Mira" },
  crew: { seatId: member.id, via: "claude", status: "working", act: "read", doing: "private", task: "private", thought: "private" },
} as const;
const person = { id: "ada", name: "Ada", kind: "person", detail: "pinged yesterday" } as const;

test("a live invitation shows the member's action without copying thoughts or task text", () => {
  assert.deepEqual(agentActivity(member, [crew], []), {
    active: true, detail: "Working on this Grid", action: "Reading the Grid",
  });
  const room = [{ name: "Mira", council: { seatId: "seat-a", place: "lab" }, state: "thinking" }] as const;
  assert.deepEqual(agentActivity(member, [crew], room), {
    active: true, detail: "In a Huddle", action: "Preparing a reply",
  });
  assert.equal(agentActivity({ ...member, id: "seat-b" }, [], room), undefined);
  assert.equal(agentActivity({ ...member, alias: "Mi" }, [], room), undefined);
});

test("a recycled name or provider never claims a Council seat, even on an older server", () => {
  const anonymous = { ...crew, crew: { ...crew.crew, seatId: undefined } };
  assert.equal(agentActivity(member, [anonymous], []), undefined);
  assert.equal(agentActivity({ ...member, id: undefined }, [anonymous], []), undefined);
  assert.equal(agentActivity({ ...member, id: "seat-b" }, [crew], []), undefined);
  // A second run can receive a numbered cursor while the first one is leaving.
  const leaving = { ...crew, crew: { ...crew.crew, status: "done" } } as const;
  const another = { ...crew, user: { name: "Mira 2" } };
  assert.equal(agentActivity(member, [leaving, another], [])?.action, "Reading the Grid");
});

test("an expired run never signals the agent is working", () => {
  assert.deepEqual(agentActivity(member, [{ ...crew, crew: { ...crew.crew, status: "done" } }], []), {
    active: false, detail: "Finished on this Grid", action: "Work complete",
  });
  assert.equal(agentActivity(member, [], []), undefined);
});

test("an offset is voluntary, per client, unambiguous and in range", () => {
  const one = { gridOffset: { userId: "ada", minutes: -600 } };
  const two = { gridOffset: { userId: "ada", minutes: 345 } };
  const invalid = [null, 42, {}, { minutes: 0 }, { userId: "ada", minutes: "60" },
    { userId: "ada", minutes: 1000 }, { userId: "ada", minutes: 0.5 }, { userId: "ada", minutes: -800 }];
  assert.deepEqual([...gridOffsets(invalid.map(gridOffset => ({ gridOffset })))], []);
  assert.deepEqual([...gridOffsets([one, one])], [["ada", -600]]);
  assert.deepEqual([...gridOffsets([one, two, one])], []);
  assert.equal(utcLabel(-600), "UTC−10");
  assert.equal(utcLabel(345), "UTC+5:45");
  assert.equal(utcLabel(-210), "UTC−3:30");
  assert.equal(utcLabel(0), "UTC");
});

test("the opt-in travels with this window’s awareness only and clears on withdrawal", () => {
  const left = new Doc();
  const right = new Doc();
  const awareness = new Awareness(left);
  const remote = new Awareness(right);
  const user = { id: "ada", name: "Ada", email: "a@example.org", role: "member", color: "blue" } as const;
  const board = { user, awareness };
  const sent = () => {
    applyAwarenessUpdate(remote, encodeAwarenessUpdate(awareness, [left.clientID]), null);
    return remote.getStates().get(left.clientID);
  };
  try {
    awareness.setLocalStateField("focus", "table");
    const initial = encodeStateAsUpdate(left);
    assert.deepEqual(sent(), { focus: "table" });
    shareGridOffset(board, 345);
    assert.deepEqual(sent(), { focus: "table", gridOffset: { userId: "ada", minutes: 345 } });
    assert.deepEqual(encodeStateAsUpdate(left), initial);
    shareGridOffset(board, null);
    assert.deepEqual(sent(), { focus: "table" });
  } finally {
    left.destroy();
    right.destroy();
  }
});

test("only current Grid, account and ChatForm presence can display a shared offset", () => {
  const offsets = new Map([["ada", -600]]);
  const here = [{ id: "ada", name: "Ada" }];
  assert.deepEqual(inviteActivity(person, ["ada"], here, offsets), { ...person, active: true, detail: "On this Grid", zone: "UTC−10" });
  assert.deepEqual(inviteActivity(person, ["ada"], here, null), { ...person, active: true, detail: "Online" });
  assert.deepEqual(inviteActivity(person, ["ada"], [{ id: "other", name: "Ada" }], offsets), { ...person, active: true, detail: "Online" });
  assert.deepEqual(inviteActivity(person, ["ada"], here, new Map()), { ...person, active: true, detail: "On this Grid" });
  assert.deepEqual(inviteActivity(person, [], here, offsets), person);
});

test("where someone is comes only from who is online and who this person may see on the grid", () => {
  const here = [{ id: "kai" }];
  assert.equal(presenceOf("kai", ["kai", "lea"], here), "here");
  assert.equal(presenceOf("lea", ["kai", "lea"], here), "online");
  assert.equal(presenceOf("ivo", ["kai", "lea"], here), "offline");
  // seen on the grid but not online in ChatForm: the row never says more than the two lists agree on
  assert.equal(presenceOf("kai", [], here), "offline");
  // nothing heard yet: not known, and not called away
  assert.equal(presenceOf("kai", null, here), "unknown");
});
