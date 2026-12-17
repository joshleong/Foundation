// Read a detached Grid snapshot. No live connection, media fetch, or action execution.
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { register } from "tsx/esm/api";

const unregister = register();
const { boardMaps, decodeTake, noteTextOf, PORTAL_WIDTH, tableCellsOf, TakePlayer } =
  await import("@foundation/protocol").finally(unregister);

/** Offsets are milliseconds from the start of an exported take. Omit to inspect the final state. */
export function replayHuddle(bytes, offsetMs) {
  const frames = decodeTake(bytes);
  const { id, board, section, from, to, truncated, events = [], lines = [], media = [] } = frames.head;
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || to < from || !section)
    throw new Error("Expected a completed section take.");
  const durationMs = to - from;
  if (offsetMs === undefined) offsetMs = durationMs;
  if (!Number.isSafeInteger(offsetMs) || offsetMs < 0 || offsetMs > durationMs)
    throw new RangeError(`Offset must be a whole number from 0 to ${durationMs} ms.`);
  const at = from + offsetMs;
  const player = new TakePlayer(frames);
  try {
    const doc = player.docAt(at);
    const maps = boardMaps(doc);
    const objects = [...maps.objects.values()].filter(o => o.sectionId === section).map(o => {
      if (o.kind === "note") return { ...o, text: noteTextOf(doc, o) };
      if (o.kind === "table") return { ...o, cells: tableCellsOf(doc, o.id) };
      return o;
    });
    const portals = player.cursorsAt(at).filter(p => p.portal).map(p => ({
      name: p.n, agent: !!p.a, mode: p.portal, x: p.x, y: p.y,
      width: p.portal === "pin" ? p.width ?? PORTAL_WIDTH.initial : 96,
    }));
    const through = items => items.filter(item => item.at <= at).map(item => ({ ...item, offsetMs: item.at - from }));
    return {
      id, board, section, sectionName: maps.sections.get(section)?.name, at, durationMs, offsetMs, truncated,
      objects, portals, events: through(events), lines: through(lines),
      media: media.filter(m => m.startedAt <= at).map(({ url, ...m }) => m),
      updateOffsets: frames.updates.slice(0, player.indexAt(at)).map(u => u.at - from),
      sceneOffsets: frames.cursors.filter(c => c.at <= at).map(c => c.at - from),
    };
  } finally {
    player.destroy();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [path, offset, extra] = process.argv.slice(2);
    if (!path || extra !== undefined || (offset !== undefined && !/^\d+$/.test(offset)))
      throw new Error("Usage: node scripts/replay-huddle.mjs path.frt [offset-ms]");
    const result = replayHuddle(await readFile(path), offset === undefined ? undefined : Number(offset));
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
