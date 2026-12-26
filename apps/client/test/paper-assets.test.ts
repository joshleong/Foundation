import assert from "node:assert/strict";
import { test } from "node:test";
import * as Y from "yjs";
import { boardMaps, putNote, type MediaDoc, type ObjectDoc } from "@foundation/protocol";
import { noteImages, paperAssets, paperRequests } from "../src/presentation/paperAssets";

const photo = "/files/f_0000000000000001";
const movie = "/files/f_0000000000000002";
const other = "/files/ff_example-3";
const base = { x: 0, y: 0, float: false, bornAt: 0, sectionId: "bench", w: 400, h: 300 };
const card = (id: string, src: string, media: MediaDoc["media"] = "image"): MediaDoc =>
  ({ ...base, id, name: id, kind: "media", media, src, autoplay: false, muted: false });

function board(...cards: ObjectDoc[]) {
  const doc = new Y.Doc();
  const { sections, objects } = boardMaps(doc);
  sections.set("bench", { id: "bench", name: "Bench", c0: 0, c1: 0, r0: 0, r1: 0 });
  for (const o of cards) objects.set(o.id, o);
  return { doc, sections, objects };
}

test("an original photo, a video and a video file panel can all be read without the recent uploads list", () => {
  const { doc, objects } = board(
    card("linked", photo), card("clip", movie, "video"),
    { ...base, id: "upload", name: "Upload", kind: "panel", panel: "file", fileId: other.slice(7), mime: "video/webm", ports: [] },
  );
  const { cards } = paperRequests(doc, [...objects.values()]);
  assert.deepEqual([...cards.values()].map((o) => [o.id, o.src, o.media]), [
    ["linked", photo, "image"], ["clip", movie, "video"], ["upload", other, "video"],
  ]);
  doc.destroy();
});

test("project imports and same-server thumbnails resolve to the original file only", () => {
  const host = "https://foundation.invalid";
  const imported = "/files/import_2026-12345";
  const { doc, objects } = board(
    card("still", host + imported + "?w=256"), card("motion", imported, "video"),
    card("foreign", host + ".other.invalid" + imported),
    card("other", host + "/api/me"), card("alias", host + "/files/../api/me"),
    card("query", imported + "?w=320&next=/api/me"),
  );
  const { cards } = paperRequests(doc, [...objects.values()], host);
  assert.deepEqual([...cards.values()].map(o => [o.id, o.src]), [["still", imported], ["motion", imported]]);
  doc.destroy();
});

test("only the active stack picture and visible synced cards can supply file addresses", () => {
  const { doc, sections, objects } = board(
    { ...card("stack", photo), stackAt: 1, stack: [{ name: "Top", src: other, w: 120, h: 200, fit: "contain" }] },
    card("sound", movie, "audio"), { ...card("embedded", movie, "video"), embed: { site: "youtube", id: "sample" } },
    { ...card("archived", photo), sectionId: "away" }, card("outside", photo),
    { ...base, id: "pdf", name: "PDF", kind: "panel", panel: "file", fileId: "f_0000000000000004", mime: "application/pdf", ports: [] },
  );
  sections.set("away", { ...sections.get("bench")!, id: "away", archived: true });
  const visible = [...objects.values()].filter((o) => o.id !== "outside");
  const { cards } = paperRequests(doc, [...visible, card("not-on-board", movie)]);
  assert.deepEqual([...cards.keys()], ["stack"]);
  assert.equal(cards.get("stack")?.src, other);
  assert.equal(cards.get("stack")?.fit, "contain");
  doc.destroy();
});

test("markdown only gets listed images on its own grid, even when a media card carries the same link", () => {
  const { doc, objects } = board(card("image", other));
  putNote(doc, { ...base, id: "note", kind: "note", name: "Note",
    text: `![Local](${photo}) ![Wrong](${other}) ![Video](${movie}) ![Offsite](https://external.invalid/sample.png)` });
  const { cards, notes } = paperRequests(doc, [...objects.values()]);
  assert.deepEqual([...cards.keys()], ["image"]);
  assert.deepEqual([...notes], [photo, other, movie]);
  const allowed = noteImages("main", notes, { files: [
    { board_id: "main", url: photo, mime: "image/png" }, { board_id: "other", url: other, mime: "image/png" },
    { board_id: "main", url: movie, mime: "video/mp4" }, { board_id: "main", url: "/files/ff_unused", mime: "image/png" },
  ] });
  assert.deepEqual([...allowed], [photo]);
  doc.destroy();
});

const settled = () => new Promise<void>((resolve) => setImmediate(resolve));
const payload = (type: string) => new Response("example", { headers: { "content-type": type } });

test("temporary original URLs survive unrelated edits and are released when the file leaves", async () => {
  const reads: string[] = [];
  let changes = 0;
  const opened = Promise.withResolvers<void>();
  const files = paperAssets(async (path, init) => {
    reads.push(path);
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    return payload(path === photo ? "image/jpeg" : "video/mp4");
  }, () => { if (++changes === 2) opened.resolve(); });
  files.sync(new Set([photo, movie]));
  files.sync(new Set([photo, movie]));
  await opened.promise;
  assert.equal(changes, 2);
  assert.deepEqual(reads, [photo, movie]);
  const pic = files.source(photo, "image")!;
  const film = files.source(movie, "video")!;
  assert.match(pic, /^blob:/);
  assert.match(film, /^blob:/);
  assert.equal(files.source(photo, "video"), undefined);
  files.sync(new Set([movie]));
  assert.equal(files.source(movie, "video"), film);
  assert.equal(files.source(photo, "image"), undefined);
  await assert.rejects(fetch(pic));
  files.failed(movie, film);
  assert.equal(files.source(movie, "video"), undefined);
  await assert.rejects(fetch(film));
  files.sync(new Set());
});

test("off-site, malformed and non-file URLs never reach an authenticated request", () => {
  const bad = ["https://external.invalid" + photo, "blob:other", "//external.invalid", photo + "?key=1",
    photo + "#test", "/files/../api/me", "/files/f_1", "/files/%2f", "/api/me", "data:text/html,example"];
  const { doc, objects } = board(...bad.map((url, i) => card(String(i), url)));
  assert.equal(paperRequests(doc, [...objects.values()]).cards.size, 0);
  const reads: string[] = [];
  paperAssets(async (path) => { reads.push(path); return payload("image/png"); }, () => {}).sync(new Set(bad));
  assert.deepEqual(reads, []);
  doc.destroy();
});

test("refusals, active content and replies arriving after cancellation yield no display URL", async () => {
  const redirected = payload("image/png");
  Object.defineProperty(redirected, "redirected", { value: true });
  for (const response of [new Response(null, { status: 403 }), redirected, payload("image/svg+xml"), payload("text/html"),
    payload("application/octet-stream"), new Response(null, { headers: { "content-type": "image/png" } })]) {
    let updates = 0;
    const files = paperAssets(async () => response, () => updates++);
    files.sync(new Set([photo]));
    await settled();
    assert.equal(updates, 0);
    assert.equal(files.source(photo, "image"), undefined);
    files.sync(new Set());
  }
  let signal: AbortSignal | null | undefined;
  let updates = 0;
  const files = paperAssets(async (_, init) => { signal = init.signal; return payload("video/webm"); }, () => updates++);
  files.sync(new Set([movie]));
  files.sync(new Set());
  await settled();
  assert.equal(signal?.aborted, true);
  assert.equal(updates, 0);
});
