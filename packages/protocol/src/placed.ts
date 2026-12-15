/**
 * Who put a card on the grid (2026-12-09, Josh: "many of the primitive objects should assign the person that uploads
 * them as the people who put them there including notes images and etc.").
 *
 * The board's `placed` map: card id → who placed it, said by the server from the session of the sync socket the card
 * arrived on, never by the card or the request (a person's cards travel as raw Yjs, so anything on the card itself is
 * the client's to write). The server alone writes the map (apps/server boards.ts SERVER_MAPS: a socket's write to it is
 * put back) and keeps it (apps/server placed.ts): stamped when a card first appears from a person's socket, never
 * overwritten (moving, editing or carrying it to another section is not placing it), dropped when the card goes. A card
 * an agent or the server made is not stamped: its `createdBy` says the agent. It rides the board document, so anyone
 * who may read the grid reads it; a board without it (an older one, a flowform-server room) simply has no entries.
 */

import type * as Y from "yjs";

/** the board document's map of who put each card there (kept by the server alone) */
export const PLACED_MAP = "placed";

export interface PlacedDoc {
  /** the person's user id (the sync socket's session) */
  by: string;
  /** their name when they placed it */
  name: string;
  /** when, in ms */
  at: number;
}

export const placedMap = (doc: Y.Doc) => doc.getMap<PlacedDoc>(PLACED_MAP);

/** who placed this card, read as untrusted (a malformed entry is no entry) */
export function placedOf(doc: Y.Doc, cardId: string): PlacedDoc | undefined {
  const v = placedMap(doc).get(cardId) as Partial<PlacedDoc> | undefined;
  if (!v || typeof v !== "object" || typeof v.by !== "string" || typeof v.name !== "string" || typeof v.at !== "number") return undefined;
  return { by: v.by, name: v.name, at: v.at };
}
