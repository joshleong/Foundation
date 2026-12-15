/**
 * Which offline copy on this device belongs to a grid (2026-12-14).
 *
 * A device keeps a copy of each grid it opens (IndexedDB) and a mark for edits still waiting to go up. Those were
 * named by the grid's id alone. Every Foundation server has a grid called `company`, so with a second server one
 * press away the two servers' grids met in one copy: the other server's grid would be merged into this one, or the
 * copy with its waiting edits set aside as "reset". And a copy was shared by whoever signed in on the device.
 *
 * So a copy is its server's and its account's own:
 *  - on the server the app was built for (the computer's own, or the page's own origin) the name is the grid's id,
 *    as it always was, so nobody's existing copy or waiting edit is orphaned by this change;
 *  - on any server a person chose instead, the name carries that server's origin and the account.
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
