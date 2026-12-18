/**
 * A clip pulled off the board and let go on a section, in the same page: its files join the
 * section through the grid's own intake (lib/ingest.ts), as files dropped from a folder do.
 * The drag names the clip (CLIP_MIME); the files are read here, from the clipboard's own store.
 */
import { ingest } from "../lib/ingest";
import { filesOf, getClips } from "./store";

export async function dropClip(sectionId: string, clipId: string): Promise<void> {
  const clip = getClips().find((c) => c.id === clipId);
  if (clip) await ingest(sectionId, await filesOf(clip));
}
