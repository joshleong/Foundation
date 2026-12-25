/** What ChatForm's media decides without a page: a clip's length as it is said, and finding a file among many. */

import type { ChatFileEntry } from "@foundation/protocol";
import { fileKind } from "./logic";
import { isGif } from "./serverLogic";

/** 75 → "1:15" */
export function clockOf(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/** by name, who sent it, or its kind, every word of it; everything when nothing is asked */
export function findFiles(files: ChatFileEntry[], q: string): ChatFileEntry[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return files;
  const kinds: Record<string, string> = { image: "picture image photo", video: "video", audio: "audio voice", cad: "cad part 3d", pdf: "pdf", other: "" };
  return files.filter((x) => {
    const kind = isGif(x.file) ? "gif picture image" : kinds[fileKind(x.file)];
    const text = `${x.file.name} ${x.author.name} ${kind}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
