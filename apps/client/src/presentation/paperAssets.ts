import type * as Y from "yjs";
import { boardMaps, noteTextOf, type MediaDoc, type ObjectDoc } from "@foundation/protocol";
import { pictures, stackIndex } from "../lib/mediaStack";
import { isOwnFile, OWN_IMAGE } from "../utils/markdown";

/** Only passive types the Foundation file server serves inline. */
function kindOf(mime: string | null | undefined) {
  const type = typeof mime === "string" ? mime.split(";")[0].trim().toLowerCase() : "";
  if (/^image\/(png|jpeg|gif|webp|avif)$/.test(type)) return "image";
  if (/^video\/(mp4|webm|quicktime|x-m4v)$/.test(type)) return "video";
}

function face(o: ObjectDoc): MediaDoc | undefined {
  if (o.kind === "panel" && o.panel === "file" && typeof o.fileId === "string") {
    const media = kindOf(o.mime);
    const { id, name, sectionId, x, y, w, h, float, bornAt } = o;
    if (media) return { id, name, sectionId, x, y, w, h, float, bornAt, kind: "media", media, src: "/files/" + o.fileId, autoplay: true, muted: true };
  }
  if (o.kind !== "media" || o.embed) return;
  if (o.media === "video") return o;
  if (o.media !== "image") return;
  // Match the selected picture, including its own crop and inversion.
  const all = pictures(o);
  const pic = all[stackIndex(o, all.length)];
  return { ...o, src: pic.src, name: pic.name, crop: pic.crop, fit: pic.fit, invert: pic.invert };
}

/** A card can carry a file placed from another grid. Like the editor, open
 * only its exact file through Foundation, which checks the reader's access.
 * Markdown alone never grants access to another grid's files. */
export function paperRequests(doc: Y.Doc, objects: ObjectDoc[], server = "") {
  const maps = boardMaps(doc);
  const cards = new Map<string, MediaDoc>();
  const notes = new Set<string>();
  for (const item of objects) {
    const o = maps.objects.get(item.id);
    if (!o || o.id !== item.id || maps.sections.get(o.sectionId)?.archived) continue;
    if (o.kind === "note") {
      for (const [, path] of noteTextOf(doc, o).matchAll(/!\[[^\]]*\]\((\/files\/[^\s)]+)\)/g)) {
        if (isOwnFile(path)) notes.add(path);
      }
    } else {
      const card = face(o);
      if (!card || typeof card.src !== "string") continue;
      const src = original(card.src, server);
      if (src || (card.media === "image" && OWN_IMAGE.test(card.src))) {
        cards.set(card.id, src ? { ...card, src } : card);
      }
    }
  }
  return { cards, notes };
}

// An imported media card can use a full server address, a long import ID
// or a sized thumbnail. Pass only the unmodified file path to fetchFile.
function original(src: string, server = "") {
  const path = server && src.startsWith(server + "/files/") ? src.slice(server.length) : src;
  const file = path.replace(/\?w=[1-9]\d{0,4}$/, "");
  if (/^\/files\/[A-Za-z0-9_-]{12,180}$/.test(file) || isOwnFile(file)) return file;
}

export function unavailable(o: MediaDoc) {
  if (o.embed) return "External player";
  const card = face(o);
  if (!card) return "Unsupported media";
  const src = card.src;
  if (!src || typeof src !== "string") return "No file attached";
  if (src.startsWith("/files/")) return "Unrecognized file link";
  if (src.startsWith("/api/")) return "Linked document";
  if (src.startsWith("data:")) return "Unsupported inline format";
  if (src.startsWith("blob:")) return "Local preview only";
  if (/^https?:\/\//i.test(src)) return "External " + card.media;
  return "Source unavailable";
}

export type FileList = { files: { url: string; board_id: string; mime: string }[] };
export function noteImages(board: string, paths: Set<string>, { files }: FileList) {
  return new Set(files.filter((f) => f.board_id === board && paths.has(f.url) && kindOf(f.mime) === "image").map((f) => f.url));
}

type Read = (path: string, init: RequestInit) => Promise<Response>;
type Entry = { abort: AbortController; url?: string; kind?: "image" | "video" };

/** One in-flight request and one temporary memory URL per file, shared by
 * grid, notes and full screen. A change elsewhere must not restart a clip. */
export function paperAssets(read: Read, changed: () => void) {
  const entries = new Map<string, Entry>();
  async function open(path: string, entry: Entry) {
    const signal = entry.abort.signal;
    const response = await read(path, { cache: "no-store", redirect: "error", signal });
    const kind = kindOf(response.headers.get("content-type"));
    if (signal.aborted || !response.ok || response.redirected || !kind) {
      await response.body?.cancel();
      return;
    }
    const blob = await response.blob();
    if (!signal.aborted && blob.size && kindOf(blob.type) === kind) {
      entry.kind = kind;
      entry.url = URL.createObjectURL(blob);
      changed();
    }
  }
  function remove(path: string, entry: Entry) {
    entries.delete(path);
    entry.abort.abort();
    if (entry.url) URL.revokeObjectURL(entry.url);
  }
  function sync(paths: Set<string>) {
    for (const [path, entry] of entries) if (!paths.has(path)) remove(path, entry);
    for (const path of paths) {
      if (original(path) !== path || entries.has(path)) continue;
      const entry = { abort: new AbortController() };
      entries.set(path, entry);
      void open(path, entry).catch(() => { /* unavailable or removed */ });
    }
  }
  function source(path: string, kind: MediaDoc["media"]) {
    if (kind === "image" && path.startsWith("data:") && OWN_IMAGE.test(path)) return path;
    const entry = entries.get(path);
    return entry?.kind === kind ? entry.url : undefined;
  }
  function failed(path: string, url: string) {
    const entry = entries.get(path);
    if (entry?.url !== url) return;
    URL.revokeObjectURL(url);
    entry.url = undefined;
    changed();
  }
  return { sync, source, failed };
}
