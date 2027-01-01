/**
 * What a conversation holds of a grid, drawn as what it is (2026-12-12, Josh: "being able to drop primitives into
 * chat dialogs in the grid and for it to be shared and pushed to the channels"). Presentational: drawn from the
 * message, with what a press does passed in.
 *
 *  - **A card's copy** (`place.card`, the server's, as of when it was shared): an eyebrow with the card's kind and
 *    its grid, its name, then the card in small: a note's words (markdown, clamped to its first lines), a table's
 *    mini sheet (its columns, its first rows, *n more rows*), a picture, a player for a clip, a file's row, a
 *    panel's kind and picture. *Open on the grid* opens the card where it is, for those who can see that grid.
 *  - **A forwarded message**: *Forwarded from #x · who · when* over the words it had, under a quiet rule at its
 *    left (a quotation, not a state); its card copy when it held one; a press on the line opens the original.
 *  - **An account proposal**: an agent proposes an agent account (its name, runtime and what it is for); people in
 *    the conversation press *Create* or *Not now*; after, who did which.
 */

import { useState, type ReactNode } from "react";
import type { ChatAccountProposal, ChatCardShare, ChatForwarded, ChatPlace } from "@foundation/protocol";
import { renderMarkdown } from "../utils/markdown";
import { ChatImage, useChatFileSrc } from "./chatFiles";
import { ProgressiveImage } from "../components/ProgressiveImage";
import { fileLink, useFileSrc } from "../lib/fileSrc";
import { FileRow } from "./Files";
import { PartyAvatar } from "./Avatar";
import { viaWord } from "./logic";
import "./share.css";

const KIND: Record<ChatCardShare["kind"], string> = { note: "Note", table: "Table", image: "Picture", video: "Video", audio: "Sound", file: "File", map: "Map", panel: "Card" };

/** a panel's kind as a person says it */
const panelWord = (p?: string) => (!p ? "Card" : p === "app" ? "App" : p === "link" ? "Page" : p === "cad" ? "CAD" : p.charAt(0).toUpperCase() + p.slice(1));

export const cardWord = (c: ChatCardShare) => (c.kind === "panel" ? panelWord(c.panel) : KIND[c.kind]);

export interface CardCopyProps {
  card: ChatCardShare;
  place?: Pick<ChatPlace, "label" | "boardName" | "board">;
  /** opens the card where it is; absent: no such line (the design page, a chip) */
  onOpen?(): void;
  /** where a file is read from (the design page draws fixtures with no server) */
  srcOf?: (src: string) => string;
  /** the composer's chip: one line of words, a smaller picture, no players */
  compact?: boolean;
  fromGrid?: boolean;
}

export function CardCopy({ onOpen, ...props }: CardCopyProps) {
  return (
    <div className={`chat-card-copy is-${props.card.kind}${props.compact ? " is-compact" : ""}`} data-card-copy={props.card.kind}>
      <CardFace {...props} />
      {onOpen && (
        <button type="button" className="chat-card-copy-open" onClick={onOpen} data-card-copy-open>
          Open on the grid
        </button>
      )}
    </div>
  );
}

export function CardFace({ card, place, srcOf = (s) => s, compact, fromGrid }: Omit<CardCopyProps, "onOpen">) {
  const where = place?.boardName ?? (place && place.board !== "chat" ? place.board : undefined);
  return (
    <>
      <div className="chat-card-copy-eyebrow">
        <span>{cardWord(card)}</span>
        {where && <span className="chat-card-copy-where" title={where}>on {where}</span>}
      </div>
      <div className="chat-card-copy-name" title={card.name || place?.label}>
        {card.name || place?.label || cardWord(card)}
      </div>
      <CardBody card={card} srcOf={srcOf} compact={compact} fromGrid={fromGrid} />
    </>
  );
}

function CardBody({ card, srcOf, compact, fromGrid }: CardCopyProps & { srcOf: (s: string) => string }) {
  if (card.kind === "note") {
    const text = (card.text ?? "").trim();
    if (!text) return <p className="chat-card-copy-empty">An empty note</p>;
    return <div className="chat-card-copy-note note-rendered" dangerouslySetInnerHTML={{ __html: renderMarkdown(compact ? text.slice(0, 280) : text) }} />;
  }
  if (card.kind === "table" && card.table) return <MiniSheet table={card.table} compact={compact} />;
  if ((card.kind === "video" || card.kind === "audio") && card.src && !compact) {
    const props = { kind: card.kind, src: srcOf(card.src), poster: card.image ? srcOf(card.image) : undefined } as const;
    return fromGrid ? <GridPlayer {...props} /> : <ChatPlayer {...props} />;
  }
  const file = card.kind === "file" && card.src ? <FileRow file={{ name: card.name || "file", size: Number.NaN, mime: card.mime ?? "" }} src={srcOf(card.src)} quiet link={fromGrid ? fileLink : undefined} /> : null;
  if (card.image && (card.kind === "image" || card.kind === "panel" || card.kind === "file" || card.kind === "video")) {
    const picture = (
      <span className="chat-card-copy-picture">
        {fromGrid
          ? <ProgressiveImage src={card.image} alt={card.name} targetWidth={512} fit="contain" draggable={false} />
          : <ChatImage src={srcOf(card.image)} alt={card.name} tier={compact ? 256 : 512} fit="cover" />}
      </span>
    );
    return file ? <>{!compact && picture}{file}</> : picture;
  }
  return file;
}

type Clip = { kind: "video" | "audio"; src: string; poster?: string };

function GridPlayer({ kind, src, poster }: Clip) {
  return <Player kind={kind} src={useFileSrc(src)} poster={useFileSrc(poster)} />;
}

function ChatPlayer({ kind, src, poster }: Clip) {
  return <Player kind={kind} src={useChatFileSrc(src)} poster={useChatFileSrc(poster)} />;
}

function Player({ kind, src, poster }: Partial<Clip>) {
  return kind === "video" ? <video className="chat-card-copy-video" src={src} poster={poster} controls preload="metadata" playsInline /> : <audio className="chat-card-copy-audio" src={src} controls preload="metadata" />;
}

/** a table in small: its columns and first rows as cells, and how many more there are */
export function MiniSheet({ table, compact }: { table: NonNullable<ChatCardShare["table"]>; compact?: boolean }) {
  // a table's empty rows at its foot (a sheet keeps a few spare) are not shown, and not counted as more
  let end = table.rows.length;
  while (end > 0 && table.rows[end - 1].every((v) => !v.trim())) end--;
  const trimmed = end < table.rows.length;
  const rows = table.rows.slice(0, compact ? Math.min(3, end) : end);
  const more = trimmed && !compact ? 0 : Math.max(0, (trimmed ? end : table.total) - rows.length);
  return (
    <div className="chat-mini-sheet" data-mini-sheet>
      <table>
        <thead>
          <tr>
            {table.columns.map((c, i) => (
              <th key={i} title={c}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j} title={v} className={/^-?[\d.,]+%?$/.test(v.trim()) ? "is-number" : undefined}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {more > 0 && <div className="chat-mini-sheet-more">{more} more {more === 1 ? "row" : "rows"}</div>}
      {rows.length === 0 && <div className="chat-mini-sheet-more">No rows yet</div>}
    </div>
  );
}

const when = (at: number) => new Date(at).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** a message passed on from another conversation: where from, who, when, and the words it had */
export function ForwardedBlock({ fwd, onOpen, children }: { fwd: ChatForwarded; onOpen?(): void; children?: ReactNode }) {
  const line = (
    <>
      <span className="chat-forwarded-from">Forwarded from {fwd.channelName}</span>
      <span className="chat-forwarded-who">
        <PartyAvatar party={fwd.author} size={16} />
        {fwd.author.name}
      </span>
      <time dateTime={new Date(fwd.createdAt).toISOString()}>{when(fwd.createdAt)}</time>
    </>
  );
  return (
    <div className={`chat-forwarded${fwd.author.kind === "agent" ? " is-agent" : ""}`} data-forwarded={fwd.message}>
      {onOpen ? (
        <button type="button" className="chat-forwarded-head" onClick={onOpen} data-tip="Open where it was said" data-forwarded-open>
          {line}
        </button>
      ) : (
        <div className="chat-forwarded-head">{line}</div>
      )}
      {fwd.text && <div className="chat-forwarded-text note-rendered" dangerouslySetInnerHTML={{ __html: renderMarkdown(fwd.text) }} />}
      {children}
    </div>
  );
}

/** an agent proposes an agent account; a person in the conversation makes it, or not */
export function AccountProposalCard({ by, account, onAnswer }: { by: string; account: ChatAccountProposal; onAnswer?(create: boolean): Promise<unknown> | void }) {
  const [busy, setBusy] = useState<null | "create" | "decline">(null);
  const [why, setWhy] = useState("");
  const answer = (create: boolean) => {
    if (!onAnswer || busy) return;
    setBusy(create ? "create" : "decline");
    setWhy("");
    void Promise.resolve(onAnswer(create))
      .catch((e: Error) => setWhy(e.message))
      .finally(() => setBusy(null));
  };
  const runtime = viaWord(account.via);
  return (
    <div className={`chat-proposal is-${account.state}`} data-proposal={account.state} data-proposal-name={account.name}>
      <div className="chat-proposal-eyebrow">{by} proposes an agent account</div>
      <div className="chat-proposal-who">
        <PartyAvatar party={{ kind: "agent", id: account.name, name: account.name, via: account.via }} size={36} />
        <span className="chat-proposal-name">
          {account.name}
          <span className="chat-agent-mark">Agent</span>
        </span>
        <span className="chat-proposal-runtime">runs on {runtime}</span>
      </div>
      {account.about && <p className="chat-proposal-about">{account.about}</p>}
      {account.state === "proposed" ? (
        onAnswer ? (
          <div className="chat-proposal-foot">
            <button type="button" className="f-pill is-accent" onClick={() => answer(true)} disabled={!!busy} data-proposal-create>
              {busy === "create" ? "Creating…" : "Create"}
            </button>
            <button type="button" className="f-pill" onClick={() => answer(false)} disabled={!!busy} data-proposal-decline>
              Not now
            </button>
            {why && (
              <span className="chat-proposal-why" role="alert">
                {why}
              </span>
            )}
          </div>
        ) : (
          <div className="chat-proposal-state">Waiting for someone in this conversation to create it</div>
        )
      ) : (
        <div className="chat-proposal-state" data-proposal-done>
          {account.state === "created" ? `Created by ${account.by ?? "someone"}` : `Not now, said ${account.by ?? "someone"}`}
          {account.at ? ` · ${when(account.at)}` : ""}
        </div>
      )}
    </div>
  );
}
