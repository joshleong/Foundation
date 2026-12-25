/**
 * Agents as people you can talk to (2026-12-12, Josh: "allow the agents to create accounts and let you speak with them
 * in there").
 *
 *  - **The profile** (`openAgentProfile(name, anchor)`, one host in the shell): pressing an agent's name or face
 *    anywhere ChatForm draws one opens a raised card beside it: its figure, its name in agent ink and the Agent
 *    mark, what it runs on and whether it can answer now, what it is for (`about`), who made it, and **Message**
 *    (my conversation with it). Its maker, or an admin, changes what it is for and archives it (asked in place).
 *  - **New agent** (the Agents tab): a name, the runtime it runs on (a select of this server's runtimes that are
 *    ready: Claude, and this computer's T3 agents), what it is for, **Create**.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { CHAT_AGENT_ABOUT_MAX, type UserInfo } from "@foundation/protocol";
import { goChat } from "../lib/place";
import { toast } from "../state/ui";
import { AgentFigure } from "./AgentFigure";
import { Modal } from "./Dialogs";
import { restOf, viaWord } from "./logic";
import { archiveAgentAccount, createAgentAccount, editAgentAccount, getChat, loadAgentDirectory, openAgent, useAgentDirectory, type ChatAgentInfo } from "./model";
import "./share.css";

// ---------------------------------------------------------------- the ask

interface ProfileAsk {
  name: string;
  /** where it was pressed (screen px) */
  x: number;
  y: number;
}
let ask: ProfileAsk | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const useProfileAsk = () =>
  useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
    () => ask,
  );

/** an agent's profile beside `anchor` (its name or face, pressed) */
export function openAgentProfile(name: string, anchor?: Element | null) {
  const r = anchor?.getBoundingClientRect();
  ask = { name, x: r ? r.left : window.innerWidth / 2 - 160, y: r ? r.bottom + 6 : 120 };
  emit();
}
export function closeAgentProfile() {
  ask = null;
  emit();
}

const W = 320;

/** mounted once by the shell */
export function AgentProfileHost({ user }: { user: UserInfo }) {
  const a = useProfileAsk();
  const list = useAgentDirectory();
  useEffect(() => {
    if (a) void loadAgentDirectory(true).catch(() => undefined);
  }, [a]);
  return createPortal(
    <AnimatePresence>
      {a && (
        <PlacedProfile key={`${a.name}:${a.x}:${a.y}`} at={a}>
          <AgentProfileCard
            name={a.name}
            info={list?.find((x) => x.name.toLowerCase() === a.name.toLowerCase())}
            loading={!list}
            mine={(info) => !!info && info.kind === "account" && (info.createdBy === user.id || user.role === "admin")}
            onMessage={(info) => {
              closeAgentProfile();
              void openAgent(info?.name ?? a.name)
                .then((c) => goChat("chat", restOf({ channel: c.id })))
                .catch((e: Error) => toast(e.message, "bad"));
            }}
            onSave={(info, about) => editAgentAccount(info.name, { about })}
            onArchive={(info) =>
              archiveAgentAccount(info.name).then(() => {
                closeAgentProfile();
                toast(`${info.name} is archived: it no longer answers, and what it said stays`);
              })
            }
          />
        </PlacedProfile>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** the card where it was pressed, kept on screen; a press outside or Esc puts it away */
function PlacedProfile({ at, children }: { at: ProfileAsk; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: at.x, top: at.y });
  useLayoutEffect(() => {
    const h = box.current?.offsetHeight ?? 300;
    const left = Math.max(8, Math.min(at.x, window.innerWidth - W - 8));
    const top = at.y + h > window.innerHeight - 8 ? Math.max(8, at.y - h - 40) : at.y;
    setPos({ left, top });
  }, [at.x, at.y]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>("[data-agent-message]")?.focus({ preventScroll: true });
    const off = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) closeAgentProfile();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeAgentProfile();
      }
    };
    window.addEventListener("pointerdown", off, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", off, true);
      window.removeEventListener("keydown", key, true);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  return (
    <motion.div
      ref={box}
      className="chat-agent-profile-pop"
      role="dialog"
      aria-label="Agent"
      style={{ left: pos.left, top: pos.top, width: W }}
      initial={{ opacity: 0, y: -4, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -2 }}
      transition={{ type: "spring", stiffness: 520, damping: 38 }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {children}
    </motion.div>
  );
}

export function runtimeWord(info: Pick<ChatAgentInfo, "via" | "kind" | "where" | "host">): string {
  const on = info.via === "shiba" ? "the Shiba" : viaWord(info.via);
  return `${on} · ${info.where === "this computer" ? "on this computer" : "in the cloud"}`;
}

export interface AgentProfileCardProps {
  name: string;
  info?: ChatAgentInfo;
  loading?: boolean;
  mine(info?: ChatAgentInfo): boolean;
  onMessage?(info?: ChatAgentInfo): void;
  onSave?(info: ChatAgentInfo, about: string): Promise<unknown>;
  onArchive?(info: ChatAgentInfo): Promise<unknown>;
  /** the design page: a still with no server, and a state to start in */
  still?: { src: string; role?: string; cut?: boolean };
  initial?: "editing" | "archiving";
}

/** the profile itself (presentational; the design page draws it from fixtures) */
export function AgentProfileCard({ name, info, loading, mine, onMessage, onSave, onArchive, still, initial }: AgentProfileCardProps) {
  const [editing, setEditing] = useState<string | null>(initial === "editing" ? info?.about ?? "" : null);
  const [archiving, setArchiving] = useState(initial === "archiving");
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const owner = mine(info);
  const run = (p: Promise<unknown> | undefined, after?: () => void) => {
    if (!p) return;
    setBusy(true);
    setWhy("");
    p.then(() => after?.())
      .catch((e: Error) => setWhy(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <div className="chat-agent-profile" data-agent-profile={name}>
      <div className="chat-agent-profile-head">
        <AgentFigure name={name} size={56} still={still} />
        <div className="chat-agent-profile-words">
          <div className="chat-agent-profile-name">
            <span title={name}>{name}</span>
            <span className="chat-agent-mark">Agent</span>
          </div>
          {info ? (
            <div className={`chat-agent-profile-state is-${info.state.replace(/\s+/g, "-")}`} data-tip={info.service}>
              <i aria-hidden />
              {info.state === "ready" ? runtimeWord(info) : `Can't answer now: ${info.why ?? info.state}`}
            </div>
          ) : (
            <div className="chat-agent-profile-state">{loading ? "Looking…" : "Not on this server now"}</div>
          )}
        </div>
      </div>
      {editing !== null && info ? (
        <label className="chat-field">
          <span>What it's for</span>
          <textarea
            className="chat-share-words"
            autoFocus
            rows={4}
            maxLength={CHAT_AGENT_ABOUT_MAX}
            value={editing}
            onChange={(e) => setEditing(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setEditing(null);
              } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) run(onSave?.(info, editing.trim()), () => setEditing(null));
            }}
            data-agent-about-field
          />
        </label>
      ) : (
        <p className={`chat-agent-profile-about${info?.about ? "" : " is-empty"}`} data-agent-about>
          {info?.about || (info?.kind === "account" ? "Its maker hasn't said what it's for yet." : info ? info.service : "")}
        </p>
      )}
      {info?.kind === "account" && (
        <p className="chat-agent-profile-made">
          Made by {info.createdByName ?? "someone"}
          {info.proposedBy ? `, as ${info.proposedBy} proposed` : ""}
        </p>
      )}
      {archiving && info ? (
        <div className="chat-confirm is-in-pop" role="alertdialog" aria-label={`Archive ${info.name}`}>
          <span>Archive {info.name}? It stops answering and leaves the lists; what it said and its conversations stay.</span>
          <button type="button" className="chat-confirm-yes" disabled={busy} onClick={() => run(onArchive?.(info))} data-agent-archive-yes>
            Archive agent
          </button>
          <button type="button" className="chat-confirm-no" onClick={() => setArchiving(false)} autoFocus>
            Keep
          </button>
        </div>
      ) : (
        <div className="chat-agent-profile-foot">
          {editing !== null && info ? (
            <>
              <button type="button" className="f-pill" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="button" className="f-pill is-accent" disabled={busy} onClick={() => run(onSave?.(info, editing.trim()), () => setEditing(null))} data-agent-about-save>
                {busy ? "Saving…" : "Save"}
              </button>
            </>
          ) : (
            <>
              {owner && info && onSave && (
                <button type="button" className="chat-link-btn is-quiet" onClick={() => setEditing(info.about ?? "")} data-agent-edit>
                  Edit
                </button>
              )}
              {owner && info && onArchive && (
                <button type="button" className="chat-link-btn is-quiet is-bad" onClick={() => setArchiving(true)} data-agent-archive>
                  Archive…
                </button>
              )}
              <span className="chat-head-gap" />
              {onMessage && (
                <button type="button" className="f-pill is-accent" onClick={() => onMessage(info)} disabled={!!info && info.state === "off"} data-agent-message>
                  Message
                </button>
              )}
            </>
          )}
        </div>
      )}
      {why && (
        <p className="chat-modal-why" role="alert">
          {why}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- New agent

/** the runtimes a new account may run on: this server's Claude, the vendors it holds a key for, and its T3 agents that are here (an account is never one) */
export function runtimesOf(list: ChatAgentInfo[]): Array<{ via: string; label: string; ready: boolean }> {
  const out: Array<{ via: string; label: string; ready: boolean }> = [];
  const claude = list.find((a) => a.kind === "claude");
  out.push({ via: "claude", label: "Claude", ready: !claude || claude.state === "ready" });
  for (const a of list) if (a.kind === "vendor") out.push({ via: a.via, label: a.name, ready: a.state === "ready" });
  for (const a of list) if (a.kind === "t3") out.push({ via: a.via, label: `${a.name} (T3, on this computer)`, ready: a.state === "ready" });
  return out;
}

export function NewAgentDialog({ runtimes, onCreate, onClose, initial, inline }: { runtimes: Array<{ via: string; label: string; ready: boolean }>; onCreate(a: { name: string; via: string; about: string }): Promise<unknown>; onClose(): void; initial?: { name: string; about: string }; inline?: boolean }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [via, setVia] = useState(runtimes.find((r) => r.ready)?.via ?? "claude");
  const [about, setAbout] = useState(initial?.about ?? "");
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const ok = name.trim().length >= 2;
  const submit = async () => {
    if (!ok || busy) return;
    setBusy(true);
    setWhy("");
    try {
      await onCreate({ name: name.trim(), via, about: about.trim() });
    } catch (e) {
      setWhy((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal onClose={onClose} label="New agent" inline={inline}>
      <h3 className="chat-modal-title">New agent</h3>
      <p className="chat-modal-lede">An agent of its own, with a name and a purpose: people message it and @mention it like anyone, and it answers as itself, on the runtime you pick.</p>
      <label className="chat-field">
        <span>Name</span>
        <span className="chat-field-input">
          <input autoFocus={!inline} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="e.g. Quill" onKeyDown={(e) => e.key === "Enter" && void submit()} aria-invalid={why ? true : undefined} data-new-agent-name />
        </span>
      </label>
      <label className="chat-field">
        <span>Runs on</span>
        <span className="chat-field-input">
          <select className="chat-field-select" value={via} onChange={(e) => setVia(e.target.value)} data-new-agent-via>
            {runtimes.map((r) => (
              <option key={r.via} value={r.via} disabled={!r.ready}>
                {r.label}
                {r.ready ? "" : " · not ready"}
              </option>
            ))}
          </select>
        </span>
      </label>
      <label className="chat-field">
        <span>What it's for</span>
        <textarea
          className="chat-share-words"
          rows={4}
          maxLength={CHAT_AGENT_ABOUT_MAX}
          value={about}
          onChange={(e) => setAbout(e.target.value)}
          placeholder="Who it is and what it helps with, in a few sentences. It's told this on every turn."
          onKeyDown={(e) => e.stopPropagation()}
          data-new-agent-about
        />
      </label>
      {why && (
        <p className="chat-modal-why" role="alert">
          {why}
        </p>
      )}
      <div className="chat-modal-foot">
        <button type="button" className="f-pill" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="f-pill is-accent" disabled={!ok || busy} onClick={() => void submit()} data-new-agent-create>
          {busy ? "Creating…" : "Create agent"}
        </button>
      </div>
    </Modal>
  );
}

/** the Agents tab's button and its dialog, wired to the store */
export function NewAgentButton({ onMade }: { onMade?(name: string): void }) {
  const [open, setOpen] = useState(false);
  const list = useAgentDirectory();
  const runtimes = useMemo(() => runtimesOf(list ?? []), [list]);
  useEffect(() => {
    if (open) void loadAgentDirectory(true).catch(() => undefined);
  }, [open]);
  if (getChat().remote) return null;
  return (
    <>
      <button type="button" className="f-pill cfa-new-agent" onClick={() => setOpen(true)} data-new-agent>
        New agent
      </button>
      <AnimatePresence>
        {open && (
          <NewAgentDialog
            runtimes={runtimes}
            onClose={() => setOpen(false)}
            onCreate={async (a) => {
              const made = await createAgentAccount(a);
              setOpen(false);
              toast(`${made.name} is here: message it, or @mention it anywhere`, "agent");
              onMade?.(made.name);
            }}
          />
        )}
      </AnimatePresence>
    </>
  );
}
