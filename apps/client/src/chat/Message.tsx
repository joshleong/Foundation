/**
 * One message in a timeline or a thread. Presentational: it draws what it's given and says what was
 * pressed through `actions` (the place wires them to the store; the design page passes none).
 *
 *  - The author leads a run: a person's face and name; an agent's character in a violet ring, its name in
 *    agent ink, the **Agent** mark and *for Ada*; a ghost's monogram and *via WhatsApp*. A message that
 *    continues a run shows only its words, its time waiting in the gutter until the pointer comes.
 *  - Words are markdown (`.note-rendered`), mentions marked (mine louder), *edited* after them.
 *  - Files and link previews under the words; reactions as pills (who, on roll-over); a thread's summary.
 *  - Hover bar: three quick reactions, react, reply in thread, pin, copy link, and ⋯ (mark unread from
 *    here; edit and remove for my own). Remove asks in place.
 *  - `system`, `huddle`, `link` and `draft` messages are drawn as what they are; a link that carries the server's
 *    copy of a card draws the card in small, a forwarded one where it came from, an agent's account proposal its
 *    card with Create (chat/CardCopy.tsx).
 *  - Share… and Save for later on the hover bar (2026-12-12); an agent's name or face opens its profile.
 */

import { CHAT_MESSAGE_MIME, draggedOf } from "./chatDrop";
import { AgentTurn, type AgentTurnActions } from "./AgentTurn";
import { AccountProposalCard, CardCopy, ForwardedBlock } from "./CardCopy";
import { GridReference } from "./GridReference";
import { gridLinksIn } from "./gridLinks";
import { SERVER } from "../lib/api";
import { ANSWERS, isInvitation, type Answer } from "../panels/inviteLogic";
import { memo, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { ChatFile, ChatHuddleState, ChatMessage } from "@foundation/protocol";
import { renderMarkdown } from "../utils/markdown";
import { PartyAvatar, SERVICE_NAME } from "./Avatar";
import { ChatFiles, LinkPreviews } from "./Files";
import { EmojiPicker } from "./EmojiPicker";
import { loadEmojiSet, nameOfEmoji, noteUse, QUICK_FIRST, useQuickEmoji } from "./emojiUse";
import { ReactionPills } from "./Reactions";
import { EmojiMark } from "./EmojiMark";
import { quickHere, useCompanyEmoji } from "./companyEmoji";
import { drawCompanyEmoji } from "./companyEmojiText";
import { FLOWFORM } from "../backend/line";
import { markMentions, type PendingMessage } from "./logic";
import { HuddleCard } from "./HuddleCard";
import { AgentFigure } from "./AgentFigure";
import { getChat } from "./model";
import { DraftBar } from "./tabs/DraftBar";
import { IconBookmark, IconEdit, IconLink, IconMore, IconPin, IconReact, IconShare, IconThread, IconTrash, IconUnread } from "./Icons";

export interface MessageMe {
  id: string;
  name: string;
  handle: string;
}

/** Optional actions are absent where the server doesn't have them (their buttons aren't offered). */
export interface MessageActions extends AgentTurnActions {
  /** answers the message as the server then has it; null when it was refused */
  react?(m: ChatMessage, emoji: string, on: boolean): void | Promise<ChatMessage | null>;
  /** the only emoji a reaction may be (flowform-server's 100); absent: any */
  reactions?: readonly string[];
  reply(m: ChatMessage): void;
  /** absent where the server has no pins (a chat server of its own) */
  pin?(m: ChatMessage, on: boolean): void;
  copyLink(m: ChatMessage): void;
  markUnread?(m: ChatMessage): void;
  edit?(m: ChatMessage): void;
  saveEdit(m: ChatMessage, text: string): void;
  cancelEdit(): void;
  remove?(m: ChatMessage): void;
  openPlace?(m: ChatMessage): void;
  joinHuddle?(huddleId: string): void;
  /** pass it on to other conversations (chat/Share.tsx); absent where the server takes no shares */
  share?(m: ChatMessage): void;
  /** keep it for later, or let it go; `isSaved` says which it is now */
  save?(m: ChatMessage, on: boolean): void;
  isSaved?(m: ChatMessage): boolean;
  /** a forwarded message: open the original where it was said */
  openForwarded?(m: ChatMessage): void;
  /** a forwarded message's card: open it on its grid */
  openForwardedPlace?(m: ChatMessage): void;
  /** an agent's account proposal: a person in the conversation creates it, or not now */
  answerAccount?(m: ChatMessage, create: boolean): Promise<unknown>;
  /** an agent's name or face was pressed: its profile beside it */
  agentProfile?(name: string, anchor: Element): void;
}

export interface MessageProps {
  message: ChatMessage;
  continued?: boolean;
  me?: MessageMe;
  /** drawn in a thread pane: no thread summary, no reply button */
  inThread?: boolean;
  flash?: boolean;
  editing?: boolean;
  actions?: MessageActions;
  srcOf?: (f: ChatFile) => string;
  liveHuddle?: ChatHuddleState | null;
}

export const timeOf = (at: number) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const fullTime = (at: number) => new Date(at).toLocaleString([], { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

export function ago(at: number, now = Date.now()) {
  const s = Math.max(0, (now - at) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(at).toLocaleDateString([], { day: "numeric", month: "short" });
}

/** the full emoji set is asked for as the pointer nears its button, so the picker opens on it */
const warm = () => void (FLOWFORM || loadEmojiSet().catch(() => {}));

export const MessageView = memo(function MessageView({ message: m, continued, me, inThread, flash, editing, actions, srcOf, liveHuddle }: MessageProps) {
  const [menu, setMenu] = useState(false);
  const [picker, setPicker] = useState<HTMLElement | null>(null);
  const [confirm, setConfirm] = useState(false);
  const mine = !!me && m.author.id === me.id && m.author.kind === "person";
  const removed = !!m.deletedAt;
  // the quick three are this person's own most used; the Flowform line's server takes only its own set, so it keeps the first three
  const often = quickHere(useQuickEmoji(), useCompanyEmoji());
  const quick = FLOWFORM || actions?.reactions ? QUICK_FIRST : often;
  const did = (e: string) => !!me && !!m.reactions.find((r) => r.emoji === e)?.by.includes(me.name);
  const reactWith = (e: string, on: boolean) => {
    if (on && !FLOWFORM) noteUse(e);
    void actions?.react?.(m, e, on);
  };

  if (m.type === "system") {
    return (
      <div className="chat-system" data-message={m.id} data-seq={m.seq}>
        <span>{m.text}</span>
        <time dateTime={new Date(m.createdAt).toISOString()} title={fullTime(m.createdAt)}>
          {timeOf(m.createdAt)}
        </time>
      </div>
    );
  }

  const hover = !removed && actions && !editing;
  // the ⋯ menu: what this server lets me do with this message
  const more = actions
    ? [
        ...(actions.markUnread ? [{ label: "Mark unread from here", icon: <IconUnread />, run: () => actions.markUnread?.(m) }] : []),
        ...(mine && m.type === "text" && actions.edit ? [{ label: "Edit", icon: <IconEdit />, run: () => actions.edit?.(m) }] : []),
        ...(mine && actions.remove ? [{ label: "Remove…", icon: <IconTrash />, run: () => setConfirm(true), bad: true }] : []),
      ]
    : [];
  return (
    <div
      className={`chat-msg${continued ? " is-continued" : ""}${flash ? " is-flash" : ""}${m.author.kind === "agent" ? " is-agent" : ""}${m.author.kind === "ghost" ? " is-ghost" : ""}${editing ? " is-editing" : ""}${m.pinned ? " is-pinned" : ""}${menu || picker || confirm ? " is-open" : ""}`}
      data-message={m.id}
      data-seq={m.seq}
      data-author={m.author.name}
    >
      {/* the gutter is the message's handle: dragged onto a grid it lands as a note, its pictures with it (chat/chatDrop.ts) */}
      <div
        className="chat-msg-gutter"
        draggable={!removed}
        onDragStart={(e) => {
          e.dataTransfer.setData(CHAT_MESSAGE_MIME, JSON.stringify(draggedOf(m)));
          e.dataTransfer.setData("text/plain", `${m.author.name}: ${m.text}`);
          e.dataTransfer.effectAllowed = "copy";
        }}
        data-tip={removed ? undefined : "Drag onto the grid to keep it as a note"}
      >
        {continued ? (
          <time className="chat-msg-gutter-time" dateTime={new Date(m.createdAt).toISOString()} title={fullTime(m.createdAt)}>
            {timeOf(m.createdAt)}
          </time>
        ) : (
          m.author.kind === "agent" && actions?.agentProfile ? (
            <button type="button" className="chat-msg-face-btn" onClick={(e) => actions.agentProfile!(m.author.name, e.currentTarget)} aria-label={`${m.author.name}'s profile`} data-agent-face={m.author.name}>
              <PartyAvatar party={m.author} size={36} />
            </button>
          ) : (
            <PartyAvatar party={m.author} size={m.author.kind === "agent" ? 36 : 32} />
          )
        )}
      </div>
      <div className="chat-msg-main">
        {!continued && <Author m={m} onAgent={actions?.agentProfile} />}
        {m.pinned && !continued && <span className="chat-pinned-mark">Pinned</span>}
        {removed ? (
          <p className="chat-removed">This message was removed.</p>
        ) : editing && actions ? (
          <EditBox text={m.text} onSave={(t) => actions.saveEdit(m, t)} onCancel={actions.cancelEdit} />
        ) : (
          <Body m={m} me={me} srcOf={srcOf} liveHuddle={liveHuddle} actions={actions} />
        )}
        {!removed && m.reactions.length > 0 && (
          <ReactionPills reactions={m.reactions} me={me?.name} onToggle={actions?.react ? reactWith : undefined} onAdd={actions?.react ? setPicker : undefined} />
        )}
        {!inThread && m.replyCount > 0 && (
          <button type="button" className="chat-thread-summary" onClick={() => actions?.reply(m)} data-thread-summary={m.id}>
            <span className="chat-thread-faces" aria-hidden>
              {(m.repliers ?? []).slice(-3).map((n) =>
                // an agent among the repliers stands on its line, as everywhere (AgentFigure.tsx)
                getChat().agents.some((a) => a.name === n) ? (
                  <AgentFigure key={n} name={n} size={20} className="chat-thread-figure" />
                ) : (
                  <span key={n} className="chat-thread-face">
                    {n.slice(0, 1).toUpperCase()}
                  </span>
                ),
              )}
            </span>
            <span className="chat-thread-count">
              {m.replyCount} {m.replyCount === 1 ? "reply" : "replies"}
            </span>
            {m.lastReplyAt && <span className="chat-thread-last">Last reply {ago(m.lastReplyAt)}</span>}
            <span className="chat-thread-view">View thread</span>
          </button>
        )}
        {confirm && actions && (
          <div
            className="chat-confirm"
            role="alertdialog"
            aria-label="Remove message"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setConfirm(false);
              }
            }}
          >
            <span>Remove this message for everyone? Attached files stay in the archive.</span>
            <button
              type="button"
              className="chat-confirm-yes"
              onClick={() => {
                setConfirm(false);
                actions.remove?.(m);
              }}
            >
              Remove message
            </button>
            <button type="button" className="chat-confirm-no" onClick={() => setConfirm(false)} autoFocus>
              Keep
            </button>
          </div>
        )}
      </div>
      {hover && (
        <div className="chat-hoverbar" role="toolbar" aria-label="Message actions">
          {/* pass it on and keep it first: the bar grows to the left, so the controls after them keep their places */}
          {actions.share && (m.type === "text" || m.type === "link") && (
            <button type="button" onClick={() => actions.share!(m)} data-tip="Share to other conversations" aria-label="Share" data-hover-share>
              <IconShare />
            </button>
          )}
          {actions.save && (
            <button
              type="button"
              className={actions.isSaved?.(m) ? "is-on is-saved" : ""}
              onClick={() => actions.save!(m, !actions.isSaved?.(m))}
              data-tip={actions.isSaved?.(m) ? "Saved: press to let it go" : "Save for later"}
              aria-label={actions.isSaved?.(m) ? "Saved for later" : "Save for later"}
              aria-pressed={!!actions.isSaved?.(m)}
              data-hover-save
            >
              <IconBookmark on={!!actions.isSaved?.(m)} />
            </button>
          )}
          {(actions.share || actions.save) && actions.react && <span className="chat-hoverbar-rule" />}
          {actions.react && quick.map((e) => (
            <button
              key={e}
              type="button"
              className="chat-hoverbar-quick"
              onClick={() => reactWith(e, !did(e))}
              data-tip={`React ${nameOfEmoji(e)}`}
              aria-label={`React with ${nameOfEmoji(e)}`}
            >
              <EmojiMark emoji={e} />
            </button>
          ))}
          {actions.react && <span className="chat-hoverbar-rule" />}
          {actions.react && (
            <button
              onClick={(e) => {
                const b = e.currentTarget;
                setPicker((p) => (p ? null : b));
              }}
              onPointerEnter={warm}
              data-tip="Add a reaction"
              aria-label="Add a reaction"
            >
              <IconReact />
            </button>
          )}
          {!inThread && (
            <button type="button" onClick={() => actions.reply(m)} data-tip="Reply in thread" aria-label="Reply in thread">
              <IconThread />
            </button>
          )}
          {actions.pin && (
            <button type="button" className={m.pinned ? "is-on" : ""} onClick={() => actions.pin!(m, !m.pinned)} data-tip={m.pinned ? "Unpin" : "Pin to the channel"} aria-label={m.pinned ? "Unpin" : "Pin"} aria-pressed={m.pinned}>
              <IconPin />
            </button>
          )}
          <button type="button" onClick={() => actions.copyLink(m)} data-tip="Copy a link to this message" aria-label="Copy link">
            <IconLink />
          </button>
          {more.length > 0 && (
            <button type="button" className={menu ? "is-on" : ""} onClick={() => setMenu((x) => !x)} data-tip="More" aria-label="More" aria-haspopup="menu" aria-expanded={menu}>
              <IconMore />
            </button>
          )}
          <AnimatePresence>
            {menu && (
              <MoreMenu
                onClose={() => setMenu(false)}
                items={more}
              />
            )}
          </AnimatePresence>
        </div>
      )}
      {picker && actions?.react && (
        <EmojiPicker
          anchor={picker}
          company
          only={actions.reactions}
          onClose={() => setPicker(null)}
          onPick={(e) => {
            setPicker(null);
            actions.react?.(m, e, !did(e));
          }}
        />
      )}
    </div>
  );
});

function Author({ m, onAgent }: { m: ChatMessage; onAgent?(name: string, anchor: Element): void }) {
  const a = m.author;
  return (
    <div className="chat-msg-head">
      {a.kind === "agent" && onAgent ? (
        <button type="button" className="chat-msg-name is-button" onClick={(e) => onAgent(a.name, e.currentTarget)} data-agent-name={a.name}>
          {a.name}
        </button>
      ) : (
        <span className="chat-msg-name">{a.name}</span>
      )}
      {a.kind === "agent" && (
        <>
          <span className="chat-agent-mark" data-tip={`${a.name} is an agent${a.via ? ` (${a.via})` : ""}`}>
            Agent
          </span>
          {a.forName && <span className="chat-msg-for">for {a.forName}</span>}
        </>
      )}
      {a.kind === "ghost" && <span className="chat-msg-for">{[a.service ? `via ${SERVICE_NAME[a.service]}` : "", a.handle].filter(Boolean).join(" · ")}</span>}
      <time className="chat-msg-time" dateTime={new Date(m.createdAt).toISOString()} title={fullTime(m.createdAt)}>
        {timeOf(m.createdAt)}
      </time>
    </div>
  );
}

function Body({ m, me, srcOf, liveHuddle, actions }: { m: ChatMessage; me?: MessageMe; srcOf?: (f: ChatFile) => string; liveHuddle?: ChatHuddleState | null; actions?: MessageActions }) {
  const interactive = !FLOWFORM && !srcOf && !!actions?.openPlace;
  const picture = srcOf ? (s: string) => srcOf({ id: s, name: "", mime: "image/png", size: 0 }) : undefined;
  const references = (text: string, shared?: ChatMessage["place"]) => {
    if (!interactive) return null;
    const links = gridLinksIn(text, window.location.origin, SERVER);
    const key = (p: NonNullable<ChatMessage["place"]>) => JSON.stringify([me?.id, m.id, p.board, p.object ?? p.section]);
    const places = shared ? [shared, ...links.filter((p) => key(p) !== key(shared))] : links;
    return places.map((place) => (
      <GridReference key={key(place)} place={place} onOpen={({ board, object, section, label }) => actions?.openPlace?.({ ...m, place: { board, object, section, label } })} />
    ));
  };
  return (
    <>
      {m.type === "huddle" && <HuddleCard message={m} live={liveHuddle} onJoin={actions?.joinHuddle} />}
      {m.type === "link" && m.place?.card && m.text && <Words text={m.text} mine={me?.handle} edited={!!m.editedAt} />}
      {!interactive && m.type === "link" && m.place?.card && <CardCopy card={m.place.card} place={m.place} onOpen={actions?.openPlace ? () => actions.openPlace!(m) : undefined} srcOf={picture} />}
      {actions?.react && isInvitation(m, me?.id, Date.now()) && <InviteAnswer m={m} me={me!.name} react={actions.react} only={actions.reactions} />}
      {!interactive && m.type === "link" && m.place && !m.place.card && (
        <button type="button" className="chat-place" onClick={() => actions?.openPlace?.(m)} disabled={!actions?.openPlace}>
          <span className="chat-place-glyph" aria-hidden>
            ▦
          </span>
          <span className="chat-place-text">
            <span className="chat-place-label">{m.place.label}</span>
            <span className="chat-place-where">{m.place.boardName ?? m.place.board}</span>
          </span>
        </button>
      )}
      {m.type === "account" && m.account && <AccountProposalCard by={m.author.name} account={m.account} onAnswer={actions?.answerAccount ? (create) => actions.answerAccount!(m, create) : undefined} />}
      {m.text && m.type !== "account" && !(m.type === "link" && m.place?.card) && <Words text={m.text} mine={me?.handle} edited={!!m.editedAt} />}
      {(m.type === "text" || m.type === "link") && references(m.text, m.place)}
      {(m.turn || m.ask) && <AgentTurn m={m} me={me?.id} actions={actions} />}
      {m.forwarded && (
        <ForwardedBlock
          fwd={m.forwarded}
          onOpen={actions?.openForwarded ? () => actions.openForwarded!(m) : undefined}
        >
          {references(m.forwarded.text, m.forwarded.place)}
          {!interactive && m.forwarded.place?.card && <CardCopy card={m.forwarded.place.card} place={m.forwarded.place} onOpen={actions?.openForwardedPlace ? () => actions.openForwardedPlace!(m) : undefined} srcOf={picture} />}
        </ForwardedBlock>
      )}
      <ChatFiles files={m.files} srcOf={srcOf} />
      <LinkPreviews previews={interactive ? m.previews?.filter((p) => !gridLinksIn(p.url, window.location.origin, SERVER).length) : m.previews} />
      {m.outbound && <DraftBar message={m} live={!!actions} />}
    </>
  );
}

/** an invitation to a huddle: my answer is my reaction on it, so the inviter sees it over my head (panels/inviteLogic.ts) */
function InviteAnswer({ m, me, react, only }: { m: ChatMessage; me: string; react: NonNullable<MessageActions["react"]>; only?: readonly string[] }) {
  if (only && !Object.values(ANSWERS).every((e) => only.includes(e))) return null;
  const said = (a: Answer) => m.reactions.some((r) => r.emoji === ANSWERS[a] && r.by.includes(me));
  const [busy, setBusy] = useState(false);
  const press = (a: Answer, other: Answer) => async () => {
    if (busy) return;
    setBusy(true);
    // one answer at a time: the old one is taken back first, and the new one starts from what that left
    const now = said(other) ? await react(m, ANSWERS[other], false) : m;
    if (now !== null) await react(now ?? m, ANSWERS[a], !said(a));
    setBusy(false);
  };
  return (
    <div className="chat-invite" role="group" aria-label={`Answer ${m.author.name}'s invitation`} data-invite-answer>
      <button type="button" className={"f-pill" + (said("accepted") ? " is-primary" : "")} aria-pressed={said("accepted")} onClick={press("accepted", "declined")}>
        I'm coming
      </button>
      <button type="button" className={"f-pill" + (said("declined") ? " is-primary" : "")} aria-pressed={said("declined")} onClick={press("declined", "accepted")}>
        Can't now
      </button>
    </div>
  );
}

/** markdown, with mentions marked; links open beside Foundation */
export function Words({ text, mine, edited }: { text: string; mine?: string; edited?: boolean }) {
  let html = drawCompanyEmoji(markMentions(renderMarkdown(text), mine), useCompanyEmoji(text));
  // edited: said at the end of the last line, not on a line of its own
  if (edited) html = /<\/p>\s*$/.test(html) ? html.replace(/<\/p>\s*$/, ' <span class="chat-edited">(edited)</span></p>') : `${html}<span class="chat-edited">(edited)</span>`;
  return (
    <div className="chat-text note-rendered">
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

function EditBox({ text, onSave, onCancel }: { text: string; onSave(t: string): void; onCancel(): void }) {
  const [v, setV] = useState(text);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const t = ref.current;
    if (!t) return;
    t.focus();
    t.setSelectionRange(t.value.length, t.value.length);
  }, []);
  useEffect(() => {
    const t = ref.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${Math.min(240, t.scrollHeight)}px`;
  }, [v]);
  return (
    <div className="chat-edit">
      <textarea
        ref={ref}
        value={v}
        aria-label="Edit message"
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (v.trim() && v !== text) onSave(v);
            else onCancel();
          } else if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          }
        }}
      />
      <div className="chat-edit-foot">
        <span>Enter saves · Esc cancels</span>
        <button type="button" className="f-pill" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="f-pill is-accent" onClick={() => (v.trim() && v !== text ? onSave(v) : onCancel())}>
          Save
        </button>
      </div>
    </div>
  );
}

function MoreMenu({ items, onClose }: { items: Array<{ label: string; icon: React.ReactNode; run(): void; bad?: boolean }>; onClose(): void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const off = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest?.(".chat-hoverbar")) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("pointerdown", off, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", off, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [onClose]);
  return (
    <motion.div ref={box} className="chat-menu is-under-bar" role="menu" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -2 }} transition={{ type: "spring", stiffness: 520, damping: 38 }}>
      {items.map((it) => (
        <button
          key={it.label}
          type="button"
          role="menuitem"
          className={`chat-menu-item${it.bad ? " is-bad" : ""}`}
          onClick={() => {
            onClose();
            it.run();
          }}
        >
          {it.icon}
          {it.label}
        </button>
      ))}
    </motion.div>
  );
}

/** a message this window is still sending, or couldn't (with Retry) */
export function PendingView({ p, continued, me, onRetry, onDiscard }: { p: PendingMessage; continued?: boolean; me: MessageMe & { color?: string }; onRetry?(): void; onDiscard?(): void }) {
  return (
    <div className={`chat-msg is-pending${p.state === "failed" ? " is-failed" : ""}${continued ? " is-continued" : ""}`} data-pending={p.requestId}>
      <div className="chat-msg-gutter">{!continued && <PartyAvatar party={{ kind: "person", id: me.id, name: me.name, color: me.color }} size={32} />}</div>
      <div className="chat-msg-main">
        {!continued && (
          <div className="chat-msg-head">
            <span className="chat-msg-name">{me.name}</span>
            <time className="chat-msg-time">{timeOf(p.createdAt)}</time>
          </div>
        )}
        {p.text && <Words text={p.text} mine={me.handle} />}
        {p.files.length > 0 && <ChatFiles files={p.files} unsent />}
        <div className="chat-pending-state" role={p.state === "failed" ? "alert" : "status"}>
          {p.state === "sending" ? (
            "Sending…"
          ) : (
            <>
              <span className="chat-pending-bad">Not sent{p.error ? `: ${p.error}` : ""}</span>
              {onRetry && (
                <button type="button" className="chat-link-btn" onClick={onRetry}>
                  Retry
                </button>
              )}
              {onDiscard && (
                <button type="button" className="chat-link-btn is-quiet" onClick={onDiscard}>
                  Discard
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
