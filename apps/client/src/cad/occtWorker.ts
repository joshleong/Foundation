/// <reference lib="webworker" />
/** Reads a STEP or IGES file off the page's own thread: a large one takes a second or more, in which nothing could move. */
import { readSolids, type Solids } from "./occt";

export type SolidsRequest = { id: number; kind: "step" | "iges"; bytes: Uint8Array };
export type SolidsReply = { id: number; solids: Solids } | { id: number; error: string };

const post = (m: SolidsReply, give: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, give);

self.onmessage = async (e: MessageEvent<SolidsRequest>) => {
  const { id, kind, bytes } = e.data;
  try {
    const solids = await readSolids(kind, bytes);
    post({ id, solids }, solids.meshes.flatMap((m) => [m.position.buffer, m.index.buffer, ...(m.normal ? [m.normal.buffer] : [])] as Transferable[]));
  } catch (err) {
    post({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
