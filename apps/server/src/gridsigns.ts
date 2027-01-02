/**
 * What the side menu says about each grid (2026-12-27, Josh: "more icons per grid to indicate alive status, who was in
 * there recently who owns it and on what server as well"). Alive is whereabouts.ts's, and the server is the one asked;
 * here are the other two.
 *
 * - **Whose it is.** The owner of a grid kept to some people (members.ts), else the person whose own session made it
 *   (`boards.owner_id`: never an agent's bearer, never a name in a request). A grid from before this was kept has no
 *   owner on record, and says none: a person who can write it may say it is theirs (`claimGrid`), once. It is a name
 *   on the grid and gives no right: who may write or see one is roles.ts's and members.ts's.
 * - **Who was there.** Read from the same presence as who is there now (whereabouts.ts), by the account their socket
 *   signed in as: a row a person a grid, stamped as they arrive and as they leave. Agents and room screens are not
 *   people on it. Shown only for the grids the asking person can see, the last fortnight's.
 */

import type { GridOwner, GridVisit, WhereBoard } from "@foundation/protocol";
import { audit } from "./audit.ts";
import { requirePerson } from "./auth.ts";
import { all, one, run } from "./db.ts";
import { HttpError, type Req, type Router } from "./http.ts";
import { hiddenBoards, requireBoard } from "./members.ts";
import { requireWriter } from "./roles.ts";

/** how far back "recently" goes, and how many people a grid names */
export const RECENT_MS = 14 * 864e5;
export const RECENT_PEOPLE = 6;

/** whose each grid is, by grid; one nobody is known to own is not in it */
export function gridOwners(): Map<string, GridOwner> {
  const out = new Map<string, GridOwner>();
  for (const r of all<{ board: string; id: string; name: string }>("select b.id as board, u.id as id, u.name as name from boards b join users u on u.id = b.owner_id")) out.set(r.board, { id: r.id, name: r.name });
  // a grid kept to some people names its owner itself
  for (const r of all<{ board: string; id: string; name: string }>("select m.board_id as board, u.id as id, u.name as name from board_members m join users u on u.id = m.user_id where m.role = 'owner' order by m.added_at desc")) out.set(r.board, { id: r.id, name: r.name });
  return out;
}

/** a person says a grid with no owner on record is theirs */
export function claimGrid(req: Req, id: string): { owner: GridOwner } {
  const u = requirePerson(req, "Saying whose a grid is");
  requireBoard(u, id);
  const row = one<{ name: string }>("select name from boards where id = ? and archived_at is null", id);
  if (!row) throw new HttpError(404, "No such grid");
  requireWriter(u, id);
  if (id === "company" || id.startsWith("foundation-")) throw new HttpError(400, `${row.name} is the company's own`);
  const had = gridOwners().get(id);
  if (had && had.id !== u.id) throw new HttpError(409, `${row.name} is ${had.name}'s`);
  if (!had) {
    run("update boards set owner_id = ? where id = ?", u.id, id);
    audit({ actor_kind: "person", actor_id: u.id, board_id: id, door: "route", action: "grid.claim", target: id, decision: "allowed", result: "ok" });
  }
  return { owner: { id: u.id, name: u.name } };
}

/** who came to a grid or left it, between two readings of who is where */
export function recordVisits(was: Record<string, WhereBoard>, now: Record<string, WhereBoard>, at = Date.now()) {
  for (const board of new Set([...Object.keys(was), ...Object.keys(now)])) {
    const before = new Set((was[board]?.people ?? []).map((p) => p.id));
    const after = new Set((now[board]?.people ?? []).map((p) => p.id));
    for (const id of new Set([...before, ...after]))
      if (before.has(id) !== after.has(id))
        // only an account this server has: a row names nobody else
        run("insert into board_visits (board_id, user_id, at) select ?, id, ? from users where id = ? on conflict (board_id, user_id) do update set at = excluded.at", board, at, id);
  }
}

/** who was on each grid this person can see, the last there first */
export function gridVisits(req: Req, now = Date.now()): { visits: Record<string, GridVisit[]> } {
  const u = requirePerson(req, "Seeing who was on a grid");
  const hidden = hiddenBoards(u);
  const visits: Record<string, GridVisit[]> = {};
  for (const r of all<GridVisit & { board: string }>("select v.board_id as board, u.id as id, u.name as name, v.at as at from board_visits v join users u on u.id = v.user_id join boards b on b.id = v.board_id where v.at > ? and b.archived_at is null order by v.at desc", now - RECENT_MS)) {
    if (hidden.has(r.board)) continue;
    const list = (visits[r.board] ??= []);
    if (list.length < RECENT_PEOPLE) list.push({ id: r.id, name: r.name, at: r.at });
  }
  return { visits };
}

export function gridSignRoutes(r: Router) {
  r.get("/api/grids/visits", (req) => gridVisits(req));
  r.post("/api/boards/:id/owner", (req) => claimGrid(req, req.params.id));
}
