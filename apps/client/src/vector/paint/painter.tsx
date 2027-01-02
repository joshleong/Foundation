/**
 * The brush and the rubber in the editor (VectorEditor.tsx): a press paints on the picked paint layer, or on the front
 * one, or on a new one; what is under the hand is drawn straight onto the layer's canvas and written once, when it lifts.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as Press } from "react";
import { matrixBack, paintSizeFor, strokesOf, through, type PaintPoint, type VectorArt, type VectorNode } from "@foundation/protocol";
import { paintsScaledLayersInFull } from "../../state/camera";
import { toast } from "../../state/ui";
import { shapeId } from "../drawings";
import { ownBox } from "../edit";
import { useHover, type Desk } from "../toolsDesk";
import { nameOf } from "../icons";
import { artCanvas } from "../svgOut";
import { bake, BAKE } from "./bake";
import { BRUSH } from "./brush";
import { bitmapOf, LiveLayer } from "./layer";
import { brushSet, setBrush, useBrushSet, widthOf } from "./settings";

/** how much of each new place the line keeps of where it was: a hand's shake, taken off */
const STEADY = 0.35;

export const isPaint = (n: VectorNode | undefined): n is VectorNode & { paint: NonNullable<VectorNode["paint"]> } => !!n?.paint;

/** a picture as paint, so it can be rubbed out and painted into: the same picture under the same name, in the same place */
export async function asPaint(n: VectorNode): Promise<VectorNode> {
  const fill = n.fills?.find((f) => f.kind === "image");
  if (fill?.kind !== "image") throw new Error("There is no picture in that");
  const pic = await bitmapOf(fill.src);
  // as fine as the picture is where it stands, so nothing of it is lost
  const k = fill.fit === "crop" ? 1 : Math.max(pic.width / n.w, pic.height / n.h);
  const { w, h } = paintSizeFor(n.w * k, n.h * k);
  return { ...n, type: "paint", paint: { w, h }, fills: [fill], stroke: undefined };
}

export function usePainter({ desk, card, chosen, art, viewer, tool, top }: { desk: Desk; card: string; chosen: readonly string[]; art: VectorArt; viewer: boolean; tool: string; top(): number }) {
  const on = !viewer && (tool === "brush" || tool === "rubber");
  const rub = tool === "rubber";
  const { nodes, places } = desk;
  /** the layer painted on last: it stays in hand when nothing is picked */
  const [last, setLast] = useState<string | null>(null);
  const layers = useMemo(() => nodes.filter((n) => isPaint(n) && !n.hidden && !n.locked), [nodes]);
  const picked = chosen.length === 1 ? nodes.find((n) => n.id === chosen[0]) : undefined;
  const target = isPaint(picked) ? picked : (layers.find((n) => n.id === last) ?? [...layers].reverse().find((n) => !n.in));
  const [live, setLive] = useState<LiveLayer | null>(null);
  const held = useRef<LiveLayer | null>(null);
  const hold = (n: VectorNode): LiveLayer => {
    const was = held.current;
    if (was && was.id === n.id && was.w === n.paint!.w && was.h === n.paint!.h) return was;
    was?.drop();
    const l = new LiveLayer(n.id, n.paint!.w, n.paint!.h);
    held.current = l;
    setLive(l);
    return l;
  };
  // with a brush in hand the layer is ready before the first press
  const strokes = useMemo(() => (on && target ? strokesOf(nodes, target.id) : []), [on, target, nodes]);
  useEffect(() => {
    if (on && target) void hold(target).set(target, strokes);
  }, [on, target, strokes]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (on) return;
    held.current?.drop();
    held.current = null;
    setLive(null);
  }, [on]);
  useEffect(() => () => held.current?.drop(), []);

  const end = useRef<{ layer: string; p: PaintPoint } | null>(null);
  const press = (e: Press) => {
    if (isPaint(picked) && (picked.locked || picked.hidden)) return toast(`${nameOf(picked)} is ${picked.locked ? "locked" : "hidden"}: its row in Layers has the switch`, "warn");
    if (e.altKey && !rub) return void takeColor(desk.at(e));
    let n = target;
    if (rub && picked && !isPaint(picked)) {
      if (picked.type !== "image") return toast("The rubber takes paint away. Pick a paint layer, or a picture to rub parts of it out", "warn");
      // the first press makes the picture rubbable; what it was is one undo away
      return void asPaint(picked).then((p) => desk.write({ put: [p] }) && toast(`${nameOf(p)} can be rubbed out and painted on now`), (why: Error) => toast(why.message, "bad"));
    }
    if (!n) {
      if (rub) return toast("There is no paint to rub out yet", "warn");
      n = { id: shapeId(), type: "paint", name: `Paint ${nodes.filter((k) => k.type === "paint").length + 1}`, at: top(), x: 0, y: 0, w: art.w, h: art.h, paint: paintSizeFor(art.w, art.h) };
      if (!desk.write({ put: [n] })) return;
    }
    const layer = n;
    setLast(layer.id);
    if (!chosen.includes(layer.id) || chosen.length > 1) desk.pick([layer.id]);
    const l = hold(layer);
    const s = brushSet();
    const m = places.get(layer.id)?.m ?? [1, 0, 0, 1, layer.x, layer.y];
    const back = matrixBack(m);
    const fine = layer.paint!.w / (layer.w || 1);
    // as wide on the sheet as its ring says, whatever the layer was stretched or turned by
    const size = Math.min(2000, (widthOf(s, rub) * Math.max(art.w, art.h) * fine) / Math.max(1e-6, Math.hypot(m[0], m[1])));
    const kind = BRUSH[s.brush];
    const place = (ev: { clientX: number; clientY: number }): [number, number] => {
      const [x, y] = through(back, ...desk.at(ev));
      return [x * fine, (y * layer.paint!.h) / (layer.h || 1)];
    };
    let [x, y] = place(e);
    let hard = e.pointerType === "pen" ? e.pressure || 0.5 : kind.thin ? 0.6 : 1;
    let time = e.timeStamp;
    const id = shapeId();
    const ink = { brush: s.brush, size, color: s.color, ...(s.of[s.brush].a < 1 && !rub ? { a: s.of[s.brush].a } : {}), ...(rub ? { erase: true as const } : {}) };
    l.begin(ink, id);
    // Shift: straight on from where the last stroke ended
    const from = e.shiftKey && end.current?.layer === layer.id ? end.current.p : null;
    l.move(from ? [[from[0], from[1], hard], [x, y, hard]] : [[x, y, hard]]);
    const go = (ev: PointerEvent) => {
      const all = ev.getCoalescedEvents?.() ?? [];
      const points: PaintPoint[] = [];
      for (const c of all.length ? all : [ev]) {
        const [px, py] = place(c);
        const [nx, ny] = [x + (px - x) * (1 - STEADY), y + (py - y) * (1 - STEADY)];
        if (c.pointerType === "pen") hard = c.pressure;
        else if (kind.thin) {
          // a mouse doesn't press: quick is light, as a pen is
          const quick = Math.hypot(nx - x, ny - y) / Math.max(1, c.timeStamp - time) / Math.max(1, size);
          hard += (Math.min(1, Math.max(0.3, 1 - quick * 2.2)) - hard) * 0.25;
        }
        time = c.timeStamp;
        [x, y] = [nx, ny];
        points.push([x, y, hard]);
      }
      l.move(points);
    };
    desk.drag(e, go, (kept) => {
      const stroke = l.end(kept);
      if (!stroke) return;
      end.current = { layer: layer.id, p: [x, y, hard] };
      const mine = desk.live().filter((k) => k.ink && k.in === layer.id);
      const at = mine.reduce((a, k) => Math.max(a, k.at), 0) + 1;
      if (!desk.write({ put: [{ id, type: "stroke", in: layer.id, at, x: 0, y: 0, w: 0, h: 0, ink: stroke }] })) return void l.set(layer, strokesOf(desk.live(), layer.id));
      if (mine.length + 1 >= BAKE.from) void bake(card, layer.id);
    });
  };

  const takeColor = async ([x, y]: readonly [number, number]) => {
    const k = Math.min(1, 1600 / Math.max(art.w, art.h));
    const c = await artCanvas(nodes, art, Math.max(art.w, art.h) * k).catch(() => null);
    const d = c?.getContext("2d")?.getImageData(Math.floor(x * k), Math.floor(y * k), 1, 1).data;
    if (d?.[3]) setBrush({ color: `#${[d[0]!, d[1]!, d[2]!].map((v) => v.toString(16).padStart(2, "0")).join("")}` });
  };

  const apart = paintsScaledLayersInFull();
  const face = useMemo(() => (on && live ? { id: live.id, canvas: live.canvas, apart } : null), [on, live, apart]);
  return { on, rub, target, press, face, layer: face && target?.id === face.id ? target : undefined };
}

/** the brush's own edge round the pointer, and the box of the layer it goes on when that isn't the sheet */
export function PaintOver({ desk, rub, art, target, path }: { desk: Desk; rub: boolean; art: VectorArt; target: VectorNode | undefined; path(p: readonly (readonly [number, number])[]): string }) {
  const hover = useHover(desk);
  const s = useBrushSet();
  const at = hover && desk.screen(hover.p);
  const r = (widthOf(s, rub) * Math.max(art.w, art.h) * desk.view.k) / 2;
  const box = target && ownBox(desk.nodes, target);
  const m = target && desk.places.get(target.id)?.m;
  const whole = target && !target.m && !target.in && target.x === 0 && target.y === 0 && target.w === art.w && target.h === art.h;
  return (
    <>
      {box && m && !whole && <path className="is-pick is-faint" d={path([through(m, 0, 0), through(m, box.w, 0), through(m, box.w, box.h), through(m, 0, box.h)])} />}
      {at && (hover.alt && !rub ? <path className="vector-ring" d={`M${at[0] - 7} ${at[1]}h14M${at[0]} ${at[1] - 7}v14`} /> : <circle className="vector-ring" cx={at[0]} cy={at[1]} r={Math.max(2, r)} data-rub={rub || undefined} data-brush-ring />)}
    </>
  );
}
