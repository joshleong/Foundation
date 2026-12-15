/**
 * A Flow section scrolls (2026-12-14, Josh: "you are able to scroll through things in the flow mode panel, show the
 * affordance for ctrl+scroll if there are items off section, and show a custom scroll bar as well").
 *
 * `FlowScroller` holds the cards that wrap and moves them on the compositor, gliding to where the wheel sent them;
 * the cards pinned to the section's sides are outside it and stay. `FlowBar` is the section's own scroll bar at the
 * flow's right edge and, at its foot, how many cards are below with the key that reaches them. Both read
 * lib/flowScroll.ts: a turn of the wheel renders nothing here but the count when it changes.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { FLOW_LEARNED, flowScrollGoal, flowScrollOf, flowWheelsUsed, glideFlowScroll, onFlowScroll, setFlowScroll, showFlowScroll } from "../lib/flowScroll";
import { IS_MAC } from "../lib/keys";
import { Spring, prefersReducedMotion, presets } from "../physics/spring";
import { CONTENT_PAD } from "../state/store";
import "./flow-scroll.css";

export function FlowScroller({ sectionId, overflow, children }: { sectionId: string; overflow: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const spring = new Spring(flowScrollGoal(sectionId), { ...presets.camera, restDelta: 0.05, restSpeed: 0.05 });
    const card = el.closest<HTMLElement>(".section-card");
    const apply = (v: number) => {
      el.style.transform = `translate3d(0, ${(-v).toFixed(2)}px, 0)`;
      // off its top, nothing of it shows over the section's header (flow-scroll.css)
      card?.toggleAttribute("data-flow-scrolled", v > 0.5);
      showFlowScroll(sectionId, v);
    };
    apply(spring.value);
    const offSpring = spring.onChange(apply);
    const stop = glideFlowScroll(sectionId);
    const off = onFlowScroll((id, what) => {
      if (id !== sectionId || what === "shown") return;
      if (what === "jump" || prefersReducedMotion()) spring.set(flowScrollGoal(sectionId));
      else spring.to(flowScrollGoal(sectionId));
    });
    return () => {
      off();
      offSpring();
      stop();
      card?.removeAttribute("data-flow-scrolled");
    };
  }, [sectionId]);
  // the flow got shorter (a card left, the section grew): it never rests past its end
  useEffect(() => {
    if (flowScrollGoal(sectionId) > overflow) setFlowScroll(sectionId, overflow);
  }, [overflow, sectionId]);
  return (
    <div ref={ref} className="flow-scroller" data-flow-scroller>
      {children}
    </div>
  );
}

interface BarProps {
  sectionId: string;
  /** the scale the section draws its content at */
  fit: number;
  /** how far the flow runs past the body, and how much of it the body shows (content px) */
  overflow: number;
  viewH: number;
  /** the room the cards wrap in (content px) */
  room: { x0: number; w: number };
  /** each wrapped card's bottom edge (content px, padding included) */
  bottoms: readonly number[];
}

const below = (bottoms: readonly number[], foot: number) => bottoms.reduce((n, b) => n + (b > foot + 8 ? 1 : 0), 0);

export function FlowBar({ sectionId, fit, overflow, viewH, room, bottoms }: BarProps) {
  const thumb = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const total = viewH + overflow;
  const [more, setMore] = useState(() => below(bottoms, flowScrollOf(sectionId) + viewH));
  const [used, setUsed] = useState(flowWheelsUsed);
  useEffect(() => {
    const place = () => {
      const y = flowScrollOf(sectionId);
      // the thumb is the body's share of the flow tall, and has gone that share of the way down
      if (thumb.current) thumb.current.style.transform = `translate3d(0, ${((y / Math.max(1, viewH)) * 100).toFixed(2)}%, 0)`;
      setMore(below(bottoms, y + viewH));
      setUsed(flowWheelsUsed());
    };
    place();
    return onFlowScroll((id, what) => {
      if (id === sectionId && what === "shown") place();
    });
  }, [sectionId, viewH, bottoms]);

  const pull = useRef<{ y: number; from: number } | null>(null);
  if (overflow <= 0) return null;
  const by = (dy: number) => setFlowScroll(sectionId, Math.max(0, Math.min(overflow, flowScrollGoal(sectionId) + dy)));
  const key = IS_MAC ? "⌃" : "Ctrl";
  return (
    <>
      <div
        ref={track}
        className="flow-bar"
        style={{ left: (CONTENT_PAD + room.x0 + room.w) * fit + 6 }}
        data-flow-bar
        role="scrollbar"
        aria-orientation="vertical"
        aria-label="Scroll this section"
        aria-valuemin={0}
        aria-valuemax={Math.round(overflow)}
        aria-valuenow={Math.round(flowScrollGoal(sectionId))}
        onPointerDown={(e) => {
          // a press on the track, off the thumb: a page that way
          if (e.target !== e.currentTarget || !thumb.current) return;
          e.stopPropagation();
          by(e.clientY < thumb.current.getBoundingClientRect().top ? -viewH * 0.9 : viewH * 0.9);
        }}
      >
        <div
          ref={thumb}
          className="flow-bar-thumb"
          style={{ height: `${((viewH / total) * 100).toFixed(2)}%` }}
          data-flow-thumb
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            pull.current = { y: e.clientY, from: flowScrollGoal(sectionId) };
            e.currentTarget.classList.add("is-pulled");
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              /* synthetic */
            }
          }}
          onPointerMove={(e) => {
            const p = pull.current;
            const h = track.current?.getBoundingClientRect().height;
            if (!p || !h) return;
            // the track is the whole flow: a pull of its height is the flow's height
            setFlowScroll(sectionId, Math.max(0, Math.min(overflow, p.from + ((e.clientY - p.y) / h) * total)));
          }}
          onPointerUp={(e) => {
            pull.current = null;
            e.currentTarget.classList.remove("is-pulled");
          }}
          onPointerCancel={(e) => {
            pull.current = null;
            e.currentTarget.classList.remove("is-pulled");
          }}
        />
      </div>
      {more > 0 && (
        <button
          type="button"
          className="flow-more"
          style={{ left: (CONTENT_PAD + room.x0 + room.w / 2) * fit }}
          data-flow-more={more}
          data-tip={`${IS_MAC ? "Control" : "Ctrl"} + scroll moves through this section. Press to go down a page`}
          aria-label={`${more} more below. Go down a page`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => by(viewH * 0.9)}
        >
          {used < FLOW_LEARNED && (
            <>
              <kbd className="flow-more-key">{key}</kbd>
              <span className="flow-more-plus">+ scroll</span>
              <span className="flow-more-dot" aria-hidden />
            </>
          )}
          <span>{more} more below</span>
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M2 3.5 5 6.5 8 3.5" />
          </svg>
        </button>
      )}
    </>
  );
}
