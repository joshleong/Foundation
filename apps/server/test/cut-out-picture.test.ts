/**
 * A picture without its background, on the server (cuttools.ts, protocol picturecut.ts, 2026-12-23), with pictures made
 * up here:
 *  - cut_out_picture makes a new upload, the card shows it whole and remembers the original, which stays in the archive;
 *    put_back gives the original back as it sat; a picture it can't cut is left alone, with why;
 *  - a viewer is refused, a second call with the same request_id is the first one's answer, a file the caller can't see
 *    is not read, and an archived section is not written;
 *  - a cut-out sent to another grid takes its original with it, and a kept grid lists both files.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decode, encode } from "fast-png";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-cutout-"));
process.env.FOUNDATION_AGENT_SCRIPT = "1";
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";
process.env.FOUNDATION_STARTER_DIR = "";
process.env.MESHY_API_KEY = "";

const { createBoardRow, getBoard, closeBoards, editBoard } = await import("../src/boards.ts");
const { upsertUser } = await import("../src/auth.ts");
const { runTool } = await import("../src/tools.ts");
const { storeFile, fileBytesSync } = await import("../src/files.ts");
const { setMember } = await import("../src/members.ts");
const { setBoardRole } = await import("../src/roles.ts");
const { appendSection, boardMaps, keepGrid, keptCardFrom } = await import("@foundation/protocol");
import type { MediaDoc } from "@foundation/protocol";

after(() => closeBoards());

const ada = upsertUser("ada@formindustries.com", "Ada Lovelace");
const boss = upsertUser("boss@formindustries.com", "Boss");
const bob = upsertUser("bob@formindustries.com", "Bob");
const ctx = (boardId: string, user = ada) => ({ boardId, actor: user.name, userId: user.id, person: true });

/** a dark box on a sheet, or (busy) stripes */
function png(busy = false): Buffer {
  const [w, h] = [200, 150];
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const on = x >= 60 && x < 140 && y >= 40 && y < 110;
      const c = busy ? ((x >> 3) + (y >> 3)) % 2 ? [200, 40, 60] : [20, 90, 200] : on ? [40, 60, 90] : [255, 255, 255];
      data.set([...c, 255], (y * w + x) * 4);
    }
  return Buffer.from(encode({ width: w, height: h, data, channels: 4, depth: 8 }));
}

async function grid(name: string, busy = false, extra: Partial<MediaDoc> = {}) {
  const id = createBoardRow(name);
  const file = await storeFile(png(busy), { name: "box.png", mime: "image/png", boardId: id, userId: ada.id });
  const sec = editBoard(id, "test", (doc) => {
    const s = appendSection(doc, "Product");
    boardMaps(doc).objects.set("pic", { id: "pic", kind: "media", sectionId: s.id, name: "box.png", x: 0, y: 0, float: false, bornAt: 1, w: 300, h: 200, src: `/files/${file.id}`, media: "image", autoplay: false, muted: true, ...extra } satisfies MediaDoc);
    return s;
  });
  return { id, file, sec, card: () => boardMaps(getBoard(id).doc).objects.get("pic") as MediaDoc };
}

test("cut out, the card shows the new file and remembers the original; put_back gives it back", async () => {
  const g = await grid("Cut A", false, { crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } });
  const r = (await runTool(ctx(g.id), "cut_out_picture", { id: "pic", request_id: "r1" })) as { cut: boolean; file: string; w: number; h: number; original: string };
  assert.equal(r.cut, true);
  assert.equal(r.original, g.file.id);
  const card = g.card();
  assert.equal(card.src, `/files/${r.file}`);
  assert.equal(card.fit, "contain");
  assert.equal(card.crop, undefined);
  assert.deepEqual(card.cutFrom, { src: `/files/${g.file.id}`, crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } });
  // the box and its margin, on nothing
  const out = decode(fileBytesSync(r.file)!.body);
  assert.equal(out.channels, 4);
  assert.ok(Math.abs(out.width - 84) <= 6 && Math.abs(out.height - 74) <= 6, `${out.width} x ${out.height}`);
  assert.equal(out.data[3], 0);
  // the original's bytes are where they were
  assert.ok(fileBytesSync(g.file.id)!.body.equals(png()));
  // asked again with the same request: the same answer, not a second file
  assert.deepEqual(await runTool(ctx(g.id), "cut_out_picture", { id: "pic", request_id: "r1" }), r);

  await runTool(ctx(g.id), "cut_out_picture", { id: "pic", put_back: true });
  const back = g.card();
  assert.equal(back.src, `/files/${g.file.id}`);
  assert.deepEqual(back.crop, { x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
  assert.equal(back.fit, undefined);
  assert.equal(back.cutFrom, undefined);
  await assert.rejects(() => runTool(ctx(g.id), "cut_out_picture", { id: "pic", put_back: true }), /has its background/);
});

test("a picture it can't cut is left as it was, and the answer says why", async () => {
  const g = await grid("Cut B", true);
  const before = g.card();
  const r = (await runTool(ctx(g.id), "cut_out_picture", { id: "pic" })) as { cut: boolean; why: string };
  assert.equal(r.cut, false);
  assert.match(r.why, /plain enough/);
  assert.deepEqual(g.card(), before);
});

test("a viewer is refused, an archived section is not written, and a file they can't see is not read", async () => {
  const g = await grid("Cut C");
  setBoardRole(boss, g.id, bob.id, "viewer");
  await assert.rejects(() => runTool(ctx(g.id, bob), "cut_out_picture", { id: "pic" }), /View only/);

  const secret = await grid("Cut secret");
  setMember(secret.id, ada.id, "editor");
  const other = await grid("Cut D", false, { src: `/files/${secret.file.id}` });
  await assert.rejects(() => runTool(ctx(other.id, bob), "cut_out_picture", { id: "pic" }), /no such file/);

  editBoard(g.id, "test", (doc) => {
    const m = boardMaps(doc);
    m.sections.set(g.sec.id, { ...m.sections.get(g.sec.id)!, archived: true });
  });
  await assert.rejects(() => runTool(ctx(g.id), "cut_out_picture", { id: "pic" }), /archived/);
});

test("sent to another grid, a cut-out takes its original with it", async () => {
  const g = await grid("Cut E");
  await runTool(ctx(g.id), "cut_out_picture", { id: "pic" });
  const to = createBoardRow("Cut F");
  await runTool(ctx(g.id), "send_to_board", { id: "pic", to_board: to });
  const there = boardMaps(getBoard(to).doc).objects.get("pic") as MediaDoc;
  const from = there.cutFrom!.src.slice("/files/".length);
  assert.notEqual(from, g.file.id);
  assert.ok(fileBytesSync(from)!.body.equals(png()));
  assert.equal(fileBytesSync(from)!.row.board_id, to);
});

test("a kept grid carries what a picture was cut from and lists its file; a made-up address there costs only itself", async () => {
  const g = await grid("Cut G");
  const r = (await runTool(ctx(g.id), "cut_out_picture", { id: "pic" })) as { file: string };
  const kept = keepGrid(getBoard(g.id).doc, { name: "Cut G", builtBy: [] });
  const card = kept.cards.find((c) => c.id === "pic") as MediaDoc;
  assert.deepEqual(card.cutFrom, { src: `/files/${g.file.id}` });
  for (const id of [r.file, g.file.id]) assert.ok(JSON.stringify(kept.files).includes(id), id);
  const read = keptCardFrom({ ...card, cutFrom: { src: "https://example.com/a.png" } }) as MediaDoc | null;
  assert.ok(read);
  assert.equal(read.cutFrom, undefined);
});
