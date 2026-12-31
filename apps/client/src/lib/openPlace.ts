/**
 * Go to a place on a grid (2026-11-27): the grid it's on, opened if it isn't, then the camera on the card (or the
 * section). A chat link (a message of type "link"), a ping and a notice about one all land here, so "where I was
 * referenced" is one press away.
 */

import { getObject, getState, requestSnap } from "../state/store";
import { activeBoard } from "../sync/board";
import { placeHref } from "../today/noticesLogic";
import { chatWindow, nativeChatWindow, openChatWindow } from "../chat/window";
import { goGrid } from "./place";

export interface GridPlace {
  board: string;
  section?: string;
  object?: string;
}

let waiting: ReturnType<typeof setInterval> | null = null;

/**
 * Be on a grid: opened if it isn't the one in this window; if it is, left as it is, the camera where the person put
 * it (opening a grid frames all of it, so a note or a table opened over the grid you are on must not reopen it).
 */
export function toGrid(board: string) {
  goGrid();
  if (activeBoard()?.boardId !== board) window.dispatchEvent(new CustomEvent("foundation:board", { detail: board }));
}

export function openPlace(p: GridPlace) {
  if (nativeChatWindow) return void openChatWindow({ ...p, kind: "grid" });
  if (chatWindow && window.location.hash.startsWith("#/chat")) {
    window.open(placeHref(p.board, p.object ?? p.section) + "#/board", "_blank", "noopener");
    return;
  }
  toGrid(p.board);
  const frame = () => {
    if (activeBoard()?.boardId !== p.board) return false;
    if (p.object && getObject(p.object)) return requestSnap({ kind: "object", id: p.object }), true;
    if (p.section && getState().sections[p.section]) return requestSnap({ kind: "section", id: p.section }), true;
    return !p.object && !p.section;
  };
  if (waiting) clearInterval(waiting);
  waiting = null;
  if (frame()) return;
  // the grid is still arriving: look again until it has the card (a few seconds at most)
  let tries = 0;
  waiting = setInterval(() => {
    if (frame() || ++tries > 40) {
      if (waiting) clearInterval(waiting);
      waiting = null;
    }
  }, 150);
}
