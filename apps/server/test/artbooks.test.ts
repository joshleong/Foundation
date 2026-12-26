/**
 * The games' art books (artbooks.ts), against a made-up book that answers the contract (docs/art-books.md).
 *
 * In this process: what a book sends is read as untrusted; the grid is laid, kept in step and left alone where a
 * person changed it. Over HTTP against the real server: only an admin at this computer connects a book, only to an
 * address here; who answers is the session's to say; a viewer can't; someone who can't see the grid sees nothing;
 * a file goes out under a safe type; new art and answers given in the game arrive by themselves.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer, type Server, type ServerResponse } from "node:http";
import { createServer as createNet } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ArtBookState, ArtItem } from "@foundation/protocol";

const dir = mkdtempSync(join(tmpdir(), "foundation-artbooks-"));
process.env.FOUNDATION_DATA_DIR = join(dir, "own");
const Y = await import("yjs");
const { artSource, artSectionId, boardMaps } = await import("@foundation/protocol");
const { artAddress, readItem, reconcileDoc } = await import("../src/artbooks.ts");

const item = (id: string, more: Partial<ArtItem> = {}): ArtItem => ({ id, kind: "picture", title: id, say: "", group: "", made: "2026-01-01T00:00:00.000Z", v: "1", no: "", type: "image/png", size: 10, small: true, verdict: "", note: "", by: "", at: "", ...more });

// ---------- a made-up art book ----------

const book = { id: "frontier", contract: 1, items: new Map<string, ArtItem & { heard: string[] }>(), listeners: new Set<ServerResponse>(), answers: [] as Array<Record<string, unknown>>, fileType: "" };
const put = (i: ArtItem) => book.items.set(i.id, { ...i, heard: [] });
const changed = () => book.listeners.forEach((l) => l.write("event: changed\ndata: {}\n\n"));
const fake: Server = createServer(async (req, res) => {
  const url = new URL(req.url!, "http://x");
  const send = (status: number, value: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
  const [, , , , what, id, part] = url.pathname.split("/").map(decodeURIComponent);
  if (!what) return void send(200, { contract: book.contract, book: book.id, redraw: "Puts it in the queue." });
  if (what === "events") {
    res.writeHead(200, { "content-type": "text/event-stream" }).write("retry: 1\n\n");
    book.listeners.add(res);
    return void res.on("close", () => book.listeners.delete(res));
  }
  if (!id) return void send(200, { items: [...book.items.values()] });
  const it = book.items.get(id);
  if (!it) return void send(404, { error: "Nothing by that name." });
  if (part === "file") {
    const body = Buffer.from(`file of ${id} ${url.searchParams.get("size")}`);
    const m = /bytes=(\d+)-(\d+)/.exec(req.headers.range ?? "");
    const type = book.fileType || (url.searchParams.get("size") === "full" ? it.type : "image/webp");
    if (m) return void res.writeHead(206, { "content-type": type, "content-range": `bytes ${m[1]}-${m[2]}/${body.length}` }).end(body.subarray(+m[1], +m[2] + 1));
    return void res.writeHead(200, { "content-type": type, "content-length": body.length, "x-from-the-book": "1" }).end(body);
  }
  let raw = "";
  for await (const c of req) raw += c;
  const said = JSON.parse(raw) as { request_id: string; v: string; by: string; verdict?: ArtItem["verdict"]; note?: string };
  book.answers.push(said);
  if (it.heard.includes(said.request_id)) return void send(200, { item: it });
  if (said.v !== it.v) return void send(409, { error: "There is a newer version of this. Look at it first." });
  it.heard.push(said.request_id);
  if (said.verdict !== undefined) Object.assign(it, { verdict: said.verdict, by: said.by });
  if (said.note) it.note = [it.note, `${said.by}: ${said.note}`].filter(Boolean).join("\n\n");
  send(200, { item: it });
});

// ---------- the real server ----------

let app: ChildProcess;
let base = "";
let bookAt = "";
const freePort = () => new Promise<number>((ok) => { const s = createNet().listen(0, "127.0.0.1", () => { const { port } = s.address() as { port: number }; s.close(() => ok(port)); }); });
/** where the page runs: a cookie counts only from there */
const CLIENT = "http://localhost:1430";
const session: Record<string, string> = {};
async function call(who: string, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`${base}${path}`, { method, headers: { ...(session[who] && { cookie: session[who], origin: CLIENT }), ...(body !== undefined && { "content-type": "application/json" }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* a file */ }
  return { status: res.status, headers: res.headers, text, json };
}
const until = async <T,>(what: string, fn: () => Promise<T | false | undefined | null>): Promise<T> => {
  for (let n = 0; n < 60; n++) { const got = await fn(); if (got) return got; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error(`waited for: ${what}`);
};
const items = async (who = "boss") => new Map(((await call(who, "GET", "/api/art/books/frontier/items")).json.items as ArtItem[]).map((i) => [i.id, i]));
let nth = 0;
const answer = (who: string, body: Record<string, unknown>, headers?: Record<string, string>) => call(who, "POST", "/api/art/books/frontier/answers", { request_id: `request-${++nth}`, ...body }, headers);

before(async () => {
  bookAt = await new Promise<string>((ok) => fake.listen(0, "127.0.0.1", () => ok(`http://127.0.0.1:${(fake.address() as { port: number }).port}`)));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  const home = mkdtempSync(join(tmpdir(), "foundation-artbooks-http-"));
  // none of this computer's own keys, services or settings reach it
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(FOUNDATION_|SLACK_|ANTHROPIC_|GOOGLE_|GITHUB_|MESHY_|T3)/.test(k)) env[k] = v;
  Object.assign(env, {
    FOUNDATION_PORT: String(port),
    FOUNDATION_ROOT: home,
    FOUNDATION_EXIT_WITH_PARENT: "1",
    FOUNDATION_STARTER_DIR: "",
    FOUNDATION_CLAUDE_CLI: join(home, "no-claude"),
    ANTHROPIC_API_KEY: "",
    T3_CLI: join(home, "no-t3"),
    T3_URL: "http://127.0.0.1:9",
    FACTORYFORM_URL: "http://127.0.0.1:9",
    FOUNDATION_DEV_LOGIN: "1",
    FOUNDATION_ALLOWLIST: "@example.test",
    FOUNDATION_ADMIN_EMAILS: "boss@example.test",
  });
  app = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], { cwd: resolve(import.meta.dirname, ".."), env, stdio: ["pipe", "ignore", "ignore"], windowsHide: true });
  for (let n = 0; ; n++) { try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* not yet */ } if (n > 200) throw new Error("the server didn't start"); await new Promise((r) => setTimeout(r, 150)); }
  for (const who of ["boss", "ada", "val"]) {
    const res = await fetch(`${base}/auth/dev`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: `${who}@example.test`, name: who[0].toUpperCase() + who.slice(1) }) });
    session[who] = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    assert.ok(session[who], `${who} signed in`);
  }
});
after(async () => {
  const gone = new Promise((r) => app.once("exit", r));
  app.stdin?.end();
  app.kill();
  await gone;
  fake.closeAllConnections();
  fake.close();
});

test("an address is a port on this computer and nothing else", () => {
  assert.equal(artAddress("http://localhost:4340/"), "http://127.0.0.1:4340");
  for (const no of ["http://127.0.0.1", "https://127.0.0.1:4340", "http://192.168.1.4:4340", "http://example.com:4340", "http://a:b@127.0.0.1:4340", "http://127.0.0.1:4340/other", "http://127.0.0.1.example.com:80", "file:///c:/x", "", 7, null]) assert.equal(artAddress(no), null, String(no));
});

test("an item is read field by field, and a bad one is dropped", () => {
  const good = readItem({ ...item("a"), title: "Harbour\u0007", verdict: "yes", extra: 1, note: 5 })!;
  assert.deepEqual([good.title, good.verdict, good.note, "extra" in good], ["Harbour", "", "", false]);
  for (const bad of [null, 4, {}, { ...item("a"), id: "../x" }, { ...item("a"), id: ".." }, { ...item("a"), id: "@book" }, { ...item("a"), kind: "page" }, { ...item("a"), type: "text/html" }, { ...item("a"), kind: "film" }, { ...item("a"), v: "1/../2" }]) assert.equal(readItem(bad), null, JSON.stringify(bad)?.slice(0, 60));
});

test("the grid: the newest few first, then everything new; twice changes nothing; a person's changes stay", () => {
  const doc = new Y.Doc();
  const laid = new Map<string, string>();
  const go = (list: ArtItem[], more?: { kind: "picture"; count: number }) => { const put = reconcileDoc(doc, "frontier", list, laid, more); for (const [k, v] of put) { laid.set(k, v); laid.delete(`?${k}`); } return [...put.keys()].filter((k) => !k.startsWith("?")); };
  const m = boardMaps(doc);
  const inOrder = () => [...m.objects.values()].filter((o) => o.sectionId === artSectionId("picture")).sort((a, b) => a.bornAt - b.bornAt).map((o) => o.id.replace("art-frontier-", ""));
  const list = Array.from({ length: 70 }, (_, n) => item(`p${n}`, n === 69 ? { verdict: "disapproved" } : {}));
  assert.equal(go(list).length, 60);
  assert.equal(inOrder()[0], "p68", "the newest nobody turned down stands first");
  const sv = Buffer.from(Y.encodeStateVector(doc)).toString("hex");
  assert.equal(go(list).length, 0);
  assert.equal(Buffer.from(Y.encodeStateVector(doc)).toString("hex"), sv, "nothing written");
  list.push(item("new"));
  assert.deepEqual(go(list), ["new"]);
  assert.equal(inOrder()[0], "new");
  // a removed card stays removed, also when it is drawn again
  m.objects.delete("art-frontier-p50");
  list[50] = { ...list[50], v: "2" };
  list[40] = { ...list[40], v: "2" };
  go(list);
  assert.equal(m.objects.has("art-frontier-p50"), false);
  assert.equal(inOrder()[0], "p40", "drawn again: at the top");
  // one a person took elsewhere is theirs
  m.sections.set("mine", { id: "mine", name: "Mine", c0: 4, r0: 0, c1: 4, r1: 0 });
  const kept = { ...m.objects.get("art-frontier-p30")!, sectionId: "mine" };
  m.objects.set(kept.id, kept);
  list[30] = { ...list[30], v: "2" };
  go(list);
  assert.deepEqual(m.objects.get(kept.id), kept);
  // older ones, when asked for, go below
  assert.equal(go(list, { kind: "picture", count: 5 }).length, 5);
  assert.equal(inOrder().at(-1), "p5");
  // a flood is capped: the rest wait
  assert.equal(go([...list, ...Array.from({ length: 200 }, (_, n) => item(`flood${n}`))]).length, 60);
  const card = [...m.objects.values()].find((o) => o.id === "art-frontier-new")!;
  assert.equal((card as { source?: string }).source, artSource("frontier", "new"));
});

test("only an admin connects a book, to an address here, and only to the book it is", async () => {
  put(item("harbour", { title: "Harbour" }));
  put(item("tower"));
  put(item("walk", { kind: "film", type: "video/mp4" }));
  put(item("crane", { kind: "model", type: "model/gltf-binary", small: false }));
  assert.equal((await call("ada", "PUT", "/api/art/books/frontier", { address: bookAt })).status, 403);
  assert.equal((await call("nobody", "PUT", "/api/art/books/frontier", { address: bookAt })).status, 401);
  assert.equal((await call("boss", "PUT", "/api/art/books/frontier", { address: "http://192.168.0.9:80" })).status, 400);
  assert.equal((await call("boss", "PUT", "/api/art/books/wildchild", { address: bookAt })).status, 409);
  assert.equal((await call("boss", "GET", "/api/art/books")).json.books.every((b: ArtBookState) => b.state === "off"), true);
  const { status, json } = await call("boss", "PUT", "/api/art/books/frontier", { address: bookAt });
  assert.equal(status, 200, JSON.stringify(json));
  assert.deepEqual([json.book.state, json.book.counts, json.book.everyone], ["live", { picture: 2, film: 1, model: 1 }, false]);
});

test("a book's grid is its owner's until it is opened to everyone; to others it isn't there", async () => {
  assert.equal((await call("ada", "GET", "/api/art/books/frontier/items")).status, 404);
  assert.equal((await call("ada", "GET", "/api/art/books/frontier/items/harbour/file")).status, 404);
  assert.deepEqual((await call("ada", "GET", "/api/art/books")).json.books, []);
  assert.equal((await answer("ada", { items: [{ id: "harbour", v: "1" }], verdict: "approved" })).status, 404);
  await call("boss", "PUT", "/api/art/books/frontier", { address: bookAt, everyone: true });
  const seen = (await call("ada", "GET", "/api/art/books")).json.books as ArtBookState[];
  assert.deepEqual(seen.map((b) => [b.id, "address" in b]), [["frontier", false]], "the address is an admin's to see");
  assert.equal((await call("ada", "GET", "/api/art/books/frontier/items")).json.items.length, 4);
});

test("an answer is signed by the session, for one item or several, and the same request is one answer", async () => {
  book.answers.length = 0;
  const one = await answer("ada", { items: [{ id: "harbour", v: "1" }], verdict: "approved", note: "Keep the light.", by: "Boss", name: "Boss" });
  assert.deepEqual([one.status, one.json.items[0].verdict, one.json.items[0].by, one.json.items[0].note], [200, "approved", "Ada", "Ada: Keep the light."]);
  const many = await answer("boss", { items: [{ id: "tower", v: "1" }, { id: "walk", v: "1" }, { id: "crane", v: "1" }, { id: "tower", v: "1" }, { id: "gone", v: "1" }], verdict: "redraw", note: "Warmer." });
  assert.deepEqual([many.json.items.length, many.json.failed.map((f: { id: string }) => f.id)], [3, ["gone"]]);
  assert.equal(book.answers.length, 4);
  await answer("ada", { request_id: "request-same", items: [{ id: "tower", v: "1" }], note: "Once." });
  await answer("ada", { request_id: "request-same", items: [{ id: "tower", v: "1" }], note: "Once." });
  assert.equal(book.items.get("tower")!.note, "Boss: Warmer.\n\nAda: Once.");
  const old = await answer("ada", { items: [{ id: "tower", v: "0" }], verdict: "approved" });
  assert.match(old.json.failed[0].error, /newer version/);
});

test("refuses what isn't an answer; a viewer can't give one; an agent gives no verdict", async () => {
  const on = [{ id: "harbour", v: "1" }];
  for (const bad of [{ items: on }, { items: [], note: "x" }, { items: on, verdict: "yes" }, { items: on, note: "x".repeat(1201) }, { items: on, note: "x", request_id: "no" }, { items: Array.from({ length: 101 }, () => on[0]), note: "x" }]) assert.equal((await answer("ada", bad)).status, 400, JSON.stringify(bad).slice(0, 60));
  const people = (await call("boss", "GET", "/api/boards/art-frontier/people")).json.people as Array<{ id: string; email: string }>;
  await call("boss", "POST", "/api/boards/art-frontier/people", { userId: people.find((p) => p.email.startsWith("val"))!.id, role: "viewer" });
  assert.equal((await call("val", "GET", "/api/art/books/frontier/items")).status, 200);
  assert.equal((await answer("val", { items: on, note: "x" })).status, 403);
  assert.equal((await call("val", "POST", "/api/art/books/frontier/more", { kind: "picture" })).status, 403);
  const { json } = await call("ada", "POST", "/api/agent/token");
  const bearer = { authorization: `Bearer ${json.token}` };
  assert.equal((await answer("agent", { items: on, verdict: "approved" }, bearer)).status, 403);
  const noted = await answer("agent", { items: on, note: "Two masts." }, bearer);
  assert.match(noted.json.items[0].note, /Ada's agent: Two masts\.$/);
  assert.equal((await call("agent", "PUT", "/api/art/books/frontier", { address: bookAt }, bearer)).status, 403);
});

test("a file goes through whole or in part, under a safe type and none of the book's own headers", async () => {
  const full = await call("ada", "GET", "/api/art/books/frontier/items/harbour/file?v=1");
  assert.deepEqual([full.status, full.text, full.headers.get("content-type"), full.headers.get("x-content-type-options"), full.headers.get("x-from-the-book")], [200, "file of harbour full", "image/png", "nosniff", null]);
  assert.match(full.headers.get("content-security-policy")!, /default-src 'none'.*sandbox/);
  assert.match(full.headers.get("cache-control")!, /immutable/);
  assert.match((await call("ada", "GET", "/api/art/books/frontier/items/harbour/file?v=0")).headers.get("cache-control")!, /no-store/);
  const part = await call("ada", "GET", "/api/art/books/frontier/items/walk/file", undefined, { range: "bytes=0-3" });
  assert.deepEqual([part.status, part.text, part.headers.get("content-range")], [206, "file", "bytes 0-3/17"]);
  assert.equal((await call("ada", "GET", "/api/art/books/frontier/items/harbour/file?size=small")).headers.get("content-type"), "image/webp");
  assert.equal((await call("ada", "GET", "/api/art/books/frontier/items/crane/file?size=small")).status, 404);
  book.fileType = "text/html";
  assert.equal((await call("ada", "GET", "/api/art/books/frontier/items/harbour/file")).status, 502);
  book.fileType = "";
  assert.equal((await call("nobody", "GET", "/api/art/books/frontier/items/harbour/file")).status, 401);
});

test("new art, an answer given in the game, and a book that closes and comes back all arrive by themselves", async () => {
  const stop = new AbortController();
  const events = await fetch(`${base}/api/art/events`, { headers: { cookie: session.ada }, signal: stop.signal });
  let heard = "";
  void (async () => { for await (const part of events.body!) heard += Buffer.from(part).toString(); })().catch(() => {});
  put(item("fresh", { made: "2026-02-01T00:00:00.000Z" }));
  Object.assign(book.items.get("harbour")!, { verdict: "disapproved", by: "" });
  changed();
  await until("both to arrive", async () => { const now = await items(); return now.has("fresh") && now.get("harbour")!.verdict === "disapproved"; });
  await until("the open grids to be told", async () => /"type":"items"[^\n]*"fresh"/.test(heard));
  const grid = await call("boss", "POST", "/api/boards/art-frontier/tools/read_board", {});
  assert.match(grid.text, /fresh/, "the new one has a card");
  fake.closeAllConnections();
  await until("it to be missed", async () => /"state":"lost"/.test(heard));
  put(item("later", { made: "2026-03-01T00:00:00.000Z" }));
  await until("it to be followed again", async () => (await items()).has("later"));
  stop.abort();
});

test("disconnecting needs confirm, and keeps the grid", async () => {
  assert.equal((await call("boss", "DELETE", "/api/art/books/frontier", {})).status, 400);
  assert.equal((await call("boss", "DELETE", "/api/art/books/frontier", { confirm: true })).json.book.state, "off");
  assert.equal((await call("ada", "GET", "/api/art/books/frontier/items")).status, 409);
  assert.ok((await call("ada", "GET", "/api/boards")).json.boards.some((b: { id: string }) => b.id === "art-frontier"));
});
