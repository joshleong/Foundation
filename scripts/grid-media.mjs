// Only structured Grid references count. In particular, neither a chat message
// pasted into a note nor an arbitrary URL can authorize reading a local file.
// Keep these fields in step with apps/chatserver/src/grid_media.rs.
import { createHash } from "node:crypto";
import { closeSync, fstatSync, lstatSync, openSync, readSync } from "node:fs";
import { join } from "node:path";
import * as Y from "yjs";

const FILE_LIMIT = 4 * 1024 * 1024;
const maps = ["objects", "cadNotes", "cells", "collections", "local"];
const list = (v) => (Array.isArray(v) ? v : []);

export function gridFiles(doc) {
  const ids = new Set();
  const file = (id) => {
    if (typeof id !== "string") return;
    if (!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,119}$/.test(id)) throw new Error("The Grid has an invalid file ID.");
    ids.add(id);
  };
  const src = (url) => {
    if (typeof url === "string" && url.startsWith("/files/")) file(url.slice(7).split(/[?#]/, 1)[0]);
  };
  const cell = (raw) => {
    if (typeof raw === "string" && raw.startsWith("img::") && raw.lastIndexOf("::") >= 5) src(raw.slice(raw.lastIndexOf("::") + 2));
  };
  const visit = (map, value) => {
    const v = value instanceof Y.Map ? value.toJSON() : value;
    if (map === "objects" && v?.kind === "media") {
      src(v.src);
      file(v.note?.fileId);
      src(v.still);
      for (const item of list(v.stack)) src(item?.src);
    } else if (map === "objects" && v?.kind === "panel") {
      file(v.fileId);
      src(v.loop?.file);
      src(v.loop?.still);
      for (const item of list(v.artifacts)) {
        file(item?.fileId);
        src(item?.url);
      }
    } else if (map === "cadNotes") file(v?.voice?.fileId);
    else if (map === "local") file(v?.preview?.fileId);
    else if (map === "collections") {
      for (const item of list(v?.items)) {
        if (item?.kind !== "image") continue;
        file(item.fileId);
        src(item.src);
      }
    } else if (map === "cells") {
      if (v && typeof v === "object") Object.values(v).forEach(cell);
      else cell(v);
    }
  };
  for (const map of maps) {
    for (const entry of doc.getMap(map).values()) {
      // An in-flight upload can be a real part of the past. If it's still on
      // screen now, no other computer will be able to finish that card.
      if (map === "objects") {
        const pending = (src) => typeof src !== "string" || !src || src.startsWith("blob:");
        const local = entry?.kind === "media" && ((!entry.embed && pending(entry.src)) || list(entry.stack).some((item) => pending(item?.src)));
        if (local || (entry?.kind === "panel" && entry.panel === "file" && !entry.fileId)) {
          throw new Error("A Grid file has not finished uploading. Finish the upload or repair the card before importing.");
        }
      }
      visit(map, entry);
    }
  }
  // Include a file even when it appeared only between the base and the current
  // state. Visiting only changed keys avoids rescanning every card on every edit.
  const watch = (past) => {
    for (const map of maps) {
      past.getMap(map).observeDeep((events) => {
        for (const event of events) {
          if (!(event.target instanceof Y.Map)) continue;
          for (const key of event.keysChanged) visit(map, event.target.get(key));
        }
      });
    }
  };
  return { watch, verify: (db, folder, board) => verify(db, folder, board, [...ids].sort()) };
}

// Check once for the preview and again just before sending. Keep one file at
// a time in memory, and never open a path supplied by a card or a file name.
export function verifiedBytes(folder, file) {
  const directory = join(folder, "files");
  const path = join(directory, file.sha256);
  let fd;
  try {
    if (!lstatSync(directory).isDirectory() || !lstatSync(path).isFile()) throw new Error("expected an ordinary file");
    fd = openSync(path, "r");
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size !== file.size) throw new Error("size mismatch");
    const bytes = Buffer.alloc(file.size);
    let at = 0;
    while (at < bytes.length) {
      const n = readSync(fd, bytes, at, bytes.length - at);
      if (!n) throw new Error("unexpected end of file");
      at += n;
    }
    if (createHash("sha256").update(bytes).digest("hex") !== file.sha256) throw new Error("SHA-256 mismatch");
    return bytes;
  } catch (err) {
    throw new Error(`Cannot verify Grid file ${file.id} (${err.code ?? err.message}).`);
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function verify(db, folder, board, ids) {
  if (!ids.length) return [];
  if (board === "chat" || !db.prepare("select 1 from sqlite_master where type = 'table' and name = 'files'").get()) {
    throw new Error("The Grid references files but its file archive is unavailable.");
  }
  const lookup = db.prepare("select id, name, mime, size, sha256 from files where id = ? and board_id = ? and archived_at is null");
  return ids.map((id) => {
    const file = lookup.get(id, board);
    if (!file) throw new Error(`File ${id} is missing, archived or outside this Grid.`);
    if (!Number.isSafeInteger(file.size) || file.size <= 0 || !/^[a-f0-9]{64}$/.test(file.sha256)) {
      throw new Error(`Grid file ${id} has an invalid size or SHA-256.`);
    }
    if (file.size > FILE_LIMIT) throw new Error(`Grid file ${id} exceeds the 4 MB limit. Use a full Foundation server for larger files.`);
    verifiedBytes(folder, file);
    return file;
  });
}
