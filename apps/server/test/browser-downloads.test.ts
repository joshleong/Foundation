/**
 * A download in the built-in browser (browserdownloads.ts; Josh: "Yes, with a press"):
 *  - it is held, not kept: written only to the browser's holding folder, and not in any grid's files;
 *  - an agent sees it (its press says so, and browser_downloads lists it) but can't keep it;
 *  - a person's Keep stores it in the grid's files (archived, audited) and the held copy goes; a grid that isn't
 *    there takes nothing;
 *  - Throw away deletes it, a download over the limit is stopped, and only so many wait at once;
 *  - a page card answers for its own page's downloads only, and keeps them on its own grid, whatever it asks;
 *  - a CSV a page card exports is the card's data and is not held besides; one that can't be read as data is held, and
 *    so is a CSV exported where there is no card.
 * Driven through the real browser on this computer against a small site served here; skipped where there is none.
 */

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket, WebSocketServer } from "ws";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-test-"));
const WORK = mkdtempSync(join(tmpdir(), "foundation-test-work-"));
process.env.FOUNDATION_WORK_DIR = WORK;
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";
process.env.FOUNDATION_BROWSER_HOME = "about:blank";

const auth = await import("../src/auth.ts");
const { handleUpgrade } = await import("../src/sockets.ts");
const hb = await import("../src/hostbrowser.ts");
const { Downloads, downloadMime, downloadName, DOWNLOAD_MAX, HELD_AT_ONCE } = await import("../src/browserdownloads.ts");
const { runTool } = await import("../src/tools.ts");
const { closeBoards, ensureBoardRow } = await import("../src/boards.ts");
const { all, one, run } = await import("../src/db.ts");

const boss = auth.upsertUser("boss@formindustries.com", "Boss");
ensureBoardRow("company", "Form Industries");
ensureBoardRow("parts", "Parts");
const found = hb.findBrowser();

/** an STL a part might be: a header and one facet */
const STL = Buffer.concat([Buffer.alloc(80, 0x20), Buffer.from([1, 0, 0, 0]), Buffer.alloc(50, 0)]);

async function listen(s: Server): Promise<number> {
  for (let i = 0; i < 40; i++) {
    const port = 15100 + Math.floor(Math.random() * 20000);
    const ok = await new Promise<boolean>((done) => {
      s.once("error", () => done(false));
      s.listen(port, "127.0.0.1", () => done(true));
    });
    if (ok) return (s.address() as AddressInfo).port;
  }
  throw new Error("no free port");
}

let server: Server;
let site: Server;
let base = "";
let siteUrl = "";
before(async () => {
  const wss = new WebSocketServer({ noServer: true });
  server = createServer((_req, res) => res.writeHead(404).end());
  server.on("upgrade", (req, socket, head) => handleUpgrade(wss, req, socket, head));
  base = `ws://127.0.0.1:${await listen(server)}`;
  site = createServer((req, res) => {
    if (req.url?.startsWith("/fan-hub.stl")) {
      res.writeHead(200, { "content-type": "model/stl", "content-disposition": 'attachment; filename="Fan hub.stl"', "content-length": String(STL.length) });
      return res.end(STL);
    }
    if (req.url?.startsWith("/other.stl")) {
      res.writeHead(200, { "content-type": "model/stl", "content-disposition": 'attachment; filename="other.stl"' });
      return res.end(STL);
    }
    if (req.url?.startsWith("/once.csv")) {
      // the page's own read of it is refused: only the browser's download gets the file
      if (req.headers["sec-fetch-mode"] !== "navigate") return res.writeHead(403).end();
      res.writeHead(200, { "content-type": "text/csv", "content-disposition": 'attachment; filename="once.csv"' });
      return res.end("part,qty\nhub,1\n");
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><title>Parts</title><h1>Parts</h1><p><a href="/fan-hub.stl">Export Fan hub as STL</a></p><p><a href="/other.stl">Export another</a></p>
      <a id="popup" href="/other.stl" target="_blank">In its own tab</a><a id="once" href="/once.csv" download="once.csv">Once</a>
      <script>window.exportCsv = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["part,qty\\nhub,1\\nrim,2\\n"], { type: "text/csv" })); a.download = "bom.csv"; a.click(); URL.revokeObjectURL(a.href); };</script>`);
  });
  siteUrl = `http://127.0.0.1:${await listen(site)}`;
});
after(async () => {
  await hb.stopHostBrowser();
  closeBoards();
  server?.close();
  site?.close();
  server?.closeAllConnections();
  site?.closeAllConnections();
});

function open(path: string): Promise<WebSocket> {
  return new Promise((done, fail) => {
    const ws = new WebSocket(base + path);
    ws.once("open", () => done(ws));
    ws.once("unexpected-response", (_q, res) => fail(new Error(`socket refused: ${res.statusCode}`)));
  });
}

test("a name and a type for a download", () => {
  assert.equal(downloadName("Fan hub.stl"), "Fan hub.stl");
  assert.equal(downloadName("../../etc/passwd"), "passwd");
  assert.equal(downloadName("C:\\Users\\x\\part.stl"), "part.stl");
  assert.equal(downloadName("a\u0000b<>.stl"), "ab.stl");
  assert.equal(downloadName(""), "download");
  assert.equal(downloadName(".."), "download");
  assert.equal(downloadName(`${"x".repeat(300)}.stl`).length, 140);
  assert.match(downloadName(`${"x".repeat(300)}.stl`), /x\.stl$/);
  assert.equal(downloadMime("Fan hub.STL"), "model/stl");
  assert.equal(downloadMime("page.html"), "application/octet-stream", "nothing a browser would run is kept as itself");
});

/** a person's socket on the browser (or on a page card's own page), with what it has been told */
async function look(page?: { board: string; card: string; url: string }, who = boss) {
  const k = hb.openHostBrowser(who, page);
  const ws = await open(`/host/browser/${k.id}?key=${encodeURIComponent(k.key)}`);
  const got: Array<Record<string, any>> = [];
  ws.on("message", (raw, binary) => !binary && got.push(JSON.parse(String(raw))));
  const tabs = () => got.filter((m) => m.t === "tabs").at(-1);
  return {
    ws,
    got,
    tabs,
    say: (m: unknown) => ws.send(JSON.stringify(m)),
    downloads: (): Array<Record<string, any>> => got.filter((m) => m.t === "downloads").at(-1)?.list ?? [],
    on: (url: string) => Boolean(tabs()?.tabs.some((t: { id: string; url: string; loading: boolean }) => t.id === tabs()!.at && t.url === url && !t.loading)),
    until: async (ok: () => unknown, what: string, ms = 30_000) => {
      const t0 = Date.now();
      while (!ok()) {
        if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}; got ${JSON.stringify(got.slice(-4)).slice(0, 1200)}`);
        await new Promise((r) => setTimeout(r, 40));
      }
    },
  };
}
const filesNamed = (name: string) => all<{ id: string; board_id: string; mime: string; size: number }>("select id, board_id, mime, size from files where name = ?", name);

test("an agent's download is held until a person keeps it; then it's in the grid's files", { skip: found ? false : "no Edge, Chrome or Chromium on this computer", timeout: 120_000 }, async () => {
  process.env.FOUNDATION_BROWSER = found!.path;
  const { ws, got, say, until, tabs, downloads } = await look();
  try {
    await until(() => got.some((m) => m.t === "hello") && Boolean(tabs()?.at), "the browser");
    assert.deepEqual(got.find((m) => m.t === "downloads")?.list, [], "a new run has nothing held");
    say({ t: "size", w: 800, h: 600, dpr: 1 });
    say({ t: "nav", url: `${siteUrl}/` });
    await until(() => tabs()?.tabs.some((t: { url: string; loading: boolean }) => t.url === `${siteUrl}/` && !t.loading), "the page");
    say({ t: "agents", allow: true });
    await until(() => hb.agentsMayBrowse(), "the leave");

    // the agent presses the export: the press says a download began and that it waits for a person
    const ctx = { boardId: "company", actor: "Boss's agent", userId: boss.id };
    const page = (await runTool(ctx, "browser_read", {})) as { text: string };
    const ref = /\[(ref_\d+)\] link "Export Fan hub as STL"/.exec(page.text)![1];
    await runTool(ctx, "browser_click", { ref });
    await until(() => downloads().some((d) => d.name === "Fan hub.stl" && d.state === "held"), "the download, held");
    const held = downloads().find((d) => d.name === "Fan hub.stl")!;
    assert.equal(held.agent, "Boss's agent");
    assert.equal(held.from, new URL(siteUrl).host);
    assert.equal(held.total, STL.length);
    assert.equal(held.fileId, undefined);
    assert.ok(held.until > Date.now(), "and says how long it waits");

    // held: on the server's disk only in the holding folder, and in no grid's files
    const holding = join(WORK, "host-browser-downloads");
    const runs = readdirSync(holding);
    assert.equal(runs.length, 1);
    assert.equal(readdirSync(join(holding, runs[0])).length, 1);
    assert.equal(filesNamed("Fan hub.stl").length, 0);

    // the agent sees it, but has no way to keep it
    const seen = (await runTool(ctx, "browser_downloads", {})) as { downloads: Array<Record<string, any>>; note: string };
    assert.equal(seen.downloads[0].state, "held");
    assert.equal(seen.downloads[0].file_id, undefined);
    assert.match(seen.note, /a person must press Keep/);

    // the agent waits; the person keeps it meanwhile
    const waiting = runTool(ctx, "browser_downloads", { wait: 30 }) as Promise<{ downloads: Array<Record<string, any>> }>;
    say({ t: "download.keep", id: held.id, board: "company" });
    await until(() => downloads().some((d) => d.id === held.id && d.state === "kept"), "kept");
    const after = (await waiting).downloads.find((d) => d.id === held.id)!;
    assert.equal(after.state, "kept");
    const files = filesNamed("Fan hub.stl");
    assert.equal(files.length, 1);
    assert.equal(after.file_id, files[0].id);
    assert.equal(files[0].board_id, "company");
    assert.equal(files[0].mime, "model/stl");
    assert.equal(files[0].size, STL.length);
    await until(() => readdirSync(join(holding, runs[0])).length === 0, "the held copy goes");
    const row = one<{ action: string; actor_id: string; door: string }>("select action, actor_id, door from audit_log where action = 'browser.download.keep' order by id desc limit 1");
    assert.deepEqual({ ...row }, { action: "browser.download.keep", actor_id: boss.id, door: "socket" });
    // keeping it twice keeps nothing more
    say({ t: "download.keep", id: held.id, board: "company" });
    await until(() => got.some((m) => m.t === "note" && /already kept/.test(m.text)), "already kept");

    // asked from another grid, an agent isn't given the file's id
    const elsewhere = (await runTool({ ...ctx, boardId: "parts" }, "browser_downloads", {})) as { downloads: Array<Record<string, any>> };
    assert.equal(elsewhere.downloads.find((d) => d.id === held.id)!.file_id, undefined);

    // and add_cad takes it: a 3D card on the grid
    const card = await runTool(ctx, "add_cad", { file_id: after.file_id, name: "Fan hub" });
    assert.match(JSON.stringify(card), /pnl_/, "a card");

    // another one, thrown away: gone from the disk, never in the files
    say({ t: "nav", url: `${siteUrl}/other.stl` });
    await until(() => downloads().some((d) => d.name === "other.stl" && d.state === "held"), "the second download, held");
    const other = downloads().find((d) => d.name === "other.stl")!;
    assert.equal(other.agent, undefined, "a person's own download isn't an agent's");
    // a grid that isn't there takes nothing
    say({ t: "download.keep", id: other.id, board: "no-such-grid" });
    await until(() => got.some((m) => m.t === "note" && /which grid/.test(m.text)), "refused: no such grid");
    say({ t: "download.drop", id: other.id });
    await until(() => downloads().some((d) => d.id === other.id && d.state === "dropped"), "thrown away");
    await until(() => readdirSync(join(holding, runs[0])).length === 0, "deleted");
    assert.equal(filesNamed("other.stl").length, 0);
  } finally {
    ws.close();
    await hb.stopHostBrowser();
    delete process.env.FOUNDATION_BROWSER;
  }
  // the browser gone: its holding folder goes with it
  await new Promise((r) => setTimeout(r, 3300));
  const left = existsSync(join(WORK, "host-browser-downloads")) ? readdirSync(join(WORK, "host-browser-downloads")) : [];
  assert.deepEqual(left, []);
});

test("a page card's downloads are its own, and a CSV it exports is data or held, never both", { skip: found ? false : "no Edge, Chrome or Chromium on this computer", timeout: 120_000 }, async () => {
  process.env.FOUNDATION_BROWSER = found!.path;
  const card = await look({ board: "parts", card: "pnl_a", url: `${siteUrl}/a` });
  const next = await look({ board: "company", card: "pnl_b", url: `${siteUrl}/b` });
  try {
    await card.until(() => card.on(`${siteUrl}/a`), "the card's page");
    await next.until(() => next.on(`${siteUrl}/b`), "the other card's page");
    const holding = join(WORK, "host-browser-downloads");
    const onDisk = () => readdirSync(holding).flatMap((d) => readdirSync(join(holding, d)));

    // a CSV the page can read is the card's data: its download is never shown, and nothing of it stays on the disk
    await hb._evaluateForTest("exportCsv()");
    await card.until(() => card.got.some((m) => m.t === "blocked" && m.kept && m.name === "bom.csv"), "the CSV, kept as data");
    await card.until(() => onDisk().length === 0, "nothing held");
    await new Promise((r) => setTimeout(r, 800));
    assert.deepEqual(card.got.filter((m) => m.t === "downloads").flatMap((m) => m.list), [], "not held besides");
    assert.ok(!next.got.some((m) => m.t === "blocked"), "another card isn't told to make a table of it");
    const tables = await hb.readCardTables({ board: "parts", card: "pnl_a" }, { userId: boss.id, person: true });
    assert.ok("tables" in tables && tables.tables.some((t) => t.title === "bom.csv" && t.rows.length === 2), JSON.stringify(tables).slice(0, 400));

    // one the page can't read as data is held instead of lost
    await hb._evaluateForTest('document.getElementById("once").click()');
    await card.until(() => card.downloads().some((d) => d.name === "once.csv" && d.state === "held"), "the unreadable CSV, held");
    assert.equal(card.got.filter((m) => m.t === "blocked").length, 1);

    // a page it opened only to download is still the card's; the other card is told nothing and can't answer for it
    const at = (await hb._evaluateForTest('(() => { const b = document.getElementById("popup").getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()')) as { x: number; y: number };
    for (const kind of ["down", "up"]) card.say({ t: "mouse", kind, ...at, button: 0, buttons: kind === "down" ? 1 : 0, clicks: 1 });
    await card.until(() => card.downloads().some((d) => d.name === "other.stl" && d.state === "held"), "the popup's download, held");
    assert.deepEqual(next.downloads(), []);
    const stl = card.downloads().find((d) => d.name === "other.stl")!;
    next.say({ t: "download.keep", id: stl.id, board: "company" });
    next.say({ t: "download.drop", id: stl.id });
    await next.until(() => next.got.filter((m) => m.t === "note" && /isn't here any more/.test(m.text)).length === 2, "refused, twice");
    assert.equal(card.downloads().find((d) => d.id === stl.id)!.state, "held");

    // kept on the card's own grid, whatever grid the ask names; pressed twice at once, kept once
    card.say({ t: "download.keep", id: stl.id, board: "company" });
    card.say({ t: "download.keep", id: stl.id, board: "company" });
    await card.until(() => card.downloads().some((d) => d.id === stl.id && d.state === "kept"), "kept");
    assert.deepEqual(filesNamed("other.stl").map((f) => f.board_id), ["parts"]);
    assert.equal(all("select id from audit_log where action = 'browser.download.keep' and board_id = 'parts'").length, 1);

    // the right to keep is their role as it is now, not as it was when they opened the browser
    const once = card.downloads().find((d) => d.name === "once.csv")!;
    run("update users set role = 'viewer' where id = ?", boss.id);
    card.say({ t: "download.keep", id: once.id });
    await card.until(() => card.got.some((m) => m.t === "note" && /View only/.test(m.text)), "a viewer's Keep, refused");
    run("update users set role = 'admin' where id = ?", boss.id);
    assert.equal(card.downloads().find((d) => d.id === once.id)!.state, "held");
    assert.equal(filesNamed("once.csv").length, 0);
  } finally {
    card.ws.close();
    next.ws.close();
    await hb.stopHostBrowser();
  }

  // where there is no card the CSV has nowhere to go as data: it is held
  const tool = await look();
  try {
    await tool.until(() => tool.tabs()?.at, "the browser again");
    tool.say({ t: "nav", url: `${siteUrl}/` });
    await tool.until(() => tool.on(`${siteUrl}/`), "the page");
    await hb._evaluateForTest("exportCsv()");
    await tool.until(() => tool.downloads().some((d) => d.name === "bom.csv" && d.state === "held"), "the CSV, held");
    assert.ok(!tool.got.some((m) => m.t === "blocked"));
  } finally {
    tool.ws.close();
    await hb.stopHostBrowser();
    delete process.env.FOUNDATION_BROWSER;
  }
});

test("too big, too many, and a name that isn't an id", () => {
  const canceled: string[] = [];
  const d = new Downloads((guid) => canceled.push(guid), () => {});
  const everyone = () => true;
  const begin = (n: number, name = `part-${n}.stl`) => d.begins({ guid: `guid-0000-${n}`, url: "https://cad.example/x", suggestedFilename: name }, {});
  begin(1);
  d.moves({ guid: "guid-0000-1", receivedBytes: 10, totalBytes: DOWNLOAD_MAX + 1, state: "inProgress" });
  assert.equal(d.list(everyone)[0].state, "failed");
  assert.deepEqual(canceled, ["guid-0000-1"]);
  // a server that doesn't say how big it is: stopped once it passes the limit
  begin(2);
  d.moves({ guid: "guid-0000-2", receivedBytes: DOWNLOAD_MAX + 1, totalBytes: 0, state: "inProgress" });
  assert.equal(canceled.length, 2);
  // the browser's id is the held file's name on disk: anything else is not taken
  d.begins({ guid: "../../../etc/passwd", url: "https://cad.example/x", suggestedFilename: "x" }, {});
  assert.equal(d.list(everyone).length, 2);
  for (let i = 0; i < HELD_AT_ONCE + 1; i++) begin(10 + i);
  assert.equal(d.list(everyone).filter((x) => x.state === "coming").length, HELD_AT_ONCE);
  assert.match(d.list(everyone).at(-1)!.note!, /keep or throw away some first/);
  assert.equal(canceled.length, 3);
  d.end();
  assert.ok(d.list(everyone).every((x) => x.state === "failed" || x.state === "dropped"));
  assert.equal(existsSync(d.dir), false);
});

test("one nobody keeps goes when its time runs out, and its file with it", async (t) => {
  const { HOLD_MS } = await import("../src/browserdownloads.ts");
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  const d = new Downloads(() => {}, () => {});
  const everyone = () => true;
  d.begins({ guid: "guid-0000-1", url: "https://cad.example/x", suggestedFilename: "hub.stl" }, {});
  writeFileSync(join(d.dir, "guid-0000-1"), "solid hub");
  d.moves({ guid: "guid-0000-1", receivedBytes: 9, totalBytes: 9, state: "completed" });
  assert.equal(d.list(everyone)[0].until, Date.now() + HOLD_MS);
  t.mock.timers.tick(HOLD_MS - 1);
  assert.equal(d.list(everyone)[0].state, "held");
  t.mock.timers.tick(1);
  assert.equal(d.list(everyone)[0].state, "dropped");
  await assert.rejects(d.keep("d1", boss, "company"), /thrown away/);
  for (let i = 0; i < 100 && existsSync(join(d.dir, "guid-0000-1")); i++) await new Promise((r) => setImmediate(r));
  assert.equal(existsSync(join(d.dir, "guid-0000-1")), false);
  d.end();
});
