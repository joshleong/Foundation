import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { encodeTake } from "@foundation/protocol";
import * as Y from "yjs";

// The server and device store are stand-ins. Use the real capability parsing, FRT1 reader and playhead.
const mocks = {
  "sync/board": "export const activeBoard=()=>({boardId:'lab'}), onBoardChange=()=>{}",
  "state/store": "export const getState=()=>({panels:{},allSections:{}}), hostOf=()=>null",
  "lib/api": "export class ApiError extends Error {}; export const api=window.api, fetchFile=window.fetchFile",
  "timeline/deviceHistory": "export const deviceSessions=window.deviceSessions",
};

test("shared Grid history owns the range and playback, even without access to Huddle notes", async t => {
  const hour = 3_600_000, now = Date.now(), start = now - 2 * hour;
  t.mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"], now });
  const session = { board_id: "lab", sectionId: "s", huddle_id: "portal", people: [], lines: [],
    id: "call", started_at: now - 3000, ended_at: now - 1000 };
  const older = { ...session, id: "older", started_at: start, ended_at: start + 1000 };
  const doc = new Y.Doc();
  doc.getText("note").insert(0, "From server");
  const head = { id: "history:lab", board: "lab", section: null, from: start, to: now, start, updates: 0 };
  const bytes = encodeTake({ head, base: Y.encodeStateAsUpdate(doc), updates: [], cursors: [] });
  doc.destroy();
  let fail = "", deviceReads = 0;
  const reads: string[] = [];
  const host = Object.assign(new EventTarget(), {
    async api(path: string) {
      reads.push(path);
      if (path === "/api/capabilities") return { grids: "sync", timeline: true, gridHuddleHistory: true };
      if (path === "/api/grids/lab/huddle-history") {
        if (fail === "calls") throw Error("No access");
        return { now: now + hour, sessions: [session, older] };
      }
      if (fail === "grid") throw Error("Grid unavailable");
      const url = new URL(path, "https://example.test");
      return { board: "lab", section: url.searchParams.get("section"), from: Number(url.searchParams.get("from")),
        to: Date.now(), start, now: Date.now(), density: [1], sections: [{ id: "s", name: "Lab" }], more: true,
        events: [{ id: "edit", at: now - 2000, kind: "card.edit" }] };
    },
    async deviceSessions() {
      deviceReads++;
      return [{ ...session, id: "device_1", sharedId: "call", clips: 1, agents: [], finished: true }];
    },
    async fetchFile(path: string) {
      reads.push(path);
      return fail === "frames" ? new Response("bad take") : new Response(bytes);
    },
  });
  Object.assign(globalThis, { window: host, document: { hidden: false }, cancelAnimationFrame() {} });
  const hooks = registerHooks({ load(url, ctx, next) {
    const mock = Object.entries(mocks).find(([id]) => url.endsWith(`/src/${id}.ts`));
    if (mock) return { format: "module", source: mock[1], shortCircuit: true };
    // Node 22.18 gives a CommonJS package (react) no source here and then refuses that: hand it the file
    try {
      return next(url, ctx);
    } catch (e) {
      if ((e as { code?: string }).code !== "ERR_INVALID_RETURN_PROPERTY_VALUE" || !url.startsWith("file:")) throw e;
      return { format: "commonjs", source: readFileSync(fileURLToPath(url)), shortCircuit: true };
    }
  } });
  t.after(() => hooks.deregister());
  const m = await import("../src/timeline/model.ts");
  t.after(m.closeAll);
  const loaded = async () => {
    await new Promise(r => setImmediate(r));
    return m.getTimeline(m.GRID)!;
  };

  m.openGridTimeline();
  const tl = await loaded();
  assert.equal(tl.huddlesOnly, false);
  assert.deepEqual([tl.slice?.start, tl.to, tl.slice?.more, tl.slice?.density], [start, now, true, [1]]);
  assert.deepEqual(tl.slice?.events.map(e => e.id), ["older", "call", "edit"]);
  assert.equal(tl.saved?.get("call")?.deviceId, "device_1");
  assert.equal(tl.player?.docAt(start).getText("note").toString(), "From server");
  assert.equal(reads.at(-1), `/api/boards/lab/history?from=${start}&to=${now}`);
  tl.head.seek(start);
  assert.equal(m.momentOfSection("s")?.t, start);
  assert.equal(m.anyPast(), true);
  tl.head.seek(null);
  host.dispatchEvent(new CustomEvent("foundation:timeline", { detail: { board: "lab" } }));
  t.mock.timers.tick(1500);
  assert.equal((await loaded()).player, tl.player, "a nudge only reloads marks while at Now");
  tl.head.seek(start);
  assert.notEqual((await loaded()).player, tl.player, "the first scrub catches up with newer edits");
  const change = async (range: "hour" | "day") => {
    m.setRange(m.GRID, range);
    t.mock.timers.tick(200);
    return loaded();
  };
  const recent = await change("hour");
  assert.deepEqual([...recent.saved!.keys()], ["call"]);
  assert.equal(reads.at(-1), `/api/boards/lab/history?from=${Date.now() - hour}&to=${Date.now()}`);

  fail = "calls";
  const before = deviceReads;
  const grid = await change("day");
  assert.equal(grid.historyState, "ok");
  assert.ok(grid.savedWhy);
  assert.equal(grid.saved?.size, 0);
  assert.equal(deviceReads, before, "failed authorization must not read local takes");
  fail = "frames";
  const calls = await change("hour");
  assert.equal(calls.historyState, "error");
  assert.equal(calls.player, null);
  assert.ok(calls.saved?.has("call"));
  fail = "grid";
  const failed = await change("day");
  assert.equal(failed.sliceState, "error");
  assert.equal(failed.slice, null);
  assert.equal(failed.saved?.size, 0);
  m.closeAll();
  reads.length = 0;
  m.openGridTimeline("huddles");
  assert.equal((await loaded()).huddlesOnly, true);
  assert.deepEqual(reads, ["/api/grids/lab/huddle-history"]);
  m.closeAll();
  fail = "";
  m.openSectionTimeline("other");
  await loaded();
  const section = m.getTimeline(m.sectionKey("other"))!;
  assert.equal(section.slice?.section, "other");
  assert.equal(section.saved?.size, 0);
  assert.equal(section.historyState, "ok");
  section.head.seek(start);
  assert.equal(m.momentOfSection("other")?.tl, section);
  assert.equal(m.momentOfSection("s"), null);
});
