#!/usr/bin/env node
// Bring one grid from a computer's Foundation to the team's shared server (apps/chatserver; docs/hosting.md
// "On Vercel"), so everyone can open it there.
//
//   node scripts/seed-chatserver.mjs --from <data folder> --to <server address> [--board company] [--as <id there>]
//   …the same with --confirm to do it
//
// The server is always named (--to): there is no default, so nothing reaches the team's server by accident.
//
// <data folder> is the desktop app's built-in server's (macOS: ~/Library/Application Support/co.normallab.foundation/data;
// Windows: %APPDATA%\co.normallab.foundation\data) or a checkout's `data/`. It is only read: the script
// takes one consistent snapshot (below) into a temporary folder and reads that.
//
// - Without --confirm it only says what it would send: the grid, its size, whether it is restricted.
// - It signs in as you, the way the app does: it prints an address and a code, you open the address, sign in with
//   Google and press "This is me" if the code matches. Only an admin of the shared server can bring a grid in. The
//   session is kept in memory for this one run and never written anywhere. (--dev-login <email> is for a local
//   test server only.)
// - The server makes the grid; it never writes over one that is there (a company grid nobody has written to yet
//   gives way). The same run again changes nothing (`request_id`).
// - A grid that only some people can see here is brought in restricted to the same people, by their addresses,
//   and whoever could only read it here only reads it there. Nobody gains anything by the move.
// - The grid keeps its identity (its epoch), so a device that already holds it goes on with it.
// - To undo: archive the grid there (the app's side menu, or POST /api/boards/<id>/archive). Archiving deletes
//   nothing and it can be restored. The company's own grid ("company") can't be archived. Try a separate
//   test server first: --as changes the Grid ID, but files keep their original IDs on this server.
// - --back <file> --to <server> --board <id> is the other direction and only reads: it writes the grid as the
//   shared server holds it now to a file here (see below).
// - --keep <file> writes the current Grid as one Yjs update, without history or file bytes.
// - Carries the Grid's recorded history and its referenced files (4 MB each). A Grid over 3 MB, or an import
//   body over 4 MB with history and metadata, needs a full Foundation server. Chat stays on its own server.
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as pause } from "node:timers/promises";
import * as Y from "yjs";
import { gridHistory } from "./grid-history.mjs";
import { gridFiles, verifiedBytes } from "./grid-media.mjs";

const args = process.argv.slice(2);
const arg = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const from = arg("--from");
const board = arg("--board") ?? "company";
const to = (arg("--to") ?? "").replace(/\/$/, "");
const keep = arg("--keep");
const as = arg("--as");
const devLogin = arg("--dev-login");
const confirm = args.includes("--confirm");
const LIMIT = 3 * 1024 * 1024;

const back = arg("--back");
if (!/^https:\/\/[^/]+$/.test(to) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(to)) {
  console.error("Say where to: --to <the server's address> (https, or a local test server).");
  process.exit(2);
}

async function signIn() {
  let session;
  if (devLogin) {
    const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(to);
    if (!local) {
      console.error("--dev-login is for a local test server only.");
      process.exit(2);
    }
    const r = await call("/auth/dev", { body: { email: devLogin, name: devLogin.split("@")[0], bearer: true } });
    session = r.data.session;
    if (!session) {
      console.error(`Dev login refused: ${r.data.error ?? r.status}`);
      process.exit(1);
    }
  } else {
    const begun = await call("/auth/app/begin", { body: {} });
    if (begun.status !== 200) {
      console.error(`The server didn't start a sign-in: ${begun.data.error ?? begun.status}`);
      process.exit(1);
    }
    console.log(`\nOpen this address in your browser and sign in with Google:\n\n  ${begun.data.url}\n\nThe page will show a code. Press "This is me" only if it is:  ${begun.data.code}\n`);
    const until = Date.now() + (begun.data.expiresIn ?? 300) * 1000;
    while (Date.now() < until && !session) {
      await pause(2000);
      const r = await call("/auth/app/poll", { token: begun.data.poll, body: {} });
      if (r.data.status === "ok") session = r.data.session;
      else if (r.data.status === "error" || r.status === 404) {
        console.error(`Sign-in didn't finish: ${r.data.error ?? "it expired"}`);
        process.exit(1);
      }
    }
    if (!session) {
      console.error("Sign-in timed out.");
      process.exit(1);
    }
  }
  return session;
}

// --back <file>: the other direction, read-only. The grid as the shared server holds it now, written to a file
// on this computer as one Yjs update. Applied to the copy the grid came from (same epoch), the two merge as any
// two windows do, so what was written on either side since is kept. Nothing on the server changes.
if (back) {
  const session = await signIn();
  const got = await call(`/api/boards/${encodeURIComponent(board)}/export`, { token: session });
  await call("/auth/logout", { token: session, body: {} });
  if (got.status !== 200) {
    console.error(`Not read (${got.status}): ${got.data.error ?? "the server refused"}`);
    process.exit(1);
  }
  const bytes = Buffer.from(got.data.update, "base64");
  const check = new Y.Doc();
  Y.applyUpdate(check, bytes); // it reads as a grid, or this throws and nothing is written
  writeFileSync(resolve(back), bytes, { flag: "wx" });
  console.log(`${got.data.name} (${board}) as of ${new Date().toISOString()}: ${check.getMap("sections").size} sections, ${check.getMap("objects").size} cards, epoch ${got.data.epoch}`);
  console.log(`Written to ${resolve(back)}. Nothing on ${to} changed.`);
  process.exit(0);
}

if (!from) {
  console.error("Say where from: --from <data folder> (see the top of this file).");
  process.exit(2);
}
if (as !== undefined && !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(as)) {
  console.error("--as: a short id (lowercase letters, digits, - and _).");
  process.exit(2);
}
const targetId = as ?? board;
if (board === "chat" || targetId === "chat" || !/^[A-Za-z0-9_-]{1,64}$/.test(targetId)) {
  console.error("Name a Grid with a valid destination ID.");
  process.exit(2);
}
const file = join(resolve(from), "foundation.db");
if (!existsSync(file)) {
  console.error(`No Foundation database at ${file}.`);
  process.exit(2);
}
// One consistent snapshot, taken by SQLite itself as scripts/hosted-backup.mjs does: `vacuum into` on a read-only
// connection runs in one read transaction, so the snapshot holds everything committed up to that instant
// (what is still in the -wal file included) and nothing of a transaction in flight. The server may be running.
// The snapshot is checked whole before it is read, lives in a temporary folder and is removed when this run ends.
// The source is never written: its tables, rows and main file stay as they are (SQLite may leave its own empty
// -wal/-shm side files beside a database nobody else has open).
const scratch = mkdtempSync(join(tmpdir(), "foundation-seed-"));
let db;
process.on("exit", () => {
  if (db?.isOpen) db.close();
  rmSync(scratch, { recursive: true, force: true });
});
const snap = join(scratch, "snapshot.db");
try {
  const live = new DatabaseSync(file, { readOnly: true });
  try {
    live.exec("pragma busy_timeout = 10000");
    live.exec(`vacuum into '${snap.replace(/'/g, "''")}'`);
  } finally {
    live.close();
  }
} catch (e) {
  console.error(`Couldn't take a snapshot of that database: ${e.message}`);
  process.exit(1);
}
db = new DatabaseSync(snap, { readOnly: true });
if (Object.values(db.prepare("pragma integrity_check").get() ?? {})[0] !== "ok") {
  console.error("The snapshot of that database failed its integrity check. Nothing was sent.");
  process.exit(1);
}
const row = db.prepare("select id, name, kind from boards where id = ? and archived_at is null").get(board);
if (!row) {
  const names = db.prepare("select id, name from boards where archived_at is null order by updated_at desc limit 30").all();
  console.error(`No grid "${board}" there. The grids it has:\n${names.map((b) => `  ${b.id}  ${b.name}`).join("\n")}`);
  process.exit(2);
}
if (row.kind && row.kind !== "grid" && row.kind !== "deck") {
  console.error(`"${row.name}" is a ${row.kind}; the shared server keeps grids and presentations.`);
  process.exit(2);
}
const doc = new Y.Doc();
for (const r of db.prepare("select update_blob from board_updates where board_id = ? order by seq").all(board)) Y.applyUpdate(doc, r.update_blob);
const update = Y.encodeStateAsUpdate(doc);
const members = db.prepare("select u.email from board_members m join users u on u.id = m.user_id where m.board_id = ?").all(board).map((m) => String(m.email).toLowerCase());
// who could only read this grid here (roles.ts boardRole: an admin's setting for them on this grid, else their
// account; and a restricted grid's own view-only members). They read only there too. Admins are the other
// server's own to name: nobody is made one by this.
const viewers = db
  .prepare(
    `select lower(u.email) email from users u
      left join board_roles r on r.board_id = ? and r.user_id = u.id
      left join board_members m on m.board_id = ? and m.user_id = u.id
     where u.email is not null and u.email like '%@%' and u.role != 'admin'
       and (r.role = 'viewer' or (r.role is null and u.role = 'viewer') or m.role = 'viewer')`,
  )
  .all(board, board)
  .map((v) => v.email);
const sections = doc.getMap("sections").size;
const cards = doc.getMap("objects").size;
const epoch = doc.getMap("meta").get("epoch");
console.log(`${row.name} (${board}): ${sections} section${sections === 1 ? "" : "s"}, ${cards} card${cards === 1 ? "" : "s"}, ${(update.length / 1024).toFixed(0)} KB`);
console.log(members.length ? `Restricted here to ${members.length} ${members.length === 1 ? "person" : "people"}: it stays restricted to them there.` : "Open to everyone signed in here: it will be open to everyone signed in there.");
console.log(`As of ${new Date().toISOString()} (a snapshot: anything written to it here after this is not in it).`);
console.log(viewers.length ? `${viewers.length} ${viewers.length === 1 ? "person" : "people"} can only read it here: they will only read it there.` : "Nobody is view-only on it here.");
console.log(`To ${to} as "${targetId}".`);
if (update.length > LIMIT) {
  console.error(`That is over the ${LIMIT / 1024 / 1024} MB a grid brought in this way may be. It needs a Foundation server of its own (docs/hosting.md).`);
  process.exit(1);
}
let history, files;
try {
  const refs = gridFiles(doc);
  history = gridHistory(db, board, doc, refs.watch);
  files = refs.verify(db, resolve(from), board);
} catch (error) {
  console.error(error.message, error.message.includes("Nothing sent.") ? "" : "Nothing sent.");
} finally {
  db.close();
}
if (!files) process.exit(1);
const media = files.map(({ id, sha256 }) => ({ id, sha256 }));
const total = files.reduce((sum, file) => sum + file.size, 0);
console.log(`${files.length} linked file${files.length === 1 ? "" : "s"} (${total} bytes), verified locally.`);
console.log(history ? `History begins ${new Date(history.at).toISOString()} with ${history.updates.length} subsequent updates.` : "No recorded history.");
if (files.length && as) console.log("File IDs stay the same. A trial under another Grid ID needs a separate server.");

// Edits keep the epoch. Give only the same transfer the same request ID, including
// the separately staged file metadata. The new prefix cannot match a prior
// document-only import keyed just by destination and epoch.
const transfer = {
  id: targetId, name: row.name, kind: row.kind === "deck" ? "deck" : "grid", update: Buffer.from(update).toString("base64"),
  members: members.sort(), viewers: viewers.sort(), history, media: history || media.length ? media : undefined,
};
const metadata = files.map(({ id, name, mime }) => [id, name, mime]);
const request_id = "seed-v2-" + createHash("sha256").update(JSON.stringify([to, transfer, metadata])).digest("hex");
const payload = { ...transfer, request_id };
// Count the actual wire representation including base64 before contacting the server.
const size = Buffer.byteLength(JSON.stringify(payload));
console.log(`Grid, history and file list together use ${size} bytes of the 4 MB request limit.`);
if (size > 4 * 1024 * 1024) {
  console.error("The Grid, history and file list exceed the 4 MB request limit. Use a full Foundation server. Nothing sent.");
  process.exit(1);
}
if (keep) {
  writeFileSync(resolve(keep), update, { flag: "wx" }); // never over a file that is there
  console.log(`Saved the current Grid document (Yjs) to ${resolve(keep)}. This copy excludes history and linked files.`);
}
if (!confirm) {
  console.log("Nothing sent. Run it again with --confirm to bring it in.");
  process.exit(0);
}

async function call(path, { token, body, mime } = {}) {
  const res = await fetch(to + path, {
    method: body === undefined && !path.startsWith("/auth/") ? "GET" : "POST",
    redirect: "error",
    headers: { ...(body !== undefined && { "content-type": mime ?? "application/json" }), ...(token && { authorization: `Bearer ${token}` }) },
    body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

let session;
try {
  if (history || media.length) {
    const caps = await call("/api/capabilities");
    if (caps.status !== 200 || (media.length && caps.data?.gridImportMedia !== true) || (history && caps.data?.gridImportHistory !== true)) {
      throw new Error("This server cannot import all the linked files or history. Update it first. Nothing sent.");
    }
  }
  session = await signIn();
  for (const file of files) {
    const query = new URLSearchParams({ request_id, file_id: file.id, name: file.name, sha256: file.sha256 });
    const staged = await call(`/api/boards/${encodeURIComponent(targetId)}/import-media?${query}`, {
      token: session, body: verifiedBytes(resolve(from), file), mime: file.mime || "application/octet-stream",
    });
    if (staged.status !== 200 || staged.data.id !== file.id) {
      throw new Error(`File ${file.id} refused (${staged.status}): ${staged.data.error ?? "the server refused"}. The Grid was not imported.`);
    }
  }
  const sent = await call("/api/boards/import", { token: session, body: payload });
  if (sent.status !== 200) throw new Error(`Not brought in (${sent.status}): ${sent.data.error ?? "the server refused"}`);
  const there = await call(`/api/boards/${encodeURIComponent(targetId)}/epoch`, { token: session });
  if (sent.data.id !== targetId || there.status !== 200 || (epoch && there.data.epoch !== epoch)) {
    throw new Error(`Brought in, but reading it back didn't match (${there.status}). Look at it in the app before anyone uses it.`);
  }
  console.log(sent.data.existing ? `Already there: "${row.name}" was brought in before. Nothing changed.` : `Brought in: "${row.name}" is on ${to}${sent.data.restricted ? ", restricted to its people" : ""}.`);
  console.log("From now on, work on it there: edits made on this computer's own server don't reach it.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (session) await call("/auth/logout", { token: session, body: {} }).catch(() => console.error("Could not confirm sign-out."));
}
