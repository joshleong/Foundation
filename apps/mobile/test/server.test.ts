import { test } from "node:test";
import assert from "node:assert/strict";
import { readAnswer } from "../src/server.ts";

const HOST = "192.168.1.20:4410";
// what GET /api/server answers anyone (apps/server/src/network.ts serverInfo)
const says = { name: "Foundation", version: "0.3.0", kind: "network", you: "network", serves: ["grids", "files", "chat"], signIn: { google: false, invite: true, email: false }, secure: false };

test("a Foundation server is read in its own words", () => {
  assert.deepEqual(readAnswer({ status: 200, body: JSON.stringify(says) }, HOST), { ok: true, says: { name: "Foundation", version: "0.3.0", kind: "network", you: "network", invite: true } });
});

test("anything else that answers is not a Foundation", () => {
  for (const body of ["<!doctype html><title>Router</title>", "{}", "[]", "null", JSON.stringify({ ...says, name: "Other" }), JSON.stringify({ ...says, kind: "cloud" }), JSON.stringify({ ...says, signIn: null })]) {
    const r = readAnswer({ status: 200, body }, HOST);
    assert.ok(!r.ok && r.why === "not-foundation", body);
    assert.equal(r.says, `${HOST} answered, but not as a Foundation server.`);
  }
  // a redirect is never followed, so a private address cannot hand the check to another one
  assert.equal(readAnswer({ status: 302, body: "" }, HOST).ok, false);
  assert.equal(readAnswer({ status: 404, body: JSON.stringify({ error: "Not found" }) }, HOST).ok, false);
});

test("a Foundation that refuses the name it was asked by says so itself", () => {
  const error = "This server doesn't answer to “office.example.ts.net:4410”. Open Foundation at its own address, or add that name to FOUNDATION_HOSTS.";
  assert.deepEqual(readAnswer({ status: 421, body: JSON.stringify({ error }) }, "office.example.ts.net:4410"), { ok: false, why: "refused", says: error });
});

test("no answer, and an address that is not private from here, are told apart", () => {
  const down = readAnswer({ failed: "unreachable" }, HOST);
  assert.ok(!down.ok && down.why === "unreachable");
  assert.match(down.says, /did not answer/);
  const pub = readAnswer({ failed: "not-private" }, "office.example.ts.net");
  assert.ok(!pub.ok && pub.why === "not-private");
  assert.match(pub.says, /your own network/);
});
