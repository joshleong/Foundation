/**
 * Board membership (flowform's room_members, ported for imported rooms).
 *
 * A board with no member rows is open to every signed-in person — the company
 * board and anything made here before membership existed. A board with rows is
 * members-only: a person who isn't on it can't list it, sync it, run tools on
 * it, search it or fetch its files. Admins and the service token pass.
 *
 * This gate is about who can see a board at all. A member who is a viewer can't
 * write it either: roles.ts reads it.
 */

import type { UserInfo } from "@foundation/protocol";
import { all, one, run } from "./db.ts";
import { HttpError } from "./http.ts";
import { audit } from "./audit.ts";
import { dropConnections } from "./boards.ts";

export type BoardRole = "owner" | "editor" | "viewer";

export function boardIsRestricted(boardId: string): boolean {
  return Boolean(one("select 1 from board_members where board_id = ? limit 1", boardId));
}

export function boardRole(boardId: string, userId: string): BoardRole | undefined {
  return one<{ role: BoardRole }>("select role from board_members where board_id = ? and user_id = ?", boardId, userId)?.role;
}

export function canSeeBoard(user: UserInfo, boardId: string): boolean {
  // a room screen (screens.ts) sees the one grid it shows, and nothing else
  if (user.id.startsWith("screen:")) return one<{ b: string | null }>("select showing_board as b from screens where id = ?", user.id.slice(7))?.b === boardId;
  if (user.role === "admin" || user.id === "agent") return true;
  return !boardIsRestricted(boardId) || Boolean(boardRole(boardId, user.id));
}

export function requireBoard(user: UserInfo, boardId: string | null | undefined) {
  // a restricted board answers like a missing one: its name isn't confirmed to outsiders
  if (boardId && !canSeeBoard(user, boardId)) throw new HttpError(404, "no such board");
}

/** board ids this person can't see (to filter lists and search hits) */
export function hiddenBoards(user: UserInfo): Set<string> {
  if (user.role === "admin" || user.id === "agent") return new Set();
  const rows = all<{ board_id: string }>(
    `select distinct board_id from board_members
      where board_id not in (select board_id from board_members where user_id = ?)`,
    user.id,
  );
  return new Set(rows.map((r) => r.board_id));
}

export function setMember(boardId: string, userId: string, role: BoardRole, source = "foundation") {
  const was = boardRole(boardId, userId);
  run(
    `insert into board_members (board_id, user_id, role, source, added_at) values (?, ?, ?, ?, ?)
       on conflict (board_id, user_id) do update set role = excluded.role, source = excluded.source`,
    boardId, userId, role, source, Date.now(),
  );
  // membership comes from an import (Flowform's rooms) or the server itself; it is recorded as that
  audit({ actor_kind: "service", actor_id: source, actor_name: source, board_id: boardId, door: "route", action: "board_member.set", target: `${userId}:${role}`, decision: "allowed", result: "ok" });
  if (was && was !== role) dropConnections(boardId, userId); // an open board comes back under the new role
}

/**
 * Who may open a board the server keeps itself: its owner alone, or everyone who signs in here.
 */
export function setBoardAudience(boardId: string, ownerId: string, everyone: boolean) {
  if (everyone === !boardIsRestricted(boardId)) return;
  if (!everyone) {
    setMember(boardId, ownerId, "owner");
    // whoever has it open and is no longer on it is let go now, not at their next visit
    for (const u of all<{ id: string }>("select id from users where role != 'admin' and id not in (select user_id from board_members where board_id = ?)", boardId)) dropConnections(boardId, u.id);
    return;
  }
  run("delete from board_members where board_id = ?", boardId);
  audit({ actor_kind: "person", actor_id: ownerId, actor_name: ownerId, board_id: boardId, door: "route", action: "board.open_to_everyone", target: boardId, decision: "allowed", approved_by: ownerId, result: "ok" });
}

export function listMembers(boardId: string) {
  return all<{ user_id: string; email: string; name: string; role: BoardRole; source: string }>(
    "select m.user_id, u.email, u.name, m.role, m.source from board_members m join users u on u.id = m.user_id where m.board_id = ? order by m.role, u.name",
    boardId,
  );
}
