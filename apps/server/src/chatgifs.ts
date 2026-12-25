/**
 * The GIF shelf in ChatForm: the GIFs a person can already open, found by name and by the words around them (the shape:
 * packages/protocol/src/chatmedia.ts `ChatGif`).
 *
 *  - It holds the GIFs in conversations this **person** can read, from messages that stand, and the ones they kept. It is
 *    asked afresh each time, so one leaves the shelf with the message that carried it, or when they leave its conversation;
 *    keeping one is a mark on the shelf, never a way to go on seeing a file.
 *  - It is a person's: an agent has no shelf, not even with its person's session.
 *  - Nothing here asks any other service. GIF search services were read for this (2026-12-24) and none fits: Tenor
 *    has closed, GIPHY and Klipy both forbid keeping a copy and passing a search through a server of ours. What is typed
 *    stays on this server.
 */

import type { ChatGif, UserInfo } from "@foundation/protocol";
import { requirePerson } from "./auth.ts";
import { canSeeChannel, canSeeChatFile, getChannel } from "./chat.ts";
import { all, db, one, run } from "./db.ts";
import { HttpError, readJson, type Router } from "./http.ts";
import { canSeeBoard } from "./members.ts";

db.exec(`
create table if not exists chat_gifs_kept (
  user_id text not null,
  file_id text not null,
  kept_at integer not null,
  primary key (user_id, file_id)
);
`);

/** the most messages looked back through, and the most GIFs handed back */
const LOOK = 3000;
const SHELF = 90;

interface FileRow {
  id: string;
  name: string;
  size: number;
  sha256: string;
  width: number | null;
  height: number | null;
  created_at: number;
}
interface Carried extends FileRow {
  message: string;
  channel_id: string;
  text: string;
  author_json: string;
  said_at: number;
  /** the message before it, in the same thread or channel: a GIF is mostly an answer to it */
  before: string | null;
}

/** may they open it: a chat upload by who can read it, a grid's file by who can see the grid (as attaching one asks) */
function opens(user: UserInfo, fileId: string): boolean {
  const f = one<{ board_id: string | null }>("select board_id from files where id = ? and archived_at is null", fileId);
  return Boolean(f && (f.board_id === "chat" ? canSeeChatFile(user, fileId) : f.board_id ? canSeeBoard(user, f.board_id) : false));
}

/** a word of the search, against what a GIF goes by: 3 its name, 2 what was said with it, 1 what was said before it or who sent it */
export function gifScore(q: string, g: { name: string; words: string; around: string }): number {
  const words = q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (!words.length) return 0;
  const starts = (text: string, w: string) => (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).some((x) => x.startsWith(w));
  let total = 0;
  for (const w of words) {
    const s = starts(g.name.replace(/\.gif$/i, ""), w) ? 3 : starts(g.words, w) ? 2 : starts(g.around, w) ? 1 : 0;
    // every word has to be there somewhere
    if (!s) return 0;
    total += s;
  }
  return total;
}

const oneLine = (s: string, max = 120) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};
const nameOf = (json: string) => {
  try {
    return String((JSON.parse(json) as { name?: unknown }).name ?? "");
  } catch {
    return "";
  }
};

export function gifShelf(user: UserInfo, q = ""): { gifs: ChatGif[]; more: boolean } {
  const carried = all<Carried>(
    `select f.id, f.name, f.size, f.sha256, f.width, f.height, f.created_at, m.id as message, m.channel_id, m.text, m.author_json, m.created_at as said_at,
       (select p.text from chat_messages p where p.channel_id = m.channel_id and p.seq < m.seq and p.deleted_at is null and p.root_id is m.root_id order by p.seq desc limit 1) as before
     from chat_files cf join files f on f.id = cf.file_id join chat_messages m on m.id = cf.message_id
     where f.mime = 'image/gif' and f.archived_at is null and m.deleted_at is null
     order by m.created_at desc limit ?`,
    LOOK,
  );
  const channels = new Map<string, string | null>();
  /** the conversation's name, or null where this person can't read it */
  const here = (id: string): string | null => {
    if (!channels.has(id)) {
      const c = getChannel(id);
      const said = c?.kind === "open" || c?.kind === "private" ? `#${c.name}` : c?.name || "a direct message";
      channels.set(id, c && canSeeChannel(user, c) ? said : null);
    }
    return channels.get(id)!;
  };
  const kept = new Map(all<{ file_id: string; kept_at: number }>("select file_id, kept_at from chat_gifs_kept where user_id = ?", user.id).map((r) => [r.file_id, r.kept_at]));

  const shelf = new Map<string, { gif: ChatGif; around: string; order: number }>();
  const file = (r: FileRow) => ({ id: r.id, name: r.name, mime: "image/gif", size: r.size, ...(r.width && r.height ? { w: r.width, h: r.height } : {}) });
  for (const r of carried) {
    const channel = here(r.channel_id);
    if (channel === null) continue;
    const by = nameOf(r.author_json);
    const around = `${r.before ?? ""} ${by}`;
    const was = shelf.get(r.sha256);
    if (was) {
      // the same picture, sent before: found by those words too
      was.around += ` ${r.text} ${around}`;
      if (kept.has(r.id)) was.gif.kept = true;
    } else shelf.set(r.sha256, { gif: { file: file(r), words: oneLine(r.text), from: { message: r.message, channel: { id: r.channel_id, name: channel }, by }, at: r.said_at, kept: kept.has(r.id) }, around, order: r.said_at });
  }
  // kept, and on no message they can read now: theirs still if it is a file they may open (their own upload)
  for (const [id, at] of kept) {
    const r = one<FileRow>("select id, name, size, sha256, width, height, created_at from files where id = ? and archived_at is null", id);
    if (!r || !opens(user, id)) continue;
    const was = shelf.get(r.sha256);
    if (was) was.gif.kept = true;
    else shelf.set(r.sha256, { gif: { file: file(r), words: "", from: null, at, kept: true }, around: "", order: at });
  }

  let found = [...shelf.values()].map((x) => ({ ...x, score: 0 }));
  if (q.trim()) found = found.map((x) => ({ ...x, score: gifScore(q, { name: x.gif.file.name, words: x.gif.words, around: x.around }) })).filter((x) => x.score > 0);
  found.sort((a, b) => b.score - a.score || Number(b.gif.kept) - Number(a.gif.kept) || b.order - a.order);
  return { gifs: found.slice(0, SHELF).map((x) => x.gif), more: found.length > SHELF };
}

export function keepGif(user: UserInfo, fileId: string, on: boolean): boolean {
  if (on) {
    const f = one<{ mime: string }>("select mime from files where id = ? and archived_at is null", fileId);
    // a file they can't open answers like one that isn't there
    if (!f || !opens(user, fileId)) throw new HttpError(404, "no such file");
    if (f.mime !== "image/gif") throw new HttpError(400, "only a GIF goes on the shelf");
    run("insert or ignore into chat_gifs_kept (user_id, file_id, kept_at) values (?, ?, ?)", user.id, fileId, Date.now());
    return true;
  }
  // the same picture under another file is the same one on the shelf
  run("delete from chat_gifs_kept where user_id = ? and file_id in (select b.id from files a join files b on b.sha256 = a.sha256 where a.id = ?)", user.id, fileId);
  return false;
}

export function gifRoutes(r: Router) {
  r.get("/api/chat/gifs", (req) => gifShelf(requirePerson(req, "The GIF shelf"), (req.query.get("q") ?? "").slice(0, 200)));
  r.post("/api/chat/gifs/:file/keep", async (req) => {
    const user = requirePerson(req, "Keeping a GIF");
    const body = await readJson<{ on?: unknown }>(req);
    return { kept: keepGif(user, req.params.file, body.on !== false) };
  });
}
