/**
 * Cards sent to another section are seen to go there (quick/run.ts). A section draws only what is inside it, so a card
 * that changes section is made anew in the next one: here a still picture of each flies over the grid between the two
 * places, in the world's own px (a pan or a zoom on the way carries it along), and the card shows as it lands. A card
 * that stays in its section moves by its own spring (ObjectFrame). Transforms only, a few ms apart, all down in under
 * two thirds of a second.
 *
 * The pictures leave first and the page is drawn again under them: a redraw of many cards takes longer than a frame,
 * and the browser carries on moving the pictures while it runs.
 */
import { flushSync } from "react-dom";
import { copied, still } from "../components/Settle";
import { comeIn } from "../lib/arriving";
import { prefersReducedMotion } from "../physics/spring";
import { getObject, holdDrawing, objectRestRect, objectWorldRect } from "../state/store";
import "./fly.css";

/** more than this, copied, would cost the frames the flight is drawn in: the rest are at their place at once */
const MOST_CARDS = 60;
const MOST_NODES = 4000;
const FLIGHT = 420;
const APART = 16;
const SPREAD = 200;

type At = NonNullable<ReturnType<typeof objectWorldRect>>;
interface Flight {
  id: string;
  el: HTMLElement;
  ghost: HTMLElement;
  from: At;
  to: At;
  scale: number;
}
/** the drawn cards among these */
function framesOf(ids: Iterable<string>): Map<string, HTMLElement> {
  const wanted = new Set(ids);
  const out = new Map<string, HTMLElement>();
  for (const slot of document.querySelectorAll<HTMLElement>(".world [data-obj-id]")) {
    const id = slot.dataset.objId!;
    const el = wanted.has(id) && !out.has(id) ? slot.querySelector<HTMLElement>(".frame-card, .table-card, .map-card") : null;
    if (el) out.set(id, el);
  }
  return out;
}

/** once what is on the page now has been painted, however long that frame takes; a page in the background paints nothing */
function afterPaint(then: () => void) {
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    then();
  };
  requestAnimationFrame(() => requestAnimationFrame(once));
  setTimeout(once, document.hidden ? 100 : 1000);
}
const hide = (el: HTMLElement | undefined) => el?.animate({ opacity: [0, 0] }, { duration: 1, fill: "forwards" });

/** do `change`, which moves these cards, with those that change section flying; the state is the new one on return */
export function flyCards(ids: string[], change: () => void): void {
  const world = document.querySelector<HTMLElement>(".world");
  if (!world || prefersReducedMotion() || !world.animate) return change();
  // a card still standing as its silhouette (the grid has just come in) is drawn now: a picture is made of it
  flushSync(() => ids.forEach(comeIn));
  const was = new Map(ids.map((id) => {
    const o = getObject(id);
    return [id, o && { section: o.sectionId, from: objectWorldRect(o) }] as const;
  }));
  const draw = holdDrawing();
  try {
    change();
  } catch (e) {
    draw();
    throw e;
  }
  const moved = ids.filter((id) => was.get(id) && getObject(id) && getObject(id)!.sectionId !== was.get(id)!.section);
  // the page still shows each where it was
  const frames = framesOf(moved);
  const going: Flight[] = [];
  let nodes = 0;
  for (const id of moved) {
    const el = frames.get(id);
    const { from } = was.get(id)!;
    if (!el?.offsetWidth || !from) continue;
    nodes += copied(el);
    if (going.length === MOST_CARDS || nodes > MOST_NODES) break;
    // its section may shrink to hold them all, and its frame still draws it where it was: where it will rest
    const to = objectRestRect(getObject(id)!);
    if (to) going.push({ id, el, ghost: still(el), from, to, scale: from.w / el.offsetWidth });
  }
  if (!going.length) return draw();
  const layer = document.createElement("div");
  layer.className = "flying";
  layer.setAttribute("aria-hidden", "true");
  world.append(layer);
  const apart = Math.min(APART, SPREAD / going.length);
  const ease = getComputedStyle(document.documentElement).getPropertyValue("--ease-out-soft").trim() || "ease-out";
  const at = (x: number, y: number, s: number) => `translate3d(${x}px, ${y}px, 0) scale(${s})`;
  const up = new Map<string, Animation | undefined>();
  void Promise.allSettled(
    going.map(({ id, el, ghost, from, to, scale }, i) => {
      ghost.style.cssText += ";left:0;top:0;transform-origin:0 0";
      layer.append(ghost);
      up.set(id, hide(el));
      const move = ghost.animate({ transform: [at(from.x, from.y, scale), at(to.x, to.y, (scale * to.w) / from.w)] }, { duration: FLIGHT, delay: i * apart, easing: ease, fill: "both" });
      return move.finished.finally(() => {
        up.get(id)?.cancel();
        up.delete(id);
        ghost.remove();
      });
    }),
  ).then(() => layer.remove());
  afterPaint(() => {
    flushSync(draw);
    // each is drawn in its new section now, and shows when its picture lands
    const now = framesOf(up.keys());
    for (const id of up.keys()) up.set(id, hide(now.get(id)));
  });
}
