/**
 * A grid archived and brought back (2026-12-13, Josh: "I can't right click context menu on grids in the left panel,
 * I'd like to be able to archive them, delete them, copy them"). A grid is never deleted: archiving takes it out of
 * every list (the side menu, the tabs, search), keeps its row, its board and every card, and the grids inside it go up
 * to where it was. Restoring puts it back where it was, or at the top when that grid has gone.
 *
 * - Only a person, from their own session (never an agent's bearer), who can write the grid; and `confirm`, as every
 *   removal asks for.
 * - Foundation's own grids (the company grid, `foundation-*`) are not archived.
 * - Someone who can't see a grid gets 404 here as everywhere.
 */
import { requirePerson } from "./auth.ts";
import { all, one, run } from "./db.ts";
import { HttpError, readJson, type Req, type Router } from "./http.ts";
import { hiddenBoards, requireBoard } from "./members.ts";
import { requireWriter } from "./roles.ts";
import { audit } from "./audit.ts";

export interface ArchivedGrid {
  id: string;
  name: string;
  kind: string;
  archivedAt: number;
}

const kept = (id: string) => id === "company" || id.startsWith("foundation-");

export function archiveGrid(req: Req, id: string, body: { confirm?: unknown }) {
  const u = requirePerson(req, "Archiving a grid");
  requireBoard(u, id);
  const row = one<{ id: string; name: string; parent: string | null; archived_at: number | null }>("select id, name, parent, archived_at from boards where id = ?", id);
  if (!row || row.archived_at) throw new HttpError(404, "No such grid");
  requireWriter(u, id);
  if (kept(id)) throw new HttpError(400, `${row.name} is one of Foundation's own grids: it isn't archived`);
  if (body.confirm !== true) throw new HttpError(400, "confirm: true required to archive a grid");
  run("update boards set parent = ? where parent = ? and archived_at is null", row.parent ?? null, id);
  run("update boards set archived_at = ? where id = ?", Date.now(), id);
  audit({ actor_kind: "person", actor_id: u.id, board_id: id, door: "route", action: "grid.archive", target: id, decision: "allowed", result: "ok" });
  return { archived: true };
}

export function restoreGrid(req: Req, id: string) {
  const u = requirePerson(req, "Restoring a grid");
  requireBoard(u, id);
  const row = one<{ name: string; parent: string | null; archived_at: number | null }>("select name, parent, archived_at from boards where id = ?", id);
  if (!row?.archived_at) throw new HttpError(404, "No such archived grid");
  requireWriter(u, id);
  // back inside its grid if that one is still here, else at the top
  const parentHere = row.parent ? one("select 1 from boards where id = ? and archived_at is null", row.parent) : null;
  run("update boards set archived_at = null, parent = ? where id = ?", parentHere ? row.parent : null, id);
  audit({ actor_kind: "person", actor_id: u.id, board_id: id, door: "route", action: "grid.restore", target: id, decision: "allowed", result: "ok" });
  return { restored: true };
}

/** the archived grids this person can see, newest first: for Restore */
export function archivedGrids(req: Req): { grids: ArchivedGrid[] } {
  const u = requirePerson(req, "Listing archived grids");
  const hidden = hiddenBoards(u);
  return {
    grids: all<{ id: string; name: string; kind: string | null; archived_at: number }>("select id, name, kind, archived_at from boards where archived_at is not null order by archived_at desc limit 200")
      .filter((b) => !hidden.has(b.id))
      .map((b) => ({ id: b.id, name: b.name, kind: b.kind ?? "grid", archivedAt: b.archived_at })),
  };
}

export function gridArchiveRoutes(r: Router) {
  r.get("/api/grids/archived", (req) => archivedGrids(req));
  r.post("/api/boards/:id/archive", async (req) => archiveGrid(req, req.params.id, (await readJson<{ confirm?: unknown }>(req)) ?? {}));
  r.post("/api/boards/:id/restore", (req) => restoreGrid(req, req.params.id));
}
