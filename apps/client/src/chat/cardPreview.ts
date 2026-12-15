/**
 * A card on the open grid as the composer's chip previews it before it is sent (2026-12-12). The copy a conversation
 * keeps is the server's (apps/server/src/chatcards.ts `cardFromBoard`), taken when the message is posted: this one is
 * only drawn here and is never sent (a request's `card` is never read). It follows the server's rules so the chip
 * shows what the message will: a note's words, a table's first rows, a picture or clip on Foundation's archive.
 */

import { CHAT_CARD_COLS, CHAT_CARD_ROWS, CHAT_CARD_TEXT_MAX, looksLikeHeader, noteTextOf, tableCellsOf, type ChatCardShare } from "@foundation/protocol";
import type * as Y from "yjs";
import { isPanel, type AnyObject } from "../state/store";

const archive = (src: unknown): string | undefined => (typeof src === "string" && /^\/files\/[A-Za-z0-9_-]{1,80}$/.test(src) ? src : undefined);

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

/** the copy of `card`, read from the grid's document `doc` when there is one (a note's words, a table's cells) */
export function cardCopyOf(card: AnyObject, doc?: Y.Doc | null, at = Date.now()): ChatCardShare {
  const name = (card.name ?? "").slice(0, 200);
  if (isPanel(card)) {
    const file = card.fileId ? archive(`/files/${card.fileId}`) : undefined;
    const mime = typeof card.mime === "string" ? card.mime : undefined;
    if (card.panel === "file") return { kind: "file", name, ...(file ? { src: file } : {}), ...(file && mime ? { mime } : {}), ...(file && mime?.startsWith("image/") ? { image: file } : {}), at };
    return { kind: "panel", name, panel: String(card.panel), ...(file && mime?.startsWith("image/") ? { image: file } : {}), at };
  }
  if ("cols" in card) {
    const cells = doc ? tableCellsOf(doc, card.id) : {};
    const shown = Math.min(card.cols, CHAT_CARD_COLS);
    const row = (r: number) => Array.from({ length: shown }, (_, c) => String(cells[`${c},${r}`] ?? "").slice(0, 200));
    const header = card.headerRow ?? looksLikeHeader(Array.from({ length: card.cols }, (_, c) => cells[`${c},0`]));
    const columns = header && card.rows > 0 ? row(0).map((t, c) => t || letters(c)) : Array.from({ length: shown }, (_, c) => letters(c));
    const start = header && card.rows > 0 ? 1 : 0;
    const rows: string[][] = [];
    for (let r = start; r < card.rows && rows.length < CHAT_CARD_ROWS; r++) rows.push(row(r));
    return { kind: "table", name, table: { columns, rows, total: Math.max(0, card.rows - start) }, at };
  }
  if ("sourceTableId" in card) return { kind: "map", name, at };
  if ("text" in card) return { kind: "note", name, text: (doc ? noteTextOf(doc, card) : card.text ?? "").slice(0, CHAT_CARD_TEXT_MAX), at };
  const src = archive(card.src);
  if (card.media === "image") return { kind: "image", name, ...(src ? { image: src } : {}), at };
  return { kind: card.media === "audio" ? "audio" : "video", name, ...(src ? { src } : {}), ...(src && card.note?.mime ? { mime: card.note.mime } : {}), at };
}
