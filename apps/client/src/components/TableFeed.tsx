/**
 * Where a table's rows come from (2026-12-10, Josh: "I like that there is meta data on the tables when it's pulling
 * that out, let's make that a higher level feature of a table that it's able to show how it's pulling information
 * and the live connection that it has"). Before, the fed table's lens (2026-11-24).
 *
 * A strip under the table's name, on every table whose rows came from somewhere:
 *   - wired (live): a dot in its state, "Live from <card> · <its list>", how many rows passed, when they came, how it
 *     keeps up (a connector every minute, an app's page on Refresh, a table or a node as it changes) and, for a page,
 *     Refresh; then the lens a person sets, which rows (a filter) and which columns. The server refills the table
 *     from it (apps/server/src/flows.ts); the lens is the table's own, so ⌘Z takes a change back.
 *   - its wire came off: it says so, and that it keeps its last rows.
 *   - copied (TableDoc.copiedFrom): a hollow dot, "Copied from <page or card>", who copied it and when, and that it
 *     won't follow its source.
 * neuron/ shows the same source (tableSource).
 */

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { boardMaps, pageInBrowser, TABLE_PORT, uid, type FlowState, type LinkDoc } from "@foundation/protocol";
import { api } from "../lib/api";
import { toast } from "../state/ui";
import { openExternal } from "../utils/media";
import { getState, setTableFeed, subscribe, type TableMeta } from "../state/store";
import { useActiveBoard } from "../shell/Presence";
import { endPanel } from "../shell/ports";
import { since } from "../cad/feedWords";

/** the clock, slowly: "3 min ago" stays true while the table is looked at */
function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

const linksOf = () => getState().links;

function useFlow(tableId: string): FlowState | undefined {
  const board = useActiveBoard();
  const sub = useCallback(
    (fn: () => void) => {
      if (!board) return () => {};
      const m = boardMaps(board.doc).flows;
      const on = (e: { keysChanged: Set<string> }) => e.keysChanged.has(tableId) && fn();
      m.observe(on);
      return () => m.unobserve(on);
    },
    [board, tableId],
  );
  return useSyncExternalStore(sub, () => (board ? boardMaps(board.doc).flows.get(tableId) : undefined));
}

/** how a table's source keeps it up to date, in words, and whether a person can read it again now */
export interface TableSource {
  kind: "live" | "unfed" | "copied";
  /** the card (or page) it comes from, and the list on that card */
  from: string;
  list?: string;
  /** the card on this grid, when there is one */
  card?: string;
  url?: string;
  /** "read every minute", "read when refreshed", "follows it as it changes" */
  keeps?: string;
  /** a page's rows are read again on a press */
  refresh?: boolean;
  by?: string;
  at?: number;
}

/** where a table's rows come from, from its wire (live) or what it says it was copied from */
export function tableSource(table: TableMeta, feed: LinkDoc | undefined, flow: FlowState | undefined): TableSource | null {
  const st = getState();
  if (feed) {
    const card = endPanel(feed.from.panel);
    const name = card?.name ?? st.tables[feed.from.panel]?.name ?? st.notes[feed.from.panel]?.name ?? flow?.from ?? "a card";
    const port = card?.ports?.find((p) => p.id === feed.from.port);
    const page = card ? pageInBrowser(card) : false;
    const keeps = card?.panel === "connector" ? "read every minute" : page ? "read when refreshed" : card?.panel === "machine" ? "read as the machine writes it" : "follows it as it changes";
    return { kind: "live", from: name, list: port && port.name !== "out" && port.name !== name ? port.name : undefined, card: feed.from.panel, url: page ? card?.url : undefined, keeps, refresh: page && Boolean(port?.outlet) };
  }
  if (flow?.status === "unfed") return { kind: "unfed", from: flow.from ?? "its source" };
  if (table.copiedFrom) return { kind: "copied", from: table.copiedFrom.label, card: table.copiedFrom.card, url: table.copiedFrom.url, by: table.copiedFrom.by, at: table.copiedFrom.at };
  return null;
}

/** a table's source as the neuron view's ledger says it: what it is, how it keeps up, when its rows came */
export function useTableSource(tableId: string | undefined): Array<[string, string]> {
  const links = useSyncExternalStore(subscribe, linksOf);
  const tables = useSyncExternalStore(subscribe, () => getState().tables);
  const flow = useFlow(tableId ?? "");
  const now = useMinute();
  const table = tableId ? tables[tableId] : undefined;
  if (!table) return [];
  const feed = Object.values(links)
    .filter((l) => l.to.panel === table.id && l.to.port === TABLE_PORT)
    .pop();
  const src = tableSource(table, feed, flow);
  if (!src) return [];
  const from = `${src.from}${src.list ? ` · ${src.list}` : ""}`;
  const at = src.kind === "copied" ? src.at : flow && (flow.status === "ok" || flow.status === "error") ? flow.at : undefined;
  return [
    ["Source", src.kind === "live" ? `Live from ${from}` : src.kind === "copied" ? `Copied from ${from}${src.by ? ` by ${src.by}` : ""}` : `Was fed by ${from}`],
    ...(src.kind === "live" && src.keeps ? ([["Keeps up", src.keeps[0].toUpperCase() + src.keeps.slice(1)]] as Array<[string, string]>) : []),
    ...(src.kind === "copied" ? ([["Keeps up", "No: a copy"]] as Array<[string, string]>) : []),
    ...(src.kind === "live" && flow?.status === "ok" ? ([["Rows", `${flow.rows ?? 0} of ${flow.total ?? 0}`]] as Array<[string, string]>) : []),
    ...(at ? ([[src.kind === "copied" ? "Copied" : "Last read", since(at, Math.max(now, at))]] as Array<[string, string]>) : []),
  ];
}

export function TableFeed({ table }: { table: TableMeta }) {
  const links = useSyncExternalStore(subscribe, linksOf);
  const flow = useFlow(table.id);
  const now = useMinute();
  const board = useActiveBoard();
  const feed = Object.values(links)
    .filter((l) => l.to.panel === table.id && l.to.port === TABLE_PORT)
    .pop();
  const [filter, setFilter] = useState(table.feed?.filter ?? "");
  const [columns, setColumns] = useState(table.feed?.columns ?? "");
  const [seen, setSeen] = useState(table.feed);
  const [reading, setReading] = useState(false);
  // someone else (or an undo) changed the lens: show theirs
  if (seen !== table.feed) {
    setSeen(table.feed);
    setFilter(table.feed?.filter ?? "");
    setColumns(table.feed?.columns ?? "");
  }
  const src = tableSource(table, feed, flow);
  if (!src) return null;
  const commit = () => setTableFeed(table.id, { ...table.feed, filter, columns });
  const refresh = async () => {
    if (!src.card || reading) return;
    setReading(true);
    try {
      await api(`/api/boards/${encodeURIComponent(board?.boardId ?? "company")}/tools/refresh_outlets`, { method: "POST", json: { card: src.card, request_id: uid("rf") } });
    } catch (e) {
      toast((e as Error).message, "bad");
    } finally {
      setReading(false);
    }
  };
  const tone = src.kind === "copied" ? "copied" : src.kind === "unfed" || !flow || flow.status === "waiting" ? "idle" : flow.status === "working" || reading ? "working" : flow.status === "error" ? "bad" : "ok";
  const count = src.kind === "live" && flow?.status === "ok" ? `${flow.rows ?? 0} of ${flow.total ?? 0} rows` : null;
  // when its rows last came: from the server's word (live), or when they were copied
  const at = src.kind === "copied" ? src.at : feed && flow && (flow.status === "ok" || flow.status === "error") ? flow.at : undefined;
  const when = at ? since(at, Math.max(now, at)) : null;
  const named = (
    <>
      {src.url ? (
        <a href={src.url} onClick={(e) => (e.preventDefault(), void openExternal(src.url!))} data-tip={src.url}>
          {src.from}
        </a>
      ) : (
        <b>{src.from}</b>
      )}
      {src.list && <span className="table-feed-list"> · {src.list}</span>}
    </>
  );
  const field = (label: string, value: string, set: (v: string) => void, placeholder: string, attr: string) => (
    <label>
      <span>{label}</span>
      <input
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        {...{ [attr]: "" }}
        onChange={(e) => set(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") commit();
        }}
      />
    </label>
  );
  return (
    <div className={`table-feed is-${tone}`} data-table-feed={table.id} data-table-source={src.kind} onPointerDown={(e) => e.stopPropagation()}>
      <span className="table-feed-say">
        <span className="table-feed-dot" aria-hidden />
        <span className="table-feed-what">
          {src.kind === "live" ? (
            tone === "working" ? (
              <>Reading {named}…</>
            ) : tone === "bad" ? (
              <>
                {named}: {flow?.error ?? "failed"}
              </>
            ) : tone === "idle" ? (
              <>Waiting for {named}: nothing has arrived yet</>
            ) : (
              <>
                <em className="table-feed-live">Live</em> from {named}
              </>
            )
          ) : src.kind === "unfed" ? (
            <>No longer fed: its wire from {named} came off. It keeps its last rows.</>
          ) : (
            <>
              Copied from {named}
              {src.by ? <> by {src.by}</> : null}
            </>
          )}
        </span>
        {count && (
          <span className="table-feed-count" data-feed-count>
            {count}
          </span>
        )}
        {when && at && (
          <time className="table-feed-when" data-feed-when dateTime={new Date(at).toISOString()} title={new Date(at).toLocaleString()}>
            {when}
          </time>
        )}
        {src.refresh && (
          <button type="button" className="table-feed-refresh" onClick={() => void refresh()} disabled={reading} data-tip="Read the page again now" data-feed-refresh>
            ↻
          </button>
        )}
      </span>
      {src.kind !== "unfed" && <span className="table-feed-keeps">{src.kind === "copied" ? "A copy: it won't follow its source." : `It ${src.keeps}.`}</span>}
      {feed && (
        <span className="table-feed-lens">
          {field("Rows where", filter, setFilter, "itemsOpen > 0; stage ~ test", "data-feed-filter")}
          {field("Columns", columns, setColumns, "every column", "data-feed-columns")}
        </span>
      )}
    </div>
  );
}
