/**
 * The reactions under a message: a pill each, mine on the accent's tint, and one more to add. A press adds or takes
 * back mine. Who reacted is on the roll-over, and on focus; a finger has no roll-over, so a long press opens the
 * same as a small card, and that press doesn't toggle the reaction.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import type { ChatReaction } from "@foundation/protocol";
import { emojiName } from "./emoji";
import { nameOfEmoji, useEmojiSet } from "./emojiUse";
import { useAway, usePlaced } from "./placed";
import { IconReact } from "./Icons";

const HOLD_MS = 420;

/** everyone who reacted, me first */
const people = (names: string[], me?: string) => (me && names.includes(me) ? ["You", ...names.filter((n) => n !== me)] : names);

export function listNames(names: string[], me?: string, max = 12) {
  const shown = people(names, me);
  if (shown.length <= max) return shown.join(", ").replace(/, ([^,]*)$/, " and $1");
  return `${shown.slice(0, max).join(", ")} and ${shown.length - max} more`;
}

export function ReactionPills({ reactions, me, onToggle, onAdd }: { reactions: ChatReaction[]; me?: string; onToggle?(emoji: string, on: boolean): void; onAdd?(anchor: HTMLElement): void }) {
  /** a name the small set doesn't know is looked up in the full one as the pointer comes near */
  const [near, setNear] = useState(false);
  useEmojiSet(near && reactions.some((r) => emojiName(r.emoji) === r.emoji && !r.emoji.startsWith(":")));
  const [who, setWho] = useState<{ emoji: string; el: HTMLElement } | null>(null);
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const held = useRef(false);
  const letGo = () => {
    if (hold.current) clearTimeout(hold.current.timer);
    hold.current = null;
  };
  useEffect(() => letGo, []);
  const shut = useCallback(() => setWho(null), []);
  const open = who && reactions.find((r) => r.emoji === who.emoji);
  return (
    <div className="chat-reactions" onPointerEnter={() => setNear(true)} onFocus={() => setNear(true)}>
      {reactions.map((r) => {
        const on = !!me && r.by.includes(me);
        const name = nameOfEmoji(r.emoji);
        return (
          <button
            key={r.emoji}
            type="button"
            className={`chat-reaction${on ? " is-mine" : ""}`}
            onPointerDown={(e) => {
              held.current = false;
              if (e.pointerType === "mouse") return;
              const el = e.currentTarget;
              letGo();
              hold.current = { x: e.clientX, y: e.clientY, timer: window.setTimeout(() => ((held.current = true), setNear(true), setWho({ emoji: r.emoji, el })), HOLD_MS) };
            }}
            onPointerMove={(e) => hold.current && Math.hypot(e.clientX - hold.current.x, e.clientY - hold.current.y) > 8 && letGo()}
            onPointerUp={letGo}
            onPointerCancel={letGo}
            onContextMenu={(e) => held.current && e.preventDefault()}
            onClick={() => {
              if (held.current) return void (held.current = false);
              onToggle?.(r.emoji, !on);
            }}
            disabled={!onToggle}
            data-tip={`${listNames(r.by, me)} reacted with ${name}`}
            aria-label={`${name}, ${r.by.length} ${r.by.length === 1 ? "reaction" : "reactions"}`}
            aria-pressed={on}
            data-reaction={r.emoji}
          >
            <span className="chat-reaction-emoji" aria-hidden>{r.emoji}</span>
            <span className="chat-reaction-n">{r.by.length}</span>
          </button>
        );
      })}
      {onAdd && (
        <button type="button" className="chat-reaction is-add" onClick={(e) => onAdd(e.currentTarget)} data-tip="Add a reaction" aria-label="Add a reaction">
          <IconReact />
        </button>
      )}
      {who && open && <WhoCard reaction={open} me={me} anchor={who.el} onClose={shut} />}
    </div>
  );
}

/** everyone who reacted with one emoji, for a finger */
function WhoCard({ reaction: r, me, anchor, onClose }: { reaction: ChatReaction; me?: string; anchor: HTMLElement; onClose(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const at = usePlaced(box, anchor);
  useAway(box, onClose);
  return createPortal(
    <motion.div
      ref={box}
      className="chat-who"
      role="dialog"
      aria-label={`Who reacted with ${nameOfEmoji(r.emoji)}`}
      style={{ left: at?.left ?? 0, top: at?.top ?? 0, visibility: at ? undefined : "hidden" }}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: "spring", stiffness: 520, damping: 38 }}
      data-reaction-who={r.emoji}
    >
      <div className="chat-who-head">
        <span className="chat-emoji-big" aria-hidden>{r.emoji}</span>
        <span>{nameOfEmoji(r.emoji)}</span>
      </div>
      <ul>
        {people(r.by, me).map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </motion.div>,
    document.body,
  );
}
