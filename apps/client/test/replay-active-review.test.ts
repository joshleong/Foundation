import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// Exercise the real place navigation, timeline loader, saved history and playhead.
// Only the shell, Grid sync, call state and server are stand-ins.
register("data:text/javascript," + encodeURIComponent(`
  export async function load(url, ctx, next) {
    const mocks = {
      "sync/board": "export const activeBoard=()=>window.board, onBoardChange=window.watch('board')",
      "state/store": "export const getState=()=>window.state, requestSnap=p=>window.snaps.push(p), subscribe=window.watch('cards'), hostOf=()=>null",
      "state/ui": "export const toast=text=>window.notices.push(text)",
      "lib/huddle": "export const joinedRoom=()=>window.room, onJoinedChange=window.watch('joined')",
      "lib/grids": "export const openGrid=board=>window.openGrid(board)",
      "lib/capabilities": "export const fetchCapabilities=async()=>({grids:'sync',gridHuddleHistory:true})",
      "lib/api": "export class ApiError extends Error {}; export const SERVER='local', api=path=>window.api(path), fetchFile=()=>{throw Error('unexpected media read')}",
    };
    const id = Object.keys(mocks).find(id => url.endsWith('/src/'+id+'.ts'));
    return id ? {format:'module',source:mocks[id],shortCircuit:true} : next(url,ctx);
  }
`), import.meta.url);

test("Play follows one synced Huddle and consumes the requested exchange exactly once", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const at = Date.now() - 2000;
  const review = { id: "review", at };
  const session = { id: review.id, board_id: "lab", huddle_id: "portal", started_at: at - 7200000,
    ended_at: at + 1200, sectionId: "s", people: [], lines: [{ id: "line", at, speaker: "Ada", source: "agent", text: "Done" }] };
  const calls: string[] = [];
  const listeners = new EventTarget();
  const watch = (event: string) => (fn: () => void) => {
    listeners.addEventListener(event, fn);
    return () => listeners.removeEventListener(event, fn);
  };
  const board = (boardId: string) => ({ boardId, user: { id: "" }, status: "live", subscribe: watch("sync") });
  const host = Object.assign(new EventTarget(), {
    watch, location: { hash: "#/today" }, room: null as unknown, board: board("lab"),
    state: { panels: { portal: { panel: "huddle" } }, allSections: {} },
    snaps: [] as unknown[], notices: [] as string[],
    openGrid(id: string) {
      host.board = { ...board(id), status: "connecting" };
      listeners.dispatchEvent(new Event("board"));
    },
    async api(path: string) { calls.push(path); return { sessions: [session] }; },
  });
  Object.assign(globalThis, { window: host, document: { querySelector: () => null }, cancelAnimationFrame() {} });
  const { replayActiveReview } = await import("../src/lib/replayActiveReview.ts");
  const { goToPlace } = await import("../src/lib/goPlace.ts");
  const { GRID, closeAll, getTimeline, takeMeetingRequest } = await import("../src/timeline/model.ts");
  const loaded = async () => {
    await new Promise(r => setImmediate(r));
    return getTimeline(GRID)!;
  };
  const play = () => replayActiveReview("lab", "portal", review);
  t.after(closeAll);
  play();
  assert.equal(host.location.hash, "#/board");
  const first = await loaded();
  assert.deepEqual(calls, ["/api/grids/lab/huddle-history"]);
  assert.deepEqual(host.snaps, [{ kind: "object", id: "portal" }]);
  assert.equal(takeMeetingRequest(first)?.autoPlay, true);
  assert.equal(first.head.t, at);
  assert.equal(takeMeetingRequest(first), null);

  host.openGrid("other");
  play();
  assert.equal(host.board.boardId, "lab");
  assert.equal(getTimeline(GRID), null, "a previous Grid can have the same card id");
  host.board.status = "live";
  listeners.dispatchEvent(new Event("sync"));
  assert.equal(takeMeetingRequest(await loaded())?.session, review.id);
  assert.equal(calls.length, 2);

  session.huddle_id = "other";
  play();
  const mismatch = await loaded();
  assert.equal(takeMeetingRequest(mismatch), null);
  assert.equal(mismatch.head.t, null);
  assert.match(host.notices.at(-1)!, /access/);
  session.huddle_id = "portal";
  replayActiveReview("lab", "portal", { ...review, at: at - 3000 });
  assert.equal(takeMeetingRequest(await loaded()), null, "the advertised line must still be in the save");
  host.api = async () => { throw Error("No longer shared"); };
  play();
  assert.equal(takeMeetingRequest(await loaded()), null);
  assert.equal(getTimeline(GRID)?.requestedMeeting, undefined);

  play();
  goToPlace("lab");
  assert.equal(await loaded(), null);
  play();
  host.location.hash = "#/today";
  host.dispatchEvent(new Event("hashchange"));
  assert.equal(await loaded(), null);
  play();
  host.openGrid("other");
  assert.equal(await loaded(), null);
  play();
  t.mock.timers.tick(15_000);
  host.board.status = "live";
  listeners.dispatchEvent(new Event("sync"));
  assert.equal(await loaded(), null, "sync after timeout cannot resurrect playback");

  play();
  host.room = { snapshot: () => ({ status: "connecting" }) };
  listeners.dispatchEvent(new Event("joined"));
  assert.equal(await loaded(), null);
  host.location.hash = "#/today";
  play();
  assert.equal(host.location.hash, "#/today");
  assert.match(host.notices.at(-1)!, /call/);
});
