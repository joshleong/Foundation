/**
 * While a card is held, the card under the pointer that would take it on top: a picture onto a picture, a note onto a
 * note, in the same section. The pointer is on its face (a note: the middle of it, so its edges still set one note
 * beside another), with nothing else on top. The taker is lit (`is-stack-target`); letting go stacks.
 */
import type { DropOnto } from "../components/ObjectFrame";
import { getObject, getState, stackMedia, stackNote } from "../state/store";
import { getUi } from "../state/ui";
import { canStack } from "./mediaStack";
import { canPile, onMiddle } from "./notePile";

function takes(sourceId: string, targetId: string, face: Element, x: number, y: number): boolean {
  const me = getObject(sourceId);
  const t = getObject(targetId);
  if (!me || !t || sourceId === targetId || me.sectionId !== t.sectionId) return false;
  if ("media" in me) return "media" in t && canStack(me, t);
  if (!("text" in me)) return false;
  const r = face.getBoundingClientRect();
  return canPile(sourceId, targetId, getState().notes) && onMiddle({ x, y }, { x: r.left, y: r.top, w: r.width, h: r.height });
}

export function stackDropFor(id: string): DropOnto {
  let target: { id: string; el: HTMLElement } | null = null;
  let held: HTMLElement | null = null;
  const light = (next: { id: string; el: HTMLElement } | null) => {
    if (target?.el === next?.el) return;
    target?.el.classList.remove("is-stack-target");
    next?.el.classList.add("is-stack-target");
    target = next;
    // and the one in the hand draws in a little over it, so what it is going onto shows (note-pile.css)
    held?.classList.toggle("is-over-stack", !!next);
  };
  return {
    hover(x, y, self) {
      held = self;
      if (getUi().role === "viewer") {
        light(null);
        return false;
      }
      // the topmost thing under the pointer that isn't the held card itself
      const top = document.elementsFromPoint(x, y).find((el) => !self.contains(el) && !el.closest(".carry-ghost"));
      const anchor = top?.closest<HTMLElement>(".frame-anchor");
      const face = top?.closest(".frame-body") ?? (anchor && !("media" in (getObject(id) ?? {})) ? top?.closest(".frame-card") : null);
      const tid = anchor?.closest<HTMLElement>("[data-obj-id]")?.dataset.objId;
      const ok = !!(anchor && face && tid && anchor.contains(face) && takes(id, tid, face, x, y));
      light(ok ? { id: tid!, el: anchor! } : null);
      return ok;
    },
    drop() {
      const t = target;
      light(null);
      return !!t && ("media" in (getObject(id) ?? {}) ? stackMedia(t.id, id) : stackNote(t.id, id));
    },
    clear() {
      light(null);
    },
  };
}
