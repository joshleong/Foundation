/**
 * What a server says of itself, in words (src/server/where.ts): a server's Details.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { peopleNow, servesLine, upSince } from "../src/server/where.ts";

test("since when it's up, how many are here, what it serves", () => {
  const start = new Date(2026, 10, 20, 9, 14).getTime();
  assert.equal(upSince(start, start + 30_000), "since 09:14 · just now");
  assert.equal(upSince(start, start + 25 * 60_000), "since 09:14 · 25 min");
  assert.equal(upSince(start, start + 3 * 3600_000), "since 09:14 · 3 h");
  assert.match(upSince(start, start + 3 * 86400_000), /^since \S+ \d+ 09:14 · 3 days$/);
  assert.equal(peopleNow(0), "no one");
  assert.equal(peopleNow(1), "1 person");
  assert.equal(peopleNow(4), "4 people");
  assert.equal(servesLine(["grids", "files", "chat"]), "Grids, files and ChatForm.");
});

test("the server's code older than the app's: an earlier release, or fewer commits since the same one", async () => {
  const { serverOlder } = await import("../src/server/where.ts");
  assert.match(serverOlder("v0.3.50-2-gaaaa1111", "v0.3.58-0-gbbbb2222")!.words, /older code than this app \(v0\.3\.50 \+2, the app is v0\.3\.58\)/);
  assert.ok(serverOlder("v0.3.58-1-gaaaa1111", "v0.3.58-4-gbbbb2222"));
  // the same code, newer, or side by side: nothing to say
  assert.equal(serverOlder("v0.3.58-4-gbbbb2222", "v0.3.58-4-gbbbb2222"), null);
  assert.equal(serverOlder("v0.3.58-4-gbbbb2222", "v0.3.58-4-gbbbb2222-dirty"), null);
  assert.equal(serverOlder("v0.3.59-0-gcccc3333", "v0.3.58-4-gbbbb2222"), null);
  assert.equal(serverOlder("v0.3.58-4-gcccc3333", "v0.3.58-4-gbbbb2222"), null);
  // either doesn't say
  assert.equal(serverOlder(null, "v0.3.58-4-gbbbb2222"), null);
  assert.equal(serverOlder("v0.3.58-4-gbbbb2222", "bbbb2222"), null);
});
