/**
 * What the hands do, done to the grid (gesture.ts reads them). A card is held by its bar with the events a mouse makes,
 * so it lands, docks and shows its place as it does under a mouse (ObjectFrame, lib/carry.ts); the paper is pulled and
 * zoomed by the moves a finger makes (lib/touch.ts). Hands reach nothing else: a button, a field, a menu and a dialog
 * are pressed by a mouse, a key or a finger, so nothing is ever sent, spent, run or removed by a hand in the air.
 */
import type { TouchGridMoves } from "../lib/touch";
import { camera } from "../state/camera";
import { getUi } from "../state/ui";
import { HandReader, type Hand, type Reading } from "./gesture";

let moves: TouchGridMoves | null = null;
/** the grid on screen says how its paper is moved (GridViewport) */
export function setHandMoves(m: TouchGridMoves | null) {
  moves = m;
}

/** a card's bar under this point (client px), or its whole face where it has no bar; null on the paper */
function gripAt(x: number, y: number): HTMLElement | null {
  const el = document.elementFromPoint(x, y);
  const slot = el?.closest<HTMLElement>(".grid-viewport [data-obj-id]");
  if (!slot || getUi().role === "viewer") return null;
  return slot.querySelector<HTMLElement>(".frame-header, .table-header, .map-header") ?? slot.querySelector<HTMLElement>(".chrome-icons > .frame-card");
}
const onGrid = (x: number, y: number) => !!document.elementFromPoint(x, y)?.closest(".grid-viewport");

export class HandControl {
  private readonly reader = new HandReader();
  private grip: HTMLElement | null = null;
  private paper = false;
  private last = { x: 0, y: 0, t: 0 };
  private v = { x: 0, y: 0 };

  private send(type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel", x: number, y: number) {
    this.grip?.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9001, pointerType: "mouse", isPrimary: true, button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1, clientX: x, clientY: y }));
  }

  /** a frame of the camera: the hands in it, at `t` ms */
  frame(hands: Hand[], t: number): Reading {
    const r = this.reader.read(hands, t, camera.width / Math.max(1, camera.height));
    const m = r.move;
    if (m.kind === "none") return r;
    const x = camera.left + m.x * camera.width;
    const y = camera.top + m.y * camera.height;
    if (m.kind === "zoom") {
      moves?.pinch(x, y, m.ratio, m.dx * camera.width, m.dy * camera.height);
      return r;
    }
    if (m.kind === "hold") {
      this.grip = gripAt(x, y);
      this.paper = !this.grip && onGrid(x, y);
      this.v = { x: 0, y: 0 };
      if (this.grip) this.send("pointerdown", x, y);
      else if (this.paper) moves?.begin();
    } else if (m.kind === "drag") {
      if (this.grip) this.send("pointermove", x, y);
      else if (this.paper) {
        const dt = Math.max(1, t - this.last.t) / 1000;
        moves?.pan(x - this.last.x, y - this.last.y);
        this.v = { x: this.v.x * 0.6 + (0.4 * (x - this.last.x)) / dt, y: this.v.y * 0.6 + (0.4 * (y - this.last.y)) / dt };
      }
    } else this.release(x, y, m.lost);
    this.last = { x, y, t };
    return r;
  }

  private release(x: number, y: number, lost: boolean) {
    // a hand that went out of sight didn't choose a place: the card goes back
    if (this.grip) this.send(lost ? "pointercancel" : "pointerup", x, y);
    else if (this.paper) moves?.end(lost ? 0 : this.v.x, lost ? 0 : this.v.y);
    this.grip = null;
    this.paper = false;
  }

  /** the camera is off: anything held is put back */
  stop() {
    this.release(this.last.x, this.last.y, true);
  }
}
