/**
 * The company's own emoji: `:name:` pictures in ChatForm (the shapes: packages/protocol/src/chatmedia.ts).
 *
 *  - A **person** adds one, from their own session: never an agent, never a view-only account. It is listed with who
 *    added it.
 *  - The picture is a PNG, a GIF or a WebP, read by its bytes and not by what the request calls it, at most
 *    COMPANY_EMOJI_BYTES and COMPANY_EMOJI_SIDE. A still one is square. One that moves brings a still of itself.
 *  - **Removing** one needs `confirm`, is its adder's or an admin's, and archives it: it is no longer offered, and
 *    everything written with it still draws it. So a name is one picture's for good: an archived name can be brought
 *    back by the same people, and never given to another picture.
 *  - Anyone signed in may see them, as they may see who is here. The file is a chat upload; it opens through its
 *    emoji, not by its own address.
 */

import { randomBytes } from "node:crypto";
import { COMPANY_EMOJI_BYTES, COMPANY_EMOJI_NAME, COMPANY_EMOJI_SIDE, slackEmoji, type CompanyEmoji, type UserInfo } from "@foundation/protocol";
import { audit } from "./audit.ts";
import { requirePerson, requireUser } from "./auth.ts";
import { all, db, one, run } from "./db.ts";
import { serveFile, storeFile } from "./files.ts";
import { HttpError, readJson, type Router } from "./http.ts";
import { probeImage } from "./imagelod.ts";

db.exec(`
create table if not exists chat_emoji (
  id text primary key,
  -- one picture's for good, archived or not: what was written with it keeps drawing it
  name text not null unique,
  file_id text not null,
  -- the first frame of one that moves
  still_id text,
  added_by text not null,
  added_name text not null,
  created_at integer not null,
  archived_at integer,
  archived_by text,
  request_id text,
  unique (added_by, request_id)
);
`);

interface Row {
  id: string;
  name: string;
  file_id: string;
  still_id: string | null;
  added_by: string;
  added_name: string;
  created_at: number;
  archived_at: number | null;
}

const view = (r: Row): CompanyEmoji => ({ id: r.id, name: r.name, by: { id: r.added_by, name: r.added_name }, createdAt: r.created_at, animated: r.still_id !== null, archivedAt: r.archived_at });
const get = (id: string) => one<Row>("select * from chat_emoji where id = ?", id);
export const listEmoji = (): CompanyEmoji[] => all<Row>("select * from chat_emoji order by name").map(view);

/** more than one frame: read from the picture's own blocks (a GIF's image blocks, a WebP's flag, a PNG's acTL) */
export function moves(buf: Buffer, format: string): boolean {
  if (format === "webp") return buf.toString("ascii", 12, 16) === "VP8X" && (buf[20] & 0x02) !== 0;
  if (format === "png") {
    for (let at = 8; at + 12 <= buf.length; at += 12 + buf.readUInt32BE(at)) {
      const type = buf.toString("ascii", at + 4, at + 8);
      if (type === "acTL") return true;
      if (type === "IDAT") return false;
    }
    return false;
  }
  if (format !== "gif") return false;
  const table = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  const blocks = (at: number) => {
    while (at < buf.length && buf[at]) at += buf[at] + 1;
    return at + 1;
  };
  let frames = 0;
  let at = 13 + table(buf[10] ?? 0);
  while (at < buf.length && buf[at] !== 0x3b) {
    if (buf[at] === 0x21) at = blocks(at + 2);
    else if (buf[at] === 0x2c) {
      if (++frames > 1) return true;
      at = blocks(at + 10 + table(buf[at + 9] ?? 0) + 1);
    } else break;
  }
  return false;
}

const MIME = { png: "image/png", gif: "image/gif", webp: "image/webp" } as const;

/** the picture in a request, held to the rules by its own bytes */
function picture(raw: unknown, what: string): { bytes: Buffer; mime: string; width: number; height: number; moves: boolean } {
  if (typeof raw !== "string" || !raw) throw new HttpError(400, `${what}: a picture, as base64`);
  // the length says the size before anything is decoded
  if (raw.length > Math.ceil(COMPANY_EMOJI_BYTES / 3) * 4 + 4) throw new HttpError(413, `an emoji's picture is at most ${COMPANY_EMOJI_BYTES / 1024} KB`);
  const bytes = Buffer.from(raw, "base64");
  if (bytes.length > COMPANY_EMOJI_BYTES) throw new HttpError(413, `an emoji's picture is at most ${COMPANY_EMOJI_BYTES / 1024} KB`);
  const probe = probeImage(bytes);
  const mime = probe && MIME[probe.format as keyof typeof MIME];
  if (!probe || !mime) throw new HttpError(400, "an emoji is a PNG, a GIF or a WebP");
  if (Math.max(probe.width, probe.height) > COMPANY_EMOJI_SIDE) throw new HttpError(400, `an emoji's picture is at most ${COMPANY_EMOJI_SIDE} px a side`);
  return { bytes, mime, width: probe.width, height: probe.height, moves: moves(bytes, probe.format) };
}

const writer = (u: UserInfo, what: string) => {
  if (u.role !== "admin" && u.role !== "member") throw new HttpError(403, `${what} needs more than a view-only account`);
  return u;
};
const said = (u: UserInfo, action: string, name: string) => void audit({ actor_kind: "person", actor_id: u.id, actor_name: u.name, door: "route", action, target: `:${name}:`, decision: "allowed" });

export async function addEmoji(u: UserInfo, body: Record<string, unknown>): Promise<CompanyEmoji> {
  writer(u, "Adding an emoji");
  const request = typeof body.request_id === "string" ? body.request_id.slice(0, 120) : "";
  if (!request) throw new HttpError(400, "request_id: one per emoji added, so a retry adds it once");
  const before = one<Row>("select * from chat_emoji where added_by = ? and request_id = ?", u.id, request);
  if (before) return view(before);
  const name = String(body.name ?? "");
  if (!COMPANY_EMOJI_NAME.test(name)) throw new HttpError(400, "an emoji's name is 2 to 32 small letters, numbers, _, + or -");
  if (slackEmoji(name) !== `:${name}:`) throw new HttpError(409, `:${name}: is ${slackEmoji(name)} already`);
  const taken = () => {
    const other = one<Row>("select * from chat_emoji where name = ?", name);
    if (other) throw new HttpError(409, other.archived_at ? `:${name}: was one before, and what was written with it still shows it: pick another name` : `:${name}: is here already, added by ${other.added_name}`);
  };
  taken();
  const main = picture(body.picture, "picture");
  if (!main.moves && main.width !== main.height) throw new HttpError(400, "an emoji's picture is square");
  const still = main.moves ? picture(body.still, "still") : null;
  if (still?.moves) throw new HttpError(400, "still: one frame of it");
  const keep = (p: { bytes: Buffer; mime: string }, tail = "") => storeFile(p.bytes, { name: `${name}${tail}.${p.mime.slice(6)}`, mime: p.mime, boardId: "chat", userId: u.id, about: `the emoji :${name}:` });
  const file = await keep(main);
  const first = still && (await keep(still, "-still"));
  // the archive was awaited: the same retry, or someone else's of that name, may have landed meanwhile
  const landed = one<Row>("select * from chat_emoji where added_by = ? and request_id = ?", u.id, request);
  if (landed) return view(landed);
  taken();
  const id = `ce_${randomBytes(8).toString("hex")}`;
  run("insert into chat_emoji (id, name, file_id, still_id, added_by, added_name, created_at, request_id) values (?, ?, ?, ?, ?, ?, ?, ?)", id, name, file.id, first?.id ?? null, u.id, u.name, Date.now(), request);
  said(u, "chat.emoji.add", name);
  return view(get(id)!);
}

/** put one away, or bring it back: its adder's, or an admin's */
export function archiveEmoji(u: UserInfo, id: string, body: Record<string, unknown>, away: boolean): CompanyEmoji {
  writer(u, away ? "Removing an emoji" : "Bringing an emoji back");
  const e = get(id);
  if (!e) throw new HttpError(404, "no such emoji");
  if (e.added_by !== u.id && u.role !== "admin") throw new HttpError(403, `:${e.name}: is ${e.added_name}'s: they or an admin can ${away ? "remove it" : "bring it back"}`);
  if (away && body.confirm !== true) throw new HttpError(400, "confirm: true removes it. What was written with it still shows it");
  if ((e.archived_at !== null) !== away) {
    run("update chat_emoji set archived_at = ?, archived_by = ? where id = ?", away ? Date.now() : null, away ? u.id : null, id);
    said(u, away ? "chat.emoji.archive" : "chat.emoji.restore", e.name);
  }
  return view(get(id)!);
}

export function emojiRoutes(r: Router) {
  r.get("/api/chat/emoji", (req) => {
    requireUser(req);
    return { emoji: listEmoji() };
  });
  r.post("/api/chat/emoji", async (req) => ({ emoji: await addEmoji(requirePerson(req, "Adding an emoji"), await readJson(req)) }));
  r.post("/api/chat/emoji/:id/archive", async (req) => ({ emoji: archiveEmoji(requirePerson(req, "Removing an emoji"), req.params.id, await readJson(req), true) }));
  r.post("/api/chat/emoji/:id/restore", async (req) => ({ emoji: archiveEmoji(requirePerson(req, "Bringing an emoji back"), req.params.id, await readJson(req), false) }));
  r.get("/api/chat/emoji/:id/picture", (req, res) => {
    requireUser(req);
    const e = get(req.params.id);
    if (!e) throw new HttpError(404, "no such emoji");
    return serveFile(req, res, (req.query.get("still") && e.still_id) || e.file_id);
  });
}
