/**
 * Your team's devices (devices.ts, docs/send.md): a person registers their own device from their own
 * session, never an agent; whose it is comes from the session; a fingerprint has one owner; only
 * private and tailnet addresses are kept; viewers read nothing; removing needs confirm and is the
 * owner's alone.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { UserInfo } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-test-"));

const devices = await import("../src/devices.ts");
const { run } = await import("../src/db.ts");

const josh: UserInfo = { id: "u-josh", email: "josh@formindustries.com", name: "Josh", color: "#000", role: "admin" };
const kai: UserInfo = { id: "u-kai", email: "kai@formindustries.com", name: "Kai", color: "#000", role: "member" };
const vic: UserInfo = { id: "u-vic", email: "vic@formindustries.com", name: "Vic", color: "#000", role: "viewer" };
for (const u of [josh, kai, vic]) run("insert or ignore into users (id, email, name, color, role, created_at) values (?, ?, ?, ?, ?, ?)", u.id, u.email, u.name, u.color, u.role, Date.now());

const FP = "a".repeat(64);
const FP2 = "b".repeat(64);
const phone = { fingerprint: FP, alias: "Josh's iPhone", deviceType: "mobile", port: 53317, addresses: ["192.168.1.20", "100.101.102.103"] };

test("only a person registers a device; an agent's bearer is refused and nothing is written", () => {
  assert.throws(() => devices.registerDevice(josh, false, phone), /needs a person/);
  assert.equal(devices.listDevices(josh).devices.length, 0);
});

test("a person registers their own device; whose it is comes from the session, not the body", () => {
  const d = devices.registerDevice(josh, true, { ...phone, owner: "u-kai", userId: "u-kai" });
  assert.equal(d.owner.id, josh.id);
  assert.equal(d.owner.name, "Josh");
  assert.equal(d.alias, "Josh's iPhone");
  assert.equal(d.deviceType, "mobile");
  assert.deepEqual(d.addresses, ["192.168.1.20", "100.101.102.103"]);
  assert.equal(d.mine, true);
  // another member sees it, named, and not as theirs
  const seen = devices.listDevices(kai).devices.find((x) => x.fingerprint === FP)!;
  assert.equal(seen.owner.name, "Josh");
  assert.equal(seen.mine, false);
});

test("re-registering the same device updates it; someone else's fingerprint is refused", () => {
  devices.registerDevice(josh, true, { ...phone, alias: "Josh's phone", addresses: ["10.0.0.5"] });
  const d = devices.listDevices(josh).devices.find((x) => x.fingerprint === FP)!;
  assert.equal(d.alias, "Josh's phone");
  assert.deepEqual(d.addresses, ["10.0.0.5"]);
  assert.throws(() => devices.registerDevice(kai, true, { ...phone, alias: "Not Josh's" }), /registered to someone else/);
  assert.equal(devices.listDevices(kai).devices.find((x) => x.fingerprint === FP)!.alias, "Josh's phone");
});

test("only private and tailnet addresses are kept; the rest are dropped", () => {
  const d = devices.registerDevice(kai, true, {
    fingerprint: FP2,
    alias: "Kai's desktop",
    deviceType: "desktop",
    port: 53318,
    addresses: ["8.8.8.8", "127.0.0.1", "169.254.1.1", "172.16.4.2", "172.32.0.1", "100.63.0.1", "100.127.9.9", "192.168.0.300", "office-pc", "::1", 42, "10.1.2.3", "10.1.2.3"],
  });
  assert.deepEqual(d.addresses, ["172.16.4.2", "100.127.9.9", "10.1.2.3"]);
});

test("a malformed device is refused with a sentence", () => {
  assert.throws(() => devices.registerDevice(kai, true, { ...phone, fingerprint: "not-hex" }), /64 hex/);
  assert.throws(() => devices.registerDevice(kai, true, { ...phone, fingerprint: "c".repeat(64), port: 70000 }), /port/);
  assert.throws(() => devices.registerDevice(kai, true, { ...phone, fingerprint: "c".repeat(64), alias: " \u0007 " }), /needs a name/);
  // an unknown type is a desktop, as LocalSend reads one; a long name is cut, control characters go
  const d = devices.registerDevice(kai, true, { ...phone, fingerprint: "d".repeat(64), deviceType: "toaster", alias: `Kai\u0000's ${"x".repeat(200)}` });
  assert.equal(d.deviceType, "desktop");
  assert.equal(d.alias.length, 64);
  assert.ok(d.alias.startsWith("Kai's "));
});

test("a viewer reads nothing and registers nothing", () => {
  assert.throws(() => devices.listDevices(vic), /Viewers/);
  assert.throws(() => devices.registerDevice(vic, true, { ...phone, fingerprint: "e".repeat(64) }), /Viewers/);
});

test("removing needs a person, confirm, and the owner", () => {
  assert.throws(() => devices.removeDevice(josh, true, FP, {}), /confirm/);
  assert.throws(() => devices.removeDevice(josh, false, FP, { confirm: true }), /needs a person/);
  assert.throws(() => devices.removeDevice(kai, true, FP, { confirm: true }), /belongs to/);
  assert.deepEqual(devices.removeDevice(josh, true, FP.toUpperCase(), { confirm: true }), { removed: FP });
  assert.equal(devices.listDevices(josh).devices.some((x) => x.fingerprint === FP), false);
  assert.throws(() => devices.removeDevice(josh, true, FP, { confirm: true }), /No such device/);
});
