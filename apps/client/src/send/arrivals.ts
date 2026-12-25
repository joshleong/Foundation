/**
 * What arrives from another device goes where a person carries things: a picture becomes a clip on
 * the Clipboard (source `sent`, so it can be marked up, dragged out or put on a grid like a
 * capture), and words are copied to the system clipboard. Other files stay in Downloads/Foundation,
 * listed under Received. Each transfer is taken in once, when it is done.
 */
import { clipId, type Clip } from "../capture/clip";
import { thumbnail } from "../capture/marks";
import { addClip, getClips } from "../capture/store";
import { toast } from "../state/ui";
import { readReceived } from "./store";
import type { Transfer } from "./model";

const taken = new Set<string>();
const PICTURE = /^image\/(png|jpeg|gif|webp|heic|heif|bmp)$/;

const baseName = (path: string) => path.split(/[\\/]/).pop() || "picture";

/** a received file's name as a clip's, never one the clipboard already has */
function freeName(name: string): string {
  const used = new Set(getClips().map((c) => c.name));
  if (!used.has(name)) return name;
  const dot = name.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let n = 2; ; n++) if (!used.has(`${stem} (${n})${ext}`)) return `${stem} (${n})${ext}`;
}

export async function takeIn(t: Transfer, from: string): Promise<void> {
  if (t.direction !== "in" || t.state !== "done" || taken.has(t.id)) return;
  taken.add(t.id);
  const words = t.items.filter((i) => i.text !== null).map((i) => i.text!.trim()).filter(Boolean);
  if (words.length) {
    const text = words.join("\n\n");
    const copied = await navigator.clipboard?.writeText(text).then(() => true, () => false);
    toast(copied ? `${from} sent words. They're on your clipboard.` : `${from} sent words. They're under Received.`);
  }
  const files = t.items.filter((i) => i.text === null);
  let pictures = 0;
  for (const item of files) {
    const path = item.saved;
    if (!path || !PICTURE.test(item.mime)) continue;
    try {
      const blob = await readReceived(path, item.mime);
      const bitmap = await createImageBitmap(blob);
      const at = Date.now();
      const clip: Clip = {
        id: clipId(at, Math.random().toString(36).slice(2, 8)),
        kind: "image",
        at,
        width: bitmap.width,
        height: bitmap.height,
        name: freeName(baseName(path)),
        source: { mode: "sent", from, rect: { x: 0, y: 0, w: bitmap.width, h: bitmap.height }, screen: { x: 0, y: 0, w: bitmap.width, h: bitmap.height }, scale: 1 },
        note: "",
        marks: [],
      };
      bitmap.close();
      await addClip(clip, { original: blob, image: blob, thumb: await thumbnail(blob) });
      pictures++;
    } catch {
      // a picture this page can't draw (HEIC on Windows) stays a file under Received
    }
  }
  if (pictures) toast(`${from} sent ${pictures === 1 ? "a picture" : `${pictures} pictures`}. ${pictures === 1 ? "It's" : "They're"} under Captures.`);
}
