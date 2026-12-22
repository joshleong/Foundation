/**
 * Which offline copy on this device belongs to a grid (2026-12-14).
 *
 * A device keeps a copy of each grid it opens (IndexedDB) and a mark for edits still waiting to go up. Those were
 * named by the grid's id alone. Every Foundation server has a grid called `company`, so with a second server one
 * press away the two servers' grids met in one copy: the other server's grid would be merged into this one, or the
 * copy with its waiting edits set aside as "reset". And a copy was shared by whoever signed in on the device.
 *
 * A chosen server's copies already belong to one account. The original built-in server used the bare id.
 * Those older copies have no owner to verify, so we leave them on disk and use the scoped form for new writes.
 * Both still begin `foundation-board:` / `foundation-pending:`, so signing out forgets them all (lib/api.ts logout).
 */
export function offlineCopyKey(boardId: string, server: string, builtServer: string, userId: string): string {
  const norm = (u: string) => u.trim().replace(/\/+$/, "");
  if (norm(server) === norm(builtServer)) return boardId;
  let origin = norm(server);
  try {
    origin = new URL(server).origin;
  } catch { /* not an address: used as it is */ }
  // each part is encoded, so no account and grid can spell another pair's name
  return `@${origin}#${encodeURIComponent(userId)}:${encodeURIComponent(boardId)}`;
}

/** A verified copy, including on the built-in server. A reset gets a new slot without deleting pending work. */
export function scopedCopyKey(boardId: string, origin: string, userId: string, resetEpoch?: string): string {
  const key = offlineCopyKey(boardId, origin, "", userId);
  return resetEpoch ? key + ":" + encodeURIComponent(resetEpoch) : key;
}
