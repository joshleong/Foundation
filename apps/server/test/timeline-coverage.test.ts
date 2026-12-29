/**
 * Everything a person does to a grid is a line they would recognise on its timeline (docs/timeline.md §2): notes piled,
 * turned, taken off and spread; a section's mode, its size, archived and brought back; rows and columns; wires; who came
 * and went in a huddle, only for those who may see that huddle. One act is one event, and reading writes nothing.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Y from "yjs";
import type { ObjectDoc, SectionDoc } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-timeline-coverage-"));
process.env.FOUNDATION_TIMELINE_BURST_MS = "40";

const { run } = await import("../src/db.ts");
const auth = await import("../src/auth.ts");
const chat = await import("../src/chat.ts");
const timeline = await import("../src/timeline.ts");
const { attachHuddle } = await import("../src/huddles.ts");
const { attachConnection, closeBoards, createBoardRow, editBoard, getBoard } = await import("../src/boards.ts");
const { boardMaps, appendSection, uid } = await import("@foundation/protocol");
timeline.startTimeline();
after(() => closeBoards());

const ada = auth.upsertUser("ada@formindustries.com", "Ada Lovelace");
const kai = auth.upsertUser("kai@formindustries.com", "Kai Moreno");
const vic = auth.upsertUser("vic@formindustries.com", "Vic Viewer");
run("update users set role = 'viewer' where id = ?", vic.id);

function grid(name: string) {
  const id = createBoardRow(name);
  const section = editBoard(id, "system", (d) => {
    boardMaps(d).grid.set("tracks", { cols: [560], rows: [600] });
    return appendSection(d, "Bench");
  });
  timeline.flushTimeline();
  return { id, section: section.id };
}
/** what Ada's own window writes, one act to a transaction */
function hands(boardId: string) {
  const ws = Object.assign(new EventEmitter(), { readyState: 1, binaryType: "", send() {}, close() {} });
  attachConnection(boardId, ws as never, false, ada.id);
  return {
    act(fn: (m: ReturnType<typeof boardMaps>) => void) {
      const doc = getBoard(boardId).doc;
      const from = since();
      doc.transact(() => fn(boardMaps(doc)), ws);
      timeline.flushTimeline();
      return read(ada, boardId).filter((e) => e.actor.id === ada.id && e.kind !== "person.here" && !from.has(e.id));
      function since() {
        return new Set(read(ada, boardId).map((e) => e.id));
      }
    },
    leave: () => ws.emit("close"),
  };
}
const read = (who: typeof ada, boardId: string) => timeline.timelineFor(who, boardId, { from: 0, to: Date.now() + 1000 }).events;
const words = (list: ReturnType<typeof read>) => list.map((e) => [e.kind, e.text]);
const note = (sectionId: string, name: string) => ({ id: uid("note"), kind: "note", sectionId, name, x: 0, y: 0, float: false, bornAt: Date.now(), w: 200, h: 160 }) as unknown as ObjectDoc;
const patch = (m: ReturnType<typeof boardMaps>, id: string, p: Record<string, unknown>) => {
  const next = { ...m.objects.get(id)!, ...p } as Record<string, unknown>;
  for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
  m.objects.set(id, next as unknown as ObjectDoc);
};
const section = (m: ReturnType<typeof boardMaps>, id: string, p: Partial<SectionDoc>) => {
  const next = { ...m.sections.get(id)!, ...p } as unknown as Record<string, unknown>;
  for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
  m.sections.set(id, next as unknown as SectionDoc);
};

test("notes: put on another, more added, the pile turned, one taken off and the pile spread are each one event, never an edit", () => {
  const g = grid("Piles");
  const h = hands(g.id);
  const [a, b, c] = ["Alpha", "Beta", "Gamma"].map((n) => note(g.section, n));
  h.act((m) => [a, b, c].forEach((n) => m.objects.set(n.id, n)));
  assert.deepEqual(words(h.act((m) => (patch(m, b.id, { under: a.id, underAt: 0 }), patch(m, a.id, { x: 40 })))), [["card.pile", "put “Alpha” on “Beta”"]]);
  // Gamma goes on top: Beta and Alpha both name it now, and that is still one thing
  assert.deepEqual(words(h.act((m) => (patch(m, a.id, { under: c.id, underAt: 0 }), patch(m, b.id, { under: c.id, underAt: 1 })))), [["card.pile", "put “Gamma” on “Alpha”"]]);
  // turned: Alpha comes up, Gamma goes to the bottom
  assert.deepEqual(words(h.act((m) => (patch(m, a.id, { under: undefined, underAt: undefined }), patch(m, b.id, { under: a.id, underAt: 0 }), patch(m, c.id, { under: a.id, underAt: 1 })))), [["card.pile", "turned a pile to “Alpha”"]]);
  // the top one lifted off: Beta is the top now
  const off = h.act((m) => (patch(m, a.id, { x: 500 }), patch(m, b.id, { under: undefined, underAt: undefined }), patch(m, c.id, { under: b.id, underAt: 0 })));
  assert.deepEqual(words(off), [["card.unpile", "took “Alpha” off its pile"]]);
  assert.equal(off[0].object, a.id);
  h.act((m) => (patch(m, b.id, { under: a.id, underAt: 0 }), patch(m, c.id, { under: a.id, underAt: 1 })));
  assert.deepEqual(words(h.act((m) => [b, c].forEach((n) => patch(m, n.id, { under: undefined, underAt: undefined })))), [["card.unpile", "spread out a pile of 3 notes"]]);
  h.leave();
});

test("sections: a mode set, a resize told once for a drag, archived and brought back; the ones that made room say nothing", () => {
  const g = grid("Sections");
  const h = hands(g.id);
  const other = uid("sec");
  const added = h.act((m) => {
    const t = m.grid.get("tracks")!;
    m.grid.set("tracks", { ...t, rows: [...t.rows, 400] });
    m.sections.set(other, { id: other, name: "Parts", c0: 0, r0: t.rows.length, c1: 0, r1: t.rows.length });
  });
  assert.deepEqual(words(added), [["section.add", "added the section “Parts”"]], "a row made for a section is that section's making");
  assert.equal(added[0].data?.track, "row");
  const mode = h.act((m) => section(m, other, { mode: "flow" }));
  assert.deepEqual(words(mode), [["section.mode", "set the section “Parts” to Flow"]]);
  assert.deepEqual([mode[0].section, mode[0].data?.mode, mode[0].data?.was], [other, "flow", "grid"]);
  assert.deepEqual(words(h.act((m) => section(m, other, { mode: "free", free: true }))), [["section.mode", "set the section “Parts” to Free"]]);
  // the cards a mode lays out again are part of that one act; a card whose own settings changed with it is still told
  const laid = h.act((m) => {
    for (const id of ["m1", "m2"]) m.objects.set(id, { id, kind: "note", sectionId: other, name: id, x: 0, y: 0, w: 200, h: 120, float: false, bornAt: 1 } as never);
  });
  assert.equal(laid.length, 2);
  const again = h.act((m) => {
    section(m, other, { mode: "flow", free: undefined });
    for (const id of ["m1", "m2"]) {
      const { free: _free, ...o } = m.objects.get(id)! as unknown as Record<string, unknown>;
      m.objects.set(id, { ...o, x: 40, y: 80, flowAt: 3, modePlace: { sec: other, free: { x: 0, y: 0 } }, ...(id === "m2" ? { color: "sand" } : {}) } as never);
    }
  });
  assert.deepEqual(words(again).sort(), [["card.edit", "edited “m2”"], ["section.mode", "set the section “Parts” to Flow"]]);
  assert.deepEqual(words(h.act((m) => section(m, other, { mode: "free", free: true }))), [["section.mode", "set the section “Parts” to Free"]]);
  assert.deepEqual(words(h.act((m) => section(m, other, { c1: 1 }))), [["section.resize", "resized the section “Parts”"]]);
  assert.deepEqual(words(h.act((m) => section(m, other, { c1: 2 }))), [], "the rest of the same drag");
  const was = getBoard(g.id).doc;
  const wide = boardMaps(was).sections.get(g.section)!;
  assert.deepEqual(words(h.act((m) => (section(m, other, { archived: true, archivedAt: 1 }), section(m, g.section, { r1: wide.r1 + 1 })))), [["section.archive", "archived the section “Parts”"]]);
  assert.deepEqual(words(h.act((m) => section(m, other, { archived: undefined, archivedAt: undefined }))), [["section.restore", "brought back the section “Parts”"]]);
  h.leave();
});

test("rows and columns: added, removed and resized; sizes a window fits to its cards, and the server's own, are not anyone's act", () => {
  const g = grid("Tracks");
  const h = hands(g.id);
  const tracks = (m: ReturnType<typeof boardMaps>) => m.grid.get("tracks")!;
  assert.deepEqual(words(h.act((m) => m.grid.set("tracks", { ...tracks(m), cols: [...tracks(m).cols, 300] }))), [["grid.track", "added a column to the grid"]]);
  assert.deepEqual(words(h.act((m) => m.grid.set("tracks", { ...tracks(m), cols: tracks(m).cols.slice(0, -1) }))), [["grid.track", "removed a column from the grid"]]);
  assert.deepEqual(words(h.act((m) => m.grid.set("tracks", { ...tracks(m), rows: tracks(m).rows.map((r) => r + 90) }))), [["grid.resize", "resized a row of the grid"]]);
  assert.deepEqual(words(h.act((m) => m.grid.set("tracks", { ...tracks(m), rows: tracks(m).rows.map((r) => r + 5) }))), [], "the same drag");
  const n = note(g.section, "Tall");
  assert.deepEqual(words(h.act((m) => (m.objects.set(n.id, n), m.grid.set("tracks", { ...tracks(m), cols: tracks(m).cols.map((r) => r + 60) })))), [["card.add", "added a note “Tall”"]]);
  editBoard(g.id, "system", (d) => boardMaps(d).grid.set("tracks", { ...tracks(boardMaps(d)), cols: tracks(boardMaps(d)).cols.map((r) => r + 60) }));
  timeline.flushTimeline();
  assert.equal(read(ada, g.id).filter((e) => e.kind === "grid.resize" && e.actor.kind === "system").length, 0);
  // junk in the document costs nothing else
  const after = h.act((m) => (m.grid.set("tracks", { cols: "wide", rows: null } as never), section(m, g.section, { grid: 7 as never, mode: 4 as never }), m.objects.set("ok", { ...note(g.section, "Honest"), id: "ok" } as ObjectDoc)));
  assert.deepEqual(words(after), [["card.add", "added a note “Honest”"]]);
  h.leave();
});

test("a wire made and cut says which cards", () => {
  const g = grid("Wires");
  const h = hands(g.id);
  const a = note(g.section, "Load");
  const b = note(g.section, "Stress");
  h.act((m) => [a, b].forEach((n) => m.objects.set(n.id, n)));
  assert.deepEqual(words(h.act((m) => m.links.set("l1", { id: "l1", from: { panel: a.id, port: "out" }, to: { panel: b.id, port: "in" } } as never))), [["wire.add", "wired “Load” to “Stress”"]]);
  assert.deepEqual(words(h.act((m) => m.links.delete("l1"))), [["wire.remove", "unwired “Load” to “Stress”"]]);
  h.leave();
});

test("a huddle's comings and goings: read from its record, folded over a dropped connection, and never told to someone who may not see that huddle", () => {
  const g = grid("Huddles");
  editBoard(g.id, "system", (d) => boardMaps(d).objects.set("hud", { id: "hud", kind: "panel", panel: "huddle", sectionId: g.section, name: "Stand-up", x: 0, y: 0, float: false, bornAt: 1, w: 400, h: 300, ports: [] } as unknown as ObjectDoc));
  const t0 = Date.now() - 30 * 60_000;
  const min = 60_000;
  const move = (session: string, at: number, type: string, by: string) => run("insert into huddle_events (session_id, at, type, by) values (?, ?, ?, ?)", session, at, type, by);
  run("insert into huddle_sessions (id, huddle_id, board_id, started_at, ended_at, people_json) values (?, ?, ?, ?, ?, ?)", "hs_open", "hud", g.id, t0, t0 + 20 * min, JSON.stringify(["Ada Lovelace", "Kai Moreno"]));
  move("hs_open", t0 + 2 * min, "join", "Kai Moreno");
  move("hs_open", t0 + 5 * min, "leave", "Kai Moreno"); // a dropped connection
  move("hs_open", t0 + 5 * min + 4000, "join", "Kai Moreno");
  move("hs_open", t0 + 12 * min, "leave", "Kai Moreno");
  move("hs_open", t0 + 20 * min - 200, "leave", "Ada Lovelace"); // the end of it
  const priv = chat.createChannel(chat.personParty(ada), { kind: "private", name: `quiet-${Date.now().toString(36)}`, members: [] });
  run("insert into huddle_sessions (id, huddle_id, board_id, started_at, ended_at, people_json, channel, home) values (?, ?, 'chat', ?, ?, ?, ?, 'chat')", "hs_priv", "hd_priv", t0, t0 + 9 * min, JSON.stringify(["Ada Lovelace"]), priv.id);
  run("insert into huddle_events (session_id, at, type, by, board_id, section_id) values (?, ?, 'placed', ?, ?, ?)", "hs_priv", t0 + 1, "Ada Lovelace", g.id, g.section);
  move("hs_priv", t0 + 3 * min, "join", "Someone Private");
  const seats = (who: typeof ada) => read(who, g.id).filter((e) => e.kind.startsWith("huddle.")).map((e) => [e.kind, e.actor.name, e.text, e.section]);
  const open = [
    ["huddle.join", "Kai Moreno", "joined the huddle “Stand-up”", g.section],
    ["huddle.leave", "Kai Moreno", "left the huddle “Stand-up”", g.section],
  ];
  assert.deepEqual(seats(kai), open, "not a member of the private one: nothing of it is there");
  assert.deepEqual(seats(vic), open, "a viewer may read");
  assert.equal(seats(ada).length, 3, "its own member sees who joined it");
  assert.deepEqual(read(kai, g.id).find((e) => e.kind === "huddle")?.data?.people, ["Ada Lovelace", "Kai Moreno"]);
  // reading wrote nothing
  const sv = Y.encodeStateVector(getBoard(g.id).doc);
  read(kai, g.id);
  assert.deepEqual(Y.encodeStateVector(getBoard(g.id).doc), sv);
});

test("a real huddle: whoever comes after it began, and whoever leaves before it ends, is recorded once however many tabs they have", () => {
  const g = grid("Live huddle");
  editBoard(g.id, "system", (d) => boardMaps(d).objects.set("live", { id: "live", kind: "panel", panel: "huddle", sectionId: g.section, name: "Fit check", x: 0, y: 0, float: false, bornAt: 1, w: 400, h: 300, ports: [] } as unknown as ObjectDoc));
  const enter = (who: typeof ada) => {
    const ws = Object.assign(new EventEmitter(), { readyState: 1, OPEN: 1, bufferedAmount: 0, send() {}, close() {} });
    attachHuddle(g.id, "live", ws as never, who, true);
    return () => ws.emit("close");
  };
  const adaOut = enter(ada);
  const kaiOut = enter(kai);
  const kaiTab = enter(kai);
  kaiTab();
  kaiOut();
  // Kai has been gone a while, so it is not a dropped connection
  run("update huddle_events set at = at - 600000 where type in ('join', 'leave') and by = 'Kai Moreno'");
  run("update huddle_events set at = at - 300000 where type = 'join' and by = 'Kai Moreno'");
  const seats = () => read(vic, g.id).filter((e) => e.kind.startsWith("huddle.")).map((e) => `${e.actor.name} ${e.text}`);
  assert.deepEqual(seats(), ["Kai Moreno joined the huddle “Fit check”", "Kai Moreno left the huddle “Fit check”"]);
  adaOut();
  assert.equal(seats().length, 2, "the last one out ends it: that is the huddle's end, not a leaving");
});
