/**
 * A card from a grid, as a conversation holds it (ChatCardShare, 2026-12-12, Josh: "being able to drop primitives
 * into chat dialogs in the grid and for it to be shared and pushed to the channels").
 *
 * The server takes the copy from the grid's own document when a message names a card (`place.object`), and only for
 * a poster who can see that grid (chat.ts `placeFrom`): a request never says what a card holds. `cardShare` is the
 * pure part, one card to its copy; `cardFromBoard` reads the card, a note's words and a table's cells (formulas as
 * what they come to) from the document, and keeps a picture or a clip only when it is an archive file of that grid
 * (or of no grid): anyone who can read the message may open those (chat.ts canSeeCardFile), so a file of another
 * grid riding on a card would be a way round that grid's members.
 */

import {
  CHAT_CARD_COLS,
  CHAT_CARD_ROWS,
  CHAT_CARD_TEXT_MAX,
  boardMaps,
  looksLikeHeader,
  noteTextOf,
  type ChatCardShare,
  type ObjectDoc,
} from "@foundation/protocol";
import { one } from "./db.ts";
import { getBoard } from "./boards.ts";
import { valuedCells } from "./sheetvalues.ts";

/** "/files/<id>" (or a bare id) → the id; anything else (a web address, a blob, a flowform-media key) → null */
export function archiveFileId(src: unknown): string | null {
  if (typeof src !== "string") return null;
  const m = /^\/files\/([A-Za-z0-9_-]{1,80})(?:[?#].*)?$/.exec(src.trim());
  return m ? m[1] : null;
}

const archivePath = (src: unknown): string | undefined => {
  const id = archiveFileId(src);
  return id ? `/files/${id}` : undefined;
};

const letters = (i: number): string => {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

const cellText = (v: unknown): string => (v === undefined || v === null ? "" : String(v)).slice(0, 200);

/**
 * One card as a conversation holds it. Pure: a note's words and a table's cells are given (`more`), since they live
 * in the document beside the card, not on it. Unknown or half-made cards still come back as their kind and name.
 */
export function cardShare(obj: ObjectDoc, at: number, more: { text?: string; cells?: Record<string, string | number> } = {}): ChatCardShare {
  const name = String(obj.name ?? "").slice(0, 200);
  if (obj.kind === "note") {
    const text = (more.text ?? obj.text ?? "").slice(0, CHAT_CARD_TEXT_MAX);
    return { kind: "note", name, text, at };
  }
  if (obj.kind === "table") {
    const cells = more.cells ?? {};
    const cols = Math.max(0, Math.floor(Number(obj.cols) || 0));
    const rows = Math.max(0, Math.floor(Number(obj.rows) || 0));
    const shown = Math.min(cols, CHAT_CARD_COLS);
    const row = (r: number) => Array.from({ length: shown }, (_, c) => cellText(cells[`${c},${r}`]));
    const first = Array.from({ length: cols }, (_, c) => cells[`${c},0`]);
    const header = obj.headerRow ?? obj.header ?? looksLikeHeader(first);
    const columns = header && rows > 0 ? row(0).map((t, c) => t || letters(c)) : Array.from({ length: shown }, (_, c) => letters(c));
    const start = header && rows > 0 ? 1 : 0;
    const body: string[][] = [];
    for (let r = start; r < rows && body.length < CHAT_CARD_ROWS; r++) body.push(row(r));
    return { kind: "table", name, table: { columns, rows: body, total: Math.max(0, rows - start) }, at };
  }
  if (obj.kind === "media") {
    const src = archivePath(obj.src) ?? archivePath(obj.note?.fileId ? `/files/${obj.note.fileId}` : undefined);
    if (obj.media === "image") return { kind: "image", name, ...(src ? { image: src } : {}), at };
    const kind = obj.media === "audio" ? "audio" : "video";
    const mime = obj.note?.mime;
    const poster = archivePath(obj.thumbnail);
    return { kind, name, ...(src ? { src } : {}), ...(src && mime ? { mime: String(mime).slice(0, 120) } : {}), ...(poster ? { image: poster } : {}), at };
  }
  if (obj.kind === "map") return { kind: "map", name, at };
  if (obj.kind === "panel") {
    const fileSrc = obj.fileId ? archivePath(`/files/${obj.fileId}`) : undefined;
    const mime = typeof obj.mime === "string" ? obj.mime.slice(0, 120) : undefined;
    if (obj.panel === "file") {
      const image = fileSrc && mime?.startsWith("image/") ? fileSrc : undefined;
      return { kind: "file", name, ...(fileSrc ? { src: fileSrc } : {}), ...(fileSrc && mime ? { mime } : {}), ...(image ? { image } : {}), at };
    }
    const art = (obj.artifacts ?? []).find((a) => a && a.kind === "image" && a.fileId);
    const picture = art ? archivePath(`/files/${art.fileId}`) : fileSrc && mime?.startsWith("image/") ? fileSrc : undefined;
    return { kind: "panel", name, panel: String(obj.panel), ...(picture ? { image: picture } : {}), at };
  }
  return { kind: "panel", name, panel: String((obj as { kind?: unknown }).kind ?? "card"), at };
}

/** is this archive file one a card on `board` may carry into a conversation: a file of that grid, or of no grid */
function fileOfBoard(fileId: string, board: string): boolean {
  const f = one<{ board_id: string | null }>("select board_id from files where id = ?", fileId);
  return Boolean(f && (f.board_id === board || f.board_id === null));
}

/**
 * The copy of a card on a grid, read from the grid's document now; undefined when the grid or the card isn't there.
 * The caller has already decided the poster can see the grid.
 */
export function cardFromBoard(board: string, objectId: string, at = Date.now()): ChatCardShare | undefined {
  if (!one("select 1 from boards where id = ?", board)) return undefined; // getBoard would make it
  const doc = getBoard(board).doc;
  const obj = boardMaps(doc).objects.get(objectId) as ObjectDoc | undefined;
  if (!obj || typeof obj !== "object" || !obj.kind) return undefined;
  const more: { text?: string; cells?: Record<string, string | number> } = {};
  if (obj.kind === "note") more.text = noteTextOf(doc, obj);
  if (obj.kind === "table") {
    try {
      more.cells = valuedCells(doc, obj.id);
    } catch {
      more.cells = {};
    }
  }
  const card = cardShare(obj, at, more);
  for (const k of ["image", "src"] as const) {
    const id = archiveFileId(card[k]);
    if (card[k] && (!id || !fileOfBoard(id, board))) delete card[k];
  }
  if (!card.src) delete card.mime;
  return card;
}

/** the archive file ids a card copy carries (its picture and its clip or file) */
export function cardFileIds(card: ChatCardShare | undefined): string[] {
  if (!card) return [];
  return [...new Set([archiveFileId(card.image), archiveFileId(card.src)].filter((x): x is string => Boolean(x)))];
}
