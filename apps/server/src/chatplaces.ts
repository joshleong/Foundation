/**
 * A chat file and the grids it is on, both ways (the shapes: packages/protocol/src/chatmedia.ts). A file put on a grid is
 * the grid's own record of the same bytes (files.ts `shareFileWith`), so where one went and where one was said are worked
 * out from the bytes' hash each time it is asked. Nothing is written, on the grid or in the conversation.
 *
 *  - It is a person's to ask, about a file they can already open; any other file answers like one that isn't there.
 *  - Where it went names only grids they can see, and only while a card there still shows it.
 *  - Where it was said names only messages that stand in conversations they can read, admins included: to everyone else a
 *    picture on a grid came from nowhere in particular.
 */

import { boardMaps, type ChatFilePlace, type ChatFileSaid, type UserInfo } from "@foundation/protocol";
import { requirePerson } from "./auth.ts";
import { getBoard } from "./boards.ts";
import { canSeeChannel, canSeeChatFile, getChannel } from "./chat.ts";
import { all, one } from "./db.ts";
import { HttpError, type Router } from "./http.ts";
import { canSeeBoard } from "./members.ts";

/** the most files asked about at once, grids named for one, and messages named for one */
const ASK = 60;
const GRIDS = 6;
const SAID = 5;

function opens(user: UserInfo, fileId: string): boolean {
  const f = one<{ board_id: string | null }>("select board_id from files where id = ? and archived_at is null", fileId);
  return Boolean(f && (f.board_id === "chat" ? canSeeChatFile(user, fileId) : f.board_id ? canSeeBoard(user, f.board_id) : false));
}

/** put away: its section is archived, or one that holds it is */
function putAway(sections: ReturnType<typeof boardMaps>["sections"], id: unknown): boolean {
  for (let at = id, n = 0; typeof at === "string" && n < 20; n++) {
    const s = sections.get(at) as { archived?: unknown; parent?: unknown } | undefined;
    if (s?.archived) return true;
    at = s?.parent;
  }
  return false;
}

/** the card on a grid that shows one of these files, if one does (a card in an archived section is put away with it) */
function cardWith(board: string, files: Set<string>): string | null {
  const m = boardMaps(getBoard(board).doc);
  for (const [id, raw] of m.objects) {
    const o = raw as { src?: unknown; fileId?: unknown; sectionId?: unknown } | null;
    if (!o || typeof o !== "object") continue;
    const shown = typeof o.fileId === "string" ? o.fileId : typeof o.src === "string" ? /^\/files\/([\w-]+)/.exec(o.src)?.[1] : undefined;
    if (!shown || !files.has(shown)) continue;
    if (putAway(m.sections, o.sectionId)) continue;
    return id;
  }
  return null;
}

/** the grids this person can see that show this file */
export function placesOf(user: UserInfo, fileId: string): ChatFilePlace[] {
  if (!opens(user, fileId)) return [];
  const copies = all<{ id: string; board_id: string; name: string }>(
    `select b.id, b.board_id, g.name from files a join files b on b.sha256 = a.sha256 join boards g on g.id = b.board_id
     where a.id = ? and b.archived_at is null order by b.created_at desc`,
    fileId,
  );
  const grids = new Map<string, { name: string; files: Set<string> }>();
  for (const c of copies) {
    if (!grids.has(c.board_id)) {
      if (!canSeeBoard(user, c.board_id)) continue;
      grids.set(c.board_id, { name: c.name, files: new Set() });
    }
    grids.get(c.board_id)!.files.add(c.id);
  }
  const out: ChatFilePlace[] = [];
  for (const [board, g] of grids) {
    if (out.length >= GRIDS) break;
    const card = cardWith(board, g.files);
    if (card) out.push({ board, name: g.name, card });
  }
  return out;
}

/** the messages this person can read that carry this file, newest first */
export function saidOf(user: UserInfo, fileId: string): ChatFileSaid[] {
  if (!opens(user, fileId)) throw new HttpError(404, "no such file");
  const rows = all<{ id: string; channel_id: string; seq: number; author_json: string; created_at: number }>(
    `select distinct m.id, m.channel_id, m.seq, m.author_json, m.created_at from files a join files b on b.sha256 = a.sha256
       join chat_files cf on cf.file_id = b.id join chat_messages m on m.id = cf.message_id
     where a.id = ? and m.deleted_at is null order by m.created_at desc`,
    fileId,
  );
  const out: ChatFileSaid[] = [];
  for (const r of rows) {
    const c = getChannel(r.channel_id);
    if (!c || !canSeeChannel(user, c)) continue;
    let by = "";
    try {
      by = String((JSON.parse(r.author_json) as { name?: unknown }).name ?? "");
    } catch { /* a message with no readable author still names its place */ }
    out.push({ message: r.id, channel: { id: c.id, name: c.kind === "open" || c.kind === "private" ? `#${c.name}` : c.name || "a direct message" }, seq: r.seq, by, at: r.created_at });
    if (out.length >= SAID) break;
  }
  return out;
}

export function placeRoutes(r: Router) {
  r.get("/api/chat/file-places", (req) => {
    const user = requirePerson(req, "Where a file is");
    const ids = [...new Set((req.query.get("ids") ?? "").split(",").filter(Boolean))].slice(0, ASK);
    return { places: Object.fromEntries(ids.map((id) => [id, placesOf(user, id)])) };
  });
  r.get("/api/chat/files/:file/said", (req) => ({ said: saidOf(requirePerson(req, "Where a file was said"), req.params.file) }));
}
