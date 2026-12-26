/**
 * A change of layout that settles instead of popping (2026-12-23, Josh: "Zooming and reformatting size could be
 * smoother, perhaps a cross fade"). When a card snaps to its cells, folds, or a section goes from Grid to Flow, its
 * contents lay again in one step. The look before stays over the new one for a moment and fades as the new one comes.
 *
 * Put it anywhere beside the element it is for, with a key that changes when, and only when, the element will lay out
 * differently in one step. A chart opts in with its layout's name:
 *
 *   const root = useRef<HTMLDivElement>(null);
 *   <div ref={root} className="chart">…</div>
 *   <Settle of={root} at={layout} />        // "wide", "narrow", "spark"
 *
 * Not for what follows the hand (a width in pixels while a corner is pulled): the element is copied at each change of
 * `at`. A change while the last is still fading shows through it, and starts nothing new until most of it has gone.
 * What moves by itself in the element (a bar growing, an entrance) is copied where its styles rest, not where it is.
 */
import { Component, type RefObject } from "react";
import { prefersReducedMotion } from "../physics/spring";
import "./settle.css";

/** an element holding more than this is not copied: laying it out twice would cost the frames the fade is for */
const MOST = 1500;

interface Fade {
  ghost: HTMLElement;
  anims: Animation[];
}
const fading = new WeakMap<HTMLElement, Fade>();

function end(el: HTMLElement, f: Fade) {
  if (fading.get(el) === f) fading.delete(el);
  for (const a of f.anims) a.cancel();
  f.ghost.remove();
}

/** a card drawn from its marks (src/ink): its page is under the canvas, and not to be seen */
const DRAWN = '.ink[data-shown] + [data-inked=""]';
/** how many elements a still copy of it holds */
export function copied(el: HTMLElement): number {
  let n = el.getElementsByTagName("*").length;
  for (const d of el.querySelectorAll(DRAWN)) n -= d.getElementsByTagName("*").length;
  return n;
}

/** a still copy: nothing in it loads, runs, answers to a name or takes a press */
export function still(el: HTMLElement): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  const from = el.querySelectorAll<HTMLElement>("*");
  copy.querySelectorAll<HTMLElement>("*").forEach((c, i) => {
    if (c instanceof HTMLCanvasElement) {
      const src = from[i] as HTMLCanvasElement;
      if (src.width && src.height) c.getContext("2d")?.drawImage(src, 0, 0);
    } else if (/^(IFRAME|VIDEO|AUDIO|OBJECT|EMBED|SOURCE)$/.test(c.tagName)) for (const a of ["src", "srcdoc", "data", "autoplay"]) c.removeAttribute(a);
    for (const a of ["id", "data-obj-id", "data-panel-id", "autofocus"]) c.removeAttribute(a);
  });
  // what its canvas stands for keeps its size alone
  const drawn = el.querySelectorAll<HTMLElement>(DRAWN);
  copy.querySelectorAll<HTMLElement>(DRAWN).forEach((c, i) => {
    c.replaceChildren();
    Object.assign(c.style, { boxSizing: "border-box", width: `${drawn[i].offsetWidth}px`, height: `${drawn[i].offsetHeight}px` });
  });
  copy.removeAttribute("id");
  copy.classList.add("settle-ghost");
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  return copy;
}

const seen = (el: HTMLElement) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
};

/**
 * Before a change: keep how `el` looks. Call what it returns once the change is in the page (with the element that
 * took its place, if it is another one). Null when there is nothing to fade: off the screen, still fading, too large
 * to copy, or a person asked for less motion.
 */
export function holdLook(el: HTMLElement | null): ((now?: HTMLElement | null) => void) | null {
  if (!el?.isConnected || !el.animate || prefersReducedMotion() || !seen(el)) return null;
  const last = fading.get(el);
  const shown = last ? Number(getComputedStyle(el).opacity) : 1;
  if (shown < 0.5 || el.getElementsByTagName("*").length > MOST) return null;
  const at = { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight };
  const ghost = still(el);
  return (now = el) => {
    if (!now?.parentElement) return;
    if (last) end(el, last);
    for (const [k, v] of Object.entries(at)) ghost.style.setProperty(k, `${v}px`);
    now.parentElement.append(ghost);
    const css = getComputedStyle(document.documentElement);
    const ms = parseFloat(css.getPropertyValue("--dur-land")) || 240;
    // the new look is there before the old has gone, so the paper under both never thins
    const anims = [
      ghost.animate({ opacity: [shown, 0] }, { duration: ms, easing: "linear", fill: "forwards" }),
      now.animate({ opacity: [0, 1] }, { duration: ms / 2, easing: css.getPropertyValue("--ease-out-soft").trim() || "ease-out" }),
    ];
    const f = { ghost, anims };
    fading.set(now, f);
    anims[0].onfinish = () => end(now, f);
  };
}

/** cards about to stand in another part of the page: the look each left with, for the one that takes its place */
const expected = new Set<string>();
const left = new Map<string, NonNullable<ReturnType<typeof holdLook>>>();
/** this card is about to be made anew elsewhere in its section (into a Flow's scroller, out of it) */
export const expectAgain = (id: string) => void expected.add(id);

interface Props {
  of: RefObject<HTMLElement | null>;
  /** how it is laid out: a change of this, in one step, is what settles */
  at: string;
  /** it follows the hand just now, and changes at once */
  live?: boolean;
  /** a card: what it looked like is kept when it is made anew (expectAgain) */
  id?: string;
}

export class Settle extends Component<Props> {
  /** its element, still in the page while this is taken away (the ref has let go of it by then) */
  private el: HTMLElement | null = null;
  getSnapshotBeforeUpdate(was: Props) {
    return was.at !== this.props.at && !this.props.live ? holdLook(this.props.of.current) : null;
  }
  componentDidUpdate(_was: Props, _state: unknown, held: ReturnType<typeof holdLook>) {
    held?.();
  }
  componentDidMount() {
    const { id } = this.props;
    this.el = this.props.of.current;
    if (!id || !expected.delete(id)) return;
    left.get(id)?.(this.el);
    left.delete(id);
  }
  componentWillUnmount() {
    const { id } = this.props;
    const { el } = this;
    // gone for good, its fade goes too (React's development build unmounts and mounts again in place: that stays)
    if (el) queueMicrotask(() => {
      const f = fading.get(el);
      if (f && !el.isConnected) end(el, f);
    });
    if (!id || !expected.has(id)) return;
    const held = holdLook(el);
    if (held) left.set(id, held);
  }
  render() {
    return null;
  }
}
