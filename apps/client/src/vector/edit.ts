/** What the editor does to a drawing's shapes, apart from the screen: each takes the shapes and answers what to write. */
import { boxOf, cornersOf, matrixBack, matrixOf, matrixTimes, placeOf, scaleVector, through, vectorPlaces, vectorTree, vectorWithin, type VectorBox, type VectorMatrix, type VectorNode, type VectorPaint } from "@foundation/protocol";
import { refit, textOf } from "./text";

const ONE: VectorMatrix = [1, 0, 0, 1, 0, 0];
export interface Change {
  put: VectorNode[];
  drop?: string[];
}

/** what a press on a shape picks: a group picks whole until it is entered; frames let the press through */
export function pickOf(nodes: readonly VectorNode[], hit: string, entered: string | undefined, deep = false): string {
  if (deep) return hit;
  const by = new Map(nodes.map((n) => [n.id, n]));
  const path: VectorNode[] = [];
  for (let n = by.get(hit); n && path.length < 60; n = n.in ? by.get(n.in) : undefined) path.unshift(n);
  const inside = path.findIndex((n) => n.id === entered);
  return path.slice(inside + 1).find((n) => n.type === "group")?.id ?? hit;
}

/** the picked shapes, without any that sit in another picked one */
export function topmost(nodes: readonly VectorNode[], ids: readonly string[]): VectorNode[] {
  const by = new Map(nodes.map((n) => [n.id, n]));
  const picked = new Set(ids);
  return nodes.filter((n) => {
    if (!picked.has(n.id)) return false;
    for (let up = n.in, k = 0; up && k < 60; up = by.get(up)?.in, k++) if (picked.has(up)) return false;
    return true;
  });
}

const parentPlace = (places: ReturnType<typeof vectorPlaces>, n: VectorNode) => (n.in && places.get(n.in)?.m) || ONE;
export const unionOf = (boxes: readonly VectorBox[]) => boxOf(boxes.flatMap((b) => [[b.x, b.y], [b.x + b.w, b.y + b.h]] as [number, number][]));

export function moveBy(nodes: readonly VectorNode[], ids: readonly string[], dx: number, dy: number): VectorNode[] {
  const places = vectorPlaces(nodes);
  return topmost(nodes, ids).map((n) => {
    const back = matrixBack(parentPlace(places, n));
    return { ...n, x: n.x + back[0] * dx + back[2] * dy, y: n.y + back[1] * dx + back[3] * dy };
  });
}

/** a shape's box in its own space; a group's is what it holds */
export function ownBox(nodes: readonly VectorNode[], n: VectorNode): VectorBox {
  if (n.type !== "group") return { x: 0, y: 0, w: n.w, h: n.h };
  const within = vectorWithin(nodes, [n.id]);
  const inside = nodes.filter((k) => k.id !== n.id && within.has(k.id)).map((k) => (k.in === n.id ? { ...k, in: undefined } : k));
  const places = vectorPlaces(inside);
  return unionOf(inside.filter((k) => !k.in).flatMap((k) => places.get(k.id)?.box ?? [])) ?? { x: 0, y: 0, w: 0, h: 0 };
}

/** words pulled only by a side are as tall as their lines come to at the new width; pulled up or down, or fixed, they keep the height */
const settled = (was: VectorNode, now: VectorNode, ky: number): VectorNode => {
  if (!was.text || !now.text?.wrap) return now;
  return ky === 1 && !textOf(was).fixed ? refit(now, { ...now.text, fixed: false }) : { ...now, text: { ...now.text, fixed: true } };
};

/** one shape's box pulled to `to`, in its own space */
export function resizeTo(nodes: readonly VectorNode[], n: VectorNode, to: VectorBox): VectorNode[] {
  const was = ownBox(nodes, n);
  const [kx, ky] = [was.w ? to.w / was.w : 1, was.h ? to.h / was.h : 1];
  const [x, y] = through(matrixOf(n), to.x - was.x * kx, to.y - was.y * ky);
  return scaleVector(nodes, n.id, kx, ky).map((k) => (k.id === n.id ? settled(n, { ...k, x, y }, ky) : k));
}

/** several shapes pulled together: the box around them goes from `from` to `to` (the drawing's space) */
export function resizeAll(nodes: readonly VectorNode[], ids: readonly string[], from: VectorBox, to: VectorBox): VectorNode[] {
  const places = vectorPlaces(nodes);
  const [kx, ky] = [from.w ? to.w / from.w : 1, from.h ? to.h / from.h : 1];
  return topmost(nodes, ids).flatMap((n) => {
    const m = places.get(n.id)!.m;
    const up = matrixBack(parentPlace(places, n));
    const [x, y] = through(up, to.x + (m[4] - from.x) * kx, to.y + (m[5] - from.y) * ky);
    const [ax, ay] = n.m ? [Math.hypot(n.m[0] * kx, n.m[1] * ky) / Math.hypot(n.m[0], n.m[1]), Math.hypot(n.m[2] * kx, n.m[3] * ky) / Math.hypot(n.m[2], n.m[3])] : [kx, ky];
    return scaleVector(nodes, n.id, ax, ay).map((k) => (k.id === n.id ? settled(n, { ...k, x, y }, ay) : k));
  });
}

/** turned about the middle of the picked shapes, by `rad` */
export function turnBy(nodes: readonly VectorNode[], ids: readonly string[], rad: number, about: [number, number]): VectorNode[] {
  const places = vectorPlaces(nodes);
  const [c, s] = [Math.cos(rad), Math.sin(rad)];
  const turn = matrixTimes(matrixTimes([1, 0, 0, 1, about[0], about[1]], [c, s, -s, c, 0, 0]), [1, 0, 0, 1, -about[0], -about[1]]);
  return topmost(nodes, ids).map((n) => ({ ...n, ...placeOf(matrixTimes(matrixBack(parentPlace(places, n)), matrixTimes(turn, places.get(n.id)!.m))) }));
}
/** how far a shape is turned; a flipped one, how far since it was flipped */
export const angleOf = ({ m }: VectorNode) => {
  if (!m) return 0;
  const k = m[0] * m[3] - m[1] * m[2] < 0 ? -1 : 1;
  return Math.round(((Math.atan2(m[1] * k, m[0] * k) * 180) / Math.PI) * 10) / 10 || 0;
};
/** turned over about its own middle, along its own sides; several, about the middle of them all */
export function flip(nodes: readonly VectorNode[], ids: readonly string[], way: "across" | "down"): VectorNode[] {
  const places = vectorPlaces(nodes);
  const picked = topmost(nodes, ids);
  const over: VectorMatrix = way === "across" ? [-1, 0, 0, 1, 0, 0] : [1, 0, 0, -1, 0, 0];
  const about = (m: VectorMatrix, b: VectorBox) => {
    const mid = matrixTimes(m, [1, 0, 0, 1, b.x + b.w / 2, b.y + b.h / 2]);
    return matrixTimes(matrixTimes(mid, over), matrixBack(mid));
  };
  const one = picked.length === 1 ? picked[0]! : undefined;
  const all = one ? about(places.get(one.id)!.m, ownBox(nodes, one)) : about(ONE, unionOf(picked.map((n) => places.get(n.id)!.box)) ?? { x: 0, y: 0, w: 0, h: 0 });
  return picked.map((n) => ({ ...n, ...placeOf(matrixTimes(matrixBack(parentPlace(places, n)), matrixTimes(all, places.get(n.id)!.m))) }));
}

// ---------- the colours and fonts a drawing is made of ----------

type Colored = { color?: string };
/** a shape with each of its colours put through `to`; the same shape when none changes */
export function recolor(n: VectorNode, to: (color: string) => string): VectorNode {
  let changed = false;
  const dye = <T extends Colored>(o: T): T => {
    const next = o.color && to(o.color);
    if (!next || next === o.color) return o;
    changed = true;
    return { ...o, color: next };
  };
  const paints = (list: VectorPaint[]) => list.map((p) => (p.kind === "solid" ? dye(p) : p.kind === "image" ? p : { ...p, stops: p.stops.map(dye) }));
  const next: VectorNode = {
    ...n,
    ...(n.fills ? { fills: paints(n.fills) } : {}),
    ...(n.stroke ? { stroke: { ...n.stroke, paints: paints(n.stroke.paints) } } : {}),
    ...(n.effects ? { effects: n.effects.map((e) => (e.kind === "shadow" ? dye(e) : e)) } : {}),
    ...(n.text?.runs ? { text: { ...n.text, runs: n.text.runs.map(dye) } } : {}),
  };
  return changed ? next : n;
}
/** the colours these shapes wear, the most worn first */
export function colorsOf(nodes: readonly VectorNode[]): string[] {
  const worn = new Map<string, number>();
  for (const n of nodes) recolor(n, (c) => (worn.set(c, (worn.get(c) ?? 0) + 1), c));
  return [...worn].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

export type Side = "left" | "centre" | "right" | "top" | "middle" | "bottom";
/** lined up with each other; one alone, with what it stands in */
export function alignTo(nodes: readonly VectorNode[], ids: readonly string[], side: Side, art: { w: number; h: number }): VectorNode[] {
  const places = vectorPlaces(nodes);
  const picked = topmost(nodes, ids);
  const frame = picked.length === 1 ? nodes.find((k) => k.id === picked[0]!.in && k.type === "frame") : undefined;
  const all = picked.length > 1 ? unionOf(picked.map((n) => places.get(n.id)!.box))! : frame ? places.get(frame.id)!.box : { x: 0, y: 0, ...art };
  return picked.flatMap((n) => {
    const b = places.get(n.id)!.box;
    const dx = side === "left" ? all.x - b.x : side === "centre" ? all.x + all.w / 2 - b.x - b.w / 2 : side === "right" ? all.x + all.w - b.x - b.w : 0;
    const dy = side === "top" ? all.y - b.y : side === "middle" ? all.y + all.h / 2 - b.y - b.h / 2 : side === "bottom" ? all.y + all.h - b.y - b.h : 0;
    return moveBy(nodes, [n.id], dx, dy);
  });
}

const siblings = (nodes: readonly VectorNode[], n: VectorNode) => {
  const find = (list: ReturnType<typeof vectorTree>): VectorNode[] | null => {
    if (list.some((b) => b.node.id === n.id)) return list.map((b) => b.node);
    for (const b of list) {
      const got = find(b.kids);
      if (got) return got;
    }
    return null;
  };
  return find(vectorTree(nodes)) ?? [];
};
export function reorder(nodes: readonly VectorNode[], ids: readonly string[], to: "front" | "forward" | "backward" | "back"): VectorNode[] {
  const out: VectorNode[] = [];
  const picked = topmost(nodes, ids);
  for (const first of picked) {
    if (out.some((n) => n.id === first.id)) continue;
    const row = siblings(nodes, first);
    const mine = new Set(picked.filter((n) => row.includes(n)).map((n) => n.id));
    let next = [...row];
    if (to === "front") next = [...row.filter((n) => !mine.has(n.id)), ...row.filter((n) => mine.has(n.id))];
    else if (to === "back") next = [...row.filter((n) => mine.has(n.id)), ...row.filter((n) => !mine.has(n.id))];
    else {
      const step = to === "forward" ? -1 : 1;
      for (let i = to === "forward" ? next.length - 2 : 1; i >= 0 && i < next.length; i += step) if (mine.has(next[i]!.id) && !mine.has(next[i - step]!.id)) [next[i], next[i - step]] = [next[i - step]!, next[i]!];
    }
    // only what changed place is written
    next.forEach((n, i) => {
      if (n !== row[i] || n.at !== row[i]!.at) out.push({ ...n, at: i });
    });
    if (out.length) row.forEach((n, i) => next[i] === n && n.at !== i && out.push({ ...n, at: i }));
  }
  return out;
}

export function group(nodes: readonly VectorNode[], ids: readonly string[], id: string): Change | null {
  const picked = topmost(nodes, ids);
  if (!picked.length) return null;
  const top = picked[picked.length - 1]!;
  const places = vectorPlaces(nodes);
  const box = unionOf(picked.map((n) => places.get(n.id)!.box))!;
  const up = parentPlace(places, top);
  const [x, y] = through(matrixBack(up), box.x, box.y);
  const made: VectorNode = { id, type: "group", name: "Group", ...(top.in ? { in: top.in } : {}), at: top.at, x, y, w: box.w, h: box.h };
  const back = matrixBack(matrixTimes(up, [1, 0, 0, 1, x, y]));
  return { put: [made, ...picked.map((n, i) => ({ ...n, ...placeOf(matrixTimes(back, places.get(n.id)!.m)), in: id, at: i }))] };
}
export function ungroup(nodes: readonly VectorNode[], ids: readonly string[]): Change & { ids: string[] } {
  const put: VectorNode[] = [];
  const drop: string[] = [];
  for (const g of topmost(nodes, ids)) {
    if (g.type !== "group" && g.type !== "frame") continue;
    const kids = nodes.filter((n) => n.in === g.id).sort((a, b) => a.at - b.at);
    drop.push(g.id);
    // between the group's place and the next one, in order
    kids.forEach((n, i) => put.push({ ...n, ...placeOf(matrixTimes(matrixOf(g), matrixOf(n))), in: g.in, at: g.at + (i + 1) / (kids.length + 2), opacity: g.opacity === undefined ? n.opacity : (n.opacity ?? 1) * g.opacity }));
  }
  return { put, drop, ids: put.map((n) => n.id) };
}

export function copyOf(nodes: readonly VectorNode[], ids: readonly string[], fresh: () => string, by: number): { put: VectorNode[]; ids: string[] } {
  const within = vectorWithin(nodes, topmost(nodes, ids).map((n) => n.id));
  const to = new Map([...within].map((id) => [id, fresh()]));
  const top = new Set(topmost(nodes, ids).map((n) => n.id));
  const high = Math.max(0, ...nodes.map((n) => n.at));
  const put = nodes.filter((n) => within.has(n.id)).map((n, i) => ({ ...n, id: to.get(n.id)!, ...(n.in && to.has(n.in) ? { in: to.get(n.in) } : {}), ...(top.has(n.id) ? { x: n.x + by, y: n.y + by, at: high + 1 + i } : {}) }));
  return { put, ids: [...top].map((id) => to.get(id)!) };
}

/** the nudge that lines a moving box up with another's edge or middle, and the lines to show for it */
export function snapOf(box: VectorBox, to: readonly VectorBox[], reach: number): { dx: number; dy: number; lines: Array<{ x?: number; y?: number }> } {
  const near = (mine: number[], theirs: number[]) => {
    let best: { d: number; at: number } | null = null;
    for (const t of theirs) for (const m of mine) if (Math.abs(t - m) <= reach && (!best || Math.abs(t - m) < Math.abs(best.d))) best = { d: t - m, at: t };
    return best;
  };
  const x = near([box.x, box.x + box.w / 2, box.x + box.w], to.flatMap((b) => [b.x, b.x + b.w / 2, b.x + b.w]));
  const y = near([box.y, box.y + box.h / 2, box.y + box.h], to.flatMap((b) => [b.y, b.y + b.h / 2, b.y + b.h]));
  return { dx: x?.d ?? 0, dy: y?.d ?? 0, lines: [...(x ? [{ x: x.at }] : []), ...(y ? [{ y: y.at }] : [])] };
}
export const cornersIn = (m: VectorMatrix, b: VectorBox) => cornersOf(matrixTimes(m, [1, 0, 0, 1, b.x, b.y]), b.w, b.h);
