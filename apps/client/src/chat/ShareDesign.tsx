/**
 * ChatForm's third pass on `#/design` (2026-12-12): every new piece drawn from fixtures, with no server. A card's copy
 * of each kind (note, table, picture, video, sound, file, panel, and the old chip when there is no copy), a forwarded
 * message, an account proposal in each state, all as messages in a timeline; the composer with a card put down; an
 * agent's profile (an account its maker sees, and a runtime); the Share dialog; New agent; Saved; a conversation's
 * Files.
 */

import { useMemo } from "react";
import type { ChatCardShare, ChatChannelView, ChatFile, ChatFileEntry, ChatMessage, ChatParty, ChatSaved } from "@foundation/protocol";
import { Timeline } from "./Timeline";
import { Composer } from "./Composer";
import { layoutTimeline } from "./logic";
import type { MessageActions } from "./Message";
import { ShareDialog } from "./Share";
import { CardCopy } from "./CardCopy";
import { AgentProfileCard, NewAgentDialog } from "./AgentProfile";
import { FilesPanelView } from "./ChannelFiles";
import { SavedRow } from "./Views";
import type { ChatAgentInfo } from "./model";
import "./chat.css";
import "./share.css";

const NOW = Date.now();
const MIN = 60_000;
const ADA: ChatParty = { kind: "person", id: "u_ada", name: "Ada Lovelace", color: "var(--viz-1)" };
const KAI: ChatParty = { kind: "person", id: "u_kai", name: "Kai Moreno", color: "var(--viz-3)" };
const ME = { id: "u_josh", name: "Josh Leong", handle: "josh.leong", color: "var(--viz-2)" };
const WREN: ChatParty = { kind: "agent", id: "Wren", name: "Wren", via: "claude", forName: "Ada Lovelace" };

/** a picture with no colour of its own (greys on whatever ground), so the page needs no file */
const PICTURE =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 480 300'><g fill='gray'><rect width='480' height='300' fill-opacity='.16'/><path d='M0 300 L130 150 L230 240 L330 110 L480 300Z' fill-opacity='.45'/><circle cx='372' cy='78' r='30' fill-opacity='.35'/></g></svg>",
  );
const srcOf = (f: ChatFile) => (f.mime.startsWith("image/") ? PICTURE : "#");

const card = (c: Omit<ChatCardShare, "at">): ChatCardShare => ({ ...c, at: NOW - 30 * MIN });
export const CARDS: Record<string, ChatCardShare> = {
  note: card({ kind: "note", name: "Rev C, what changed", text: "## Inlet\n- the lip is **2 mm** thicker\n- the strut fillet is gone\n\n## Next\nPrint a test piece Thursday night, then the flow check again. The supplier quote is in #print-farm; Mei confirms by Wednesday.\n\nAnything else goes in the thread." }),
  table: card({ kind: "table", name: "Print queue", table: { columns: ["Part", "Material", "Hours", "Owner"], rows: [["Shroud rev C", "PA12", "6.5", "Kai"], ["Strut clip", "PETG", "1.2", "Ada"], ["Fan mount", "PA12", "3", "Noa"], ["Duct cap", "TPU", "0.8", "Kai"]], total: 11 } }),
  image: card({ kind: "image", name: "shroud-revC.png", image: "/files/f_pic" }),
  video: card({ kind: "video", name: "Spin test", src: "/files/f_vid", mime: "video/mp4", image: "/files/f_poster" }),
  audio: card({ kind: "audio", name: "Voice note from the shop", src: "/files/f_aud", mime: "audio/webm" }),
  file: card({ kind: "file", name: "shroud-revC.step", src: "/files/f_step", mime: "model/step" }),
  panel: card({ kind: "panel", name: "Flow check", panel: "browser", image: "/files/f_shot" }),
};
const place = (k: string, label: string) => ({ board: "b_fan", boardName: "Fan shroud", object: `o_${k}`, label, card: CARDS[k] });

let seq = 100;
const m = (author: ChatParty, minsAgo: number, text: string, extra: Partial<ChatMessage> = {}): ChatMessage => {
  seq++;
  return { id: `s_${seq}`, channel: "ch_shroud", seq, author, type: "text", text, root: null, createdAt: NOW - minsAgo * MIN, editedAt: null, deletedAt: null, files: [], reactions: [], replyCount: 0, lastReplyAt: null, pinned: false, mentions: [], ...extra };
};

export const SHARED: ChatMessage[] = [
  m(ADA, 50, "The notes from this morning, for anyone who missed it:", { type: "link", place: place("note", "Rev C, what changed") }),
  m(KAI, 44, "", { type: "link", place: place("table", "Print queue") }),
  m(ADA, 40, "The render, straight off the grid:", { type: "link", place: place("image", "shroud-revC.png") }),
  m(KAI, 36, "", { type: "link", place: place("audio", "Voice note from the shop") }),
  m(ADA, 33, "", { type: "link", place: place("file", "shroud-revC.step") }),
  m(KAI, 30, "", { type: "link", place: place("panel", "Flow check") }),
  m(ADA, 28, "An older link, from before cards were copied:", { type: "link", place: { board: "b_fan", boardName: "Fan shroud", object: "o_old", label: "Strut clip" } }),
  m(KAI, 20, "Passing this on from the print farm:", {
    forwarded: { message: "m_x", channel: "ch_print", channelName: "#print-farm", author: ADA, text: "The PA12 spool is down to **300 g**: order more before the rev C run.", createdAt: NOW - 3 * 3600_000 },
  }),
  m(ADA, 16, "", { forwarded: { message: "m_y", channel: "ch_design", channelName: "#design-review", author: WREN, text: "Here's the queue I sorted for Ada:", createdAt: NOW - 5 * 3600_000, place: place("table", "Print queue") } }),
  m(WREN, 10, "Wren proposes an agent account: **Quill**", { type: "account", account: { name: "Quill", via: "claude", about: "Keeps the print farm's queue and tells people when a print they started is done or failed. Reads #print-farm; never starts a printer.", state: "proposed" } }),
  m(WREN, 8, "Wren proposes an agent account: **Ledger**", { type: "account", account: { name: "Ledger", via: "claude", about: "Answers questions about part costs from the supplier sheets.", state: "created", by: "Ada Lovelace", at: NOW - 6 * MIN } }),
  m(WREN, 4, "Wren proposes an agent account: **Hype**", { type: "account", account: { name: "Hype", via: "claude", about: "Posts encouragement every hour.", state: "declined", by: "Kai Moreno", at: NOW - 3 * MIN } }),
];

/** an agent at work in a conversation: stopped by a press, asked again, asking back (chat/AgentTurn.tsx) */
const turn = (state: "working" | "done" | "stopped" | "error", by = ME.id) => ({ id: `ct_${state}`, by, asked: "s_100", state, startedAt: NOW - 3 * MIN });
export const TURNS: ChatMessage[] = [
  m(WREN, 14, "Reading the flow report against rev B.\n\n_⋯ reading the grid_", { turn: turn("working") }),
  m(WREN, 12, "The pressure drop is **down 6 %** against rev B.\n\n_Stopped by Kai Moreno before I finished._", { turn: turn("stopped") }),
  m(WREN, 9, "I couldn't finish: the supplier sheet didn't open.", { turn: turn("error") }),
  m(WREN, 6, "Both finishes fit the budget. Which should I put on the order?", { ask: { choices: ["Anodised, 4 days longer", "Raw", "Ask the supplier first"], of: ME.id } }),
  m(WREN, 3, "Shall I sort the queue by due date?", { ask: { choices: ["Yes", "Leave it"], of: ME.id, answered: { by: "u_kai", name: "Kai Moreno", choice: "Yes", at: NOW - 2 * MIN } } }),
];

const NOOP: MessageActions = {
  stopTurn: () => new Promise(() => {}),
  askAgain: () => new Promise(() => {}),
  answerAsk: () => new Promise(() => {}),
  react: () => {},
  reply: () => {},
  copyLink: () => {},
  saveEdit: () => {},
  cancelEdit: () => {},
  openPlace: () => {},
  share: () => {},
  save: () => {},
  isSaved: (x) => x.id === SHARED[0].id,
  openForwarded: () => {},
  openForwardedPlace: () => {},
  answerAccount: () => new Promise(() => {}),
  agentProfile: () => {},
};

const QUILL: ChatAgentInfo = { name: "Quill", via: "claude", kind: "account", provider: "claude", where: "cloud", host: "foundation", service: "an agent account on Claude", state: "ready", character: null, tools: true, about: "Keeps the print farm's queue and tells people when a print they started is done or failed. Reads #print-farm; never starts a printer.", createdBy: ME.id, createdByName: "Josh Leong", proposedBy: "Wren" };
const T3: ChatAgentInfo = { name: "Codex", via: "t3:codex", kind: "t3", provider: "openai", where: "this computer", host: "t3", service: "a T3 agent on this computer", state: "off", why: "T3 isn't running on this computer", character: null, tools: false };

const view = (id: string, kind: ChatChannelView["kind"], name: string, extra: Partial<ChatChannelView> = {}): ChatChannelView => ({
  id, kind, name, topic: "", purpose: "", createdBy: ME.id, createdAt: NOW - 30 * 86400_000, archivedAt: null, lastSeq: 10, lastPostAt: NOW - 60 * MIN, memberCount: 6, unread: 0,
  me: { channel: id, readSeq: 10, mentions: 0, notify: "all", starred: false, joinedAt: 0 }, ...extra,
});
const TARGETS: ChatChannelView[] = [
  view("ch_general", "open", "general", { lastPostAt: NOW - 2 * MIN }),
  view("ch_print", "open", "print-farm", { lastPostAt: NOW - 5 * MIN }),
  view("ch_design", "private", "design-review", { lastPostAt: NOW - 9 * MIN }),
  view("ch_kai", "dm", "", { members: [{ ...ME, kind: "person" }, KAI], lastPostAt: NOW - 14 * MIN }),
  view("ch_quill", "agent", "", { agent: { name: "Quill", via: "claude" }, members: [{ ...ME, kind: "person" }, { kind: "agent", id: "Quill", name: "Quill" }], lastPostAt: NOW - 40 * MIN }),
  view("ch_random", "open", "random", { me: null, lastPostAt: NOW - 90 * MIN }),
];

const FILES: ChatFileEntry[] = [
  ...["revC-front.png", "revC-side.png", "shop-floor.jpg", "strut.png", "print-bed.jpg"].map((name, i) => ({ file: { id: `fp_${i}`, name, mime: "image/png", size: 300_000 + i * 41_000, w: 480, h: 300 }, message: `mf_${i}`, seq: 40 - i, author: i % 2 ? KAI : ADA, createdAt: NOW - (i + 1) * 47 * MIN })),
  { file: { id: "ff_1", name: "shroud-revC.step", mime: "model/step", size: 2_480_000 }, message: "mf_9", seq: 30, author: ADA, createdAt: NOW - 5 * 3600_000 },
  { file: { id: "ff_2", name: "supplier-quote.pdf", mime: "application/pdf", size: 184_000 }, message: "mf_10", seq: 28, author: KAI, createdAt: NOW - 26 * 3600_000 },
  { file: { id: "ff_3", name: "spin-test.mp4", mime: "video/mp4", size: 12_400_000 }, message: "mf_11", seq: 21, author: ADA, createdAt: NOW - 3 * 86400_000 },
];

const SAVED: ChatSaved[] = [
  { message: SHARED[1], channel: { id: "ch_shroud", name: "fan-shroud", kind: "open" }, savedAt: NOW - 5 * MIN },
  { message: m(WREN, 300, "The pressure drop is **down 6 %** against rev B, and there's no separation at the strut now."), channel: { id: "ch_shroud", name: "fan-shroud", kind: "open" }, savedAt: NOW - 2 * 3600_000 },
  { message: m(KAI, 2000, "Supplier can do PA12 by next Wednesday if we confirm today."), channel: { id: "ch_kai", name: "Kai Moreno", kind: "dm" }, savedAt: NOW - 20 * 3600_000 },
];

const noop = () => {};
const never = () => new Promise<never>(() => {});

export function ShareDemo() {
  const items = useMemo(() => layoutTimeline(SHARED, { meId: ME.id }), []);
  const turns = useMemo(() => layoutTimeline(TURNS, { meId: ME.id }), []);
  return (
    <div className="chat-share-demo" data-share-demo>
      <p className="chat-demo-cap">An agent in a conversation: at work, stopped, failed, asking, and answered</p>
      <div className="chat-demo-frame chat-share-demo-timeline" data-turns-demo>
        <div className="chat-main">
          <Timeline still items={turns} me={ME} actions={NOOP} srcOf={srcOf} />
        </div>
      </div>
      <p className="chat-demo-cap">A card shared into chat: its copy, of each kind · a forwarded message · an agent's account proposal, waiting, created and not now</p>
      <div className="chat-demo-frame chat-share-demo-timeline">
        <div className="chat-main">
          <Timeline still items={items} me={ME} actions={NOOP} srcOf={srcOf} />
          <div className="chat-main-foot">
            <Composer
              channel="ch_demo_share"
              placeholder="Message #fan-shroud"
              people={[]}
              agents={[]}
              channels={[]}
              meId={ME.id}
              initial="For tomorrow's review:"
              initialPlace={{ place: place("table", "Print queue"), card: CARDS.table }}
              autoFocus={false}
              onSend={noop}
            />
          </div>
        </div>
      </div>
      <div className="chat-share-demo-row">
        <div>
          <p className="chat-demo-cap">Video card · its player</p>
          <div className="chat-share-demo-card">
            <CardCopy card={CARDS.video} place={place("video", "Spin test")} onOpen={noop} srcOf={() => PICTURE} />
          </div>
        </div>
        <div>
          <p className="chat-demo-cap">An agent's profile · an account, as its maker sees it</p>
          <div className="chat-share-demo-card is-pop">
            <AgentProfileCard name="Quill" info={QUILL} mine={() => true} onMessage={noop} onSave={never} onArchive={never} />
          </div>
        </div>
        <div>
          <p className="chat-demo-cap">Editing what it's for · archiving, asked first</p>
          <div className="chat-share-demo-card is-pop">
            <AgentProfileCard name="Quill" info={QUILL} mine={() => true} onMessage={noop} onSave={never} onArchive={never} initial="editing" />
          </div>
          <div className="chat-share-demo-card is-pop" style={{ marginTop: "var(--space-5)" }}>
            <AgentProfileCard name="Quill" info={QUILL} mine={() => true} onMessage={noop} onSave={never} onArchive={never} initial="archiving" />
          </div>
        </div>
        <div>
          <p className="chat-demo-cap">A runtime that can't answer now</p>
          <div className="chat-share-demo-card is-pop">
            <AgentProfileCard name="Codex" info={T3} mine={() => false} onMessage={noop} />
          </div>
        </div>
      </div>
      <div className="chat-share-demo-row">
        <div>
          <p className="chat-demo-cap">Share · a card to two conversations</p>
          <ShareDialog inline ask={{ kind: "place", place: place("note", "Rev C, what changed"), card: CARDS.note }} channels={TARGETS} meId={ME.id} online={[KAI.id]} initialChosen={["ch_general", "ch_print"]} initialText="Worth a read before Thursday" onSend={never} onClose={noop} />
        </div>
        <div>
          <p className="chat-demo-cap">Share · a message, searching</p>
          <ShareDialog inline ask={{ kind: "message", message: SHARED[7] }} channels={TARGETS} meId={ME.id} onSend={never} onClose={noop} />
        </div>
        <div>
          <p className="chat-demo-cap">New agent (the Agents tab)</p>
          <NewAgentDialog
            inline
            runtimes={[
              { via: "claude", label: "Claude", ready: true },
              { via: "t3:codex", label: "Codex (T3, on this computer)", ready: false },
            ]}
            initial={{ name: "Quill", about: "Keeps the print farm's queue and tells people when a print they started is done or failed." }}
            onCreate={never}
            onClose={noop}
          />
        </div>
      </div>
      <div className="chat-share-demo-row">
        <div>
          <p className="chat-demo-cap">Saved (a view beside Threads)</p>
          <div className="chat-share-demo-card is-list">
            {SAVED.map((x) => (
              <SavedRow key={x.message.id} x={x} onOpen={noop} onUnsave={noop} />
            ))}
          </div>
        </div>
        <div>
          <p className="chat-demo-cap">A conversation's Files (the head's Files)</p>
          <div className="chat-pop chat-files-pop chat-share-demo-pop">
            <FilesPanelView files={FILES} more srcOf={srcOf} onMore={noop} />
          </div>
        </div>
        <div>
          <p className="chat-demo-cap">Files · nothing yet, and looking</p>
          <div className="chat-pop chat-files-pop chat-share-demo-pop">
            <FilesPanelView files={[]} />
          </div>
          <div className="chat-pop chat-files-pop chat-share-demo-pop" style={{ marginTop: "var(--space-5)" }}>
            <FilesPanelView files={null} loading />
          </div>
        </div>
      </div>
    </div>
  );
}
