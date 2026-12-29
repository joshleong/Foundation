/**
 * Send's rail (send/model.ts, docs/send.md): a device is shown with a person's name only when its
 * fingerprint is registered with the server, never from what the network says; this device never
 * lists itself; a tailnet peer appears only where no device answered; unencrypted devices can't be
 * sent to.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { describeItems, groupDevices, isAddress, lookLine, matching, probesFor, upsertTransfer, type Device, type TailnetPeer, type TeamDevice, type Transfer } from "../src/send/model.ts";

const NOW = 1_800_000_000_000;
const fp = (c: string) => c.repeat(64);
const device = (c: string, patch: Partial<Device> = {}): Device => ({ fingerprint: fp(c), alias: `Device ${c}`, deviceModel: null, deviceType: "desktop", foundation: "0.3.0", addr: `192.168.1.${c.charCodeAt(0) % 200}:53317`, foundBy: "multicast", encrypted: true, lastSeen: NOW - 1000, ...patch });
const team = (c: string, patch: Partial<TeamDevice> = {}): TeamDevice => ({ fingerprint: fp(c), alias: `Team ${c}`, deviceType: "mobile", port: 53317, addresses: ["100.64.0.9"], owner: { id: "u-kai", name: "Kai", color: "#123456" }, mine: false, updatedAt: NOW, ...patch });

test("a device's owner comes from the team's list, never from the network", () => {
  // the network says it is "Josh's iPhone"; nobody registered it: it is Nearby, under its own name, with no owner
  const g = groupDevices([device("a", { alias: "Josh's iPhone", deviceType: "mobile" })], [], [], null, NOW);
  assert.equal(g.nearby.length, 1);
  assert.equal(g.nearby[0].owner, null);
  assert.equal(g.yours.length + g.team.length, 0);
  // registered by Kai: it is Kai's, with the name Kai gave it
  const r = groupDevices([device("a", { alias: "Josh's iPhone" })], [team("a", { alias: "Kai's phone" })], [], null, NOW);
  assert.equal(r.nearby.length, 0);
  assert.equal(r.team[0].name, "Kai's phone");
  assert.equal(r.team[0].owner?.name, "Kai");
  assert.equal(r.team[0].ready, true);
});

test("your own registered devices come first, apart from the team's", () => {
  const g = groupDevices([device("a"), device("b")], [team("a", { mine: true, alias: "My laptop" }), team("b")], [], null, NOW);
  assert.deepEqual(g.yours.map((c) => c.name), ["My laptop"]);
  assert.deepEqual(g.team.map((c) => c.name), ["Team b"]);
});

test("this device never lists itself", () => {
  const g = groupDevices([device("a"), device("s")], [team("s", { mine: true })], [], fp("s"), NOW);
  assert.deepEqual([...g.yours, ...g.team, ...g.nearby].map((c) => c.key), [fp("a")]);
});

test("a registered device not seen lately can't be sent to, and says when it was seen", () => {
  const old = groupDevices([device("a", { lastSeen: NOW - 3 * 3600_000 })], [team("a")], [], null, NOW).team[0];
  assert.equal(old.ready, false);
  assert.match(old.note, /seen 3 h ago/);
  const never = groupDevices([], [team("a")], [], null, NOW).team[0];
  assert.equal(never.ready, false);
  assert.equal(never.fingerprint, null);
  assert.equal(never.note, "not reachable now");
});

test("an unencrypted LocalSend device is listed and can't be sent to", () => {
  const c = groupDevices([device("a", { encrypted: false, foundation: null })], [], [], null, NOW).nearby[0];
  assert.equal(c.ready, false);
  assert.equal(c.note, "not encrypted");
});

test("a tailnet peer shows only where no device answered at its address", () => {
  const peers: TailnetPeer[] = [
    { isSelf: false, name: "office-pc", dns: "office-pc.tail.ts.net", os: "windows", online: true, ip: "100.64.0.5" },
    { isSelf: false, name: "kai-iphone", dns: null, os: "iOS", online: false, ip: "100.64.0.6" },
  ];
  const g = groupDevices([device("a", { addr: "100.64.0.5:53317", foundBy: "tailnet" })], [], peers, null, NOW);
  assert.deepEqual(g.tailnet.map((c) => c.name), ["kai-iphone"]);
  assert.equal(g.tailnet[0].deviceType, "mobile");
  assert.equal(g.tailnet[0].note, "on your tailnet · offline");
  assert.equal(g.nearby[0].note, "Foundation · over Tailscale");
});

test("Look around probes the team's addresses and the online tailnet peers, once each, never this device", () => {
  const probes = probesFor(
    [team("a", { addresses: ["192.168.1.4", "100.64.0.5"], port: 53318 }), team("s", { addresses: ["10.0.0.1"] })],
    [
      { isSelf: false, name: "x", dns: null, os: null, online: true, ip: "100.64.0.7" },
      { isSelf: false, name: "y", dns: null, os: null, online: false, ip: "100.64.0.8" },
      { isSelf: true, name: "me", dns: null, os: null, online: true, ip: "100.64.0.1" },
    ],
    fp("s"),
  );
  assert.deepEqual(probes, [
    { ip: "192.168.1.4", port: 53318, foundBy: "known" },
    { ip: "100.64.0.5", port: 53318, foundBy: "known" },
    { ip: "100.64.0.7", port: 53317, foundBy: "tailnet" },
  ]);
});

test("a transfer's items read as a person would say them", () => {
  const it = (mime: string, text: string | null = null) => ({ id: mime + Math.random(), name: "x", size: 1, mime, text, saved: null });
  assert.equal(describeItems([it("image/jpeg"), it("image/png"), it("image/heic")]), "3 photos");
  assert.equal(describeItems([it("text/plain", "hi")]), "some words");
  assert.equal(describeItems([it("application/pdf"), it("video/mp4"), it("text/plain", "x")]), "a video, a file and some words");
});

test("events replace a transfer's older copy, newest first", () => {
  const t = (id: string, at: number, state: Transfer["state"]): Transfer => ({ id, direction: "in", peer: { fingerprint: fp("a"), alias: "A", deviceType: "desktop" }, items: [], state, sent: 0, total: 0, error: null, savedTo: [], at });
  const list = upsertTransfer(upsertTransfer(upsertTransfer([], t("1", 1, "asking")), t("2", 2, "asking")), t("1", 1, "done"));
  assert.deepEqual(list.map((x) => [x.id, x.state]), [["2", "asking"], ["1", "done"]]);
});

test("nearby, Foundation comes before other apps", () => {
  const g = groupDevices([device("a", { alias: "A phone", foundation: null }), device("z", { alias: "Workshop PC" }), device("k", { alias: "Kai's laptop" })], [], [], null, NOW);
  assert.deepEqual(g.nearby.map((c) => [c.name, c.foundation]), [["Kai's laptop", true], ["Workshop PC", true], ["A phone", false]]);
});

test("what is typed picks among the devices, by name or by whose they are", () => {
  const g = groupDevices([device("a"), device("w", { alias: "Workshop PC" }), device("p", { alias: "Pixel" })], [team("a", { alias: "Phone" })], [], null, NOW);
  const names = (typed: string) => Object.values(matching(g, typed)).flat().map((c) => c.name);
  assert.deepEqual(names(" WORK "), ["Workshop PC"]);
  assert.deepEqual(names("kai"), ["Phone"]);
  assert.deepEqual(names("nobody"), []);
  assert.equal(matching(g, "  "), g);
});

test("an address is an IP or a computer's name, with or without a port, and nothing with a path", () => {
  for (const yes of ["192.168.1.7", "192.168.1.7:53318", "workshop-pc", "workshop.tailb45fad.ts.net", " nuc "]) assert.equal(isAddress(yes), true, yes);
  for (const no of ["", "Kai's laptop", "two words", "http://192.168.1.7", "nuc/", "-x", "nuc:123456"]) assert.equal(isAddress(no), false, no);
});

test("the search says only what it did", () => {
  const look = (asked: number, networks = ["192.168.1.0/24"]) => ({ asked, of: 253, networks });
  assert.equal(lookLine(null, true, 0, false), "Searching…");
  assert.equal(lookLine(look(12), true, 1, false), "Searching 192.168.1.x: 12 of 253");
  assert.equal(lookLine(look(12, ["192.168.1.0/24", "10.0.0.0/24"]), true, 0, false), "Searching 2 networks: 12 of 253");
  assert.equal(lookLine(look(253), true, 0, true), "Waiting for the last answers");
  assert.equal(lookLine(look(253), false, 1, true), "1 device here now");
  // nothing found is never "no devices": one with its Receive off can't be seen
  assert.match(lookLine(look(253), false, 0, true), /^Nothing answered\..*turn on its Receive/);
  assert.match(lookLine(null, false, 0, false), /where its Receive is on/);
});
