import { test } from "node:test";
import assert from "node:assert/strict";
import { codeSignIn } from "../src/login/codeSignIn.ts";

test("the app signs in with the code and the press on any server that has that flow, however it says so", () => {
  // Foundation's own server says `flowform`; the shared server (apps/chatserver) says `app: true`
  assert.equal(codeSignIn(true, { flowform: { url: "https://flow.example" } }), true);
  assert.equal(codeSignIn(true, { app: true }), true);
  // a page on the server's own site uses the cookie: the plain link, as before
  assert.equal(codeSignIn(false, { flowform: { url: "https://flow.example" } }), false);
  assert.equal(codeSignIn(false, { app: true }), false);
  // a server that has no such flow, or has not answered yet
  assert.equal(codeSignIn(true, { app: false }), false);
  assert.equal(codeSignIn(true, {}), false);
  assert.equal(codeSignIn(true, null), false);
});
