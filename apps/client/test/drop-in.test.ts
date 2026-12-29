/**
 * Pictures brought to the clipboard (src/capture/dropIn.ts): what a drag may be, which address of a dragged piece of a
 * page is read, and that reading it says nothing about who reads.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mayBring, nameFor, pictureSrc, pictures } from "../src/capture/dropIn.ts";
import { CLIP_MIME } from "../src/capture/clip.ts";

test("a file, an address or a piece of a page may be a picture; words and the board's own clips are not", () => {
  for (const types of [["Files"], ["text/uri-list", "text/plain"], ["text/html"]]) assert.equal(mayBring(types), true, types.join());
  for (const types of [["text/plain"], [], [CLIP_MIME, "Files"]]) assert.equal(mayBring(types), false, types.join());
});

test("the picture is the one the page's piece names, before the link around it", () => {
  assert.equal(pictureSrc('<meta charset="utf-8"><a href="https://a.example/page"><img alt="x" src="https://a.example/p.png?w=2&amp;h=1"></a>', "https://a.example/page"), "https://a.example/p.png?w=2&h=1");
  assert.equal(pictureSrc("<img src='data:image/png;base64,AA=='>", ""), "data:image/png;base64,AA==");
  assert.equal(pictureSrc("", "# from a browser\r\nhttps://a.example/b.jpg\r\n"), "https://a.example/b.jpg");
});

test("only https and what the drag itself carries is ever read", () => {
  for (const address of ["http://192.168.1.1/x.png", "file:///etc/passwd", "javascript:alert(1)", "data:text/html,x", "ftp://a.example/x.png", ""]) assert.equal(pictureSrc("", address), null, address);
});

test("it is kept under its own name, or as a picture", () => {
  assert.equal(nameFor("https://a.example/shots/My%20frame.png?x=1"), "My frame.png");
  assert.equal(nameFor("https://a.example/bad%name.png"), "bad%name.png");
  assert.equal(nameFor("https://a.example/image?id=4"), "Picture");
  assert.equal(nameFor("data:image/png;base64,AA=="), "Picture");
});

test("an address is asked without cookies or where it came from, and an answer that is no picture is said", async (t) => {
  const asked: Array<[string, RequestInit]> = [];
  let type = "image/png";
  t.mock.method(globalThis, "fetch", async (src: string, init: RequestInit) => (asked.push([src, init]), new Response(new Blob(["x"], { type }))));
  const [got] = await pictures({ files: [], src: "https://a.example/p.png" });
  assert.deepEqual([got.name, got.type], ["p.png", "image/png"]);
  assert.deepEqual(asked, [["https://a.example/p.png", { credentials: "omit", referrerPolicy: "no-referrer" }]]);
  type = "text/html";
  await assert.rejects(pictures({ files: [], src: "https://a.example/p.png" }), /Copy the picture there, then paste it here/);
  // files that came are what is kept: nothing is asked for
  const file = new File(["x"], "a.png", { type: "image/png" });
  assert.deepEqual(await pictures({ files: [file], src: null }), [file]);
  assert.equal(asked.length, 2);
});
