/**
 * Recorded loops (2026-12-23; protocol loops.ts, looptools.ts, videoprobe.ts).
 *
 *  - a loop is read as untrusted: its files only by this server's own address, its numbers in range, else no loop;
 *  - a video's size and length come from its own bytes, and a file that lies about its lengths is refused, not guessed;
 *  - set_page_loop: a page card only, a webm or mp4 the caller can see, kept as the grid's own; null takes it away;
 *    once per request_id; never for a viewer; and nothing in it runs a page;
 *  - place_file with loop: a silent video card with its still, bare unless told otherwise;
 *  - a card sent to another grid takes its loop's files along, and a kept grid carries and reads them back.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-loops-"));
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";

const { closeBoards, createBoardRow, editBoard, getBoard } = await import("../src/boards.ts");
const auth = await import("../src/auth.ts");
const { one, run } = await import("../src/db.ts");
const { httpToolCtx, runTool } = await import("../src/tools.ts");
const { stopFlows } = await import("../src/flows.ts");
const { storeFile } = await import("../src/files.ts");
const { probeVideo } = await import("../src/videoprobe.ts");
const { appendSection, boardMaps, describeBoard, isLoopCard, keepGrid, layKeptGrid, loopFileIds, LOOP_MAX_BYTES, pageLoopFrom, parseKeptGrid, uid } = await import("@foundation/protocol");
type PanelDoc = import("@foundation/protocol").PanelDoc;
type MediaDoc = import("@foundation/protocol").MediaDoc;

const boss = auth.upsertUser("boss@formindustries.com", "Boss");
const ada = auth.upsertUser("ada@formindustries.com", "Ada Lovelace");
const vera = auth.upsertUser("vera@formindustries.com", "Vera Rubin");
run("update users set role = 'viewer' where id = ?", vera.id);
const board = createBoardRow("Loops");
const agent = { boardId: board, actor: "Lark", userId: ada.id };
const card = <T>(id: string, b = board) => boardMaps(getBoard(b).doc).objects.get(id) as T;
editBoard(board, "test", (doc) => appendSection(doc, "Apps"));

// ---------- the smallest files that say their size and length ----------

const el = (id: number[], body: Buffer) => Buffer.concat([Buffer.from([...id, 0x10 | (body.length >> 24), (body.length >> 16) & 255, (body.length >> 8) & 255, body.length & 255]), body]);
const u16 = (n: number) => Buffer.from([n >> 8, n & 255]);
const f64 = (n: number) => {
  const b = Buffer.alloc(8);
  b.writeDoubleBE(n);
  return b;
};
const webm = (w: number, h: number, seconds: number, salt = "") =>
  Buffer.concat([
    el([0x1a, 0x45, 0xdf, 0xa3], Buffer.from(salt)),
    el(
      [0x18, 0x53, 0x80, 0x67],
      Buffer.concat([
        el([0x15, 0x49, 0xa9, 0x66], Buffer.concat([el([0x2a, 0xd7, 0xb1], Buffer.from([0x0f, 0x42, 0x40])), el([0x44, 0x89], f64(seconds * 1000))])),
        el([0x16, 0x54, 0xae, 0x6b], el([0xae], el([0xe0], Buffer.concat([el([0xb0], u16(w)), el([0xba], u16(h))])))),
      ]),
    ),
  ]);
const box = (name: string, body: Buffer) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + body.length);
  head.write(name, 4, "latin1");
  return Buffer.concat([head, body]);
};
const mp4 = (w: number, h: number, seconds: number) => {
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt32BE(600, 12);
  mvhd.writeUInt32BE(seconds * 600, 16);
  const tkhd = Buffer.alloc(84);
  tkhd.writeUInt32BE(w * 65536, 76);
  tkhd.writeUInt32BE(h * 65536, 80);
  return Buffer.concat([box("ftyp", Buffer.from("isom0000")), box("moov", Buffer.concat([box("mvhd", mvhd), box("trak", box("tkhd", tkhd))]))]);
};
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const put = (body: Buffer, name: string, mime: string, boardId: string | null = board, userId = ada.id) => storeFile(body, { name, mime, boardId, userId });
const page = async (url = "https://app.example.com/") => ((await runTool(agent, "add_panel", { section: "Apps", panel: "app", name: "Sample line", url })) as { id: string }).id;

after(() => {
  stopFlows();
  closeBoards();
});

test("a loop is read as untrusted: this server's files only, numbers in range, nothing else kept", () => {
  const ok = { file: "/files/f_1", still: "/files/f_2", w: 1280, h: 800, seconds: 10, at: 1 };
  assert.deepEqual(pageLoopFrom({ ...ok, onload: "x" }), ok);
  assert.deepEqual(pageLoopFrom({ ...ok, still: "https://elsewhere.example.com/a.png" }), { file: ok.file, w: 1280, h: 800, seconds: 10, at: 1 });
  for (const bad of [null, "x", {}, { ...ok, file: "https://elsewhere.example.com/a.webm" }, { ...ok, file: "/files/../api/me" }, { ...ok, file: "/files/a?token=1" }, { ...ok, w: 0 }, { ...ok, h: "800" }, { ...ok, seconds: 3600 }, { ...ok, at: NaN }]) assert.equal(pageLoopFrom(bad), null, JSON.stringify(bad));
  const media = { media: "video" as const, muted: true, loop: true };
  assert.equal(isLoopCard(media), true);
  assert.equal(isLoopCard({ ...media, muted: false }), false);
  assert.equal(isLoopCard({ ...media, media: "image" }), false);
});

test("a video's size and length come from its bytes; a broken one is null", () => {
  assert.deepEqual(probeVideo(webm(1280, 800, 10)), { kind: "webm", w: 1280, h: 800, seconds: 10 });
  assert.deepEqual(probeVideo(mp4(640, 400, 8)), { kind: "mp4", w: 640, h: 400, seconds: 8 });
  for (const whole of [webm(1280, 800, 10), mp4(640, 400, 8)]) for (let n = 0; n < whole.length; n++) assert.doesNotThrow(() => probeVideo(whole.subarray(0, n)));
  assert.equal(probeVideo(webm(0, 800, 10)), null);
  assert.equal(probeVideo(webm(1280, 800, Infinity)), null);
  assert.equal(probeVideo(Buffer.from("not a video at all, only words")), null);
});

test("set_page_loop gives a page its recording, once per request, and takes it away again", async () => {
  const id = await page();
  const [video, still] = [await put(webm(1280, 800, 10), "line.webm", "video/webm"), await put(png, "line.png", "image/png")];
  const ask = { card: id, file: video.id, still: `/files/${still.id}`, recorded: "2026-12-20", request_id: "loop-1" };
  const first = await runTool(agent, "set_page_loop", ask);
  assert.deepEqual(await runTool(agent, "set_page_loop", ask), first);
  assert.deepEqual(card<PanelDoc>(id).loop, { file: `/files/${video.id}`, still: `/files/${still.id}`, w: 1280, h: 800, seconds: 10, at: Date.parse("2026-12-20") });
  assert.equal(card<PanelDoc>(id).url, "https://app.example.com/");
  assert.match(describeBoard(getBoard(board).doc), /plays a recording of itself from 2026-12-20/);
  await runTool(agent, "set_page_loop", { card: id, file: null });
  assert.equal("loop" in card<PanelDoc>(id), false);
});

test("what can't be a loop is refused in words", async () => {
  const id = await page();
  const note = ((await runTool(agent, "add_note", { section: "Apps", title: "Words", markdown: "hello" })) as { id: string }).id;
  const video = await put(webm(1280, 800, 9), "ok.webm", "video/webm");
  const set = (input: object) => runTool(agent, "set_page_loop", { card: id, file: video.id, ...input });
  await assert.rejects(set({ card: note }), /isn't a page/);
  await assert.rejects(set({ card: "nope" }), /no card/);
  await assert.rejects(set({ file: (await put(png, "p.png", "image/png")).id }), /webm or mp4/);
  await assert.rejects(set({ still: video.id }), /a still is/);
  await assert.rejects(set({ file: (await put(Buffer.from("words"), "bad.webm", "video/webm")).id }), /doesn't say its size/);
  await assert.rejects(set({ file: (await put(webm(1280, 800, 300), "film.webm", "video/webm")).id }), /at most 60 s/);
  await assert.rejects(set({ file: (await put(Buffer.concat([webm(8, 8, 9), Buffer.alloc(LOOP_MAX_BYTES)]), "big.webm", "video/webm")).id }), /at most 12 MB/);
  await assert.rejects(set({ recorded: "yesterday-ish" }), /isn't a date/);
  assert.equal(card<PanelDoc>(id).loop, undefined);
});

test("a viewer gives no page a loop and lays none, from a tool call or a request; a file someone can't see answers like a missing one", async () => {
  const id = await page();
  const video = await put(webm(1280, 800, 11), "v.webm", "video/webm");
  const looker = { boardId: board, actor: "Vera Rubin", userId: vera.id, person: true };
  await assert.rejects(runTool(looker, "set_page_loop", { card: id, file: video.id, request_id: "v1" }), /View only/);
  await assert.rejects(runTool(looker, "place_file", { file: video.id, loop: true, request_id: "v2" }), /View only/);
  await assert.rejects(runTool(httpToolCtx(board, vera, true), "set_page_loop", { card: id, file: video.id, request_id: "v3" }), /View only/);
  assert.equal(card<PanelDoc>(id).loop, undefined);
  const chat = await put(webm(640, 400, 9), "private.webm", "video/webm", "chat", boss.id);
  await assert.rejects(runTool(agent, "set_page_loop", { card: id, file: chat.id }), (e: Error & { status?: number }) => e.status === 404);
});

test("place_file lays a video as a silent loop: bare, with its still, at its own shape", async () => {
  const [video, still] = [await put(mp4(1280, 400, 8), "top.mp4", "video/mp4"), await put(png, "top.png", "image/png")];
  const { id } = (await runTool(agent, "place_file", { file: video.id, still: still.id, loop: true, section: "Apps", w: 1600 })) as { id: string };
  const m = card<MediaDoc>(id);
  assert.equal(isLoopCard(m), true);
  assert.deepEqual([m.kind, m.w, m.h, m.bare, m.autoplay, m.src, m.still], ["media", 1600, 500, true, true, `/files/${video.id}`, `/files/${still.id}`]);
  assert.match(describeBoard(getBoard(board).doc), /a silent looping video/);
  // the same video with nothing said is the player it was
  const plain = (await runTool(agent, "place_file", { file: video.id, section: "Apps" })) as { id: string };
  assert.equal(card<PanelDoc>(plain.id).panel, "file");
  await assert.rejects(runTool(agent, "place_file", { file: video.id, bare: true }), /pass loop: true/);
});

test("a loop goes where its card goes: to another grid as that grid's own files, and through a kept grid", async () => {
  const id = await page();
  const [video, still] = [await put(webm(1280, 800, 12), "go.webm", "video/webm"), await put(png, "go.png", "image/png")];
  await runTool(agent, "set_page_loop", { card: id, file: video.id, still: still.id });
  const grid = keepGrid(getBoard(board).doc, { name: "Loops", builtBy: ["Ada"] });
  for (const f of [video.id, still.id]) assert.ok(grid.files.includes(f), "a kept grid names its loops' files");
  // read back as anyone's file: a loop that points elsewhere costs the loop, and its card stays
  const kept = JSON.parse(JSON.stringify(grid)) as { cards: Array<{ id: string; loop?: object }> };
  kept.cards.push({ ...kept.cards.find((c) => c.id === id)!, id: "pnl_far", loop: { file: "https://elsewhere.example.com/a.webm", w: 1, h: 1, seconds: 1, at: 1 } });
  const read = parseKeptGrid(kept).grid;
  const other = createBoardRow("Elsewhere");
  const laid = editBoard(other, "test", (doc) => layKeptGrid(doc, read, (prefix) => uid(prefix as never)));
  assert.equal(card<PanelDoc>(laid.get(id)!, other).loop?.file, `/files/${video.id}`);
  assert.equal(card<PanelDoc>(laid.get("pnl_far")!, other).loop, undefined);

  const to = createBoardRow("There");
  await runTool(agent, "send_to_board", { id, to_board: to });
  const sent = [...boardMaps(getBoard(to).doc).objects.values()].find((o): o is PanelDoc => o.kind === "panel")!;
  assert.equal(pageLoopFrom(sent.loop)?.w, 1280);
  for (const f of loopFileIds(sent)) assert.equal(one<{ board_id: string }>("select board_id from files where id = ?", f)?.board_id, to);
});
