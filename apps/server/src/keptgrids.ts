/**
 * Kept grids (protocol kept.ts; docs/grids/README.md): a grid kept as a file, and brought back as a new grid.
 *
 *  - Keeping (`keepBoard`, the read tool `keep_grid`, GET /api/boards/:id/kept) reads the board document and writes
 *    nothing. It answers whoever can see the grid (a viewer may read); anyone else gets 404 at the route.
 *  - Opening (`openKeptGrid`, POST /api/grids) makes a NEW grid from a file, never over one there is. It needs a
 *    `request_id` (the same one gives back the same grid), is refused for a view-only account, and reads the file as
 *    untrusted (a malformed card costs itself). Who placed each card on the new grid is the server's to say, from the
 *    session that opened it: a person's own session stamps that person in `placed`; an agent's (a bearer) stamps no
 *    one, as any agent write. The file's "who built it" stays a label (`meta.kept.builtBy`), never an account.
 */

import { boardMaps, keepGrid, KeptGridError, layKeptGrid, parseKeptGrid, placedMap, uid, workersOf, BOARD_SCHEMA, type KeptGrid } from "@foundation/protocol";
import { createBoardRow, editBoard, getBoard, listBoards } from "./boards.ts";
import { HttpError, type Req } from "./http.ts";
import { one } from "./db.ts";
import { claimFiles } from "./files.ts";
import { actorScope, audit } from "./audit.ts";
import { isPerson, requireUser } from "./auth.ts";
import { requireBoard } from "./members.ts";
import { requireWriter } from "./roles.ts";
import { actorOf, asName, goingBy, httpToolCtx, runTool, scopeActorOf, type ToolCtx } from "./tools.ts";

/** GET /api/boards/:id/kept: anyone who can see the grid, a viewer too (anyone else: 404); writes nothing */
export async function keptGridRoute(req: Req, boardId: string) {
  const u = requireUser(req);
  requireBoard(u, boardId);
  if (!listBoards().some((b) => b.id === boardId)) throw new HttpError(404, "No such grid");
  return { grid: (await runTool(httpToolCtx(boardId, u, isPerson(req)), "keep_grid", {})) as KeptGrid };
}

/** POST /api/grids `{ grid, name?, request_id }`: a kept grid as a NEW grid; not for a view-only account */
export async function openGridRoute(req: Req, readBody: () => Promise<unknown>) {
  const u = requireUser(req);
  requireWriter(u);
  const body = ((await readBody()) ?? {}) as { grid?: unknown; name?: unknown; request_id?: unknown };
  return openKeptGrid({ ...goingBy(httpToolCtx("", u, isPerson(req)), asName(req.query.get("as"))), door: "route" }, body);
}

/** what an opened grid remembers of the file it came from (the board's `meta.kept`): labels only */
interface KeptFrom {
  name: string;
  keptAt: string;
  builtBy: string[];
}

const keptFromOf = (v: unknown): KeptFrom | null => {
  if (!v || typeof v !== "object") return null;
  const k = v as Partial<KeptFrom>;
  return { name: String(k.name ?? ""), keptAt: String(k.keptAt ?? ""), builtBy: Array.isArray(k.builtBy) ? k.builtBy.filter((n): n is string => typeof n === "string") : [] };
};

/** the board as a kept grid: its layout and words; who worked on it as names (its workers, and the file it was opened from) */
export function keepBoard(boardId: string): KeptGrid {
  const doc = getBoard(boardId).doc;
  const name = listBoards().find((b) => b.id === boardId)?.name ?? one<{ name: string }>("select name from boards where id = ?", boardId)?.name ?? boardId;
  const from = keptFromOf(boardMaps(doc).meta.get("kept"));
  return keepGrid(doc, { name, builtBy: [...(from?.builtBy ?? []), ...workersOf(doc).map((w) => w.name)] });
}

/** a grid opened once per person and request_id: the same request gives back the same grid */
const opened = new Map<string, { board: string; name: string; cards: number; wires: number; sections: number; dropped: number }>();

export function openKeptGrid(ctx: ToolCtx, body: { grid?: unknown; name?: unknown; request_id?: unknown }) {
  const rid = typeof body.request_id === "string" && body.request_id.length > 0 && body.request_id.length <= 200 ? body.request_id : null;
  if (!rid) throw new HttpError(400, "Opening a kept grid needs a request_id (the same one gives back the same grid)");
  const key = `${ctx.userId}:${rid}`;
  const was = opened.get(key);
  if (was) return { ...was, replayed: true };
  let parsed: ReturnType<typeof parseKeptGrid>;
  try {
    parsed = parseKeptGrid(body.grid);
  } catch (e) {
    if (e instanceof KeptGridError) throw new HttpError(400, e.message);
    throw e;
  }
  const { grid, dropped } = parsed;
  const name = (typeof body.name === "string" && body.name.trim() ? body.name.trim() : grid.name).slice(0, 80);
  const actor = scopeActorOf(ctx);
  // a new grid, always: its id comes from its name and never lands on one that exists (boards.ts createBoardRow)
  const board = createBoardRow(name, { owner: ctx.person && ctx.userId !== "agent" ? ctx.userId : null });
  const ids = actorScope.run(actor, () =>
    editBoard(board, "agent", (doc) => {
      const m = boardMaps(doc);
      m.meta.set("schema", BOARD_SCHEMA);
      m.meta.set("kept", { name: grid.name, keptAt: grid.keptAt, builtBy: grid.builtBy } satisfies KeptFrom);
      return layKeptGrid(doc, grid, uid);
    }),
  );
  if (ctx.userId && ctx.userId !== "agent") claimFiles(grid.files, board, ctx.userId);
  // who placed them here: the person whose own session opened it, never a name in the file; an agent's opening stamps no one
  if (ctx.person && ctx.userId && ctx.userId !== "agent") {
    const who = one<{ name: string }>("select name from users where id = ?", ctx.userId)?.name ?? ctx.actor;
    const at = Date.now();
    const doc = getBoard(board).doc;
    doc.transact(() => {
      const placed = placedMap(doc);
      for (const id of ids.values()) if (boardMaps(doc).objects.has(id)) placed.set(id, { by: ctx.userId, name: who, at });
    }, "placed");
  }
  audit({ ...actorOf(ctx), board_id: board, door: ctx.door ?? "route", action: "grid.open", target: board, args: { request_id: rid }, decision: "allowed", result: "ok" });
  const out = { board, name, sections: grid.sections.length, cards: grid.cards.length, wires: grid.wires.length, dropped };
  opened.set(key, out);
  return out;
}
