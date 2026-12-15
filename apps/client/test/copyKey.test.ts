import assert from "node:assert/strict";
import { test } from "node:test";
import { offlineCopyKey } from "../src/sync/copyKey";

const OWN = "http://localhost:4410";
const TEAM = "https://foundation-chatserver.vercel.app";

test("a grid's offline copy is its server's and its account's own", () => {
  // on the server the app was built for, the name is what it always was: nobody's copy or waiting edit is orphaned
  assert.equal(offlineCopyKey("company", OWN, OWN, "u_ada"), "company");
  assert.equal(offlineCopyKey("company", "", "", "u_ada"), "company");
  assert.equal(offlineCopyKey("company", OWN + "/", OWN, "u_ada"), "company");
  // every server has a `company` grid: on a chosen server it is another copy, never the computer's own
  const team = offlineCopyKey("company", TEAM, OWN, "u_ada");
  assert.notEqual(team, "company");
  assert.notEqual(team, offlineCopyKey("company", "https://foundation-office.tailb45fad.ts.net", OWN, "u_ada"), "nor another chosen server's");
  // nor another account's on the same device and server
  assert.notEqual(team, offlineCopyKey("company", TEAM, OWN, "u_kai"));
  // the same server said two ways is one copy; two grids on it are two
  assert.equal(team, offlineCopyKey("company", TEAM + "/", OWN, "u_ada"));
  assert.notEqual(team, offlineCopyKey("b_1", TEAM, OWN, "u_ada"));
  // no chosen-server name can be a grid's plain id on the computer's own server, whatever the ids are
  assert.ok(team.startsWith("@"));
  assert.notEqual(offlineCopyKey("x", TEAM, OWN, "a:b"), offlineCopyKey("b:x", TEAM, OWN, "a"));
});
