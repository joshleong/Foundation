import { test } from "node:test";
import assert from "node:assert/strict";
import type { Roster, RosterCharacter } from "../src/characters/roster.ts";
import { meetingSeats, seats, sharedAvatars } from "../src/characters/seats.ts";

const model: RosterCharacter = {
  id: "model", name: "Ember", set: "abstract", form: "model", files: { clips: "ember-clips.glb" },
  ready: true, height: 0.6, boardId: "studio", panelId: "p1", identity: "", refs: [], stages: {},
};
const mesh: RosterCharacter = { ...model, id: "mesh", form: "mesh", files: { mavatar: "ember-mesh-mavatar.mavatar" } };
const tri = { ...mesh, id: "tri", name: "Tri", files: { mavatar: "tri-mavatar.mavatar" } };
const other = { ...tri, id: "dot", name: "Dot" };
// As in the starter set, both helpers would choose Tri first, with the 3D Ember next.
const starter: Roster = { characters: [other, tri, model, mesh], avatars: {}, loaded: true };
const helpers = ["Piper", "Sage"];

test("a shared member keeps their portrait from the section to the Grid, Huddle and solo profile", () => {
  const first = [{ name: "ChatGPT", alias: "Mira", at: 100 }];
  const second = [{ name: "Claude", alias: "Kit", at: 105, avatarKey: "tri" }];
  const available = [other, tri, mesh, { ...mesh, id: "dot-2" }];
  const avatars = sharedAvatars(available, [first, second]);
  assert.deepEqual(sharedAvatars(available, [second, first]), avatars);
  assert.equal(avatars.Kit, "tri");
  assert.equal(new Set(Object.values(avatars)).size, 4);
  const roster = { ...starter, characters: available, avatars };
  const solo = seats(roster, ["Mira"]).Mira;
  assert.ok(solo);
  assert.equal(solo, seats(roster, ["Kit", "Mira"]).Mira);
  assert.equal(solo, meetingSeats(roster, ["Mira", ...helpers]).Mira);
});

test("a meeting uses Ember's speaking face without changing the regular roster", () => {
  const { Piper, Sage } = meetingSeats(starter, helpers);
  assert.equal(Sage, mesh);
  assert.equal(Piper, tri);
  assert.equal(seats(starter, helpers).Sage, model);
});

test("the helpers keep their faces from preview to replay in either order and when one leaves", () => {
  const { Piper, Sage } = meetingSeats(starter, helpers);
  assert.deepEqual(meetingSeats(starter, ["Sage", "Piper"]), { Piper, Sage });
  assert.deepEqual(meetingSeats(starter, ["Sage"]), { Sage });
  assert.deepEqual(meetingSeats(starter, ["Piper"]), { Piper });
});

test("a meeting respects an explicit pick and never takes another speaker's face", () => {
  assert.equal(meetingSeats({ ...starter, avatars: { Sage: model.id } }, helpers).Sage, model);
  const pair = meetingSeats({ ...starter, avatars: { Sam: mesh.id } }, ["Sage", "Sam"]);
  assert.equal(pair.Sam, mesh);
  assert.equal(pair.Sage, model);
});

test("a meeting only substitutes a playable, approved mesh of the same character", () => {
  for (const invalid of [{ approval: "archived" }, { approval: "pending" }, { copyOf: mesh.id }, { ready: false }, { files: {} }, { set: "other" }] as const) {
    const roster = { ...starter, characters: [model, { ...mesh, ...invalid }] };
    assert.equal(meetingSeats(roster, ["Sam"]).Sam, model);
  }
  assert.equal(meetingSeats({ ...starter, characters: [] }, ["Piper"]).Piper, undefined);
});
