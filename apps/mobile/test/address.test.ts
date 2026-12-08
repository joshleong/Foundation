import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseAddress } from "../src/address.ts";
import { forgetServer, rememberServer, usedServers } from "../src/servers.ts";

// the same table the Rust side reads (src-tauri/src/address.rs)
const cases: { accepted: { typed: string; origin: string; kind: string }[]; refused: { typed: string; why: string }[] } = JSON.parse(readFileSync(new URL("./address-cases.json", import.meta.url), "utf8"));

test("a private LAN address, a tailnet address and a network name are accepted, as an origin", () => {
  for (const c of cases.accepted) {
    const p = parseAddress(c.typed);
    assert.ok(p.ok, `${c.typed} was refused: ${p.ok ? "" : p.why}`);
    assert.equal(p.origin, c.origin, c.typed);
    assert.equal(p.kind, c.kind, c.typed);
  }
});

test("a public, loopback or link-local address is refused, with a sentence", () => {
  for (const c of cases.refused) {
    const p = parseAddress(c.typed);
    assert.ok(!p.ok, `${c.typed} was accepted`);
    assert.equal(p.why, c.why, c.typed);
    assert.match(p.says, /^[A-Z].*\.$/, c.typed);
  }
});

test("a public address is told what the app is for", () => {
  const p = parseAddress("https://foundation.example.com");
  assert.ok(!p.ok);
  assert.match(p.says, /your own network/);
});

function memory(start: Record<string, string> = {}) {
  const kept = new Map(Object.entries(start));
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), kept };
}

test("the servers this phone has used are addresses only, newest first, each once", () => {
  const store = memory();
  rememberServer(store, "http://192.168.1.20:4410");
  rememberServer(store, "http://office.example.ts.net:4410");
  assert.deepEqual(rememberServer(store, "http://192.168.1.20:4410"), ["http://192.168.1.20:4410", "http://office.example.ts.net:4410"]);
  assert.deepEqual(JSON.parse(store.kept.get("foundation-phone.servers")!), ["http://192.168.1.20:4410", "http://office.example.ts.net:4410"], "nothing but addresses is kept");
  assert.deepEqual(forgetServer(store, "http://192.168.1.20:4410"), ["http://office.example.ts.net:4410"]);
});

test("a stored list is read as untrusted: anything this phone would not accept today is dropped", () => {
  const store = memory({ "foundation-phone.servers": JSON.stringify(["http://192.168.1.20:4410", "https://foundation.example.com", "http://127.0.0.1:4410", 7, null, { origin: "x" }, "http://192.168.1.20:4410/"]) });
  assert.deepEqual(usedServers(store), ["http://192.168.1.20:4410"]);
  assert.deepEqual(usedServers(memory({ "foundation-phone.servers": "not json" })), []);
  assert.deepEqual(usedServers(memory({ "foundation-phone.servers": "{}" })), []);
});
