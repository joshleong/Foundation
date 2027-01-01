/**
 * Pictures of drawings on what they stand on, for the cards on the grid: one 3D view draws every card's, one after the
 * other, and each card keeps its picture. A grid full of bags is one WebGL context, not one a card.
 */
import { vectorArtFrom, type VectorArt, type VectorNode } from "@foundation/protocol";
import { artCanvas } from "../svgOut";
import { pluginNow, readShelf, standPlugin } from "../plugins";
import type { StandScene } from "./scene";
import { standFrom } from "./stand";

let scene: Promise<StandScene> | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;
let turn: Promise<unknown> = Promise.resolve();

/** the drawing as it looks on its bag or bottle, or null where the plugin isn't here */
export function standShot(nodes: readonly VectorNode[], artOf: VectorArt, w: number, h: number): Promise<HTMLCanvasElement | null> {
  const next = turn.then(async () => {
    const art = vectorArtFrom(artOf);
    if (!art.on) return null;
    await readShelf();
    const p = pluginNow(art.on.by);
    const stand = p && standFrom(await standPlugin(p, art.on.with, art));
    if (!stand) return null;
    clearTimeout(idle);
    scene ??= import("./scene").then((m) => new m.StandScene());
    const s = await scene;
    s.show(stand);
    s.wear(await artCanvas(nodes, art, 1024));
    s.draw({ ...stand.eye, near: 1 }, w, h, 1);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    c.getContext("2d")!.drawImage(s.renderer.domElement, 0, 0, w, h);
    // the context goes back once nothing has asked for a while
    idle = setTimeout(() => {
      const old = scene;
      scene = null;
      void old?.then((x) => x.dispose());
    }, 20_000);
    return c;
  });
  turn = next.catch(() => null);
  return next;
}
