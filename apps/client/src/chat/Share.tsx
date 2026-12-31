/**
 * Share: pass a message, or a card from a grid, on to one or more conversations at once (2026-12-12, Josh: "being
 * able to drop primitives into chat dialogs in the grid and for it to be shared and pushed to the channels").
 *
 * Asked for from a message's hover bar (*Share…*) or a card's menu on the grid (*Share to chat…*); the shell mounts
 * the one host (`ShareHost`). The dialog: what goes (the message's first words, or the card in small), the
 * conversations to send it to (search; recent first; up to CHAT_SHARE_MAX, chosen as chips), words of my own, and
 * **Send**. Enter sends from the words; Esc and a press outside close; Tab stays inside. Nothing is sent but by
 * that press: `POST /api/chat/share` posts it in each, as if I had written there.
 *
 * Portals (a conversation bridged to WhatsApp, Mail, Slack…) are not offered: what goes there leaves Foundation, and
 * that is the portal's own composer's press. A conversation I can't write in (archived, view only) isn't offered.
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { AnimatePresence } from "motion/react";
import { CHAT_SHARE_MAX, chatTitle, type ChatCardShare, type ChatChannelView, type ChatMessage } from "@foundation/protocol";
import { toast } from "../state/ui";
import { getObject } from "../state/store";
import { activeBoard } from "../sync/board";
import { Modal } from "./Dialogs";
import { channelMark } from "./Sidebar";
import { CardCopy } from "./CardCopy";
import { cardCopyOf } from "./cardPreview";
import { boardName, placeOf, type ChatPlace } from "./chatDrop";
import { shareTargets } from "./logic";
import { send as sendTo, shareTo, startChat, useChat, type ChatPlaceRef } from "./model";
import { chatUpload } from "./chatFiles";
import { chatCan } from "./serverLogic";
import { PartyAvatar } from "./Avatar";
import "./share.css";

// ---------------------------------------------------------------- the ask: what to share, while the dialog is open

export type ShareAsk = { kind: "message"; message: ChatMessage } | { kind: "place"; place: ChatPlace; card?: ChatCardShare } | { kind: "file"; /** made here (a drawing's picture, its SVG): it goes up only when Send is pressed */ file: File };

let ask: ShareAsk | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function useShareAsk(): ShareAsk | null {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
    () => ask,
  );
}

export function openShare(a: ShareAsk) {
  ask = a;
  emit();
}
export function closeShare() {
  ask = null;
  emit();
}

/** the card menu's *Share to chat…*: the card `id` on the open grid, with its copy for the dialog's preview */
export function shareCard(id: string) {
  const board = activeBoard();
  const card = getObject(id);
  if (!board || !card) return;
  openShare({ kind: "place", place: placeOf(card, board.boardId, boardName(board.boardId)), card: cardCopyOf(card, board.doc) });
}

// ---------------------------------------------------------------- the host and the dialog

/** mounted once by the shell: the dialog while one is asked for */
export function ShareHost({ me }: { me?: { id: string; name: string } }) {
  const a = useShareAsk();
  useEffect(() => {
    if (a && me) startChat(me);
  }, [a, me]);
  return <AnimatePresence>{a && <ShareDialogLive key={a.kind === "message" ? a.message.id : a.kind === "file" ? a.file.name : `${a.place.board}:${a.place.object ?? a.place.section}`} ask={a} />}</AnimatePresence>;
}

function ShareDialogLive({ ask: a }: { ask: ShareAsk }) {
  const s = useChat();
  const channels = useMemo(() => Object.values(s.channels), [s.channels]);
  const can = chatCan(s.remote, s.features, a.kind === "file" ? "files" : "share");
  return (
    <ShareDialog
      ask={a}
      channels={channels}
      meId={s.me?.id}
      online={s.online}
      loading={!s.loaded}
      why={can ? undefined : a.kind === "file" ? "This chat server doesn't take files." : "This chat server doesn't take shares yet."}
      onClose={closeShare}
      onSend={async (ids, text) => {
        if (a.kind === "file") {
          const up = await chatUpload(a.file);
          const said = await Promise.all(ids.map((id) => sendTo(id, text.trim(), [{ id: up.id, name: up.name, mime: up.mime, size: up.size }]).sent));
          if (said.some((m) => !m)) throw new Error("It didn't reach every conversation: the ones it missed have it waiting to be sent again");
        }
        const out = a.kind === "file" ? [] : await shareTo({ channels: ids, text: text.trim() || undefined, ...(a.kind === "message" ? { message: a.message.id } : { place: placeRef(a.place) }) });
        closeShare();
        const names = ids.map((id) => s.channels[id]).filter(Boolean).map((c) => (c.kind === "open" || c.kind === "private" ? `#${c.name}` : chatTitle(c, s.me?.id)));
        toast(`Shared to ${names.length <= 2 ? names.join(" and ") : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`}`);
        return out;
      }}
    />
  );
}

const placeRef = (p: ChatPlace): ChatPlaceRef => ({ board: p.board, label: p.label, ...(p.boardName ? { boardName: p.boardName } : {}), ...(p.section ? { section: p.section } : {}), ...(p.object ? { object: p.object } : {}) });

export interface ShareDialogProps {
  ask: ShareAsk;
  channels: ChatChannelView[];
  meId?: string;
  online?: string[];
  loading?: boolean;
  /** the server can't take a share: said, and Send stays off */
  why?: string;
  onSend(ids: string[], text: string): Promise<unknown>;
  onClose(): void;
  /** the design page: chosen and typed already */
  initialChosen?: string[];
  initialText?: string;
  inline?: boolean;
}

export function ShareDialog({ ask: a, channels, meId, online = [], loading, why: cannot, onSend, onClose, initialChosen = [], initialText = "", inline }: ShareDialogProps) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const [chosen, setChosen] = useState<string[]>(initialChosen);
  const [text, setText] = useState(initialText);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const rows = useMemo(() => shareTargets(channels, meId, q).slice(0, 40), [channels, meId, q]);
  const byId = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  useEffect(() => setAt(0), [q]);
  useEffect(() => {
    list.current?.querySelector(".is-at")?.scrollIntoView({ block: "nearest" });
  }, [at]);
  const full = chosen.length >= CHAT_SHARE_MAX;
  const toggle = (id: string) => {
    setWhy("");
    setChosen((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : xs.length >= CHAT_SHARE_MAX ? xs : [...xs, id]));
  };
  const send = async () => {
    if (!chosen.length || busy || cannot) return;
    setBusy(true);
    setWhy("");
    try {
      await onSend(chosen, text);
    } catch (e) {
      setWhy((e as Error).message);
      setBusy(false);
    }
  };
  const name = (c: ChatChannelView) => (c.kind === "open" || c.kind === "private" ? c.name : chatTitle(c, meId));
  const title = a.kind === "message" ? "Share message" : "Share to chat";
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => {
    if (a.kind !== "file" || !a.file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(a.file);
    setSeen(url);
    return () => URL.revokeObjectURL(url);
  }, [a]);
  return (
    <Modal onClose={onClose} label={title} className="chat-share" inline={inline}>
      <h3 className="chat-modal-title">{title}</h3>
      <div className="chat-share-what" data-share-what={a.kind}>
        {a.kind === "message" ? (
          <div className="chat-share-message">
            <PartyAvatar party={a.message.author} size={20} />
            <span className="chat-share-message-who">{a.message.author.name}</span>
            <span className="chat-share-message-text">{a.message.text || a.message.forwarded?.text || a.message.place?.label || a.message.files.map((f) => f.name).join(", ") || "A message"}</span>
          </div>
        ) : a.kind === "file" ? (
          <div className="chat-share-message">
            {seen && <img className="chat-share-seen" src={seen} alt="" />}
            <span className="chat-share-message-who">{a.file.name}</span>
          </div>
        ) : a.card ? (
          <CardCopy card={a.card} place={a.place} compact />
        ) : (
          <div className="chat-share-message">
            <span className="chat-share-message-who">{a.place.label}</span>
            <span className="chat-share-message-text">{a.place.boardName ? `On ${a.place.boardName}` : "A card on a grid"}</span>
          </div>
        )}
      </div>
      <div className="chat-field">
        <span>To</span>
        <div className="chat-people-field chat-share-to">
          {chosen.map((id) => {
            const c = byId.get(id);
            return (
              <span key={id} className="chat-people-chip" data-share-chip={c ? name(c) : id}>
                {c ? (c.kind === "open" || c.kind === "private" ? `#${c.name}` : name(c)) : id}
                <button type="button" onClick={() => toggle(id)} aria-label={`Don't send to ${c ? name(c) : id}`}>
                  ✕
                </button>
              </span>
            );
          })}
          <input
            autoFocus={!inline}
            value={q}
            placeholder={chosen.length ? "" : "Find a channel or a person"}
            aria-label="Find a conversation"
            role="combobox"
            aria-expanded
            aria-controls="chat-share-listbox"
            aria-activedescendant={rows[at] ? `chat-share-opt-${at}` : undefined}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setAt((i) => Math.min(rows.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setAt((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (rows[at] && (q || !chosen.length)) {
                  toggle(rows[at].id);
                  setQ("");
                } else void send();
              } else if (e.key === "Backspace" && !q && chosen.length) setChosen((xs) => xs.slice(0, -1));
            }}
            data-share-search
          />
        </div>
        <div className="chat-share-list" id="chat-share-listbox" role="listbox" aria-multiselectable="true" aria-label="Conversations" ref={list}>
          {rows.map((c, i) => {
            const on = chosen.includes(c.id);
            return (
              <button
                key={c.id}
                id={`chat-share-opt-${i}`}
                type="button"
                role="option"
                aria-selected={on}
                aria-disabled={!on && full}
                className={`chat-share-row${i === at ? " is-at" : ""}${on ? " is-on" : ""}`}
                onMouseEnter={() => setAt(i)}
                onClick={() => toggle(c.id)}
                data-share-row={name(c)}
              >
                <span className="chat-share-check" aria-hidden>
                  {on ? "✓" : ""}
                </span>
                <span className="chat-side-mark">{channelMark(c, meId, online)}</span>
                <span className="chat-share-name" title={name(c)}>{name(c)}</span>
                <span className="chat-share-detail">{!c.me ? "Not joined: sending joins it" : c.kind === "agent" ? "Agent" : c.kind === "dm" || c.kind === "group" ? "Direct message" : c.kind === "private" ? "Private" : ""}</span>
              </button>
            );
          })}
          {loading && <p className="chat-people-none">Connecting…</p>}
          {!loading && !rows.length && <p className="chat-people-none">{q ? "No conversation by that name" : "No conversations to share to yet"}</p>}
        </div>
        <em className="chat-field-note">{full ? `That's the most: ${CHAT_SHARE_MAX} at once` : chosen.length ? `${chosen.length} chosen · up to ${CHAT_SHARE_MAX}` : `Up to ${CHAT_SHARE_MAX} at once`}</em>
      </div>
      <label className="chat-field">
        <span>Add a message</span>
        <textarea
          className="chat-share-words"
          value={text}
          rows={2}
          placeholder="Optional: say why"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
          data-share-words
        />
      </label>
      {(why || cannot) && (
        <p className="chat-modal-why" role="alert">
          {why || cannot}
        </p>
      )}
      <div className="chat-modal-foot">
        <button type="button" className="f-pill" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="f-pill is-accent" disabled={!chosen.length || busy || !!cannot} onClick={() => void send()} data-share-send>
          {busy ? "Sending…" : chosen.length > 1 ? `Send to ${chosen.length}` : "Send"}
        </button>
      </div>
    </Modal>
  );
}
