/**
 * The history of this server's avatars (protocol avatars.ts `AvatarChange`): a character put on this server
 * (finished and approved, its card standing: what every Foundation connected to it wears), taken off it,
 * brought back, its card removed, and the set shipped with the app. Append-only, in this server's database.
 *
 * Who did it is the server's to say: the session behind the change (a person's socket, the person's or the
 * agent's request in flight) or the system (a timer, the starter set, a stage landing). Never a name a request
 * gives. No route or tool writes or edits a row; the uploader's card shows the newest (avatars.ts).
 *
 * `avatarsChanged()` is the one signal that this server's set may have changed: the uploaders and every open
 * window follow it (avatars.ts).
 */

import { AVATAR_HISTORY, type AvatarChange, type CharacterState } from "@foundation/protocol";
import { actorScope } from "./audit.ts";
import { socketUserId } from "./boards.ts";
import { all, db, one, run } from "./db.ts";

db.exec(`
create table if not exists avatar_changes (
  id integer primary key autoincrement,
  at integer not null,
  what text not null,
  name text not null,
  character_id text,
  by_id text,
  by_name text not null,
  by_kind text not null,
  detail text
);
`);

export interface AvatarActor {
  kind: "person" | "agent" | "system";
  id?: string;
  name: string;
}
export const THE_SYSTEM: AvatarActor = { kind: "system", name: "the system" };

/** the person or agent whose request or tool call is in flight (audit.ts actorScope, the session's), else the system */
export function actorInScope(): AvatarActor {
  const s = actorScope.getStore();
  return s ? { kind: s.kind, ...(s.id ? { id: s.id } : {}), name: s.name } : THE_SYSTEM;
}

/** who made a board transaction: a person's own socket, a request's or a tool's own write, else the system */
export function actorOfOrigin(origin: unknown): AvatarActor {
  const id = socketUserId(origin);
  if (id) return { kind: "person", id, name: one<{ name: string }>("select name from users where id = ?", id)?.name || "Someone" };
  if (origin === null || origin === undefined || origin === "agent" || origin === "system" || origin === "posted") return actorInScope();
  return THE_SYSTEM;
}

/** write one change (the only writer of avatar_changes) */
export function recordChange(what: AvatarChange["what"], c: { id?: string; name: string }, by: AvatarActor, detail?: string) {
  const system = by.kind === "system";
  run(
    "insert into avatar_changes (at, what, name, character_id, by_id, by_name, by_kind, detail) values (?, ?, ?, ?, ?, ?, ?, ?)",
    Date.now(),
    what,
    c.name.slice(0, 200),
    c.id ?? null,
    system ? null : (by.id ?? null),
    system ? THE_SYSTEM.name : by.name.slice(0, 120),
    by.kind,
    detail?.slice(0, 300) ?? null,
  );
  avatarsChanged();
}

/**
 * A character's approval or its card changed: if that moved it on or off this server, write it down. `before`
 * and `after` are whether it was and is on this server; a first time on is "added", a later one "back".
 */
export function noteStanding(c: Pick<CharacterState, "id" | "name">, before: boolean, after: boolean, by: AvatarActor, detail?: string) {
  if (before === after) return;
  if (!after) return recordChange("archived", c, by, detail);
  const had = one("select 1 from avatar_changes where character_id = ? and what in ('added', 'back')", c.id);
  recordChange(had ? "back" : "added", c, by, detail);
}

/** the newest changes, newest first */
export function recentChanges(n = AVATAR_HISTORY): AvatarChange[] {
  return all<{ at: number; what: AvatarChange["what"]; name: string; character_id: string | null; by_name: string; by_kind: AvatarChange["byKind"]; detail: string | null }>(
    "select at, what, name, character_id, by_name, by_kind, detail from avatar_changes order by id desc limit ?",
    n,
  ).map((r) => ({ at: r.at, what: r.what, name: r.name, ...(r.character_id ? { character: r.character_id } : {}), by: r.by_name, byKind: r.by_kind, ...(r.detail ? { detail: r.detail } : {}) }));
}

// ---------- the signal ----------

const subs = new Set<() => void>();
let soon: ReturnType<typeof setTimeout> | null = null;

/** follow this server's avatars (debounced: a burst of changes is one call) */
export function onAvatarsChanged(fn: () => void): () => void {
  subs.add(fn);
  return () => subs.delete(fn);
}

/** this server's avatars may have changed (a character was kept, its card came or went, a change was recorded) */
export function avatarsChanged() {
  if (soon || !subs.size) return;
  soon = setTimeout(() => {
    soon = null;
    for (const fn of subs) {
      try {
        fn();
      } catch (e) {
        console.error(`  avatars            following a change failed: ${(e as Error).message}`);
      }
    }
  }, 80);
  soon.unref?.();
}

/** tests and shutdown: drop a pending signal */
export function stopAvatarChanges() {
  if (soon) clearTimeout(soon);
  soon = null;
}
