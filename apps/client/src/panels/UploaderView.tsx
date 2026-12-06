/**
 * Foundation's avatars (protocol avatars.ts; server avatars.ts): the uploader on the Character studio's left.
 *
 * Three parts, top to bottom (2026-12-05, Josh: "be clear that we are exporting it to a server database that is
 * updating them for foundation"):
 *
 *  1. **On this server.** How many avatars this server has, where it is, and that they are kept in its database
 *     and worn now by every Foundation connected to it; when the set last changed and who changed it. The tiles
 *     are what is wired in, each saying how it stands (on this server, or what it waits for: its stages, an
 *     Approve). Nothing here is pressed to publish: a finished, approved character wired in is on this server.
 *     **New avatar** starts one (characters/NewAvatar.tsx); **Wire in** draws a wire backwards out of the input.
 *  2. **Ship with the app.** Ship now and the timer copy this server's avatars into the app's own starter set on
 *     main (a release), with what a ship would take out shown first.
 *  3. **History.** The newest changes to this server's set, each with who and when.
 *
 * Everything on it is the server's (people can't write the board's `uploaders` map): the presses are routes
 * that need a person.
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import { boardMaps, entryStanding, UPLOAD_EVERY, UPLOADER_IN, type AvatarChange, type CharacterForm, type UploaderEntry, type UploaderState } from "@foundation/protocol";
import { getState, requestSnap, type PanelMeta } from "../state/store";
import { activeBoard, onBoardChange } from "../sync/board";
import { toast, useUi } from "../state/ui";
import { api, SERVER_NAME } from "../lib/api";
import { useFileSrc } from "../lib/fileSrc";
import { startAvatar } from "../lib/characterStudio";
import { beginGather } from "../shell/AgentLayer";
import { AVATAR_SETS, NewAvatar } from "../characters/NewAvatar";
import "./uploader.css";

const EMPTY: UploaderState = { entries: [], server: { count: 0, unwired: [] }, history: [], inMain: [] };
const board = () => activeBoard()?.boardId ?? "";

/** an uploader's state as the board has it, re-read when the server writes it */
export function useUploader(id: string): UploaderState {
  const key = useSyncExternalStore(
    (fn) => {
      let off = () => {};
      const watch = () => {
        off();
        const b = activeBoard();
        if (!b) return;
        const map = boardMaps(b.doc).uploaders;
        map.observe(fn);
        off = () => map.unobserve(fn);
      };
      watch();
      const offBoard = onBoardChange(() => (watch(), fn()));
      return () => (off(), offBoard());
    },
    () => {
      const b = activeBoard();
      const st = b ? boardMaps(b.doc).uploaders.get(id) : undefined;
      return st ? JSON.stringify(st) : "";
    },
  );
  // a card written before the server kept its set and history has neither yet: drawn empty until its next reading
  return useMemo(() => (key ? { ...EMPTY, ...(JSON.parse(key) as UploaderState) } : EMPTY), [key]);
}

/** where a tile stands, in a word or two, and its tone */
export function standing(e: UploaderEntry): { word: string; tone: "on" | "waits" | "leaves" } {
  const s = entryStanding(e);
  if (s === "removed") return { word: "Leaves the app at the next ship", tone: "leaves" };
  if (s === "waiting") return { word: e.why ? `Waiting: ${e.why}` : "Waiting", tone: "waits" };
  return { word: "On this server", tone: "on" };
}

const ago = (t: number) => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};
const at = (t: number) => new Date(t).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

/** a change, as a line: "archived Kiko", "shipped +Aoi, −Old with the app" */
export const changeWords = (c: AvatarChange) =>
  c.what === "added" ? `put ${c.name} on this server` : c.what === "back" ? `brought ${c.name} back` : c.what === "archived" ? `archived ${c.name}` : c.what === "removed" ? `took ${c.name}'s card off the grid` : `shipped ${c.name} with the app`;

function Still({ id, name, src }: { id: string; name: string; src?: string }) {
  const fetched = useFileSrc(src ? null : `/api/characters/${id}/files/thumb`, true, { width: 256 });
  const url = src ?? fetched;
  return url ? <img src={url} alt={name} draggable={false} loading="lazy" decoding="async" onError={(e) => (e.currentTarget.style.visibility = "hidden")} /> : <i aria-hidden>☺</i>;
}

function Tile({ e, viewer, still, onApprove }: { e: UploaderEntry; viewer: boolean; still?: string; onApprove?(e: UploaderEntry): void }) {
  const s = standing(e);
  const approvable = !viewer && e.wired && !e.onServer && e.ready && e.approval !== "approved" && e.panel;
  return (
    <li className={`up-tile is-${s.tone}`} data-up-entry={e.name} data-up-state={entryStanding(e)} data-up-on-server={e.onServer || undefined} data-up-shipped={e.shipped || undefined}>
      <button type="button" className="up-pic" onClick={() => e.panel && requestSnap({ kind: "object", id: e.panel })} data-tip={e.panel ? `Go to ${e.name}'s card` : undefined}>
        <Still id={e.id} name={e.name} src={still} />
      </button>
      <span className="up-words">
        <b>{e.name}</b>
        <span>{e.form === "mesh" ? "mesh avatar" : "3D"}</span>
      </span>
      <span className={`up-chip is-${s.tone}`} title={e.why && s.tone === "leaves" ? `${s.word}: ${e.why}` : s.word}>
        {s.word}
      </span>
      {e.wired && <span className="up-ship-fact">{e.shipped ? "Shipped with the app" : "Not shipped with the app yet"}</span>}
      {approvable && (
        <button type="button" className="f-pill is-accent up-approve" onClick={() => onApprove?.(e)}>
          Approve
        </button>
      )}
    </li>
  );
}

export interface UploaderCardProps {
  state: UploaderState;
  viewer: boolean;
  /** this server, as the app names it (`localhost:4410`) */
  server: string;
  /** the uploader's card and its input (absent on the design page: nothing is pressed there) */
  id?: string;
  port?: string;
  busy?: boolean;
  /** pictures by character id (the design page's stand-ins); otherwise each character's still from the server */
  stills?: Record<string, string>;
  /** the sets a New avatar can go into */
  sets?: readonly string[];
  /** the design page draws New avatar open */
  newOpen?: boolean;
  onUpload?(): void;
  onTimer?(every: number): void;
  onApprove?(e: UploaderEntry): void;
  onNewAvatar?(n: { name: string; form: CharacterForm; set: string }): Promise<unknown>;
}

/** the uploader from what it's given: the grid's (UploaderBody) and the design page's */
export function UploaderCard({ state: st, viewer, server, id, port, busy, stills, sets, newOpen, onUpload, onTimer, onApprove, onNewAvatar }: UploaderCardProps) {
  const wired = useMemo(() => st.entries.filter((e) => e.wired), [st.entries]);
  const leaving = useMemo(() => st.entries.filter((e) => !e.wired), [st.entries]);
  const groups = useMemo(() => {
    const out = new Map<string, UploaderEntry[]>();
    for (const e of wired) out.set(e.via ?? "Wired in", [...(out.get(e.via ?? "Wired in") ?? []), e]);
    return [...out];
  }, [wired]);
  const count = st.server.count;
  const waiting = wired.filter((e) => !e.onServer).length;
  const unshipped = wired.filter((e) => e.onServer && !e.shipped).length + st.server.unwired.filter((u) => !u.shipped).length;
  const running = Boolean(st.running) || Boolean(busy);
  const cannot = st.cannot;
  const last = st.last;
  const latest = st.history[0];
  const repo = /^([^/\s]+\/[^/\s]+) · /.exec(st.target ?? "")?.[1];
  return (
    <div className="up-body wheel-own" data-uploader data-up-avatars={count} data-up-running={running || undefined}>
      {/* 1. this server's avatars */}
      <section className="up-part up-server" data-up-server>
        <header className="up-head">
          <span className="up-kind">
            On this server · <i data-up-count>{count}</i> avatar{count === 1 ? "" : "s"}
          </span>
          <span className="up-where" data-up-where>
            {server}
          </span>
          <p className="up-lede">Kept in this server's database. Every Foundation connected to it wears them now.</p>
          <p className="up-how">Wire a character in and it is on this server once it is finished and approved. Take its wire off and it is archived here.</p>
          {latest && (
            <p className="up-changed" data-up-changed>
              Last changed {ago(latest.at)} by {latest.by}: {changeWords(latest)}
            </p>
          )}
        </header>
        <div className="up-actions">
          {!viewer && (onNewAvatar || id) && <NewAvatar sets={sets} open={newOpen} onStart={onNewAvatar ?? startAvatar} />}
          <span className="up-spacer" />
          {!viewer && id && port && (
            <button type="button" className="f-pill up-wire" onPointerDown={(e) => beginGather(e, id, port)} data-tip="Drag onto a character card, or let go over a section to wire in every character in it">
              ＋ Wire in
            </button>
          )}
        </div>
        {waiting > 0 && <p className="up-tally">{waiting} wired in, waiting</p>}
        {wired.length === 0 && st.server.unwired.length === 0 ? (
          <div className="up-empty">
            <span aria-hidden>☺</span>
            <p>Nothing is wired in. Drag a wire from a character card's output to here, or use Wire in and let go over a section of characters.</p>
          </div>
        ) : (
          <div className="up-groups">
            {groups.map(([via, list]) => (
              <section key={via} className="up-group" data-up-group={via}>
                <h4>
                  {via} <i>{list.length}</i>
                </h4>
                <ul className="up-grid">
                  {list.map((e) => (
                    <Tile key={e.id} e={e} viewer={viewer} still={stills?.[e.id]} onApprove={onApprove} />
                  ))}
                </ul>
              </section>
            ))}
            {st.server.unwired.length > 0 && (
              <p className="up-unwired" data-up-unwired>
                Also on this server, with no wire in here: {st.server.unwired.map((u) => u.name).join(", ")}.
              </p>
            )}
          </div>
        )}
      </section>

      {/* 2. shipping with the app: a separate press, with its own words */}
      <section className="up-part up-ship" data-up-ship>
        <h3 className="up-part-head">Ship with the app</h3>
        <p className="up-lede">
          Copies this server's avatars into the app's own starter set on {st.target ? <b>{st.target}</b> : "main"}, so a new install begins with them. This publishes a release.
        </p>
        <div className="up-actions">
          <button type="button" className="f-pill up-upload" disabled={viewer || running || Boolean(cannot) || !count} onClick={onUpload} data-up-upload data-tip={cannot ?? (unshipped || leaving.length ? `Ship ${count} avatars with the app: ${[unshipped && `${unshipped} new`, leaving.length && `${leaving.length} leaving`].filter(Boolean).join(", ")}` : "The app already ships these: a ship checks, and pushes only a change")}>
            {running ? "Shipping…" : "Ship now"}
          </button>
          <label className="up-timer">
            <span>Timer</span>
            <select value={st.every ?? 0} disabled={viewer || Boolean(cannot)} data-up-timer onChange={(e) => onTimer?.(Number(e.target.value))}>
              {UPLOAD_EVERY.map((o) => (
                <option key={o.ms} value={o.ms}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          {st.every && st.nextAt ? (
            <span className="up-next">
              next {at(st.nextAt)}
              {st.everyBy ? ` · set by ${st.everyBy}` : ""}
            </span>
          ) : null}
        </div>
        {cannot && <p className="up-note">{cannot}</p>}
        {last && (
          <p className={`up-last is-${last.outcome}`} data-up-last={last.outcome}>
            <span>{last.text}</span>
            <span className="up-when">
              {ago(last.at)} · {last.how === "timer" ? "timer" : last.by}
              {last.commit && (repo ? <a href={`https://github.com/${repo}/commit/${last.commit}`} target="_blank" rel="noreferrer">{last.commit.slice(0, 7)}</a> : <code>{last.commit.slice(0, 7)}</code>)}
            </span>
          </p>
        )}
        <p className="up-tally">
          {unshipped ? `${unshipped} not shipped yet` : "The app ships every avatar on this server"}
          {leaving.length ? ` · ${leaving.length} leaving` : ""}
        </p>
        {leaving.length > 0 && (
          <section className="up-group" data-up-group="Leaving">
            <h4>
              Leaving <i>{leaving.length}</i>
            </h4>
            <ul className="up-grid">
              {leaving.map((e) => (
                <Tile key={e.id} e={e} viewer={viewer} still={stills?.[e.id]} />
              ))}
            </ul>
          </section>
        )}
      </section>

      {/* 3. what changed, who and when */}
      <section className="up-part up-history" data-up-history>
        <h3 className="up-part-head">History</h3>
        {st.history.length === 0 ? (
          <p className="up-tally">Nothing has changed on this server since it began keeping a history.</p>
        ) : (
          <ol className="up-log">
            {st.history.map((c, i) => (
              <li key={`${c.at}-${i}`} data-up-change={c.what}>
                <span className="up-when">{ago(c.at)}</span>
                <span>
                  <b className={c.byKind === "agent" ? "is-agent" : undefined}>{c.by}</b> {changeWords(c)}
                  {c.detail ? <span className="up-why">: {c.detail}</span> : null}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

export function UploaderBody({ panel }: { panel: PanelMeta }) {
  const ui = useUi();
  const st = useUploader(panel.id);
  const [busy, setBusy] = useState(false);
  const port = panel.ports.find((p) => p.dir === "in" && p.name === UPLOADER_IN)?.id;
  // the sets a new avatar can join: each Characters section on this grid
  const found = Object.values(getState().allSections).flatMap((s) => /^characters\s*·\s*(.+)$/i.exec(s.name.trim())?.[1] ?? []);
  const sets = found.length ? [...new Set(found)] : AVATAR_SETS;
  const url = (rest: string) => `/api/boards/${encodeURIComponent(board())}/uploaders/${panel.id}${rest}`;
  const upload = () => {
    setBusy(true);
    void api(url("/upload"), { method: "POST", json: {} })
      .then(() => toast("Shipping this server's avatars with the app", "ok"))
      .catch((e) => toast((e as Error).message, "bad"))
      .finally(() => setBusy(false));
  };
  const timer = (every: number) =>
    void api<UploaderState>(url("/timer"), { method: "POST", json: { every } })
      .then(() => toast(every ? `Shipping with the app ${UPLOAD_EVERY.find((o) => o.ms === every)?.label.toLowerCase()}` : "Timer off", "ok"))
      .catch((e) => toast((e as Error).message, "bad"));
  const approve = (e: UploaderEntry) =>
    e.panel &&
    void api(`/api/boards/${encodeURIComponent(board())}/characters/${e.panel}/approval`, { method: "POST", json: { approval: "approved" } })
      .then(() => toast(`${e.name} approved: on this server`, "ok"))
      .catch((err) => toast((err as Error).message, "bad"));
  return <UploaderCard state={st} viewer={ui.role === "viewer"} server={SERVER_NAME} id={panel.id} port={port} busy={busy} sets={sets} onUpload={upload} onTimer={timer} onApprove={approve} />;
}
