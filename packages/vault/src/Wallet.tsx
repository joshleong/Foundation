/**
 * The cards, stacked as in a phone's wallet. Each one's head shows; press it or pull it up and it slides
 * out to the top with its lines under it, while the rest drop into a pile at the foot. Press the pile,
 * press the card again or pull it down, and it goes back where it was.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { VaultCard } from "./door.ts";
import { CardFace } from "./CardFace.tsx";
import { card as cardSound } from "./marimba.ts";
import { lay, letGo, PILE_ROOM } from "./stack.ts";

export function Wallet({ cards, open, onOpen, action, children }: {
  /** front of the stack first */
  cards: VaultCard[];
  open: string | null;
  onOpen: (id: string | null) => void;
  /** what a card's head offers without drawing it out */
  action: (card: VaultCard) => ReactNode;
  /** the open card's lines */
  children?: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [pull, setPull] = useState<{ id: string; dy: number } | null>(null);
  const press = useRef<{ id: string; x: number; y: number; at: number; dy: number; speed: number; moved: boolean } | null>(null);

  useLayoutEffect(() => {
    const el = host.current!;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  // back to front: the front card is drawn last, whole, at the foot of the stack
  const stack = [...cards].reverse();
  const cardH = Math.round(Math.min(size.w / 1.586, 236));
  const at = stack.findIndex((c) => c.id === open);
  const { places, height } = lay(stack.length, cardH, size.h, at < 0 ? null : at);
  const scrolls = at < 0 && height > size.h + 1;

  const go = (id: string | null) => {
    cardSound(id !== null);
    onOpen(id);
  };
  const press1 = (c: VaultCard) => go(at < 0 ? c.id : null);

  return (
    <div ref={host} className="vw" data-open={at >= 0 || undefined} data-scrolls={scrolls || undefined} style={{ ["--card-h" as string]: `${cardH}px` }}>
      <div className="vw-in" style={{ height }} role="list" aria-label="Cards">
        {size.w > 0 &&
          stack.map((c, i) => {
            const isOpen = i === at;
            const dy = pull?.id === c.id ? pull.dy : 0;
            const p = places[i];
            const style: CSSProperties = {
              zIndex: i,
              transform: `translate3d(0, ${p.y + dy}px, 0) scale(${p.scale}) rotateX(${Math.max(-7, Math.min(7, dy / -14))}deg)`,
            };
            return (
              <div
                key={c.id}
                role="listitem"
                // the pile is one thing to a screen reader: the card in front of it says how to put itself back
                aria-hidden={(at >= 0 && !isOpen) || undefined}
                className={`vw-card${isOpen ? " is-open" : ""}${dy ? " is-held" : ""}`}
                data-card={c.id}
                style={style}
                onPointerDown={(e) => {
                  if (e.button !== 0 || (e.target as HTMLElement).closest(".v-round")) return;
                  press.current = { id: c.id, x: e.clientX, y: e.clientY, at: e.timeStamp, dy: 0, speed: 0, moved: false };
                }}
                onPointerMove={(e) => {
                  // the light on the card follows the pointer
                  const r = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
                  const s = press.current;
                  // in a stack that scrolls, a finger's pull is the scroll
                  if (!s || s.id !== c.id || (at >= 0 && !isOpen) || (scrolls && e.pointerType !== "mouse")) return;
                  const next = e.clientY - s.y;
                  if (!s.moved && Math.abs(next) < 5) return;
                  if (!s.moved) e.currentTarget.setPointerCapture(e.pointerId);
                  s.moved = true;
                  s.speed = (next - s.dy) / Math.max(1, e.timeStamp - s.at);
                  s.at = e.timeStamp;
                  s.dy = next;
                  // the way it can't go gives a little, like a card against the pocket's edge
                  const toward = isOpen ? next > 0 : next < 0;
                  setPull({ id: c.id, dy: toward ? next : next * 0.18 });
                }}
                onPointerUp={() => {
                  const s = press.current;
                  if (s?.moved && letGo(s.dy, s.speed, isOpen)) go(isOpen ? null : c.id);
                  setPull(null);
                }}
                onPointerCancel={() => {
                  press.current = null;
                  setPull(null);
                }}
                // the press that ended a pull isn't a press on the card
                onClickCapture={(e) => {
                  if (press.current?.moved) e.stopPropagation();
                  press.current = null;
                }}
              >
                <CardFace card={c} action={at < 0 || isOpen ? action(c) : undefined} />
                <button type="button" className="vw-press" aria-expanded={isOpen} aria-label={at >= 0 ? "Put the card back" : `Open ${c.title}`} tabIndex={at >= 0 && !isOpen ? -1 : 0} onClick={() => press1(c)} />
              </div>
            );
          })}
      </div>
      {at >= 0 && (
        <div className="vw-lines" key={open} style={{ top: cardH, bottom: stack.length > 1 ? PILE_ROOM : 0 }}>
          {children}
        </div>
      )}
    </div>
  );
}
