// scripts/seed-chatserver.mjs against a local test server, with made-up data only: a scratch SQLite database in a
// temporary folder stands in for a computer's Foundation. Nothing real is read or written.
//
//   CHATFORM_PORT=4420 node apps/chatserver/tests/seed.mjs
//
// The server must run with CHATFORM_DEV_LOGIN=1, CHATFORM_ALLOWLIST=@normal.dev and CHATFORM_ADMIN_EMAILS=boss@normal.dev
// (the README's local run). Exits 0 when every check holds, 1 on the first that doesn't.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { setTimeout as pause } from "node:timers/promises";
import * as encoding from "lib0/encoding";
import * as Y from "yjs";
import { mediaFixture, checkMedia } from "./seed-media.mjs";
import "./seed-history.mjs";

const base = `http://127.0.0.1:${process.env.CHATFORM_PORT ?? 4420}`;
const script = resolve(fileURLToPath(import.meta.url), "../../../../scripts/seed-chatserver.mjs");
const dir = mkdtempSync(join(tmpdir(), "seed-test-"));
const run = (...args) => {
  const r = spawnSync(process.execPath, ["--no-warnings", script, ...args], { encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
};
const tag = randomBytes(3).toString("hex"); // ids of this run, so a second run on the same server is its own
const open = `open-${tag}`;
const closed = `closed-${tag}`;
const big = `big-${tag}`;

// ---- a made-up Foundation: one open grid, one restricted to Ada, one too big, one archived, one note page ----
const db = new DatabaseSync(join(dir, "foundation.db"));
db.exec(`pragma journal_mode = wal;
  create table boards (id text primary key, name text, kind text, archived_at integer, updated_at integer);
  create table board_updates (seq integer primary key autoincrement, board_id text, update_blob blob, at integer);
  create table users (id text primary key, email text, role text not null default 'member');
  create table board_roles (board_id text, user_id text, role text);
  create table board_members (board_id text, user_id text, role text);`);
const grid = (id, name, { kind = "grid", cards = 2, archived = null, filler = 0 } = {}) => {
  const d = new Y.Doc();
  d.getMap("meta").set("epoch", "ep_" + id);
  d.getMap("sections").set("s1", { id: "s1", name: "From the office" });
  // written as several updates, as a real grid's log is
  db.prepare("insert into boards values (?, ?, ?, ?, 1)").run(id, name, kind, archived);
  db.prepare("insert into board_updates (board_id, update_blob, at) values (?, ?, 1)").run(id, Y.encodeStateAsUpdate(d));
  for (let i = 0; i < cards; i++) {
    const before = Y.encodeStateVector(d);
    d.getMap("objects").set("o" + i, { id: "o" + i, kind: "note", text: filler ? randomBytes(filler).toString("base64") : "card " + i });
    db.prepare("insert into board_updates (board_id, update_blob, at) values (?, ?, 2)").run(id, Y.encodeStateAsUpdate(d, before));
  }
};
grid(open, "Trial open");
grid(closed, "Trial closed");
grid(big, "Trial big", { cards: 4, filler: 700_000 });
grid(`gone-${tag}`, "Archived here", { archived: 5 });
grid(`page-${tag}`, "A note page", { kind: "note" });
// Ada owns the restricted grid and Vic is on it to read; on the open grid Vic is a viewer by an admin's setting,
// Uma by her account, Moe is a viewer by account whom an admin made a member of this one grid, Boz is an admin
for (const [id, email, role] of [["u1", "Ada@normal.dev", "member"], ["u2", "vic@normal.dev", "member"], ["u3", "uma@normal.dev", "viewer"], ["u4", "moe@normal.dev", "viewer"], ["u5", "boz@normal.dev", "admin"]]) db.prepare("insert into users values (?, ?, ?)").run(id, email, role);
db.prepare("insert into board_members values (?, 'u1', 'owner')").run(closed);
db.prepare("insert into board_members values (?, 'u2', 'viewer')").run(closed);
db.prepare("insert into board_roles values (?, 'u2', 'viewer')").run(open);
db.prepare("insert into board_roles values (?, 'u4', 'member')").run(open);
const media = mediaFixture(db, dir, closed, tag);
db.close();
// what the source holds, row by row (read from a throwaway copy, so the check itself opens nothing in place)
const contents = () => {
  const at = mkdtempSync(join(tmpdir(), "seed-test-look-"));
  for (const f of readdirSync(dir).filter((f) => f.startsWith("foundation.db"))) copyFileSync(join(dir, f), join(at, f));
  const look = new DatabaseSync(join(at, "foundation.db"));
  const out = createHash("sha256");
  for (const t of ["boards", "board_updates", "users", "board_roles", "board_members", "files", "timeline_base", "timeline_updates"]) out.update(JSON.stringify(look.prepare(`select * from ${t} order by 1, 2`).all().map((row) => Object.values(row).map((v) => (v instanceof Uint8Array ? Buffer.from(v).toString("hex") : v)))));
  look.close();
  rmSync(at, { recursive: true, force: true });
  return out.digest("hex");
};
const before = contents();
const scratchBefore = readdirSync(tmpdir()).filter((f) => f.startsWith("foundation-seed-")).length;

const signIn = async (email) => (await (await fetch(base + "/auth/dev", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, name: email.split("@")[0], bearer: true }) })).json()).session;
const get = async (session, path, init = {}) => {
  const r = await fetch(base + path, { ...init, headers: { authorization: `Bearer ${session}`, ...(init.body && { "content-type": "application/json" }) } });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
const boss = await signIn("boss@normal.dev");
const ada = await signIn("ada@normal.dev");
const kai = await signIn("kai@normal.dev");
const listed = async (session) => (await get(session, "/api/boards")).data.boards.map((b) => b.id);

let r;
// what it refuses before it reaches any server
r = run("--board", open, "--to", base);
assert.equal(r.code, 2, "no source: " + r.out);
r = run("--from", dir, "--board", open);
assert.equal(r.code, 2, "no destination, and no default one: " + r.out);
r = run("--from", dir, "--board", open, "--to", "http://example.com");
assert.equal(r.code, 2, "plain http only to this computer: " + r.out);
r = run("--from", join(dir, "nowhere"), "--board", open, "--to", base);
assert.equal(r.code, 2, "no database there: " + r.out);
r = run("--from", dir, "--board", "nope", "--to", base);
assert.equal(r.code, 2);
assert.match(r.out, /Trial open/, "it says which grids there are");
assert.doesNotMatch(r.out, /Archived here/, "an archived grid is not offered");
r = run("--from", dir, "--board", `gone-${tag}`, "--to", base, "--confirm", "--dev-login", "boss@normal.dev");
assert.equal(r.code, 2, "an archived grid is not brought in");
r = run("--from", dir, "--board", `page-${tag}`, "--to", base, "--confirm", "--dev-login", "boss@normal.dev");
assert.equal(r.code, 2, "a note page is not a grid");
r = run("--from", dir, "--board", open, "--to", base, "--dev-login", "boss@normal.dev", "--confirm", "--as", "Bad Id");
assert.equal(r.code, 2, "a bad id stops it before anything is sent");
r = run("--from", dir, "--board", big, "--to", base, "--confirm", "--dev-login", "boss@normal.dev");
assert.equal(r.code, 1, "over the size a grid may be: " + r.out.slice(0, 300));
assert.match(r.out, /over the 3 MB/);

// without --confirm it only says what it would send, and sends nothing
const kept = join(dir, "sent.bin");
r = run("--from", dir, "--board", open, "--to", base, "--keep", kept);
assert.equal(r.code, 0, r.out);
assert.match(r.out, /1 section, 2 cards/);
assert.match(r.out, /current Grid document \(Yjs\).*excludes history and linked files/);
assert.match(r.out, /Nothing sent/);
assert.ok(!(await listed(boss)).includes(open), "a dry run makes nothing");
const keptDoc = new Y.Doc();
Y.applyUpdate(keptDoc, readFileSync(kept));
assert.equal(keptDoc.getMap("objects").size, 2, "--keep holds the grid as sent");
r = run("--from", dir, "--board", open, "--to", base, "--keep", kept);
assert.notEqual(r.code, 0, "--keep never writes over a file");

// only an admin brings a grid in
r = run("--from", dir, "--board", open, "--to", base, "--confirm", "--dev-login", "kai@normal.dev");
assert.equal(r.code, 1);
assert.match(r.out, /403/);
assert.ok(!(await listed(boss)).includes(open));

// brought in: open to everyone signed in there, as it was here, with its cards and its identity
r = run("--from", dir, "--board", open, "--to", base, "--confirm", "--dev-login", "boss@normal.dev");
assert.equal(r.code, 0, r.out);
assert.match(r.out, /Brought in/);
assert.ok((await listed(kai)).includes(open));
assert.equal((await get(kai, `/api/boards/${open}/epoch`)).data.epoch, "ep_" + open);
// the same run again changes nothing
r = run("--from", dir, "--board", open, "--to", base, "--confirm", "--dev-login", "boss@normal.dev");
assert.equal(r.code, 0);
assert.match(r.out, /Already there/);

// a restricted grid arrives restricted to the same people
r = run("--from", dir, "--board", closed, "--to", "http://127.0.0.1:1");
assert.equal(r.code, 0, "the preview works without a server: " + r.out);
assert.match(r.out, /7 linked files/);
assert.match(r.out, /2 subsequent updates/);
// An older server might ignore fields it doesn't know. Even with --confirm
// the importer must stop before signing in or uploading a single byte.
for (const capability of ["gridImportMedia", "gridImportHistory"]) {
  const stub = `globalThis.fetch = async url => {
    if (!url.endsWith("/api/capabilities")) throw new Error("Unexpected network operation");
    return Response.json({ ${capability}: true });
  };`;
  const result = spawnSync(process.execPath, ["--no-warnings", "--import", "data:text/javascript," + encodeURIComponent(stub),
    script, "--from", dir, "--board", closed, "--to", base, "--confirm", "--dev-login", "boss@normal.dev"], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /cannot import all the linked files or history/);
}
r = run("--from", dir, "--board", closed, "--to", base, "--confirm", "--dev-login", "boss@normal.dev");
assert.equal(r.code, 0, r.out);
assert.match(r.out, /restricted to its people/);
assert.ok((await listed(ada)).includes(closed) && (await listed(boss)).includes(closed));
assert.ok(!(await listed(kai)).includes(closed), "not on an outsider's list");
assert.equal((await get(kai, `/api/boards/${closed}/epoch`)).status, 404);
await checkMedia({ media, base, boss, ada, kai, get, closed, tag });
r = run("--from", dir, "--board", closed, "--to", base, "--confirm", "--dev-login", "boss@normal.dev");
assert.equal(r.code, 0, r.out);
assert.match(r.out, /Already there/);

// whoever could only read a grid at home only reads it there, by the same address, and nobody gains anything
const roleOn = async (email, id) => (await get(await signIn(email), "/api/boards")).data.boards.find((b) => b.id === id)?.role;
assert.equal(await roleOn("vic@normal.dev", open), "viewer", "a viewer by an admin's setting");
assert.equal(await roleOn("uma@normal.dev", open), "viewer", "a viewer by account");
assert.equal(await roleOn("moe@normal.dev", open), "member", "made a member of this grid at home");
assert.equal(await roleOn("boz@normal.dev", open), "member", "an admin at home is not made one there");
assert.equal(await roleOn("ada@normal.dev", open), "member");
assert.equal(await roleOn("vic@normal.dev", closed), "viewer", "a restricted grid's view-only member");
assert.equal(await roleOn("uma@normal.dev", closed), undefined, "and not on a grid she wasn't on");
const vic = await signIn("vic@normal.dev");
assert.equal((await get(vic, `/api/boards/${open}`, { method: "POST", body: JSON.stringify({ name: "Mine" }) })).status, 403);

// it never writes over a grid that is there: another grid under a taken id is refused and the first is untouched
r = run("--from", dir, "--board", closed, "--as", open, "--to", base, "--confirm", "--dev-login", "boss@normal.dev");
assert.equal(r.code, 1, r.out);
assert.match(r.out, /409/);
assert.equal((await get(kai, `/api/boards/${open}/epoch`)).data.epoch, "ep_" + open);

// the undo: archive it there (nothing deleted), then it can be restored, or the grid brought in under another id
assert.equal((await get(boss, `/api/boards/${open}/archive`, { method: "POST", body: JSON.stringify({ confirm: true }) })).status, 200);
assert.ok(!(await listed(kai)).includes(open));
assert.ok((await get(boss, "/api/grids/archived")).data.grids.some((g) => g.id === open));
assert.equal((await get(boss, `/api/boards/${open}/restore`, { method: "POST" })).status, 200);
assert.equal((await get(kai, `/api/boards/${open}/epoch`)).data.epoch, "ep_" + open);

// ---- going back: what was written on the shared server after the move merges into the copy it came from ----
const sent = readFileSync(kept);
const ticket = (await get(ada, "/api/ws-ticket", { method: "POST", body: JSON.stringify({ path: `/sync/${open}` }) })).data.ticket;
const ws = new WebSocket(`${base.replace("http", "ws")}/sync/${open}?ticket=${ticket}&epoch=ep_${open}`);
await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
const there = new Y.Doc();
Y.applyUpdate(there, sent);
const hadBefore = Y.encodeStateVector(there);
there.getMap("objects").set("after", { id: "after", kind: "note", text: "written on the shared server" });
there.getMap("objects").set("o0", { id: "o0", kind: "note", text: "edited on the shared server" });
const frame = encoding.createEncoder();
encoding.writeVarUint(frame, 0);
encoding.writeVarUint(frame, 2);
encoding.writeVarUint8Array(frame, Y.encodeStateAsUpdate(there, hadBefore));
ws.send(encoding.toUint8Array(frame));
const exported = async () => (await get(boss, `/api/boards/${open}/export`)).data;
for (let i = 0; i < 100 && !Buffer.from((await exported()).update, "base64").includes("written on the shared server"); i++) await pause(50);
ws.close();
// meanwhile the copy at home went on too
const home = new Y.Doc();
Y.applyUpdate(home, sent);
home.getMap("objects").set("meanwhile", { id: "meanwhile", kind: "note", text: "written at home after the move" });
const backFile = join(dir, "back.bin");
// what the server holds, as content (two encodings of one grid may order a card's fields differently)
const held = (u) => {
  const d = new Y.Doc();
  Y.applyUpdate(d, Buffer.from(u, "base64"));
  return [d.getMap("meta").toJSON(), d.getMap("sections").toJSON(), d.getMap("objects").toJSON(), [...Y.encodeStateVector(d)]];
};
const wasThere = held((await exported()).update);
r = run("--back", backFile, "--to", base, "--board", open, "--dev-login", "kai@normal.dev");
assert.equal(r.code, 0, r.out);
assert.match(r.out, /Nothing on .* changed/);
assert.deepEqual(held((await exported()).update), wasThere, "reading a grid out changes nothing there");
Y.applyUpdate(home, readFileSync(backFile));
assert.equal(home.getMap("objects").get("after")?.text, "written on the shared server");
assert.equal(home.getMap("objects").get("o0")?.text, "edited on the shared server");
assert.equal(home.getMap("objects").get("meanwhile")?.text, "written at home after the move", "nothing written at home is lost");
assert.equal(home.getMap("objects").get("o1")?.text, "card 1");
assert.equal(home.getMap("meta").get("epoch"), "ep_" + open);
r = run("--back", backFile, "--to", base, "--board", open, "--dev-login", "kai@normal.dev");
assert.notEqual(r.code, 0, "--back never writes over a file");
r = run("--back", join(dir, "no.bin"), "--to", base, "--board", closed, "--dev-login", "kai@normal.dev");
assert.equal(r.code, 1, "an outsider reads no restricted grid out");
assert.ok(!existsSync(join(dir, "no.bin")));

// ---- the snapshot: consistent while the source is written to, with what is committed only in the WAL ----
// (1) the script alone changes nothing in the source: its tables are what they were
assert.deepEqual(contents(), before, "the source's rows are untouched");
// (2) a server holds the database open and its newest grid is committed only in the -wal file
const server = new DatabaseSync(join(dir, "foundation.db"));
server.exec("pragma wal_autocheckpoint = 0");
const walOnly = `wal-${tag}`;
{
  const d = new Y.Doc();
  d.getMap("meta").set("epoch", "ep_" + walOnly);
  d.getMap("sections").set("s1", { id: "s1", name: "Only in the WAL" });
  server.prepare("insert into boards values (?, 'In the WAL', 'grid', null, 9)").run(walOnly);
  server.prepare("insert into board_updates (board_id, update_blob, at) values (?, ?, 9)").run(walOnly, Y.encodeStateAsUpdate(d));
}
const mainOnly = mkdtempSync(join(tmpdir(), "seed-test-main-"));
copyFileSync(join(dir, "foundation.db"), join(mainOnly, "foundation.db"));
const stale = new DatabaseSync(join(mainOnly, "foundation.db"), { readOnly: true });
assert.equal(stale.prepare("select count(*) n from boards where id = ?").get(walOnly).n, 0, "the main file alone doesn't have it yet");
stale.close();
rmSync(mainOnly, { recursive: true, force: true });
const raw = () => [readFileSync(join(dir, "foundation.db")), readFileSync(join(dir, "foundation.db-wal"))].map((b) => createHash("sha256").update(b).digest("hex"));
const rawBefore = raw();
r = run("--from", dir, "--board", walOnly, "--to", base, "--keep", join(dir, "wal.bin"));
assert.equal(r.code, 0, r.out);
assert.match(r.out, /In the WAL .*1 section/);
assert.deepEqual(raw(), rawBefore, "neither the database nor its WAL is written by the script, with a server holding it open");

// Edits leave a Grid's epoch alone. A changed local copy cannot be mistaken for
// a retry, even if its destination has the same ID and epoch.
const retry = (target) => run("--from", dir, "--board", open, "--as", target, "--to", base, "--confirm", "--dev-login", "boss@normal.dev");
const changed = Y.encodeStateAsUpdate(home);
server.prepare("insert into board_updates (board_id, update_blob, at) values (?, ?, 300)").run(open, changed);
r = retry(open);
assert.equal(r.code, 1, r.out);
assert.match(r.out, /409/);
assert.doesNotMatch(r.out, /Already there|Brought in:/);
assert.ok(!Buffer.from((await exported()).update, "base64").includes("written at home after the move"));

// An older importer sent just the document and used an epoch-only key. A new
// attempt including history must report the collision instead of claiming success.
server.prepare("insert into timeline_base values (?, 100, 0, ?)").run(open, sent);
const legacy = `legacy-${tag}`;
const oldKey = "seed-" + createHash("sha256").update(`${base}\n${legacy}\nep_${open}`).digest("hex").slice(0, 32);
const previous = await get(boss, "/api/boards/import", {
  method: "POST", body: JSON.stringify({ id: legacy, name: "Trial open", request_id: oldKey, update: Buffer.from(changed).toString("base64") }),
});
assert.equal(previous.status, 200);
r = retry(legacy);
assert.equal(r.code, 1, r.out);
assert.match(r.out, /409/);
assert.doesNotMatch(r.out, /Already there|Brought in:/);
const complete = `complete-${tag}`;
r = retry(complete);
assert.equal(r.code, 0, r.out);
r = retry(complete);
assert.equal(r.code, 0, r.out);
assert.match(r.out, /Already there/, "a recovered timeline tail is stable across retries");

// (3) while another process writes: each transaction adds a pair of cards with a pause inside it. A snapshot
// holds whole pairs only, never half of one, and each later snapshot holds at least what the one before did
const busy = `busy-${tag}`;
{
  const d = new Y.Doc();
  d.getMap("meta").set("epoch", "ep_" + busy);
  server.prepare("insert into boards values (?, 'Busy', 'grid', null, 9)").run(busy);
  server.prepare("insert into board_updates (board_id, update_blob, at) values (?, ?, 9)").run(busy, Y.encodeStateAsUpdate(d));
}
const writer = spawn(process.execPath, ["--no-warnings", "--input-type=module", "-e", `
  import { DatabaseSync } from "node:sqlite"; import { setTimeout as pause } from "node:timers/promises";
import * as encoding from "lib0/encoding";
import * as Y from "yjs";
  const db = new DatabaseSync(process.argv[1]); db.exec("pragma busy_timeout = 5000; pragma wal_autocheckpoint = 0");
  const put = db.prepare("insert into board_updates (board_id, update_blob, at) values (?, ?, 9)");
  const d = new Y.Doc(); const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  const add = (k) => { const sv = Y.encodeStateVector(d); d.getMap("objects").set(k, { id: k }); put.run(process.argv[2], Y.encodeStateAsUpdate(d, sv)); };
  const end = Date.now() + 6000;
  for (let i = 0; Date.now() < end; i++) { db.exec("begin immediate"); add("a" + i); nap(25); add("b" + i); db.exec("commit"); nap(5); }
`, join(dir, "foundation.db"), busy], { stdio: "inherit" });
const writerDone = new Promise((ok) => writer.on("exit", ok));
await pause(300);
let last = 0;
let snapshots = 0;
for (let i = 0; i < 8; i++) {
  const out = join(dir, `busy-${i}.bin`);
  r = run("--from", dir, "--board", busy, "--to", base, "--keep", out);
  assert.equal(r.code, 0, r.out);
  const d = new Y.Doc();
  Y.applyUpdate(d, readFileSync(out));
  const keys = [...d.getMap("objects").keys()];
  const as = keys.filter((k) => k.startsWith("a")).length;
  assert.equal(as * 2, keys.length, `snapshot ${i}: whole pairs only (${keys.length} cards)`);
  for (const k of keys) assert.ok(d.getMap("objects").has((k[0] === "a" ? "b" : "a") + k.slice(1)), `snapshot ${i}: ${k} has its pair`);
  assert.ok(keys.length >= last, "a later snapshot holds at least what an earlier one did");
  if (keys.length > last) snapshots++;
  last = keys.length;
}
assert.equal(await writerDone, 0, "the writer was never blocked or failed by the snapshots");
assert.ok(snapshots >= 3 && last > 0, `snapshots were taken while it wrote (${snapshots} grew, ${last} cards)`);
// (4) a transaction still open when the snapshot is taken is not in it
server.exec("begin immediate");
server.prepare("insert into boards values (?, 'Not committed', 'grid', null, 9)").run(`open-tx-${tag}`);
r = run("--from", dir, "--board", `open-tx-${tag}`, "--to", base);
assert.equal(r.code, 2, "an uncommitted grid is not there to send: " + r.out.slice(0, 200));
server.exec("rollback");
server.close();
// and no session or scratch file is left behind by the script
assert.ok(readdirSync(dir).every((f) => f.startsWith("foundation.db") || f.endsWith(".bin") || f === "files"));
assert.equal(readdirSync(tmpdir()).filter((f) => f.startsWith("foundation-seed-")).length, scratchBefore, "its temporary snapshots are removed");

rmSync(dir, { recursive: true, force: true });
console.log(`seed: ok (${open}, ${closed} on ${base})`);
process.exit(0);
