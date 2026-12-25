/**
 * Presentation mode (P). The real grid, chrome gone, the camera gliding from
 * section to section — and an infinite filmstrip at the foot: drag or wheel it
 * with inertia, it loops forever, settles on the nearest slide on a spring and
 * the grid follows. Esc to leave.
 *
 * Going on (→, Space) goes through what is in a section before the next one
 * (lib/presentSteps.ts): the section, then each card in it, in reading order.
 * A pile is one stop; Enter (or its button) goes into it, the gallery of its
 * pictures, and past the last one comes back to it. PageDown and PageUp, the
 * strip and its slides, go from section to section.
 *
 * Motion (DESIGN.md → Motion → Presentation): the strip is a critically-damped
 * spring (k 120, c 24) on a continuous offset; slides take scale 1 → 0.86 and
 * opacity 1 → 0.35 with distance; titles rise 14 px over 600 ms on
 * --ease-out-soft, words staggered 40 ms.
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { getState, objectsInSection, objectWorldRect, requestSnap, subscribe, type AnyObject, type Section } from "../state/store";
import { imageOpen, openImage } from "../components/ImageView";
import { pictures } from "../lib/mediaStack";
import { nextStop, readingOrder, type Stop } from "../lib/presentSteps";
import { useStoreSlice } from "../state/slices";
import { setUi, useUi } from "../state/ui";
import { countRender } from "../state/renders";

const SLIDE_W = 200;
const GAP = 18;
const STEP = SLIDE_W + GAP;

function orderSections(sections: Record<string, Section>) {
  // reading order: top-left to bottom-right
  return Object.values(sections).sort((a, b) => a.r0 - b.r0 || a.c0 - b.c0);
}

/** what a section stops at: the cards lying in it, as read. An app that fills its section is the section itself */
function stopsIn(section: Section | undefined): AnyObject[] {
  if (!section) return [];
  const placed = objectsInSection(section.id).flatMap((o) => {
    const r = o.id === section.host ? null : objectWorldRect(o);
    return r ? [{ ...r, id: o.id, o }] : [];
  });
  return readingOrder(placed).map((p) => p.o);
}

/** how many pictures a card holds, when it is a pile */
const pileOf = (o: AnyObject | undefined) => (o && "media" in o && o.media === "image" ? pictures(o).length : 1);

const noCounts = () => "";
const presentCounts = () =>
  Object.values(getState().sections)
    .map((s) => stopsIn(s).map((o) => `${o.id}:${o.name}:${pileOf(o)}`).join(" "))
    .join(",");

export function Present() {
  countRender("Present");
  const all = useUi();
  // a watched build uses the same clear floor, without the slides (timeline/watch.ts)
  const ui = { presenting: all.presenting && !all.watching };
  const sections = useSyncExternalStore(subscribe, () => getState().sections);
  // the slides' card counts, only while presenting (each is drawn on its slide)
  useStoreSlice(ui.presenting ? presentCounts : noCounts);
  const slides = useMemo(() => orderSections(sections), [sections]);
  const n = slides.length;
  const [index, setIndex] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const sim = useRef({ x: 0, v: 0, target: 0, dragging: false, lastX: 0, lastT: 0 });

  // which card of the section it is on (-1: the section itself)
  const [card, setCard] = useState(-1);
  const at = useRef<Stop>({ s: 0, c: -1 });

  /** to a section (the strip's own count, which runs on past the ends), and a card in it */
  const go = (i: number, c = -1) => {
    if (!n) return;
    sim.current.target = i;
    const wrapped = ((Math.round(i) % n) + n) % n;
    const on = stopsIn(slides[wrapped])[c];
    at.current = { s: wrapped, c: on ? c : -1 };
    setIndex(wrapped);
    setCard(at.current.c);
    requestSnap(on ? { kind: "object", id: on.id } : { kind: "section", id: slides[wrapped].id });
  };
  /** on, or back, one stop */
  const step = (by: 1 | -1) => {
    const next = nextStop(at.current, by, slides.map((s) => stopsIn(s).length));
    // it leaves the section going on past its last card, or back from the section itself
    const leaves = by > 0 ? next.c < 0 : at.current.c < 0;
    go(Math.round(sim.current.target) + (leaves ? by : 0), next.c);
  };
  /** into the pile it is on */
  const enter = () => {
    const on = stopsIn(slides[at.current.s])[at.current.c];
    if (pileOf(on) > 1) openImage(on!.id, true);
  };

  // enter: frame the first slide
  useEffect(() => {
    if (!ui.presenting || !n) return;
    const start = Math.max(0, slides.findIndex((s) => s.id === getState().activeSectionId));
    sim.current = { ...sim.current, x: start, v: 0, target: start };
    go(start);
    document.body.classList.add("is-presenting");
    return () => {
      document.body.classList.remove("is-presenting");
      requestSnap({ kind: "all" });
    };
  }, [ui.presenting]); // eslint-disable-line react-hooks/exhaustive-deps

  // the strip's spring, imperatively
  useEffect(() => {
    if (!ui.presenting) return;
    let raf = 0;
    let last = performance.now();
    const k = 120;
    const c = 24;
    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      const s = sim.current;
      if (!s.dragging) {
        const a = -k * (s.x - s.target) - c * s.v;
        s.v += a * dt;
        s.x += s.v * dt;
      }
      const el = strip.current;
      if (el) {
        const kids = el.children as HTMLCollectionOf<HTMLElement>;
        for (let i = 0; i < kids.length; i++) {
          // infinite: place each slide at its nearest wrapped distance from x
          let d = i - s.x;
          d = ((((d + n / 2) % n) + n) % n) - n / 2;
          const ad = Math.abs(d);
          const scale = 1 - Math.min(ad, 3) * 0.047;
          const op = 1 - Math.min(ad, 3) * 0.22;
          kids[i].style.transform = `translate3d(${d * STEP - SLIDE_W / 2}px, 0, 0) scale(${scale})`;
          kids[i].style.opacity = String(Math.max(0.35, op));
          kids[i].style.zIndex = `calc(var(--z-command) - ${Math.round(ad * 10)})`;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ui.presenting, n]);

  // keys
  useEffect(() => {
    if (!ui.presenting) return;
    const onKey = (e: KeyboardEvent) => {
      // a pile's pictures have the keys while they are open
      if (imageOpen()) return;
      if (e.key === "Escape" || e.key.toLowerCase() === "p") {
        e.preventDefault();
        setUi({ presenting: false });
      } else if (e.key === "ArrowRight" || e.key === " " || e.key === "ArrowLeft") {
        e.preventDefault();
        step(e.key === "ArrowLeft" ? -1 : 1);
      } else if (e.key === "PageDown" || e.key === "PageUp") {
        e.preventDefault();
        go(Math.round(sim.current.target) + (e.key === "PageDown" ? 1 : -1));
      } else if (e.key === "Enter" || e.key === "ArrowDown") {
        // a button in focus keeps its Enter
        if (e.key === "Enter" && e.target instanceof Element && e.target.closest("button")) return;
        e.preventDefault();
        enter();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [ui.presenting, slides]); // eslint-disable-line react-hooks/exhaustive-deps

  const onDown = (e: React.PointerEvent) => {
    const s = sim.current;
    s.dragging = true;
    s.lastX = e.clientX;
    s.lastT = performance.now();
    s.v = 0;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const s = sim.current;
    if (!s.dragging) return;
    const now = performance.now();
    const dx = (e.clientX - s.lastX) / STEP;
    s.x -= dx;
    s.v = (-dx / Math.max(1, now - s.lastT)) * 1000;
    s.lastX = e.clientX;
    s.lastT = now;
  };
  const onUp = () => {
    const s = sim.current;
    if (!s.dragging) return;
    s.dragging = false;
    // carry the throw: project 0.18 s ahead, then settle on the nearest slide
    go(Math.round(s.x + s.v * 0.18));
  };
  const onWheel = (e: React.WheelEvent) => {
    const s = sim.current;
    s.x += (e.deltaX || e.deltaY) / STEP;
    clearTimeout((onWheel as unknown as { t?: number }).t);
    (onWheel as unknown as { t?: number }).t = window.setTimeout(() => go(Math.round(s.x)), 120);
  };

  const current = slides[index];
  const stops = ui.presenting ? stopsIn(current) : [];
  const count = stops.length;
  const on = stops[card];
  const pile = pileOf(on);

  return (
    <AnimatePresence>
      {ui.presenting && n > 0 && (
        <motion.div className="present" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.28 }}>
          <div className={"present-title" + (on ? " is-card" : "")} key={on?.id ?? current?.id} data-present-stop={on?.id ?? current?.id}>
            <div className="f-eyebrow">
              {String(index + 1).padStart(2, "0")} / {String(n).padStart(2, "0")}
              {on && ` · ${current?.name}`}
            </div>
            <h2>
              {(on?.name || current?.name || "").split(" ").map((w, i) => (
                <motion.span
                  key={i}
                  initial={{ y: 14, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay: 0.12 + i * 0.04 }}
                >
                  {w}&nbsp;
                </motion.span>
              ))}
            </h2>
            <div className="present-meta">
              {on ? `${card + 1} of ${count}` : `${count} card${count === 1 ? "" : "s"}`}
            </div>
            {pile > 1 && (
              <button type="button" className="f-pill present-enter" onClick={enter} data-present-enter>
                See its {pile} pictures <span className="f-kbd">↵</span>
              </button>
            )}
          </div>
          <div className="present-strip" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel}>
            <div className="present-track" ref={strip}>
              {slides.map((s, i) => (
                <button key={s.id} className={`present-slide${i === index ? " is-current" : ""}`} onClick={() => go(Math.round(sim.current.target) + shortest(i - index, n))}>
                  <span className="present-slide-num">{String(i + 1).padStart(2, "0")}</span>
                  <span className="present-slide-name">{s.name}</span>
                  <span className="present-slide-count">{i === index && on ? `${card + 1}/${count}` : stopsIn(s).length}</span>
                </button>
              ))}
            </div>
          </div>
          <button className="present-exit f-pill" onClick={() => setUi({ presenting: false })}>
            Exit <span className="f-kbd">esc</span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function shortest(d: number, n: number) {
  return ((((d + n / 2) % n) + n) % n) - n / 2;
}
