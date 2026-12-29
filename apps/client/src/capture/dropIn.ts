/**
 * Pictures brought to the clipboard: dropped on it from another app, a folder or a web page, or pasted.
 *
 * An app that hands over a file (Finder, Explorer, a chat window) gives the page its bytes. A picture pulled out of a
 * web page may come as its address or as a piece of HTML instead: that one address is read once, with no cookies and
 * no referrer, and only over https or from the drag itself. A clip pulled off this board and let go on it again is
 * already here.
 */
import { CLIP_MIME } from "./clip";

/** what a drag or a paste carries, read while the event is still open */
export interface Brought {
  files: File[];
  /** the address of the one picture, where no file came */
  src: string | null;
}

/** whether a drag over the board could be a picture: what it holds isn't told until it is dropped */
export const mayBring = (types: readonly string[]) => !types.includes(CLIP_MIME) && ["Files", "text/uri-list", "text/html"].some((t) => types.includes(t));

/** the picture a piece of HTML or an address names; nothing but https and what the drag itself carries */
export function pictureSrc(html: string, address: string): string | null {
  const tag = /<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(html);
  const src = (tag?.[1] ?? tag?.[2] ?? address.split(/[\r\n]+/).find((l) => l && !l.startsWith("#")) ?? "").replace(/&amp;/g, "&").trim();
  return /^(https:\/\/|data:image\/|blob:)/i.test(src) ? src : null;
}

export function readBrought(data: DataTransfer): Brought {
  const files = [...data.files];
  return { files, src: files.length ? null : pictureSrc(data.getData("text/html"), data.getData("text/uri-list")) };
}

/** a name to keep it under: the address's own last part, where that is one */
export function nameFor(src: string): string {
  if (!src.startsWith("https:")) return "Picture";
  const last = new URL(src).pathname.split("/").pop() ?? "";
  if (!/\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(last)) return "Picture";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/** the pictures themselves; an address that doesn't answer with one is an error the board says */
export async function pictures({ files, src }: Brought): Promise<File[]> {
  if (files.length || !src) return files;
  const answer = await fetch(src, { credentials: "omit", referrerPolicy: "no-referrer" }).catch(() => null);
  const blob = answer?.ok ? await answer.blob() : null;
  if (!blob?.type.startsWith("image/")) throw new Error("That picture's site keeps it to itself. Copy the picture there, then paste it here.");
  return [new File([blob], nameFor(src), { type: blob.type })];
}
