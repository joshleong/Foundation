/** Sharing this computer's own screen (screenshare.ts): what counts as ready, who may set it up, that only the
 *  pinned installer is ever run, that Windows' own prompt is the last word, and that no password passes through. */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import type { IncomingMessage } from "node:http";
import type { Req } from "../src/http.ts";

const home = mkdtempSync(join(tmpdir(), "foundation-screenshare-"));
process.env.FOUNDATION_ROOT = home;
process.env.FOUNDATION_DATA_DIR = join(home, "data");
process.env.FOUNDATION_ADMIN_EMAILS = "boss@example.test";
const auth = await import("../src/auth.ts");
const { closeBoards } = await import("../src/boards.ts");
const { Router, HttpError } = await import("../src/http.ts");
const { registerVmRoutes } = await import("../src/vmroutes.ts");
const { localOnlyRefusal } = await import("../src/network.ts");
const { tailnetIo } = await import("../src/tailnet.ts");
const { shareIo, shareState, shareScript, resetShare, TIGERVNC, SHARE_RULE } = await import("../src/screenshare.ts");
const { all } = await import("../src/db.ts");

const boss = auth.upsertUser("boss@example.test", "Boss");
const member = auth.upsertUser("member@example.test", "Member");
const cookie = `foundation_session=${auth.createSession(boss.id)}`;
const memberCookie = `foundation_session=${auth.createSession(member.id)}`;
const agent = auth.createSession(boss.id, 100000, "agent");

tailnetIo.status = async () => JSON.stringify({ BackendState: "Running", MagicDNSSuffix: "tail0.ts.net", Self: { ID: "self", HostName: "OFFICE", DNSName: "office.tail0.ts.net.", TailscaleIPs: ["100.70.0.9"] }, Peer: {} });

// this computer, as the fakes say it is
const pc = { installed: true, running: true, rule: true, onTailnet: "vnc", onLoopback: "closed" };
const elevated: string[] = [];
let exit = 0;
let result: object | null = { ok: true, detail: "", password: false };
let download = Buffer.from("not the installer");
shareIo.platform = () => "win32";
shareIo.serverExe = () => "C:\\Program Files\\TigerVNC server\\winvnc4.exe";
shareIo.exists = () => pc.installed;
shareIo.ask = async (cmd) => (cmd === "sc.exe" ? (pc.running ? "STATE : 4  RUNNING" : "STATE : 1  STOPPED") : pc.rule ? "RemoteIP: 100.64.0.0/10,fd7a:115c:a1e0::/48" : "");
shareIo.knock = (async () => pc.onTailnet) as never;
shareIo.greeting = (async () => pc.onLoopback) as never;
shareIo.fetch = async () => download;
shareIo.workDir = () => join(home, "work");
shareIo.elevate = async (script) => {
  elevated.push(script);
  const path = /Set-Content -LiteralPath '([^']+)'/.exec(script)![1];
  if (result) (await import("node:fs")).writeFileSync(path, "\uFEFF" + JSON.stringify(result));
  return exit;
};

const router = new Router();
registerVmRoutes(router);
const call = async (method: string, path: string, headers: Record<string, string> = { cookie }, body?: object) => {
  const route = router.match(method, path);
  assert.ok(route, `${method} ${path} is a route`);
  const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), { method, headers: { host: "localhost", ...headers }, url: path, query: new URLSearchParams(), params: route.params, socket: { remoteAddress: "127.0.0.1" } }) as unknown as Req;
  try {
    return { status: 200, body: (await route.handler(req, {} as never)) as any };
  } catch (e) {
    return { status: e instanceof HttpError ? e.status : 500, body: { error: (e as Error).message } };
  }
};
const settled = async () => {
  for (let i = 0; i < 200; i++) {
    const s = (await call("GET", "/api/tailnet/share")).body.setup.state;
    if (s !== "fetching" && s !== "asking") return;
    await new Promise((r) => setTimeout(r, 5));
  }
};
const rid = (n: number) => `share-req-${n}`;

test("ready only when it answers the tailnet, not loopback, behind the firewall rule", () => {
  const base = { platform: "win32" as const, tailnetIp: "100.70.0.9", installed: true, running: true, greetsTailnet: true, greetsLoopback: false, rule: true };
  assert.equal(shareState(base).state, "ready");
  assert.equal(shareState({ ...base, greetsLoopback: true }).state, "exposed");
  assert.equal(shareState({ ...base, rule: false }).state, "blocked");
  assert.equal(shareState({ ...base, running: false }).state, "stopped");
  assert.equal(shareState({ ...base, greetsTailnet: false }).state, "stopped");
  assert.equal(shareState({ ...base, installed: false }).state, "missing");
  assert.equal(shareState({ ...base, tailnetIp: undefined }).state, "no-tailnet");
  assert.equal(shareState({ ...base, platform: "darwin" }).state, "unsupported");
});

test("the state is this computer's, read by a person at it; agents and other computers get nothing", async () => {
  const r = await call("GET", "/api/tailnet/share");
  assert.equal(r.status, 200);
  assert.equal(r.body.state, "ready");
  assert.equal(r.body.name, "OFFICE");
  pc.onLoopback = "vnc";
  assert.equal((await call("GET", "/api/tailnet/share")).body.state, "exposed");
  pc.onLoopback = "closed";
  assert.equal((await call("GET", "/api/tailnet/share", { authorization: `Bearer ${agent}` })).status, 403);
  assert.equal((await call("POST", "/api/tailnet/share/setup", { authorization: `Bearer ${agent}` }, { request_id: rid(0) })).status, 403);
  const away = { method: "POST", headers: { host: "192.168.1.5:4410" }, socket: { remoteAddress: "192.168.1.9" } } as unknown as IncomingMessage;
  assert.match(localOnlyRefusal(away, "/api/tailnet/share/setup") ?? "", /tailnet/);
  assert.match(localOnlyRefusal({ ...away, method: "GET" } as IncomingMessage, "/api/tailnet/share") ?? "", /tailnet/);
});

test("set up: an admin's press, once per request, limited to the tailnet, with no password in it", async () => {
  resetShare();
  elevated.length = 0;
  assert.equal((await call("POST", "/api/tailnet/share/setup", { cookie: memberCookie }, { request_id: rid(1) })).status, 403);
  assert.equal((await call("POST", "/api/tailnet/share/setup", { cookie }, {})).status, 400);
  assert.equal(elevated.length, 0);
  const r = await call("POST", "/api/tailnet/share/setup", { cookie }, { request_id: rid(1) });
  assert.equal(r.status, 200);
  await settled();
  await call("POST", "/api/tailnet/share/setup", { cookie }, { request_id: rid(1) });
  await settled();
  assert.equal(elevated.length, 1, "the same request doesn't ask Windows twice");
  const script = elevated[0];
  assert.match(script, /Hosts -Value '\+100\.64\.0\.0\/10,\+fd7a:115c:a1e0::\/48,-'/);
  assert.match(script, /-RemoteAddress '100\.64\.0\.0\/10','fd7a:115c:a1e0::\/48'/);
  assert.ok(script.includes(SHARE_RULE));
  // the settings key is never recreated (that would drop a stored password), and no password is written
  assert.match(script, /if \(-not \(Test-Path \$key\)\) \{ New-Item/);
  assert.ok(!/Set-ItemProperty[^\n]*Password/i.test(script));
  const s = (await call("GET", "/api/tailnet/share")).body.setup;
  assert.equal(s.state, "done");
  assert.equal(s.password, "missing");
  const rows = all<{ action: string; actor_name: string; result: string | null }>("select action, actor_name, result from audit_log where action like 'screenshare.%' order by id");
  assert.deepEqual(rows.map((x) => [x.action, x.actor_name, x.result]), [["screenshare.setup", "Boss", null], ["screenshare.setup", "Boss", "ok"]]);
});

test("Windows' prompt is the last word: declined changes nothing, and a failed script says why", async () => {
  resetShare();
  elevated.length = 0;
  exit = 1223;
  result = null;
  await call("POST", "/api/tailnet/share/setup", { cookie }, { request_id: rid(2) });
  await settled();
  assert.equal((await call("GET", "/api/tailnet/share")).body.setup.state, "cancelled");
  exit = 1;
  result = { ok: false, detail: "Access is denied." };
  await call("POST", "/api/tailnet/share/setup", { cookie }, { request_id: rid(3) });
  await settled();
  const s = (await call("GET", "/api/tailnet/share")).body.setup;
  assert.equal(s.state, "failed");
  assert.match(s.detail, /Access is denied/);
  exit = 0;
  result = { ok: true, detail: "", password: true };
});

test("only the pinned installer is run: another file is refused before Windows is asked", async () => {
  resetShare();
  elevated.length = 0;
  pc.installed = false;
  try {
    await call("POST", "/api/tailnet/share/setup", { cookie }, { request_id: rid(4) });
    await settled();
    const s = (await call("GET", "/api/tailnet/share")).body.setup;
    assert.equal(s.state, "failed");
    assert.match(s.detail, /not the TigerVNC installer/);
    assert.equal(elevated.length, 0);
    assert.equal(createHash("sha256").update(download).digest("hex") === TIGERVNC.sha256, false);
    // the script checks the hash and the signature again, as an admin, on its own copy
    const script = shareScript({ installer: "C:\\x\\i.exe", result: "C:\\x\\r.json", openPassword: false });
    assert.ok(script.includes(`-ne '${TIGERVNC.sha256}'`));
    assert.match(script, /Get-AuthenticodeSignature -LiteralPath \$safe/);
    assert.match(script, /Start-Process -FilePath \$safe/);
    assert.ok(!script.includes("Start-Process -FilePath $installer"));
  } finally {
    pc.installed = true;
  }
});

test("the password step opens TigerVNC's own window", async () => {
  resetShare();
  elevated.length = 0;
  await call("POST", "/api/tailnet/share/setup", { cookie }, { request_id: rid(5), step: "password" });
  await settled();
  assert.match(elevated[0], /if \(\$true -or -not \$r\.password\) \{ Start-Process -FilePath \(Join-Path \$dir 'vncconfig\.exe'\) -ArgumentList '-service' \}/);
  assert.equal((await call("GET", "/api/tailnet/share")).body.setup.state, "done");
});

after(() => closeBoards());
