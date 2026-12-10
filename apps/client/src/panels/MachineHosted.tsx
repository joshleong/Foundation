/**
 * A machine that hosts one of the company's apps (2026-12-09; the server is hostedapps.ts, the architecture
 * docs/hosted-apps.md). Its card keeps the machine's own head and terminal, and adds what only it has:
 *
 *   Not started   the app's name, what Start will do (copy it in, set it up, serve it on its port) and the lists
 *                 it gives and takes; Start is the person's press, as on any machine.
 *   Running       one strip: the app's state (preparing, starting, serving), each list it gives with Pull into
 *                 a table (or the table it feeds), each list it takes with the table wired into it and what was
 *                 last sent.
 *
 * The page the app serves is a card of its own beside it (a link card that follows the machine's port).
 */

import { useEffect, useState, useSyncExternalStore } from "react";
import { hostedOutlet, TABLE_PORT, type HostedList, type MachineHosted, type MachineState } from "@foundation/protocol";
import { addLink, getState, removeLink, subscribe, type PanelMeta } from "../state/store";
import { api } from "../lib/api";
import { activeBoard } from "../sync/board";
import { toast } from "../state/ui";
import { ago, useNow } from "./MachineViewBits";
import { ErrorCard } from "../components/ErrorCard";

const board = () => activeBoard()?.boardId ?? "company";

/** a recipe as the menu shows it (GET /api/hosted) */
export interface HostedMenuApp {
  name: string;
  title: string;
  about: string | null;
  sibling: string | null;
  image: string;
  port: number;
  out: HostedList[];
  in: HostedList[];
}

/** the recipes this server can host, read when the menu opens (null while reading) */
export function useHostedApps(open: boolean): { apps: HostedMenuApp[] | null; refused: number } {
  const [got, setGot] = useState<{ apps: HostedMenuApp[] | null; refused: number }>({ apps: null, refused: 0 });
  useEffect(() => {
    if (!open) return;
    let stop = false;
    api<{ apps: HostedMenuApp[]; refused: unknown[] }>("/api/hosted")
      .then((r) => !stop && setGot({ apps: r.apps, refused: r.refused.length }))
      .catch(() => !stop && setGot({ apps: [], refused: 0 }));
    return () => {
      stop = true;
    };
  }, [open]);
  return got;
}

/** a person lays a recipe in a section: its machine (not started) and its page (POST …/machines/hosted) */
export async function hostApp(sectionId: string, app: string) {
  try {
    await api(`/api/boards/${encodeURIComponent(board())}/machines/hosted`, { method: "POST", json: { section: sectionId, app, request_id: `host_${Date.now().toString(36)}` } });
  } catch (e) {
    toast((e as Error).message, "bad");
  }
}

const STATE_WORD: Record<MachineHosted["state"], string> = { ready: "Not started", building: "Preparing", starting: "Starting", serving: "Serving", error: "Stopped by an error" };
const tone = (s: MachineHosted["state"]) => (s === "serving" ? "ok" : s === "error" ? "bad" : s === "ready" ? "idle" : "warn");

/** what Start will do, before it is pressed. Also drawn on #/design. */
export function HostedStart({ m, h, engine, viewer, busy, onStart }: { m: Pick<MachineState, "image" | "detail">; h: MachineHosted; engine?: string; viewer: boolean; busy?: boolean; onStart?: () => void }) {
  return (
    <div className="machine-well machine-hero machine-hosted-start">
      <div className="machine-hero-title">{h.title}</div>
      <div className="machine-hero-lede">
        Start copies {h.title} into a machine from {m.image ?? "its image"}, sets it up once and serves it on port {h.port}. Its page opens beside this card.
      </div>
      {h.state === "error" && h.detail && <ErrorCard message={h.detail} />}
      {viewer ? (
        <div className="machine-note">View only: someone who can edit this grid starts it.</div>
      ) : (
        <button className="f-pill is-accent machine-hero-button" disabled={busy} onClick={onStart}>
          {busy ? "Starting…" : `Start ${h.title}${engine ? ` on ${engine}` : ""}`}
        </button>
      )}
    </div>
  );
}

interface Wired {
  link: string;
  name: string;
}

/** the strip on a running hosted machine: its state, its lists out and in */
export function HostedStrip({ panel, viewer }: { panel: PanelMeta; viewer: boolean }) {
  const h = panel.machine!.hosted!;
  const links = useSyncExternalStore(subscribe, () => getState().links);
  const tables = useSyncExternalStore(subscribe, () => getState().tables);
  const [lists, setLists] = useState<{ out: HostedList[]; in: HostedList[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const now = useNow(Boolean(h.sent), 5000);
  useEffect(() => {
    let stop = false;
    api<{ apps: Array<{ name: string; out: HostedList[]; in: HostedList[] }> }>("/api/hosted")
      .then((r) => {
        const a = r.apps.find((x) => x.name === h.app);
        if (!stop && a) setLists({ out: a.out, in: a.in });
      })
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [h.app]);
  const all = Object.values(links);
  const pulled = (name: string): Wired[] => {
    const port = panel.ports.find((p) => p.dir === "out" && p.outlet === hostedOutlet(name));
    if (!port) return [];
    return all.filter((l) => l.from.panel === panel.id && l.from.port === port.id && tables[l.to.panel]).map((l) => ({ link: l.id, name: tables[l.to.panel].name }));
  };
  const wiredIn = (name: string): Wired[] => {
    const port = panel.ports.find((p) => p.dir === "in" && p.inlet === name);
    if (!port) return [];
    return all.filter((l) => l.to.panel === panel.id && l.to.port === port.id).map((l) => ({ link: l.id, name: tables[l.from.panel]?.name ?? "a card" }));
  };
  const pull = async (name: string) => {
    setBusy(name);
    try {
      await api(`/api/boards/${encodeURIComponent(board())}/tools/pull_outlet`, { method: "POST", json: { card: panel.id, outlet: hostedOutlet(name), request_id: `pull_${Date.now().toString(36)}` } });
    } catch (e) {
      toast((e as Error).message, "bad");
    } finally {
      setBusy(null);
    }
  };
  const wire = (name: string, table: string) => {
    const port = panel.ports.find((p) => p.dir === "in" && p.inlet === name);
    if (!port || !table) return;
    // one table feeds a list: a new one takes the old one's place
    for (const w of wiredIn(name)) removeLink(w.link);
    addLink({ from: { panel: table, port: TABLE_PORT }, to: { panel: panel.id, port: port.id }, label: name });
  };
  return (
    <HostedLines
      h={h}
      lists={lists}
      now={now}
      viewer={viewer}
      busy={busy}
      pulled={pulled}
      wiredIn={wiredIn}
      tables={Object.values(tables).map((t) => ({ id: t.id, name: t.name }))}
      onPull={(n) => void pull(n)}
      onWire={wire}
      onUnwire={removeLink}
    />
  );
}

/** the strip from plain values. Also drawn on #/design. */
export function HostedLines({
  h,
  lists,
  now,
  viewer,
  busy,
  pulled,
  wiredIn,
  tables,
  onPull,
  onWire,
  onUnwire,
}: {
  h: MachineHosted;
  lists: { out: HostedList[]; in: HostedList[] } | null;
  now: number;
  viewer: boolean;
  busy?: string | null;
  pulled(name: string): Wired[];
  wiredIn(name: string): Wired[];
  tables: Array<{ id: string; name: string }>;
  onPull?(name: string): void;
  onWire?(name: string, table: string): void;
  onUnwire?(link: string): void;
}) {
  const t = tone(h.state);
  const ends = (list: Wired[]) =>
    list.map((e) => (
      <span key={e.link} className="machine-io-end">
        {e.name}
        {!viewer && onUnwire && (
          <button className="machine-io-x" aria-label={`Unwire ${e.name}`} data-tip="Take this wire off" onClick={() => onUnwire(e.link)}>
            ×
          </button>
        )}
      </span>
    ));
  const serving = h.state === "serving";
  return (
    <div className="machine-io machine-hosted" onPointerDown={(e) => e.stopPropagation()}>
      <div className="machine-io-row">
        <span className="machine-io-dir">App</span>
        <span className={`machine-state is-${t}`}>
          <span className={`f-dot${t === "idle" ? "" : ` is-${t}`}${h.state === "building" || h.state === "starting" ? " is-live" : ""}`} />
          {STATE_WORD[h.state]}
        </span>
        <span className={`machine-io-value${serving ? "" : " is-none"}`} data-tip={h.detail}>
          {serving ? `${h.title} on port ${h.port}` : h.detail ?? ""}
        </span>
      </div>
      {lists?.out.map((l) => {
        const to = pulled(l.name);
        return (
          <div key={`out-${l.name}`} className="machine-io-row" data-hosted-out={l.name}>
            <span className="machine-io-dir">Out →</span>
            <span className="machine-io-ends">
              <code className="machine-hosted-list">{l.name}</code>
              {ends(to)}
              {!viewer && !to.length && (
                <button className="machine-chip" disabled={!serving || busy === l.name} onClick={() => onPull?.(l.name)} data-tip={serving ? `A table beside it, fed by ${l.file}` : "Once it serves"}>
                  {busy === l.name ? "Pulling…" : "Pull into a table"}
                </button>
              )}
            </span>
            <span className="machine-io-value is-none" data-tip={l.about}>
              {l.about ?? l.file}
            </span>
          </div>
        );
      })}
      {lists?.in.map((l) => {
        const from = wiredIn(l.name);
        const sent = h.sent?.list === l.name ? h.sent : undefined;
        return (
          <div key={`in-${l.name}`} className="machine-io-row" data-hosted-in={l.name}>
            <span className="machine-io-dir">In ←</span>
            <span className="machine-io-ends">
              <code className="machine-hosted-list">{l.name}</code>
              {ends(from)}
              {!viewer && tables.length > 0 && (
                <select className="machine-io-pick" value="" aria-label={`Wire a table into ${l.name}`} onChange={(e) => onWire?.(l.name, e.target.value)} onKeyDown={(e) => e.stopPropagation()}>
                  <option value="">{from.length ? "Change…" : "Wire a table…"}</option>
                  {tables.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              )}
            </span>
            <span className={`machine-io-value${sent ? "" : " is-none"}${sent && !sent.ok ? " is-bad" : ""}`} data-tip={sent?.said ?? l.about}>
              {sent ? `${sent.rows} row${sent.rows === 1 ? "" : "s"} sent${sent.said ? ` · ${sent.said}` : ""}` : from.length ? "sent when its rows change" : (l.about ?? l.file)}
            </span>
            {sent && <span className="machine-io-when">{ago(sent.at, now)}</span>}
          </div>
        );
      })}
    </div>
  );
}
