/**
 * A picture carried out of a table's cell (2026-12-14, Josh: "I'd like the ability to move an image from one row to
 * the other"). Pressed and pulled past a few pixels, a small copy of it follows the pointer; where it is let go:
 *
 * - **another cell**, of this table or another: the picture moves there, and what that cell held comes back to the
 *   cell it left, so nothing is lost;
 * - **a section**: it becomes a picture card there, where it was let go, and its cell is emptied;
 * - anywhere else: it flies back.
 *
 * A viewer can't carry it. The picture's file is never touched: the cell and the card both name the same archived
 * upload (`/files/<id>`).
 */
import { workbook } from "../engine/workbook";
import { cellSlotOf } from "../lib/cardInCell";
import { gridPointAt } from "../lib/ingest";
import { addMedia, placeAtWorld, sectionAtWorld } from "../state/store";
import { getUi } from "../state/ui";

export interface CellPicture {
  table: string;
  c: number;
  r: number;
  name: string;
  src: string;
}

type Over = { kind: "cell"; table: string; c: number; r: number; el: HTMLElement } | { kind: "section"; id: string; el: HTMLElement | null } | { kind: "none" };

/** how far the pointer goes before a press on a picture becomes a carry */
const SLOP = 5;

export function pressCellPicture(e: React.PointerEvent<HTMLElement>, pic: CellPicture): void {
  if (e.button !== 0 || getUi().role === "viewer") return;
  const img = e.currentTarget.querySelector("img");
  const x0 = e.clientX;
  const y0 = e.clientY;
  let ghost: HTMLElement | null = null;
  let over: Over = { kind: "none" };

  const mark = (o: Over) => {
    document.querySelectorAll(".is-carry-target").forEach((el) => el.classList.remove("is-carry-target"));
    if (o.kind !== "none") o.el?.classList.add("is-carry-target");
    ghost?.classList.toggle("is-nowhere", o.kind === "none");
    over = o;
  };

  const overAt = (cx: number, cy: number): Over => {
    const under = document.elementsFromPoint(cx, cy).find((el) => !el.closest(".cell-pic-ghost"));
    const slot = cellSlotOf(under);
    if (slot) return slot.table === pic.table && slot.c === pic.c && slot.r === pic.r ? { kind: "none" } : { kind: "cell", ...slot };
    if (under?.closest(".table-card")) return { kind: "none" };
    const at = gridPointAt(cx, cy);
    const sec = at ? sectionAtWorld(at.x, at.y) : null;
    return sec ? { kind: "section", id: sec.id, el: document.querySelector<HTMLElement>(`[data-section-id="${CSS.escape(sec.id)}"]`) } : { kind: "none" };
  };

  const lift = () => {
    const r = (img ?? e.currentTarget).getBoundingClientRect();
    const g = document.createElement("div");
    g.className = "cell-pic-ghost";
    g.setAttribute("aria-hidden", "true");
    const copy = document.createElement("img");
    copy.src = img?.currentSrc || img?.src || "";
    copy.alt = "";
    g.appendChild(copy);
    g.style.width = `${Math.max(48, r.width)}px`;
    g.style.height = `${Math.max(36, r.height)}px`;
    document.body.appendChild(g);
    document.body.classList.add("is-carrying");
    requestAnimationFrame(() => g.classList.add("is-lifted"));
    ghost = g;
  };

  const place = (cx: number, cy: number) => {
    if (!ghost) return;
    ghost.style.transform = `translate3d(${cx - ghost.offsetWidth / 2}px, ${cy - ghost.offsetHeight / 2}px, 0)`;
  };

  const move = (ev: PointerEvent) => {
    if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) < SLOP) return;
    if (!ghost) lift();
    place(ev.clientX, ev.clientY);
    mark(overAt(ev.clientX, ev.clientY));
  };

  const end = (ev: PointerEvent) => {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", end);
    removeEventListener("pointercancel", end);
    if (!ghost) return;
    const o = ev.type === "pointercancel" ? ({ kind: "none" } as Over) : over;
    mark({ kind: "none" });
    const raw = workbook.getCell(pic.table, pic.c, pic.r)?.raw ?? "";
    if (o.kind === "cell") {
      const there = workbook.getCell(o.table, o.c, o.r)?.raw ?? "";
      workbook.setCell(o.table, o.c, o.r, raw);
      workbook.setCell(pic.table, pic.c, pic.r, there);
    } else if (o.kind === "section") {
      const at = gridPointAt(ev.clientX, ev.clientY);
      const size = img && img.naturalWidth ? { w: img.naturalWidth, h: img.naturalHeight } : { w: 320, h: 240 };
      const card = addMedia(o.id, pic.src, "image", pic.name, size.w, size.h, { focus: false });
      if (at) placeAtWorld(card.id, at.x, at.y);
      workbook.setCell(pic.table, pic.c, pic.r, "");
    }
    const g = ghost;
    ghost = null;
    document.body.classList.remove("is-carrying");
    if (o.kind === "none") {
      // nowhere to go: it flies back to its cell
      const home = (img ?? null)?.getBoundingClientRect();
      g.classList.remove("is-lifted");
      g.classList.add("is-returning");
      if (home) g.style.transform = `translate3d(${home.left}px, ${home.top}px, 0)`;
      window.setTimeout(() => g.remove(), 240);
    } else g.remove();
  };

  addEventListener("pointermove", move);
  addEventListener("pointerup", end);
  addEventListener("pointercancel", end);
}
