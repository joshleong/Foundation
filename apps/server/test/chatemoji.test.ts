/**
 * Company emoji (src/chatemoji.ts): a person adds one, never an agent and never a view-only account; the picture is held
 * to the rules by its own bytes; removing needs `confirm`, is its adder's or an admin's, and archives: the picture still
 * opens for what was written with it, and its name goes to no other picture; a retry with its `request_id` adds one.
 */

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encode as encodePng } from "fast-png";
import { COMPANY_EMOJI_BYTES, companyEmojiName, type CompanyEmoji } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-chatemoji-"));
process.env.FOUNDATION_ADMIN_EMAILS = "boss@normal.dev";

const { all, one, run } = await import("../src/db.ts");
const auth = await import("../src/auth.ts");
const { Router, HttpError, json } = await import("../src/http.ts");
const { emojiRoutes, moves } = await import("../src/chatemoji.ts");

const ada = auth.upsertUser("ada@normal.dev", "Ada Lovelace");
const kai = auth.upsertUser("kai@normal.dev", "Kai Moreno");
const boss = auth.upsertUser("boss@normal.dev", "Bo Admin");
const vic = auth.upsertUser("vic@normal.dev", "Vic Viewer");
for (const [u, role] of [[ada, "member"], [kai, "member"], [boss, "admin"], [vic, "viewer"]] as const) run("update users set role = ? where id = ?", role, u.id);
const cookie = (id: string) => ({ cookie: `foundation_session=${auth.createSession(id)}` });
const AS = { ada: cookie(ada.id), kai: cookie(kai.id), boss: cookie(boss.id), vic: cookie(vic.id), agent: { authorization: `Bearer ${auth.createSession(ada.id, 3600_000, "agent")}` }, nobody: {} };

let server: Server;
let base = "";
before(async () => {
  const r = new Router();
  emojiRoutes(r);
  server = createServer(async (rawReq, res) => {
    const req = rawReq as Parameters<Parameters<typeof r.get>[1]>[0];
    const url = new URL(req.url ?? "/", "http://local");
    req.query = url.searchParams;
    try {
      const m = r.match(req.method ?? "GET", url.pathname);
      if (!m) throw new HttpError(404, "not found");
      req.params = m.params;
      const out = await m.handler(req, res);
      if (!res.headersSent && out !== undefined) json(res, out);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      if (!res.headersSent) json(res, { error: (e as Error).message }, status);
    }
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

type Who = keyof typeof AS;
async function ask(who: Who, path: string, body?: unknown) {
  const res = await fetch(base + path, { method: body ? "POST" : "GET", headers: { ...AS[who], "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = (await res.json().catch(() => ({}))) as { error?: string; emoji?: CompanyEmoji };
  return { status: res.status, error: j.error ?? "", emoji: j.emoji as CompanyEmoji };
}
const list = async () => (await (await fetch(`${base}/api/chat/emoji`, { headers: AS.vic })).json() as { emoji: CompanyEmoji[] }).emoji;

const png = (w: number, h = w, shade = 120) => Buffer.from(encodePng({ width: w, height: h, data: new Uint8Array(w * h * 4).fill(shade), channels: 4 })).toString("base64");
/** a GIF of `n` one-pixel frames, by hand */
const gif = (n: number) => {
  const frame = [0x21, 0xf9, 4, 0, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0];
  return Buffer.from([...Buffer.from("GIF89a"), 1, 0, 1, 0, 0x80, 0, 0, 255, 0, 0, 0, 0, 0, ...Array.from({ length: n }, () => frame).flat(), 0x3b]).toString("base64");
};
let n = 0;
const add = (who: Who, name: string, extra: Record<string, unknown> = {}) => ask(who, "/api/chat/emoji", { name, picture: png(32, 32, ++n), request_id: `add-${n}`, ...extra });

test("a person adds one, and everyone signed in sees it, with who added it", async () => {
  const made = await add("ada", "shipit");
  assert.equal(made.status, 200, made.error);
  assert.deepEqual([made.emoji.name, made.emoji.by.name, made.emoji.animated, made.emoji.archivedAt], ["shipit", "Ada Lovelace", false, null]);
  assert.equal((await list()).length, 1);
  const pic = await fetch(`${base}/api/chat/emoji/${made.emoji.id}/picture`, { headers: AS.vic });
  assert.deepEqual([pic.status, pic.headers.get("content-type")], [200, "image/png"]);
  await pic.arrayBuffer();
  assert.equal((await fetch(`${base}/api/chat/emoji/${made.emoji.id}/picture`)).status, 401, "nobody signed out");
  assert.equal((await fetch(`${base}/api/chat/emoji`)).status, 401);
});

test("never an agent, never a view-only account, never nobody", async () => {
  assert.equal((await add("agent", "by_agent")).status, 403);
  assert.equal((await add("vic", "by_viewer")).status, 403);
  assert.equal((await add("nobody", "by_nobody")).status, 401);
  assert.equal((await list()).length, 1);
});

test("a retry adds one; a taken name, a character's own name and a bad name are refused", async () => {
  const again = { name: "party_parrot", picture: png(16), request_id: "same" };
  const a = await ask("ada", "/api/chat/emoji", again);
  const b = await ask("ada", "/api/chat/emoji", again);
  assert.equal(a.emoji.id, b.emoji.id);
  assert.equal((await ask("ada", "/api/chat/emoji", { ...again, request_id: undefined })).status, 400);
  const taken = await add("kai", "shipit");
  assert.equal(taken.status, 409);
  assert.match(taken.error, /added by Ada Lovelace/);
  assert.match((await add("kai", "tada")).error, /🎉/);
  for (const bad of ["Ship It", "x", "a".repeat(33), "-dash", "", "a:b"]) assert.equal((await add("kai", bad)).status, 400, bad);
  assert.equal(companyEmojiName("Ship it!"), "ship_it");
  assert.equal(companyEmojiName("  Élan-Vital.png "), "elan-vital_png");
  assert.equal(companyEmojiName("!"), "");
});

test("the picture is what its bytes say: its kind, its size, its shape, and whether it moves", async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString("base64");
  assert.match((await add("kai", "svg_one", { picture: svg })).error, /PNG, a GIF or a WebP/);
  assert.equal((await add("kai", "big_one", { picture: Buffer.alloc(COMPANY_EMOJI_BYTES + 1, 7).toString("base64") })).status, 413);
  assert.match((await add("kai", "wide_one", { picture: png(600) })).error, /512 px/);
  assert.match((await add("kai", "oblong", { picture: png(32, 16) })).error, /square/);
  assert.equal(moves(Buffer.from(gif(1), "base64"), "gif"), false);
  assert.equal(moves(Buffer.from(gif(3), "base64"), "gif"), true);
  assert.equal((await add("kai", "dancing", { picture: gif(3) })).status, 400, "one that moves brings a still");
  assert.equal((await add("kai", "dancing", { picture: gif(3), still: gif(2) })).status, 400, "which doesn't");
  const ok = await add("kai", "dancing", { picture: gif(3), still: png(1) });
  assert.equal(ok.emoji.animated, true, ok.error);
  const type = async (q: string) => {
    const res = await fetch(`${base}/api/chat/emoji/${ok.emoji.id}/picture${q}`, { headers: AS.ada });
    await res.arrayBuffer();
    return res.headers.get("content-type");
  };
  assert.deepEqual([await type(""), await type("?still=1")], ["image/gif", "image/png"]);
});

test("removing needs confirm, is its adder's or an admin's, and archives: it still draws, and its name stays its own", async () => {
  const e = (await list()).find((x) => x.name === "shipit")!;
  const at = (what: string) => `/api/chat/emoji/${e.id}/${what}`;
  assert.equal((await ask("ada", at("archive"), {})).status, 400);
  assert.equal((await ask("kai", at("archive"), { confirm: true })).status, 403);
  assert.equal((await ask("agent", at("archive"), { confirm: true })).status, 403);
  assert.equal((await ask("vic", at("archive"), { confirm: true })).status, 403);
  assert.equal((await list()).find((x) => x.id === e.id)!.archivedAt, null, "nothing yet");
  const gone = await ask("ada", at("archive"), { confirm: true });
  assert.ok(gone.emoji.archivedAt);
  assert.equal((await ask("ada", at("archive"), { confirm: true })).emoji.archivedAt, gone.emoji.archivedAt, "twice is once");
  const pic = await fetch(base + at("picture"), { headers: AS.kai });
  assert.equal(pic.status, 200, "what was written with it still shows it");
  await pic.arrayBuffer();
  assert.equal(one<{ archived_at: number | null }>("select f.archived_at from files f join chat_emoji e on e.file_id = f.id where e.id = ?", e.id)!.archived_at, null, "the file is untouched");
  assert.match((await add("kai", "shipit")).error, /pick another name/);
  assert.equal((await ask("kai", at("restore"), {})).status, 403);
  assert.equal((await ask("boss", at("restore"), {})).emoji.archivedAt, null, "an admin may");
});

test("adding and removing are on the record, by name", () => {
  const said = all<{ action: string; actor_id: string; target: string }>("select action, actor_id, target from audit_log where action like 'chat.emoji.%'");
  assert.deepEqual(said.filter((x) => x.target === ":shipit:").map((x) => [x.action, x.actor_id]), [["chat.emoji.add", ada.id], ["chat.emoji.archive", ada.id], ["chat.emoji.restore", boss.id]]);
});
