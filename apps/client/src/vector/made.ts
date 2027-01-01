/**
 * What a plugin made, in a drawing (docs/plugins.md): the group it stands in keeps which plugin and how its dials stood,
 * and turning one draws the group again where it is. Apart from the screen and from the engine: shapes in, what to
 * write out.
 */
import { boxOf, isMadeArt, matrixBack, matrixTimes, outlineOf, placeOf, vectorPlaces, vectorTree, vectorWithin, type MadeArt, type MadeValues, type VectorBranch, type VectorMade, type VectorMatrix, type VectorNode } from "@foundation/protocol";
import type { Drawn } from "./engine/engine";
import { topmost, unionOf, type Change } from "./edit";

/** shapes as they are given to a plugin: whole, in a space of their own that starts at 0,0 */
export type Handed = Extract<MadeArt, { nodes: VectorNode[] }>;

/** the picked shapes, lifted out of whatever holds them, as a plugin takes them and as a copy keeps them */
export function handedOf(nodes: readonly VectorNode[], ids: readonly string[]): Handed | null {
  const picked = topmost(nodes, ids).filter((n) => !n.hidden);
  const places = vectorPlaces(nodes);
  const box = unionOf(picked.flatMap((n) => places.get(n.id)?.box ?? []));
  if (!box || (!box.w && !box.h)) return null;
  const top = new Set(picked.map((n) => n.id));
  const within = vectorWithin(nodes, top);
  const back: VectorMatrix = [1, 0, 0, 1, -box.x, -box.y];
  return {
    w: Math.max(box.w, 0.01),
    h: Math.max(box.h, 0.01),
    nodes: nodes.filter((n) => within.has(n.id)).map((n) => (top.has(n.id) ? { ...n, ...placeOf(matrixTimes(back, places.get(n.id)!.m)), in: undefined } : n)),
  };
}
/** a whole drawing as a plugin takes one; the sheet it was drawn on, if it is a plain rectangle the size of the drawing, stays behind */
export function drawingAsHanded(nodes: readonly VectorNode[], art: { w: number; h: number }): Handed | null {
  const sheet = nodes.find((n) => isSheet(n, art));
  return handedOf(nodes, nodes.filter((n) => !n.in && n !== sheet).map((n) => n.id));
}
export const isSheet = (n: VectorNode, art: { w: number; h: number }) => n.type === "rect" && !n.in && !n.m && !n.stroke && Math.abs(n.x) < 0.5 && Math.abs(n.y) < 0.5 && Math.abs(n.w - art.w) < 1 && Math.abs(n.h - art.h) < 1 && !!n.fills?.every((f) => f.kind === "solid");

/** what shapes cover, outline by outline, in their own space: the engine joins them into a silhouette */
export function coverOf(nodes: readonly VectorNode[]): Array<[string, boolean, VectorMatrix]> {
  const places = vectorPlaces(nodes);
  const out: Array<[string, boolean, VectorMatrix]> = [];
  const walk = (b: VectorBranch) => {
    const n = b.node;
    if (n.hidden || n.mask) return;
    if (n.type !== "group" && n.type !== "text" && n.fills?.some((f) => f.kind !== "image")) out.push([outlineOf(n), !!n.evenodd, places.get(n.id)!.m]);
    b.kids.forEach(walk);
  };
  vectorTree(nodes).forEach(walk);
  return out;
}

/** the group a plugin made, drawn: it takes the place of `was`, or stands at `at` in the drawing */
export function madeChange(kept: readonly VectorNode[], id: string, made: VectorMade, drawn: Drawn, where: { at: [number, number]; name: string; over?: readonly string[] }): Change {
  const was = kept.find((n) => n.id === id);
  const old = was ? kept.filter((n) => n.id !== id && vectorWithin(kept, [id]).has(n.id)) : [];
  const box = boxOf(topBoxes(drawn.nodes, id).flatMap((b) => [[b.x, b.y], [b.x + b.w, b.y + b.h]] as [number, number][])) ?? { x: 0, y: 0, w: 1, h: 1 };
  const group: VectorNode = was
    ? { ...was, w: box.w, h: box.h, made }
    : { id, type: "group", name: where.name, at: Math.max(0, ...kept.filter((n) => !n.in).map((n) => n.at)) + 1, x: where.at[0], y: where.at[1], w: box.w, h: box.h, made };
  // only what changed is written: a dial that recolours one shape is one shape's edit to everyone else
  const by = new Map(old.map((n) => [n.id, JSON.stringify(n)]));
  const now = new Set(drawn.nodes.map((n) => n.id));
  const gone = where.over ? [...vectorWithin(kept, where.over)] : [];
  return { put: [group, ...drawn.nodes.filter((n) => by.get(n.id) !== JSON.stringify(n))], drop: [...old.filter((n) => !now.has(n.id)).map((n) => n.id), ...gone] };
}
function topBoxes(nodes: readonly VectorNode[], root: string) {
  const loose = nodes.map((n) => (n.in === root ? { ...n, in: undefined } : n));
  const places = vectorPlaces(loose);
  return loose.filter((n) => !n.in).flatMap((n) => places.get(n.id)?.box ?? []);
}

/** a made group as plain shapes: nothing moves, the dials go */
export const takeApart = (kept: readonly VectorNode[], id: string): Change => ({ put: kept.filter((n) => n.id === id).map(({ made: _made, ...n }) => n) });

/** shapes put into a drawing under fresh names, their box's top left at `at` */
export function putIn(kept: readonly VectorNode[], what: Handed, at: [number, number], fresh: () => string): { put: VectorNode[]; ids: string[] } {
  const names = new Map(what.nodes.map((n) => [n.id, fresh()]));
  const top = Math.max(0, ...kept.filter((n) => !n.in).map((n) => n.at)) + 1;
  const put = what.nodes.map((n, i): VectorNode => {
    const inside = n.in !== undefined && names.has(n.in);
    const id = names.get(n.id)!;
    return { ...n, id, in: inside ? names.get(n.in!) : undefined, ...(inside ? {} : { at: top + i, x: n.x + at[0], y: n.y + at[1] }) };
  });
  // what a plugin made names its shapes after its group: they are drawn afresh under the new name the next time
  return { put, ids: put.filter((n) => !n.in).map((n) => n.id) };
}

/** the middle of the view or the sheet, for something put in with no place of its own */
export const middleFor = (w: number, h: number, art: { w: number; h: number }): [number, number] => [(art.w - w) / 2, (art.h - h) / 2];

/** the drawings and tables of the grid a group's dials read */
export function readsOf(values: MadeValues): { cards: string[]; tables: string[] } {
  const cards: string[] = [];
  const tables: string[] = [];
  for (const v of Object.values(values)) {
    if (isMadeArt(v) && "card" in v) cards.push(v.card);
    else if (typeof v === "object" && !Array.isArray(v) && "table" in v) tables.push(v.table);
  }
  return { cards, tables };
}

/** a table's cells as a rows dial takes them: a first row that names the columns says which is which, else they go in order */
export function rowsFromTable(cells: readonly (readonly string[])[], of: ReadonlyArray<{ id: string; name: string }>): Array<Record<string, string>> {
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const head = (cells[0] ?? []).map(plain);
  const at = of.map((c) => head.findIndex((h) => h && (h === plain(c.name) || h === plain(c.id) || h === `${plain(c.name)}s`)));
  const named = at.filter((i) => i >= 0).length >= Math.min(2, of.length);
  return (named ? cells.slice(1) : cells)
    .map((r) => Object.fromEntries(of.map((c, i) => [c.id, (r[named ? at[i]! : i] ?? "").trim()])))
    .filter((r) => Object.values(r).some(Boolean));
}
export const matrixInto = (outer: VectorMatrix, m: VectorMatrix) => matrixTimes(matrixBack(outer), m);
