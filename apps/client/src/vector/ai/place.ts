/** Where what came back of an ask goes in a drawing: over what it was made from, as a layer of its own. */
import { matrixBack, matrixTimes, placeOf, vectorPlaces, type PictureFrame, type PictureThing, type VectorBox, type VectorMatrix, type VectorNode } from "@foundation/protocol";
import { beside, topmost } from "../edit";
import type { Pt } from "../path";
import type { Found } from "./area";

/** what an ask is about */
export interface Subject {
  /** the shapes it is; none, the whole sheet */
  ids: string[];
  name: string;
  /** where it is on the sheet */
  box: VectorBox;
  nodes: VectorNode[];
}
/** things found in what was sent, where they are on the sheet */
export function onSheet(s: Subject, frame: PictureFrame, things: readonly PictureThing[]): Found[] {
  const back = ([x, y]: [number, number]): Pt => [s.box.x + ((x * frame.w - frame.at.x) / frame.at.w) * s.box.w, s.box.y + ((y * frame.h - frame.at.y) / frame.at.h) * s.box.h];
  const names = new Map<string, number>();
  return things.map(({ name, box: b, outline }) => {
    const nth = (names.get(name) ?? 0) + 1;
    names.set(name, nth);
    return { name: nth > 1 ? `${name} ${nth}` : name, pts: (outline ?? [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]]).map((p) => back(p as [number, number])) };
  });
}

/** a picture's layer on the sheet at `box`, in front of what it was made from and held by what holds that */
export function layerFor(nodes: readonly VectorNode[], ids: readonly string[], box: VectorBox, src: string, name: string, id: string, fit: "cover" | "contain" = "cover"): VectorNode {
  const over = topmost(nodes, ids).filter((n) => nodes.includes(n)).sort((a, b) => a.at - b.at);
  const front = over[over.length - 1];
  const holder = front?.in && over.every((n) => n.in === front.in) ? front.in : undefined;
  const up: VectorMatrix = (holder && vectorPlaces(nodes).get(holder)?.m) || [1, 0, 0, 1, 0, 0];
  const top = Math.max(0, ...nodes.filter((n) => !n.in).map((n) => n.at)) + 1;
  return { id, type: "image", name, ...(holder ? { in: holder } : {}), at: front && (holder || !front.in) ? beside(nodes, front) : top, w: box.w, h: box.h, ...placeOf(matrixTimes(matrixBack(up), [1, 0, 0, 1, box.x, box.y])), fills: [{ kind: "image", src, fit }] };
}
/** layers as one group over what they came from, which is put out of sight and not away */
export function groupFor(nodes: readonly VectorNode[], ids: readonly string[], box: VectorBox, parts: ReadonlyArray<{ src: string; box: VectorBox; name: string }>, name: string, fresh: () => string): { put: VectorNode[]; id: string; hid: string[] } {
  const id = fresh();
  const { fills: _fills, ...group } = layerFor(nodes, ids, box, "", name, id);
  const put: VectorNode[] = [{ ...group, type: "group" }, ...parts.map((p, i): VectorNode => ({ id: fresh(), type: "image", name: p.name, in: id, at: i, x: p.box.x - box.x, y: p.box.y - box.y, w: p.box.w, h: p.box.h, fills: [{ kind: "image", src: p.src, fit: "cover" }] }))];
  const hide = topmost(nodes, ids).filter((n) => !n.hidden);
  return { put: [...put, ...hide.map((n) => ({ ...n, hidden: true }))], id, hid: hide.map((n) => n.id) };
}
