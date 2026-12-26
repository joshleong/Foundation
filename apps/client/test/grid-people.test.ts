import assert from "node:assert/strict";
import { test } from "node:test";
import { addressesIn, couldAdd, whoSees, type Account } from "../src/shell/gridPeopleLogic";

const a = (name: string, account: Account["account"]): Account => ({ name, email: `${name.toLowerCase()}@example.com`, color: "#123456", account });
const accounts = [a("Zed", "member"), a("Ada", "admin"), a("Moe", "member"), a("Boz", "admin")];

test("admins come first whether or not they are listed, and are shown once", () => {
  const seen = whoSees({ restricted: true, members: ["ADA@example.com", "zed@example.com", "moe@example.com"] }, accounts, "Ada@Example.com");
  assert.deepEqual(seen.map((p) => [p.name, p.standing, p.you]), [["Ada", "admin", true], ["Boz", "admin", false], ["Moe", "listed", false], ["Zed", "listed", false]]);
});

test("an address nobody has signed in with is shown as that address, never as a person", () => {
  const [, , p] = whoSees({ restricted: true, members: ["new@example.com"] }, accounts, "ada@example.com");
  assert.deepEqual([p.name, p.standing, p.color], ["new@example.com", "new", undefined]);
});

test("an empty list still shows the admins, who see it", () => {
  assert.deepEqual(whoSees({ restricted: true, members: [] }, accounts, "").map((p) => p.name), ["Ada", "Boz"]);
});

test("only accounts that are neither listed nor admins are offered", () => {
  assert.deepEqual(couldAdd({ restricted: true, members: ["Moe@example.com"] }, accounts).map((p) => p.name), ["Zed"]);
});

test("addresses are read from what is pasted, once each and in lower case; anything else is named", () => {
  assert.deepEqual(addressesIn(" Moe@Example.com, <zed@example.com>;moe@example.com\nnew@x.co "), { good: ["moe@example.com", "zed@example.com", "new@x.co"], bad: [] });
  assert.deepEqual(addressesIn("moe, @example.com zed@example"), { good: [], bad: ["moe", "@example.com", "zed@example"] });
  assert.deepEqual(addressesIn("  "), { good: [], bad: [] });
});
