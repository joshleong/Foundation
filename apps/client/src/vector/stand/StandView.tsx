/**
 * The drawing on its bag or bottle, in the editor's place for the sheet. Drag beside the drawing to turn the thing; press
 * on the drawing to pick a shape there and drag it; drop a picture on it and it lands where it was let go.
 */
import { useEffect, useRef, useState, type PointerEvent as Press } from "react";
import type { VectorArt, VectorNode } from "@foundation/protocol";
import { artCanvas } from "../svgOut";
import type { Plugin } from "../plugins";
import { standPlugin } from "../plugins";
import type { Eye, StandScene } from "./scene";
import { standFrom, type Stand } from "./stand";

export interface StandHandle {
  /** what is seen now, as a picture `most` pixels across */
  picture(most: number): Promise<Blob | null>;
  glb(): Promise<ArrayBuffer | null>;
}
interface Props {
  plugin: Plugin;
  art: VectorArt;
  nodes: readonly VectorNode[];
  viewer: boolean;
  /** a press on the drawing, in its own space: the shape picked, or null */
  onPress(at: [number, number], more: boolean): string | null;
  onMove(ids: string[], dx: number, dy: number, done: boolean): void;
  onFile(f: File, at: [number, number]): void;
  hold(h: StandHandle | null): void;
  onTrouble(why: string): void;
}

export function StandView({ plugin, art, nodes, viewer, onPress, onMove, onFile, hold, onTrouble }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const scene = useRef<StandScene | null>(null);
  const eye = useRef<Eye | null>(null);
  const [ready, setReady] = useState(false);
  const [over, setOver] = useState(false);
  const [stand, setStand] = useState<Stand | null>(null);
  const [wide, setWide] = useState(false);
  const trouble = useRef(onTrouble);
  trouble.current = onTrouble;

  const paint = useRef(() => {});
  paint.current = () => {
    const el = box.current;
    if (el?.clientWidth && scene.current && eye.current) scene.current.draw(eye.current, el.clientWidth, el.clientHeight, Math.min(2, devicePixelRatio || 1));
  };

  useEffect(() => {
    let gone = false;
    let made: StandScene | null = null;
    void import("./scene").then(
      (m) => {
        if (gone) return;
        try {
          made = scene.current = new m.StandScene();
        } catch {
          return trouble.current("This browser can't draw in 3D here");
        }
        made.renderer.domElement.className = "vector-stand-canvas";
        box.current?.append(made.renderer.domElement);
        setReady(true);
      },
      () => trouble.current("The 3D view didn't load"),
    );
    const watch = new ResizeObserver(() => paint.current());
    if (box.current) watch.observe(box.current);
    return () => {
      gone = true;
      watch.disconnect();
      made?.renderer.domElement.remove();
      made?.dispose();
      scene.current = null;
    };
  }, []);

  // what it stands on: asked again as its dials turn
  const { on, w, h, mm } = art;
  useEffect(() => {
    if (!on) return;
    let gone = false;
    standPlugin(plugin, on.with, { w, h, mm }).then((v) => {
      if (gone) return;
      const s = standFrom(v);
      if (s) setStand(s);
      else trouble.current(`${plugin.about.name} didn't say what it is`);
    }, (e: Error) => !gone && trouble.current(e.message));
    return () => void (gone = true);
  }, [plugin, on, w, h, mm]);
  useEffect(() => {
    if (!ready || !stand || !scene.current) return;
    eye.current ??= { ...stand.eye, near: 1 };
    setWide(scene.current.show(stand));
    paint.current();
  }, [ready, stand]);

  // the drawing on it: the newest one asked for is the one that is worn
  const asked = useRef(0);
  useEffect(() => {
    if (!ready) return;
    const n = ++asked.current;
    const t = setTimeout(() => {
      artCanvas(nodes, { w, h, mm }, 2048).then((c) => {
        if (n !== asked.current || !scene.current) return;
        scene.current.wear(c);
        paint.current();
      }, (e: Error) => trouble.current(e.message));
    }, 16);
    return () => clearTimeout(t);
  }, [nodes, w, h, mm, ready]);

  useEffect(() => {
    hold({
      picture: async (most) => {
        const [s, el] = [scene.current, box.current];
        if (!s || !el || !eye.current) return null;
        const k = most / Math.max(el.clientWidth, el.clientHeight);
        s.draw(eye.current, Math.round(el.clientWidth * k), Math.round(el.clientHeight * k), 1);
        const blob = await new Promise<Blob | null>((ok) => s.renderer.domElement.toBlob(ok, "image/png"));
        paint.current();
        return blob;
      },
      glb: async () => (scene.current ? scene.current.glb() : null),
    });
    return () => hold(null);
  }, [hold]);

  const at = (e: { clientX: number; clientY: number }): [number, number] | null => {
    const r = box.current!.getBoundingClientRect();
    const uv = scene.current?.at((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    return uv ? [uv[0] * art.w, uv[1] * art.h] : null;
  };
  const press = (e: Press<HTMLDivElement>) => {
    if (e.button !== 0 || !eye.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const from = at(e);
    const id = from && !e.altKey ? onPress(from, e.shiftKey) : null;
    const start = { x: e.clientX, y: e.clientY, ...eye.current };
    const el = e.currentTarget;
    let last: [number, number] = from ?? [0, 0];
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 3) return;
      if (id && from) {
        if (viewer) return;
        const to = at(ev);
        // past the edge of what can be seen of the drawing it waits where it was
        if (to) last = to;
        moved = true;
        return onMove([id], last[0] - from[0], last[1] - from[1], false);
      }
      moved = true;
      eye.current = { ...eye.current!, turn: start.turn - (ev.clientX - start.x) * 0.4, tilt: Math.min(80, Math.max(-20, start.tilt + (ev.clientY - start.y) * 0.3)) };
      paint.current();
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      if (id && from && moved && !viewer) onMove([id], last[0] - from[0], last[1] - from[1], ev.type === "pointerup");
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!eye.current) return;
      eye.current = { ...eye.current, near: Math.min(5, Math.max(0.6, eye.current.near * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)))) };
      paint.current();
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  const key = (e: React.KeyboardEvent) => {
    const by = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, 4], ArrowDown: [0, -4] }[e.key];
    if (!by || !eye.current) return;
    e.preventDefault();
    e.stopPropagation();
    eye.current = { ...eye.current, turn: eye.current.turn + by[0]!, tilt: Math.min(80, Math.max(-20, eye.current.tilt + by[1]!)) };
    paint.current();
  };

  return (
    <div ref={box} className="vector-stand" data-vector-stand data-ready={(ready && !!stand) || undefined} data-over={over || undefined} tabIndex={0} role="application" aria-label={`The drawing on a ${plugin.about.name.toLowerCase()}. The arrows turn it.`}
      onPointerDown={press} onKeyDown={key}
      onDragOver={(e) => { if (viewer || !e.dataTransfer.types.includes("Files")) return; e.preventDefault(); setOver(!!at(e)); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { setOver(false); const f = e.dataTransfer.files[0]; if (viewer || !f) return; e.preventDefault(); e.stopPropagation(); onFile(f, at(e) ?? [art.w / 2, art.h / 2]); }}>
      {!stand && <p className="vector-stand-wait">Setting it up…</p>}
      {wide && <p className="vector-stand-note">The drawing is wider than there is room for, so it is shown smaller.</p>}
    </div>
  );
}
