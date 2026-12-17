import { test } from "node:test";
import assert from "node:assert/strict";
import { agentsAt, sceneTiles, type ReplayScene } from "../src/panels/replayScene.ts";

const room = { x: 6, y: 30, w: 308, h: 208 };
const scene: ReplayScene = { w: 720, h: 400, room, portals: [] };
const faces = [{ name: "Sage", agent: false }, { name: "Sage", agent: true }];

test("a pinned agent moves independently of a person with the same name, including during CAD", () => {
  const placed: ReplayScene = { ...scene, portals: [{ n: "Sage", a: 1, portal: "pin", x: 500, y: 160 }] };
  const { tiles, strip } = sceneTiles(placed, faces, false);
  assert.equal(strip, 0);
  assert.deepEqual(tiles[0], { x: 10, y: 34, width: 300, height: 200, mode: undefined });
  assert.deepEqual(tiles[1], { x: 428, y: 112, width: 144, height: 96, mode: "pin" });
  const cad = sceneTiles(placed, faces, true);
  assert.equal(cad.strip, 100);
  assert.equal(cad.tiles[0].y, 304);
  assert.deepEqual(cad.tiles[1], tiles[1]);
  assert.equal(sceneTiles(placed, [faces[1]], true).strip, 0);
  assert.equal(sceneTiles(scene, faces, false).tiles[1].mode, undefined);
});

test("a resized portal keeps its recorded size until it returns to the room", () => {
  const moved: ReplayScene = { ...scene, portals: [{ n: "Sage", portal: "pin", width: 210, x: 500, y: 160 }] };
  assert.deepEqual(sceneTiles(moved, faces, false).tiles[0], { x: 395, y: 90, width: 210, height: 140, mode: "pin" });
  assert.equal(sceneTiles({ ...moved, w: 360 }, faces, false).tiles[0].width, 120);
  assert.equal(sceneTiles(scene, faces, false).tiles[0].mode, undefined);
});

test("pointer followers and outlying pins stay visible in a narrow replay", () => {
  const narrow: ReplayScene = { ...scene, w: 258, portals: [
    { n: "Sage", portal: "follow", x: -50, y: 1 },
    { n: "Sage", a: 1, portal: "pin", x: 800, y: 600 },
  ] };
  const { tiles } = sceneTiles(narrow, faces, false);
  assert.equal(tiles[0].x, 0);
  assert.equal(tiles[0].y, 0);
  assert.equal(tiles[1].x + tiles[1].width, narrow.w);
  assert.equal(tiles[1].y + tiles[1].height, narrow.h);
});

test("a seek restores arrivals, dismissals and rejoining while preserving legacy seats", () => {
  const timeline = {
    agents: ["Piper", "Sage"],
    events: ["agent-in", "agent-out", "agent-in"].map((type, i) =>
      ({ type, at: (i + 1) * 500, by: "Sage", board: null, section: null })),
  };
  assert.deepEqual(agentsAt(timeline, 0), ["Piper"]);
  assert.deepEqual(agentsAt(timeline, 500), timeline.agents);
  assert.deepEqual(agentsAt(timeline, 1500), timeline.agents);
  assert.deepEqual(agentsAt(timeline, 1000), ["Piper"]);
});
