/**
 * A build's history, fine enough to watch (docs/timeline.md "Watching a build"): several agents working at once are
 * kept step by step, not merged into one change every two seconds; a reader may ask the history for finer steps, up
 * to a cap, at the same size limit; and where agents stood is kept with nobody watching. Reading writes no board.
 */

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Y from "yjs";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-build-"));
process.env.FOUNDATION_TIMELINE_BURST_MS = "60000"; // the timer never keeps anything here: only the steps do
process.env.FOUNDATION_TIMELINE_CURSOR_MS = "20";
process.env.FOUNDATION_CREW_TRAVEL_MS = "0";

const { run, all } = await import("../src/db.ts");
const auth = await import("../src/auth.ts");
const { Router, HttpError } = await import("../src/http.ts");
const timeline = await import("../src/timeline.ts");
const { runTool } = await import("../src/tools.ts");
const { joinCrew, leaveCrew, _resetCrew } = await import("../src/crew.ts");
const { closeBoards, createBoardRow, editBoard, getBoard, onBoardUpdate } = await import("../src/boards.ts");
const { appendSection, boardMaps, decodeTake, noteTextOf, TakePlayer } = await import("@foundation/protocol");

timeline.startTimeline();
const ada = auth.upsertUser("ada@formindustries.com", "Ada Lovelace");
run("update users set role = 'member' where id = ?", ada.id);
const cookie = `foundation_session=${auth.createSession(ada.id)}`;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

let server: Server;
let base = "";
const r = new Router();
timeline.timelineRoutes(r);
before(async () => {
  server = createServer(async (raw, res) => {
    const req = raw as Parameters<Parameters<typeof r.get>[1]>[0];
    const url = new URL(req.url ?? "/", "http://local");
    req.query = url.searchParams;
    try {
      const m = r.match(req.method ?? "GET", url.pathname)!;
      req.params = m.params;
      const out = await m.handler(req, res);
      if (!res.headersSent) res.end(JSON.stringify(out));
    } catch (e) {
      res.writeHead(e instanceof HttpError ? e.status : 500).end((e as Error).message);
    }
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  _resetCrew();
  server.closeAllConnections();
  server.close();
  closeBoards();
});

test("agents building at once: each one's step is a change of its own, a card and its words together, and the board at each is that step's", async () => {
  const id = createBoardRow("A build");
  const sec = editBoard(id, "system", (doc) => appendSection(doc, "Brief"));
  timeline.flushTimeline();
  const names = ["Ada", "Babbage", "Curie"];
  const kept = () => all<{ n: number }>("select count(*) as n from timeline_updates where board_id = ?", id)[0].n;
  const before = kept();
  for (let i = 0; i < 12; i++) await runTool({ boardId: id, actor: names[i % 3], userId: ada.id }, "add_note", { section: sec.id, title: `Step ${i}`, markdown: `words ${i}` });
  assert.equal(kept() - before, 12, "twelve steps, twelve changes, with no timer due");
  const s = timeline.timelineFor(ada, id, { from: 0, to: Date.now() + 1000, limit: 2000 });
  const adds = s.events.filter((e) => e.kind === "card.add");
  assert.deepEqual(adds.map((e) => e.text), Array.from({ length: 12 }, (_, i) => `added a note “Step ${i}”`));
  assert.ok(!s.events.some((e) => e.kind === "card.edit"), "a card's first words are its making, not an edit");
  const player = new TakePlayer(timeline.historyFor(id, 0, Date.now() + 1000, 4000));
  assert.equal((player.frames.head as { thinned?: number }).thinned, undefined);
  let last = 0;
  for (const [k, u] of player.frames.updates.entries()) {
    const doc = player.docAt(u.at);
    const notes = [...boardMaps(doc).objects.values()];
    assert.ok(notes.length >= last, `step ${k} adds, never takes away`);
    for (const n of notes) assert.match(noteTextOf(doc, n as never), /^words \d+$/, "never a card without its words");
    last = notes.length;
  }
  assert.equal(last, 12);
});

test("the history in finer steps: asked for by `steps`, capped, the same end, and nothing written", async () => {
  const id = createBoardRow("A long build");
  const sec = editBoard(id, "system", (doc) => appendSection(doc, "Brief"));
  timeline.flushTimeline();
  // a change in the same millisecond as the grid's start is in its opening state, not among the steps
  await sleep(5);
  for (let i = 0; i < 450; i++) {
    editBoard(id, "agent", (doc) => boardMaps(doc).sections.set(sec.id, { ...boardMaps(doc).sections.get(sec.id)!, name: `Brief ${i}` }));
    timeline.flushTimeline();
  }
  let writes = 0;
  const off = onBoardUpdate((b) => void (b === id && writes++));
  const ask = (q: string) => fetch(`${base}/api/boards/${id}/history?from=0&to=${Date.now() + 1000}${q}`, { headers: { cookie } });
  const coarse = decodeTake(new Uint8Array(await (await ask("")).arrayBuffer()));
  const fine = decodeTake(new Uint8Array(await (await ask("&steps=4000")).arrayBuffer()));
  assert.ok(coarse.updates.length <= timeline.HISTORY_STEPS, "as before when nothing is asked");
  assert.ok(fine.updates.length >= 450);
  const end = Date.now() + 1000;
  const state = (d: Y.Doc) => JSON.stringify([...boardMaps(d).sections.values()]);
  assert.equal(state(new TakePlayer(fine).docAt(end)), state(getBoard(id).doc));
  assert.equal(state(new TakePlayer(coarse).docAt(end)), state(getBoard(id).doc));
  for (const bad of ["0", "4001", "1.5", "many"]) assert.equal((await ask(`&steps=${bad}`)).status, 400, bad);
  assert.equal(writes, 0);
  off();
});

test("where an agent stood is kept with nobody on the grid, and stops when it leaves", async () => {
  const id = createBoardRow("Nobody watching");
  editBoard(id, "system", (doc) => appendSection(doc, "Brief"));
  const count = () => all<{ json: string }>("select json from timeline_cursors where board_id = ? order by at", id);
  const m = joinCrew({ boardId: id, userId: ada.id, userName: ada.name, runId: "run_alone", task: "build", name: "Babbage" });
  (m.state as unknown as { cursor: object }).cursor = { x: 40, y: 60 };
  m.awareness.setLocalState(m.state as never);
  await sleep(80);
  assert.ok(count().some((c) => c.json.includes("Babbage")), "the agent's pointer, with no person's window open");
  leaveCrew(m, "done", 0);
  await sleep(120);
  const after = count().length;
  await sleep(120);
  assert.equal(count().length, after, "nothing more once it has gone");
});
