/** Which council seat is meant, read off the board alone: no agent runtime behind it, so any module may ask. */

import { boardMaps, type PostedAgent } from "@foundation/protocol";
import { getBoard } from "./boards.ts";

/**
 * The seat an ask is for, on this grid: by its id, else by the name it goes by (the client's `as`). Only to
 * learn which seat it is: what it runs as is then the seat's, from the server's own record.
 */
export function findSeat(boardId: string, ref: { seat?: unknown; as?: unknown }): PostedAgent | undefined {
  const id = typeof ref.seat === "string" ? ref.seat : "";
  const alias = typeof ref.as === "string" ? ref.as.trim() : "";
  if (!id && !alias) return undefined;
  const all: PostedAgent[] = [];
  for (const list of boardMaps(getBoard(boardId).doc).agents.values()) if (Array.isArray(list)) all.push(...list);
  return (id ? all.find((p) => p.id === id) : undefined) ?? (alias ? all.find((p) => (p.alias ?? p.name) === alias) : undefined);
}
