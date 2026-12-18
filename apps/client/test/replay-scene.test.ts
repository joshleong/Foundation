import { test } from "node:test";
import assert from "node:assert/strict";
import { agentsAt, frameTake, sceneTiles, type ReplayScene } from "../src/panels/replayScene.ts";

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

test("a tall section focuses the room and projects pins through the same camera in both views", () => {
  const view = { w: 600, h: 160 };
  const extent = { w: 1800, h: 4000 };
  const tall: ReplayScene = { ...extent, room: { x: 100, y: 250, w: 900, h: 500 },
    portals: [{ n: "Sage", portal: "pin", x: 550, y: 500, width: 220 }] };
  const focus = frameTake(view, extent, tall, false);
  assert.equal(focus.canFocus, true);
  assert.equal(focus.scene.room.h, 148);
  assert.deepEqual(focus.scene.portals[0], { ...tall.portals[0], x: 300, y: 80 });
  const fit = frameTake(view, extent, tall, true);
  assert.equal(fit.scale, 0.04);
  assert.equal(fit.x, 264);
  assert.equal(fit.y, 0);
  assert.deepEqual(fit.scene.portals[0], { ...tall.portals[0], x: 286, y: 20 });
  assert.equal(frameTake(view, extent, { ...tall, room: { ...extent, x: 0, y: 0 } }, false).canFocus, false);
});

test("compact playback moves a pin beside a seat only when it fits there", () => {
  const compact: ReplayScene = {
    compact: true, w: 450, h: 160, room: { x: 120, y: 12, w: 210, h: 136 },
    portals: [{ n: "Sage", portal: "pin", x: 140, y: 80 }],
  };
  const original = { x: 92, y: 48, width: 96, height: 64, mode: "pin" };
  assert.deepEqual(sceneTiles(compact, faces, false).tiles[0], { ...original, x: 24 });
  assert.deepEqual(sceneTiles({ ...compact, compact: false }, faces, false).tiles[0], original);
  const full = { x: 0, y: 0, w: 450, h: 160 };
  assert.deepEqual(sceneTiles({ ...compact, room: full }, faces, false).tiles[0], original);
});

test("compact playback separates two portals clamped to the same corner and avoids the screen-share strip", () => {
  const compact: ReplayScene = { ...scene, compact: true, w: 450, h: 160, portals: [
    { n: "Sage", portal: "pin", x: -15, y: -40 },
    { n: "Sage", a: 1, portal: "follow", x: -50, y: 0 },
  ] };
  const { tiles } = sceneTiles(compact, faces, false);
  assert.deepEqual(tiles.map(({ x, y }) => [x, y]), [[0, 0], [0, 68]]);
  const share = sceneTiles({ ...compact, portals: [{ n: "Sage", portal: "pin", x: 150, y: 160 }] }, faces, true);
  assert.equal(share.tiles[0].y + share.tiles[0].height, compact.h - share.strip);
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
