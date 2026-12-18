import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { Readable } from "node:stream";
import type { Req } from "../src/http.ts";
import { tmpdir } from "node:os";
import { join } from "node:path";

const data = mkdtempSync(join(tmpdir(), "foundation-files-concurrent-"));
process.env.FOUNDATION_DATA_DIR = data;
const { all } = await import("../src/db.ts");
const { archiveStream, storeFile, storeImportedFile, uploadFile, uploadVmIso } = await import("../src/files.ts");

function checkArchive(body: Buffer, ids: string[]) {
  const sha = createHash("sha256").update(body).digest("hex");
  const rows = all<{ id: string }>("select id from files where sha256 = ?", sha);
  assert.deepEqual(rows.map((r) => r.id).sort(), ids.sort());
  assert.deepEqual(readFileSync(join(data, "files", sha)), body);
  assert.deepEqual(readdirSync(join(data, "files")).filter((name) => name.endsWith(".part")), []);
}

test("simultaneous uploads keep one file per board and one per chat uploader", async () => {
  const body = Buffer.from("solid sample\nendsolid sample\n");
  const save = (boardId: string, userId: string) => storeFile(body, { boardId, userId, name: "case.stl", mime: "model/stl" });
  const [a, retry, teammate, b, ada, again, kai] = await Promise.all([
    save("a", "ada"), save("a", "ada"), save("a", "kai"), save("b", "ada"),
    save("chat", "ada"), save("chat", "ada"), save("chat", "kai"),
  ]);
  assert.equal(retry.id, a.id);
  assert.equal(teammate.id, a.id);
  assert.equal(again.id, ada.id);
  assert.deepEqual([a.board_id, b.board_id, ada.board_id, kai.board_id], ["a", "b", "chat", "chat"]);
  assert.deepEqual([ada.uploaded_by, kai.uploaded_by], ["ada", "kai"]);
  checkArchive(body, [a.id, b.id, ada.id, kai.id]);
});

test("concurrent imports keep each supplied id once even when the bytes match", async () => {
  const body = Buffer.from("imported text");
  const save = (id: string) => storeImportedFile({ id, boardId: "a", name: "notes.txt", mime: "text/plain", body, uploadedBy: "ada", createdAt: 1, archivedAt: null });
  const results = await Promise.all([save("first"), save("first"), save("second")]);
  assert.equal(results.filter((r) => r.created).length, 2);
  checkArchive(body, ["first", "second"]);
});

test("streams, recordings and ISO uploads share complete bytes without sharing board access", async () => {
  const body = Buffer.alloc(40 * 1024);
  body.write("CD001", 32769);
  const request = () => Object.assign(Readable.from([body]), {
    headers: {}, query: new URLSearchParams({ name: "sample.iso", board: "a" }),
  }) as unknown as Req;
  const [recording, upload, retry, iso, copy] = await Promise.all([
    archiveStream(request()), uploadFile(request(), "ada"), uploadFile(request(), "kai"),
    uploadVmIso(request(), "b", "ada"), uploadVmIso(request(), "b", "kai"),
  ]);
  assert.equal(recording.sha, upload.sha256);
  assert.equal(upload.id, retry.id);
  assert.equal(iso.id, copy.id);
  assert.notEqual(upload.id, iso.id);
  checkArchive(body, [upload.id, iso.id]);
});

test("a retry with different bytes cannot archive a second revision under the same import id", async () => {
  const first = Buffer.from("first revision");
  const retry = Buffer.from("conflicting revision");
  const save = (body: Buffer) => storeImportedFile({ id: "stable", boardId: "a", name: "sample.txt", mime: "text/plain", body, uploadedBy: "ada", createdAt: 1, archivedAt: null });
  assert.deepEqual(await Promise.all([save(first), save(retry)]), [{ created: true }, { created: false }]);
  checkArchive(first, ["stable"]);
  assert.equal(existsSync(join(data, "files", createHash("sha256").update(retry).digest("hex"))), false);
});
