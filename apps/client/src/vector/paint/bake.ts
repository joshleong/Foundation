/**
 * A layer with many strokes has the oldest of them drawn into the picture it starts from, so a drawing doesn't grow
 * without end and opens as fast. It looks the same, and is nobody's step to undo: the strokes that stay loose can still
 * be taken back one by one. Two people on one layer choose the same strokes, by their order.
 */
import { strokesOf, type VectorNode } from "@foundation/protocol";
import { uploadFile } from "../../lib/api";
import { activeBoard } from "../../sync/board";
import { asPng, paintCanvas } from "./layer";

/** this many strokes on a layer, and the first of them are kept as a picture; the rest are a person's to take back */
export const BAKE = { from: 240, first: 180 };

const busy = new Set<string>();
export async function bake(card: string, layer: string): Promise<boolean> {
  const board = activeBoard();
  if (!board || busy.has(layer)) return false;
  const nodes = board.vectorNodes(card);
  const n = nodes.find((k) => k.id === layer);
  const strokes = strokesOf(nodes, layer);
  if (!n?.paint || strokes.length < BAKE.from) return false;
  busy.add(layer);
  try {
    const old = strokes.slice(0, BAKE.first);
    const png = await asPng(await paintCanvas(n, old));
    const up = await uploadFile(new File([png], `${n.name ?? "Paint"}.png`, { type: "image/png" }), board.boardId);
    // what was drawn must still be all there is under the rest: a stroke taken back meanwhile is not brought back in a picture
    const now = board.vectorNodes(card);
    const still = now.find((k) => k.id === layer);
    const first = strokesOf(now, layer).slice(0, old.length);
    if (!still || JSON.stringify(still.fills) !== JSON.stringify(n.fills) || first.length !== old.length || first.some((s, i) => s.id !== old[i]!.id)) return false;
    const next: VectorNode = { ...still, fills: [{ kind: "image", src: new URL(up.url, location.origin).pathname, fit: "cover" }] };
    return board.settleVectors(card, [next], old.map((s) => s.id));
  } catch {
    // it is tried again with the next stroke; until then nothing is lost
    return false;
  } finally {
    busy.delete(layer);
  }
}
