/**
 * Looking an address up, for a map's search line and a table's place column: through Foundation's own server
 * (`POST /api/geocode`, apps/server geocode.ts), never straight from the page to a third party. The Beta line
 * (flowform-server) has no such route: `lookupAvailable` is false there and the search line says so.
 */
import type { GeocodeAnswer, GeocodeHit } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { api } from "../lib/api";
import { activeBoard } from "../sync/board";

export const lookupAvailable = !FLOWFORM;

/** what the search line says before anything is looked up (the server names its own host in each answer) */
export const LOOKUP_SOURCE = "OpenStreetMap";

export const LOOKUP_UNAVAILABLE = "Looking addresses up isn't on this line yet: it needs Foundation's own server.";

export async function lookUpAddress(q: string): Promise<GeocodeAnswer> {
  if (!lookupAvailable) throw new Error(LOOKUP_UNAVAILABLE);
  const board = activeBoard()?.boardId;
  if (!board) throw new Error("Open a grid to look an address up for it.");
  // the words go in the body: they are in no address a server, a proxy or a history keeps
  return api<GeocodeAnswer>(`/api/geocode?board=${encodeURIComponent(board)}`, { method: "POST", json: { q: q.trim() } });
}

export type { GeocodeHit };
