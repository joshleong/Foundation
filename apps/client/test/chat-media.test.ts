/** ChatForm's media without a page (src/chat/mediaLogic.ts): a clip's length in words, and finding a file. */

import { test } from "node:test";
import assert from "node:assert/strict";
import type { ChatFileEntry } from "@foundation/protocol";
import { clockOf, findFiles } from "../src/chat/mediaLogic.ts";
import { tooBigBefore, uploadFailure } from "../src/chat/serverLogic.ts";

const entry = (name: string, mime: string, by: string): ChatFileEntry => ({ file: { id: name, name, mime, size: 1 }, message: "m", seq: 1, author: { kind: "person", id: by, name: by }, createdAt: 0 });

test("a clip's length", () => assert.deepEqual([0, 0.4, 7.6, 75, 3661].map(clockOf), ["0:00", "0:00", "0:08", "1:15", "1:01:01"]));

test("a file is found by its name, who sent it and its kind, every word of what was typed", () => {
  const files = [entry("bracket rev C.pdf", "application/pdf", "Ada Lovelace"), entry("bracket.step", "application/octet-stream", "Kai Moreno"), entry("IMG_0042.jpg", "image/jpeg", "Kai Moreno"), entry("note.webm", "audio/webm", "Ada Lovelace")];
  const names = (q: string) => findFiles(files, q).map((x) => x.file.name);
  assert.equal(names("").length, 4);
  assert.deepEqual(names("bracket"), ["bracket rev C.pdf", "bracket.step"]);
  assert.deepEqual(names("BRACKET pdf"), ["bracket rev C.pdf"]);
  assert.deepEqual(names("kai picture"), ["IMG_0042.jpg"]);
  assert.deepEqual(names("voice"), ["note.webm"]);
  assert.deepEqual(names("bracket video"), []);
  // a GIF is a picture, not a photo
  const moving = entry("dance.gif", "image/gif", "Kai Moreno");
  assert.deepEqual(["photo", "picture", "gif"].map((q) => findFiles([files[2], moving], q).length), [1, 2, 1]);
});

test("a file over the limit is refused in words that name the limit and its own size", () => {
  const f = { name: "assembly.mov", size: 60 * 1024 * 1024 };
  assert.match(tooBigBefore(f, 4 * 1024 * 1024, "the team's server")!, /up to 4 MB, and this one is 60 MB/);
  assert.match(uploadFailure(f, 413, { error: "at most 4 MB a file" }, "the team's server"), /up to 4 MB/);
});
