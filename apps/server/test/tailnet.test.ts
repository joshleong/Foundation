/** Remote desktops on the tailnet (tailnet.ts): who may list and pick a peer, that only a tailnet address is ever
 *  dialled, that the card is the server's projection, and that the screen relays bytes both ways untouched. */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventEmitter } from "node:events";
import { Readable, Duplex } from "node:stream";
import type { IncomingMessage } from "node:http";
import type { Req } from "../src/http.ts";
import { boardMaps, appendSection, type PanelDoc } from "@foundation/protocol";

const home = mkdtempSync(join(tmpdir(), "foundation-tailnet-"));
process.env.FOUNDATION_ROOT = home;
process.env.FOUNDATION_DATA_DIR = join(home, "data");
process.env.FOUNDATION_ADMIN_EMAILS = "boss@example.test";
process.env.FOUNDATION_SERVICE_TOKEN = "s".repeat(40);
const auth = await import("../src/auth.ts");
const { editBoard, getBoard, closeBoards } = await import("../src/boards.ts");
const { setBoardRole } = await import("../src/roles.ts");
const { Router, HttpError } = await import("../src/http.ts");
const { registerVmRoutes } = await import("../src/vmroutes.ts");
const { localOnlyRefusal } = await import("../src/network.ts");
const { tailnetIo, isTailnetAddress, readTailnet, attachRemoteScreen, closeWith, knock } = await import("../src/tailnet.ts");
const { one } = await import("../src/db.ts");

const boss = auth.upsertUser("boss@example.test", "Boss");
const viewer = auth.upsertUser("viewer@example.test", "Viewer");
setBoardRole(boss, "tn", viewer.id, "viewer");
const cookie = `foundation_session=${auth.createSession(boss.id)}`;
const viewerCookie = `foundation_session=${auth.createSession(viewer.id)}`;
const agent = auth.createSession(boss.id, 100000, "agent");
editBoard("tn", "test", (doc) => {
  const sec = appendSection(doc, "Remotes");
  for (const id of ["r1", "r2", "r3"]) boardMaps(doc).objects.set(id, { id, kind: "panel", panel: "machine", sectionId: sec.id, name: "Remote desktop", x: 0, y: 0, w: 960, h: 680, float: false, bornAt: 1, ports: [], machine: { name: "remote", state: "absent", wantRemote: true } } as PanelDoc);
});

let status: string | null = JSON.stringify({
  BackendState: "Running",
  MagicDNSSuffix: "tail0.ts.net",
  Self: { ID: "self", HostName: "OFFICE", DNSName: "office.tail0.ts.net." },
  Peer: {
    a: { ID: "nStudio111CNTRL", HostName: "Toro’s Mac Studio", DNSName: "toros-mac-studio.tail0.ts.net.", OS: "macOS", Online: true, TailscaleIPs: ["100.119.0.3", "fd7a:115c:a1e0::4d33:4"] },
    b: { ID: "nLaptop111CNTRL", HostName: "Josh’s MacBook Pro", DNSName: "joshs-macbook-pro.tail0.ts.net.", OS: "macOS", Online: false, TailscaleIPs: ["100.105.80.118"] },
    // a peer whose "address" isn't a tailnet one: it is never dialled
    c: { ID: "nEvil1111CNTRL", HostName: "printer", DNSName: "printer.tail0.ts.net.", OS: "linux", Online: true, TailscaleIPs: ["192.168.1.10", "127.0.0.1"] },
  },
});
tailnetIo.status = async () => status;

const router = new Router();
registerVmRoutes(router);
const call = async (method: string, path: string, headers: Record<string, string> = { cookie }, body?: object) => {
  const url = new URL(`http://local${path}`);
  const route = router.match(method, url.pathname);
  assert.ok(route, `${method} ${path} is a route`);
  const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), { method, headers: { host: "localhost", ...headers }, url: url.pathname, query: url.searchParams, params: route.params, socket: { remoteAddress: "127.0.0.1" } }) as unknown as Req;
  try {
    return { status: 200, body: (await route.handler(req, {} as never)) as any };
  } catch (e) {
    return { status: e instanceof HttpError ? e.status : 500, body: { error: (e as Error).message } };
  }
};
const card = (id: string) => boardMaps(getBoard("tn").doc).objects.get(id) as PanelDoc;

test("only tailnet addresses count", () => {
  for (const ip of ["100.64.0.1", "100.119.0.3", "100.127.255.254", "fd7a:115c:a1e0::4d33:4"]) assert.ok(isTailnetAddress(ip), ip);
  for (const ip of ["100.63.255.255", "100.128.0.1", "127.0.0.1", "192.168.1.10", "10.0.0.1", "::1", "fd00::1", "example.com", ""]) assert.ok(!isTailnetAddress(ip), ip);
});

test("peers: online first, never this computer, non-tailnet addresses dropped; honest when Tailscale is missing or down", async () => {
  const net = await readTailnet();
  assert.equal(net.available, true);
  assert.deepEqual(net.peers.map((p) => p.name), ["printer", "Toro’s Mac Studio", "Josh’s MacBook Pro"]);
  assert.deepEqual(net.peers.find((p) => p.name === "printer")!.ips, []);
  assert.equal(net.peers[1].dns, "toros-mac-studio.tail0.ts.net");
  assert.ok(!net.peers.some((p) => p.id === "self"));
  const keep = status;
  status = null;
  assert.match((await readTailnet()).note, /isn't installed/);
  status = JSON.stringify({ BackendState: "NeedsLogin" });
  assert.match((await readTailnet()).note, /needslogin/);
  status = keep;
});

test("listing and picking: a person who can edit; agents, viewers and the service token refused", async () => {
  assert.equal((await call("GET", "/api/tailnet/peers")).body.peers.length, 3);
  assert.equal((await call("GET", "/api/tailnet/peers", { authorization: `Bearer ${agent}` })).status, 403);
  assert.equal((await call("GET", "/api/tailnet/peers", { authorization: `Bearer ${"s".repeat(40)}` })).status, 403);
  const pick = { peer: "nStudio111CNTRL", request_id: "pick-r1-0001" };
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/configure", { cookie: viewerCookie }, pick)).status, 403);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/configure", { authorization: `Bearer ${agent}` }, pick)).status, 403);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/configure", { cookie }, { ...pick, request_id: undefined })).status, 400);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/configure", { cookie }, { ...pick, port: 22 })).status, 400);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/configure", { cookie }, { ...pick, peer: "nobody" })).status, 404);
  const ok = await call("POST", "/api/boards/tn/remotes/r1/configure", { cookie }, pick);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.remote.state, "online");
  assert.equal(ok.body.remote.port, 5900);
  // the card is the server's projection: the peer's name, no setup intent, nothing about its address
  const c = card("r1");
  assert.equal(c.remote?.name, "Toro’s Mac Studio");
  assert.equal(c.name, "Toro’s Mac Studio");
  assert.equal(c.machine, undefined);
  assert.ok(!JSON.stringify(c).includes("100.119.0.3"));
  // request_id is idempotent; a second pick for the same card is refused
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/configure", { cookie }, pick)).status, 200);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/configure", { cookie }, { ...pick, request_id: "pick-r1-0002" })).status, 409);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r2/configure", { cookie }, pick)).status, 409);
  assert.equal(one<{ n: number }>("select count(*) n from remote_desktops")!.n, 1);
});

test("status follows Tailscale: offline, then gone", async () => {
  await call("POST", "/api/boards/tn/remotes/r2/configure", { cookie }, { peer: "nLaptop111CNTRL", request_id: "pick-r2-0001", port: 5901 });
  assert.equal(card("r2").remote?.state, "offline");
  const keep = status;
  const s = JSON.parse(status!);
  delete s.Peer.b;
  status = JSON.stringify(s);
  assert.equal((await call("GET", "/api/boards/tn/remotes/r2")).body.remote.state, "gone");
  status = keep;
});

test("every remote door is this computer's only", () => {
  const away = { method: "GET", headers: { host: "192.168.1.5:4410" }, socket: { remoteAddress: "192.168.1.9" } } as unknown as IncomingMessage;
  assert.match(localOnlyRefusal(away, "/api/tailnet/peers") ?? "", /tailnet/);
  assert.match(localOnlyRefusal({ ...away, method: "POST" } as IncomingMessage, "/api/boards/tn/remotes/r1/configure") ?? "", /tailnet/);
  assert.match(localOnlyRefusal(away, "/api/boards/tn/remotes/r1") ?? "", /tailnet/);
});

class FakeWs extends EventEmitter {
  readyState = 1;
  bufferedAmount = 0;
  sent: Buffer[] = [];
  closed?: { code: number; reason: string };
  send(b: Buffer) { this.sent.push(Buffer.from(b)); }
  close(code: number, reason: string) {
    assert.ok(Buffer.byteLength(reason) <= 123, "a close reason fits");
    this.closed = { code, reason };
    this.readyState = 3;
    this.emit("close");
  }
}
class FakePeer extends Duplex {
  got: Buffer[] = [];
  _read() {}
  _write(b: Buffer, _e: string, done: () => void) { this.got.push(Buffer.from(b)); done(); }
}
const tick = () => new Promise((r) => setTimeout(r, 5));

test("the screen dials the tailnet address Tailscale gives now and relays both ways", async () => {
  const dialled: Array<[string, number]> = [];
  const peer = new FakePeer();
  tailnetIo.connect = ((host: string, port: number) => { dialled.push([host, port]); setImmediate(() => peer.emit("connect")); return peer; }) as never;
  const ws = new FakeWs();
  const done = attachRemoteScreen("tn", "r1", ws as never, boss);
  ws.emit("message", Buffer.from("RFB 003.008\n")); // sent while Tailscale is asked: held, then passed on
  await done;
  await tick();
  assert.deepEqual(dialled, [["100.119.0.3", 5900]]);
  peer.push(Buffer.from("RFB 003.889\n"));
  ws.emit("message", Buffer.from([1, 2, 3]));
  await tick();
  assert.equal(Buffer.concat(ws.sent).toString(), "RFB 003.889\n");
  assert.deepEqual(Buffer.concat(peer.got), Buffer.concat([Buffer.from("RFB 003.008\n"), Buffer.from([1, 2, 3])]));
  // removing the card closes its screen
  editBoard("tn", "test", (doc) => boardMaps(doc).objects.delete("r1"));
  await tick();
  assert.equal(ws.closed?.code, 4004);
});

test("an offline peer, a refused port and a non-tailnet address are words, never a dial elsewhere", async () => {
  const dialled: string[] = [];
  tailnetIo.connect = ((host: string) => { dialled.push(host); const p = new FakePeer(); setImmediate(() => p.emit("error", Object.assign(new Error("refused"), { code: "ECONNREFUSED" }))); return p; }) as never;
  const offline = new FakeWs();
  await attachRemoteScreen("tn", "r2", offline as never, boss);
  assert.match(offline.closed!.reason, /offline/);
  // a third card on the "printer", whose only addresses aren't the tailnet's
  await call("POST", "/api/boards/tn/remotes/r3/configure", { cookie }, { peer: "nEvil1111CNTRL", request_id: "pick-r3-0001" });
  const evil = new FakeWs();
  await attachRemoteScreen("tn", "r3", evil as never, boss);
  assert.match(evil.closed!.reason, /no tailnet address/);
  assert.deepEqual(dialled, []);
  // a long name and a refused port still make a close reason that fits
  const long = new FakeWs();
  closeWith(long as never, 4004, `${"Ü".repeat(80)} isn't sharing its screen`);
  assert.ok(long.closed);
});

test("forget needs confirm and puts the card back to picking", async () => {
  assert.equal((await call("POST", "/api/boards/tn/remotes/r2/forget", { cookie }, {})).status, 400);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r2/forget", { cookie }, { confirm: true })).status, 200);
  assert.equal(card("r2").remote, undefined);
  assert.equal(card("r2").machine?.wantRemote, true);
  assert.equal((await call("GET", "/api/boards/tn/remotes/r2")).status, 404);
});

test("which computers can be opened: a knock on the screen port, read by its greeting, only on tailnet addresses, only by a person here", async () => {
  const keep = status;
  const keepConnect = tailnetIo.connect;
  status = JSON.stringify({
    BackendState: "Running",
    Self: { ID: "self", HostName: "OFFICE", DNSName: "office.tail0.ts.net.", TailscaleIPs: ["100.87.0.1"] },
    Peer: {
      a: { ID: "nStudio", HostName: "Studio", DNSName: "studio.tail0.ts.net.", OS: "macOS", Online: true, TailscaleIPs: ["100.119.0.3"] },
      b: { ID: "nPc", HostName: "PC", DNSName: "pc.tail0.ts.net.", OS: "windows", Online: true, TailscaleIPs: ["100.70.0.2"] },
      c: { ID: "nLaptop", HostName: "Laptop", DNSName: "laptop.tail0.ts.net.", OS: "macOS", Online: false, TailscaleIPs: ["100.105.0.4"] },
      d: { ID: "nPhone", HostName: "localhost", DNSName: "ada-iphone.tail0.ts.net.", OS: "iOS", Online: true, TailscaleIPs: ["100.123.0.5"] },
      e: { ID: "nEvil", HostName: "printer", DNSName: "printer.tail0.ts.net.", OS: "linux", Online: true, TailscaleIPs: ["192.168.1.10"] },
    },
  });
  const dialled: string[] = [];
  // the Studio greets as VNC; the PC answers on Remote Desktop's port only; this computer refuses
  tailnetIo.connect = ((host: string, port: number) => {
    dialled.push(`${host}:${port}`);
    const p = new FakePeer();
    setImmediate(() => {
      if (host === "100.119.0.3" && port === 5900) { p.emit("connect"); p.emit("data", Buffer.from("RFB 003.889\n")); }
      else if (host === "100.70.0.2" && port === 3389) p.emit("connect");
      else p.emit("error", Object.assign(new Error("refused"), { code: "ECONNREFUSED" }));
    });
    return p;
  }) as never;
  try {
    const r = await call("GET", "/api/tailnet/screens");
    assert.equal(r.status, 200);
    assert.equal(r.body.available, true);
    const state = (id: string) => r.body.peers[id].state;
    assert.equal(state("nStudio"), "ready");
    assert.equal(state("nPc"), "rdp");
    assert.match(r.body.peers.nPc.note, /TigerVNC/);
    assert.equal(state("nLaptop"), "offline");
    assert.equal(state("nPhone"), "phone");
    assert.ok((await readTailnet()).peers.some((p) => p.id === "nPhone" && p.name === "ada-iphone"), "a phone that calls itself localhost is named by its tailnet name");
    assert.equal(state("nEvil"), "off");
    assert.equal(r.body.self.state, "off");
    // nothing but tailnet addresses was knocked on, and an offline computer or a phone not at all
    assert.ok(dialled.every((d) => isTailnetAddress(d.slice(0, d.lastIndexOf(":")))), dialled.join(" "));
    assert.ok(!dialled.some((d) => d.startsWith("100.105.0.4") || d.startsWith("100.123.0.5")));
    assert.equal(await knock("127.0.0.1", 5900), "closed");
    assert.ok(!dialled.includes("127.0.0.1:5900"));
    // agents, viewers' agents and other computers get nothing
    assert.equal((await call("GET", "/api/tailnet/screens", { authorization: `Bearer ${agent}` })).status, 403);
    const away = { method: "GET", headers: { host: "192.168.1.5:4410" }, socket: { remoteAddress: "192.168.1.9" } } as unknown as IncomingMessage;
    assert.match(localOnlyRefusal(away, "/api/tailnet/screens") ?? "", /tailnet/);
  } finally {
    status = keep;
    tailnetIo.connect = keepConnect;
  }
});

after(() => closeBoards());
