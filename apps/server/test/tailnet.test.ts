/** JetKVMs on the tailnet (tailnet.ts): who may list, pick and open one, that only a tailnet address is ever asked,
 *  that the card is the server's projection, and that Open gives Tailscale's address for the JetKVM, never the card's. */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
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
const { tailnetIo, isTailnetAddress, readTailnet, askKvm } = await import("../src/tailnet.ts");
const { one, run } = await import("../src/db.ts");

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
    a: { ID: "nKvm11111CNTRL", HostName: "jetkvm", DNSName: "jetkvm.tail0.ts.net.", OS: "linux", Online: true, TailscaleIPs: ["100.119.0.3", "fd7a:115c:a1e0::4d33:4"] },
    b: { ID: "nStudio111CNTRL", HostName: "Toro’s Mac Studio", DNSName: "toros-mac-studio.tail0.ts.net.", OS: "macOS", Online: true, TailscaleIPs: ["100.105.80.118"] },
    // a peer whose "address" isn't a tailnet one: it is never asked
    c: { ID: "nEvil1111CNTRL", HostName: "printer", DNSName: "printer.tail0.ts.net.", OS: "linux", Online: true, TailscaleIPs: ["192.168.1.10", "127.0.0.1"] },
    d: { ID: "nKvm22222CNTRL", HostName: "jetkvm-2", DNSName: "jetkvm-2.tail0.ts.net.", OS: "linux", Online: false, TailscaleIPs: ["100.100.0.9"] },
    e: { ID: "nPhone111CNTRL", HostName: "localhost", DNSName: "ada-iphone.tail0.ts.net.", OS: "iOS", Online: true, TailscaleIPs: ["100.123.0.5"] },
  },
});
tailnetIo.status = async () => status;
// the JetKVM answers its public /device/status; the Mac and the rest don't
const asked: string[] = [];
tailnetIo.deviceStatus = async (ip: string) => {
  asked.push(ip);
  if (ip === "100.119.0.3") return { isSetup: true, sku: "jetkvm-v2" };
  throw new Error("refused");
};
const setOnline = (key: string, online: boolean) => { const s = JSON.parse(status!); s.Peer[key].Online = online; status = JSON.stringify(s); };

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
  assert.deepEqual(net.peers.map((p) => p.name), ["ada-iphone", "jetkvm", "printer", "Toro’s Mac Studio", "jetkvm-2"]);
  assert.deepEqual(net.peers.find((p) => p.name === "printer")!.ips, []);
  assert.equal(net.peers[1].dns, "jetkvm.tail0.ts.net");
  assert.ok(!net.peers.some((p) => p.id === "self"));
  const keep = status;
  status = null;
  assert.match((await readTailnet()).note, /isn't installed/);
  status = JSON.stringify({ BackendState: "NeedsLogin" });
  assert.match((await readTailnet()).note, /needslogin/);
  status = keep;
});

test("listing and picking: a person who can edit; agents, viewers and the service token refused", async () => {
  const list = (await call("GET", "/api/boards/tn/remotes/jetkvm/peers")).body;
  assert.deepEqual(list.peers.filter((p: any) => p.kvm).map((p: any) => [p.name, p.kvm]), [["jetkvm", { setUp: true, sku: "jetkvm-v2" }]]);
  assert.equal(list.peers.length, 1);
  assert.equal((await call("GET", "/api/boards/tn/remotes/jetkvm/peers", { cookie: viewerCookie })).status, 403);
  assert.match(list.note, /1 JetKVM on the tailnet/);
  // only tailnet addresses were asked; an offline one and a phone not at all
  assert.ok(asked.length && asked.every(isTailnetAddress), asked.join(" "));
  assert.ok(!asked.includes("100.100.0.9") && !asked.includes("100.123.0.5"));
  assert.equal((await call("GET", "/api/boards/tn/remotes/jetkvm/peers", { authorization: `Bearer ${agent}` })).status, 403);
  assert.equal((await call("GET", "/api/boards/tn/remotes/jetkvm/peers", { authorization: `Bearer ${"s".repeat(40)}` })).status, 403);
  const pick = { peer: "nKvm11111CNTRL", request_id: "pick-r1-0001" };
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/configure", { cookie: viewerCookie }, pick)).status, 403);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/configure", { authorization: `Bearer ${agent}` }, pick)).status, 403);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/configure", { cookie }, { ...pick, request_id: undefined })).status, 400);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/configure", { cookie }, { ...pick, peer: "nStudio111CNTRL" })).status, 409, "a Mac isn't a JetKVM");
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/configure", { cookie }, { ...pick, peer: "nEvil1111CNTRL" })).status, 409, "no tailnet address: never asked");
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/configure", { cookie }, { ...pick, peer: "nKvm22222CNTRL" })).status, 409, "offline");
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/configure", { cookie }, { ...pick, peer: "nobody" })).status, 404);
  const configure = () => call("POST", "/api/boards/tn/remotes/r1/configure", { cookie }, pick);
  const [ok, retry] = await Promise.all([configure(), configure()]);
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.remote.state, "online");
  assert.equal(ok.body.remote.protocol, "jetkvm");
  assert.equal(ok.body.remote.setUp, true);
  // the card is the server's projection: the peer's name, no setup intent, nothing about its address
  const c = card("r1");
  assert.equal(c.remote?.name, "jetkvm");
  assert.equal(c.name, "jetkvm");
  assert.equal(c.machine, undefined);
  assert.ok(!JSON.stringify(c).includes("100.119.0.3"));
  // request_id is idempotent; a second pick for the same card is refused
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/configure", { cookie }, pick)).status, 200);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/configure", { cookie }, { ...pick, request_id: "pick-r1-0002" })).status, 409);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r2/configure", { cookie }, pick)).status, 409);
  assert.equal(one<{ n: number }>("select count(*) n from remote_desktops")!.n, 1);
});

test("status follows Tailscale: offline, then gone; a card from the VNC screens says it isn't a JetKVM", async () => {
  const keep = status;
  setOnline("a", false);
  assert.equal((await call("GET", "/api/boards/tn/remotes/r1")).body.remote.state, "offline");
  const s = JSON.parse(status!);
  delete s.Peer.a;
  status = JSON.stringify(s);
  assert.equal((await call("GET", "/api/boards/tn/remotes/r1")).body.remote.state, "gone");
  status = keep;
  assert.equal((await call("GET", "/api/boards/tn/remotes/r1")).body.remote.state, "online");
  // a row kept from before JetKVM: a Mac on its VNC port
  run("insert into remote_desktops (board_id,panel_id,request_id,node_id,name,dns,os,port,created_by,created_at) values ('tn','r2','old-vnc-0001','nStudio111CNTRL','Toro’s Mac Studio','toros-mac-studio.tail0.ts.net','macOS',5900,?,1)", boss.id);
  const old = (await call("GET", "/api/boards/tn/remotes/r2")).body.remote;
  assert.equal(old.state, "error");
  assert.match(old.detail, /isn't answering as a JetKVM/);
  assert.ok(!("port" in old));
});

test("every remote door is this computer's only", () => {
  const away = { method: "GET", headers: { host: "192.168.1.5:4410" }, socket: { remoteAddress: "192.168.1.9" } } as unknown as IncomingMessage;
  assert.match(localOnlyRefusal(away, "/api/boards/tn/remotes/jetkvm/peers") ?? "", /tailnet/);
  assert.match(localOnlyRefusal({ ...away, method: "POST" } as IncomingMessage, "/api/boards/tn/remotes/r1/configure") ?? "", /tailnet/);
  assert.match(localOnlyRefusal(away, "/api/boards/tn/remotes/r1") ?? "", /tailnet/);
  assert.match(localOnlyRefusal({ ...away, method: "POST" } as IncomingMessage, "/api/boards/tn/remotes/r1/open") ?? "", /tailnet/);
});

test("Open gives the JetKVM's address as Tailscale has it now, to a person who can edit, and audits it", async () => {
  // what a card claims is never read: the server's row and Tailscale decide
  editBoard("tn", "test", (doc) => { const m = boardMaps(doc); const p = m.objects.get("r1") as PanelDoc; m.objects.set("r1", { ...p, remote: { ...p.remote!, dns: "evil.example.com" } }); });
  const r = await call("POST", "/api/boards/tn/remotes/r1/open");
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.url, "http://jetkvm.tail0.ts.net/");
  assert.ok(one<{ n: number }>("select count(*) n from audit_log where action = 'remote.opened'")!.n >= 1);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/open", { cookie: viewerCookie })).status, 403);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/open", { authorization: `Bearer ${agent}` })).status, 403);
  const keep = status;
  // no MagicDNS name: its tailnet address
  const s = JSON.parse(status!);
  s.Peer.a.DNSName = "outside.example.com.";
  status = JSON.stringify(s);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/open")).body.url, "http://100.119.0.3/");
  s.Peer.a.TailscaleIPs = ["100.119.0.9"];
  status = JSON.stringify(s);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/open")).status, 409);
  s.Peer.a.TailscaleIPs = ["100.119.0.3"];
  s.Peer.a.DNSName = "";
  status = JSON.stringify(s);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r1/open")).body.url, "http://100.119.0.3/");
  status = keep;
  setOnline("a", false);
  const off = await call("POST", "/api/boards/tn/remotes/r1/open");
  assert.equal(off.status, 409);
  assert.match(off.body.error, /offline/);
  status = keep;
});

test("only a tailnet address is ever asked", async () => {
  asked.length = 0;
  assert.equal(await askKvm({ id: "x", name: "x", dns: "", os: "linux", online: true, ips: ["192.168.1.10"] }), undefined);
  assert.deepEqual(asked, []);
});

test("forget needs confirm and puts the card back to picking", async () => {
  assert.equal((await call("POST", "/api/boards/tn/remotes/r2/forget", { cookie }, {})).status, 400);
  assert.equal((await call("POST", "/api/boards/tn/remotes/r2/forget", { cookie }, { confirm: true })).status, 200);
  assert.equal(card("r2").remote, undefined);
  assert.equal(card("r2").machine?.wantRemote, true);
  assert.equal((await call("GET", "/api/boards/tn/remotes/r2")).status, 404);
});

after(() => closeBoards());
