/**
 * Sign-ins the built-in browser remembers (2026-12-10; browsersignins.ts, hostbrowser.ts). In the real browser found on
 * this computer, against two stand-in sites on *.localhost (an app whose sign-in page offers "Sign in with Acme", and
 * Acme's own sign-in, which sets a cookie that lasts only until the browser closes):
 *
 *  - a person signs in on Acme's page: their socket is asked whether to remember it, with the name and never the
 *    password; nothing is kept until they say yes; then it is kept sealed (the database never holds the password);
 *  - the browser stops and starts again: Acme's session comes back (kept sealed in its work folder);
 *  - with no session left: the app's "Sign in with Acme" is pressed and Acme's page filled in and sent by the browser,
 *    and the person is told; a wrong password is tried three times at most, then the person is told to sign in;
 *  - forgotten: nothing is filled any more.
 * Skipped where there is no browser.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket, WebSocketServer } from "ws";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-signins-"));
process.env.FOUNDATION_WORK_DIR = mkdtempSync(join(tmpdir(), "foundation-signins-work-"));
process.env.FOUNDATION_STARTER_DIR = "";
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";
process.env.FOUNDATION_BROWSER_HOME = "about:blank";

const { closeBoards, createBoardRow } = await import("../src/boards.ts");
const auth = await import("../src/auth.ts");
const { all } = await import("../src/db.ts");
const { handleUpgrade } = await import("../src/sockets.ts");
const hb = await import("../src/hostbrowser.ts");
const signins = await import("../src/browsersignins.ts");

const boss = auth.upsertUser("boss@formindustries.com", "Boss");
const board = createBoardRow("Sign-ins");
const PASSWORD = "test-pass-1";
let password = PASSWORD;

async function listen(s: Server): Promise<number> {
  for (let i = 0; i < 40; i++) {
    const port = 15000 + Math.floor(Math.random() * 40000);
    const ok = await new Promise<boolean>((done) => {
      s.once("error", () => done(false));
      s.listen(port, "127.0.0.1", () => done(true));
    });
    if (ok) return (s.address() as AddressInfo).port;
  }
  throw new Error("no free port");
}

let server: Server;
let app: Server;
let acme: Server;
let base = "";
let appUrl = "";
let acmeUrl = "";
const page = (title: string, body: string) => `<!doctype html><title>${title}</title><body>${body}</body>`;
before(async () => {
  const wss = new WebSocketServer({ noServer: true });
  server = createServer((_req, res) => res.writeHead(404).end());
  server.on("upgrade", (req, socket, head) => handleUpgrade(wss, req, socket, head));
  base = `ws://127.0.0.1:${await listen(server)}`;
  acme = createServer((req, res) => {
    const signedIn = /(^|; )acme=ada/.test(req.headers.cookie ?? "");
    if (req.method === "POST" && req.url === "/signin") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const f = new URLSearchParams(body);
        if (f.get("email") === "ada@example.com" && f.get("password") === password) {
          // a cookie with no expiry: it lasts until the browser closes
          res.writeHead(302, { "set-cookie": "acme=ada; Path=/; HttpOnly", location: "/home" }).end();
        } else res.writeHead(200, { "content-type": "text/html" }).end(page("Acme sign in", `<p>Wrong password</p><form method=post action=/signin><input type=email name=email><input type=password name=password><button type=submit>Sign in</button></form>`));
      });
      return;
    }
    res.writeHead(200, { "content-type": "text/html" });
    if (req.url === "/home") return void res.end(signedIn ? page("Acme home", "<h1>Signed in as ada@example.com</h1>") : page("Acme sign in", `<form method=post action=/signin><input type=email name=email><input type=password name=password><button type=submit>Sign in</button></form>`));
    res.end(page("Acme sign in", `<form method=post action=/signin><input type=email name=email><input type=password name=password><button type=submit>Sign in</button></form>`));
  });
  app = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(page("Parts · sign in", `<h1>Parts</h1><a href="${acmeUrl}/signin">Sign in with Acme</a>`));
  });
  acmeUrl = `http://id.acme.localhost:${await listen(acme)}`;
  appUrl = `http://parts.app.localhost:${await listen(app)}`;
});
after(async () => {
  await hb.stopHostBrowser();
  server?.close();
  app?.close();
  acme?.close();
  closeBoards();
});

type FakeReq = Parameters<typeof hb.requestHostBrowser>[0];
const cookieOf = (userId: string) => ({ headers: { cookie: `foundation_session=${auth.createSession(userId)}` }, url: "/api/host-browser", query: new URLSearchParams(), params: {} }) as unknown as FakeReq;
const until = async (ok: () => boolean, what: string, ms = 30_000) => {
  const t0 = Date.now();
  while (!ok()) {
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 40));
  }
};

/** a person's socket on the card's page; what it hears; and a way to close it and wait for the browser to stop */
async function openCard(url: string) {
  const k = hb.requestHostBrowser(cookieOf(boss.id), hb.cardPageOf({ board, card: "pnl_parts", url }));
  const ws = await new Promise<WebSocket>((done, no) => {
    const s = new WebSocket(`${base}/host/browser/${k.id}?key=${encodeURIComponent(k.key)}`);
    s.once("open", () => done(s));
    s.once("error", no);
  });
  const heard: Array<Record<string, any>> = [];
  const raw: string[] = [];
  ws.on("message", (m, binary) => {
    if (binary) return;
    raw.push(String(m));
    heard.push(JSON.parse(String(m)));
  });
  await until(() => heard.some((x) => x.t === "hello"), "hello");
  ws.send(JSON.stringify({ t: "size", w: 800, h: 500, dpr: 1 }));
  const title = () => heard.filter((x) => x.t === "tabs").at(-1)?.tabs.find((t: { id: string }) => t.id === heard.filter((x) => x.t === "tabs").at(-1)?.at)?.title as string | undefined;
  const close = async () => {
    ws.close();
    // stop() clears the current run before the asynchronous cookie save and
    // browser exit. Don't read the sealed file until shutdown has finished.
    await until(() => !hb.hostBrowserRunning() && !hb._browserProcessAlive(), "browser shutdown", 10_000);
  };
  return { ws, heard, raw, title, close };
}

const found = hb.findBrowser();

test("a site's address is its last two labels; its word is the first of them", () => {
  assert.equal(signins.siteOfUrl("https://oauth.onshape.com/oauth/authorize"), "onshape.com");
  assert.equal(signins.siteOfUrl("https://partform.apps.normallab.co/login"), "normallab.co");
  assert.equal(signins.siteOfUrl("http://127.0.0.1:4410/"), "127.0.0.1");
  assert.equal(signins.siteOfUrl("file:///c:/x"), "");
  assert.equal(signins.siteWord("onshape.com"), "onshape");
});

test("a page left alone loads again; one in use, loading, asking or elsewhere doesn't", () => {
  const card = { url: "https://partform.apps.normallab.co/" };
  const t = { loading: false, url: "https://partform.apps.normallab.co/parts", card, loadedAt: 0, inputAt: 0 };
  assert.equal(hb.reloadDue(t, 600_000, false, 600_000), true);
  assert.equal(hb.reloadDue({ ...t, inputAt: 300_000 }, 600_000, false, 600_000), false, "someone used it 5 minutes ago");
  assert.equal(hb.reloadDue({ ...t, loading: true }, 600_000, false, 600_000), false);
  assert.equal(hb.reloadDue({ ...t, dialog: {} }, 600_000, false, 600_000), false);
  assert.equal(hb.reloadDue(t, 600_000, true, 600_000), false, "an agent is driving");
  assert.equal(hb.reloadDue({ ...t, url: "https://oauth.onshape.com/signin" }, 600_000, false, 600_000), false, "at a sign-in elsewhere");
});

test("the real browser: a sign-in remembered on a yes, sealed; its session kept across a restart; filled in when asked; forgotten", { skip: found ? false : "no Edge, Chrome or Chromium on this computer", timeout: 180_000 }, async () => {
  // 1 · signing in by hand on Acme's page: asked to remember, with the name only
  let c = await openCard(`${acmeUrl}/signin`);
  try {
    await until(() => c.title() === "Acme sign in", "Acme's sign-in page");
    await hb._evaluateForTest(`(() => { const f = document.forms[0]; f.email.value = "ada@example.com"; f.password.value = ${JSON.stringify(PASSWORD)}; f.requestSubmit(); })()`);
    await until(() => c.heard.some((x) => x.t === "signin.offer"), "the offer");
    const o = c.heard.find((x) => x.t === "signin.offer")!;
    assert.deepEqual([o.site, o.user], ["acme.localhost", "ada@example.com"]);
    assert.ok(!c.raw.some((m) => m.includes(PASSWORD)), "the password never reaches a socket");
    assert.deepEqual(signins.rememberedSignIns(), [], "nothing kept before the yes");
    await until(() => c.title() === "Acme home", "signed in");
    c.ws.send(JSON.stringify({ t: "signin.remember", id: o.id, accept: true }));
    await until(() => c.heard.some((x) => x.t === "signins" && x.list.length === 1), "the list");
    assert.deepEqual(c.heard.filter((x) => x.t === "signins").at(-1)!.list, [{ site: "acme.localhost", user: "ada@example.com" }]);
    const rows = all<{ site: string; username: string; sealed: string }>("select site, username, sealed from host_browser_signins");
    assert.equal(rows.length, 1);
    assert.ok(!rows[0].sealed.includes(PASSWORD), "sealed, not the password");
    signins._forgetCacheForTest();
    assert.equal(signins.signInFor("acme.localhost")?.password, PASSWORD, "unsealed from the database");
    const audits = all<{ action: string; target: string }>("select action, target from audit_log where action like 'browser.signin.%'");
    assert.deepEqual(audits.map((a) => ({ ...a })), [{ action: "browser.signin.remember", target: "acme.localhost:ada@example.com" }]);
  } finally {
    await c.close();
  }
  const kept = join(process.env.FOUNDATION_WORK_DIR!, "host-browser", "foundation-sessions.sealed");
  assert.ok(existsSync(kept), "its sessions kept as it stopped");
  assert.ok(!readFileSync(kept, "utf8").includes("acme"), "sealed");

  // 2 · started again: Acme's session (a cookie that lasts until the browser closes) is back
  c = await openCard(`${acmeUrl}/home`);
  try {
    await until(() => c.title() === "Acme home", "still signed in after a restart");
  } finally {
    await c.close();
  }

  // 3 · no session left: the app's "Sign in with Acme" is pressed, Acme's page filled and sent, and the person told
  rmSync(kept);
  c = await openCard(`${appUrl}/`);
  try {
    await until(() => c.title() === "Acme home", "signed in by the browser", 45_000);
    await until(() => c.heard.some((x) => x.t === "note" && /Signed in to acme\.localhost as ada@example\.com/.test(x.text)), "the note");
    assert.ok(!c.heard.some((x) => x.t === "signin.offer"), "its own fill is not offered back");
  } finally {
    await c.close();
  }

  // 4 · the password changed at Acme: tried three times at most, then the person is told to sign in
  rmSync(kept, { force: true });
  password = "changed-pass-2";
  c = await openCard(`${acmeUrl}/signin`);
  try {
    await until(() => c.heard.some((x) => x.t === "note" && x.bad && /tried 3 times/.test(x.text)), "the stuck note", 90_000);
  } finally {
    await c.close();
  }

  // 5 · forgotten: nothing is filled any more
  password = PASSWORD;
  rmSync(kept, { force: true });
  c = await openCard(`${acmeUrl}/signin`);
  try {
    await until(() => c.title() === "Acme sign in", "the sign-in page");
    c.ws.send(JSON.stringify({ t: "signin.forget", site: "acme.localhost" }));
    await until(() => c.heard.some((x) => x.t === "signins" && x.list.length === 0), "forgotten");
    assert.deepEqual(signins.rememberedSignIns(), []);
    await new Promise((r) => setTimeout(r, 3000));
    assert.equal(c.title(), "Acme sign in", "left for the person");
  } finally {
    await c.close();
  }
});
