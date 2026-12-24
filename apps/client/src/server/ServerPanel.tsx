/**
 * The server selector's panel (DESIGN §5 "Server switch"; Josh, 2026-12-23: "too much information, and not enough
 * detail, icons and diagrams … no indication of the grids on the server or where it is … cluttered"). The choice comes
 * first and everything else is one step behind it:
 *  - **the list** (ServerMap.tsx): every server by name, where it is, whether it answers and how many grids this
 *    person has there, with the one thing to do on each row (Use, Start);
 *  - **one server**: the way to it drawn, its grids by name, then its address and facts folded; for this computer's
 *    also how it starts, and the way to
 *  - **Share on your network** (ServerAbout.tsx `NetworkSectionView`);
 *  - **Add a server**, by address and the name to know it by.
 * Presentational: ServerSwitch.tsx owns the calls, #/design shows every state.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ErrorCard } from "../components/ErrorCard";
import { SpaceGlyph } from "../shell/SpaceGlyph";
import { ChevronGlyph } from "../shell/SpaceGlyph";
import { PlusGlyph, WifiGlyph } from "../shell/glyphs";
import { NetworkSectionView, ServerFacts, type NetworkSectionProps } from "./ServerAbout";
import { ServerMap, ServerRoute, StateDot } from "./ServerMap";
import type { ServerInfo } from "./info";
import { startHelp, type LocalKind } from "./model";
import { DOWN_HELP, gridCount, rowLine, type ServerRow } from "./servers";
import { serverOlder } from "./where";
import { CLIENT_DESCRIBE } from "../lib/version";

export type ServerPage = { at: "list" } | { at: "server"; id: string } | { at: "network" } | { at: "add" };

export interface ServerPanelProps {
  page: ServerPage;
  onPage?: (p: ServerPage) => void;
  rows: ServerRow[];
  onUse?: (r: ServerRow) => void;
  onLookAgain?: () => void;
  onForget?: (r: ServerRow) => void;

  /** this computer's server: the desktop app starts and stops it */
  desktop: boolean;
  /** this app started it, now or on an earlier run: it can stop it */
  localOurs: boolean;
  kind: LocalKind;
  /** this build carries its own server (not `tauri dev`) */
  builtIn: boolean;
  runningKind?: LocalKind | null;
  folder: string;
  /** why starting failed, in the server's or the app's own words */
  message?: string | null;
  /** this computer runs Windows (the way out of a reserved port is Windows's); #/design pins it */
  windows?: boolean;
  onDismissError?: () => void;
  onStart?: () => void;
  onStop?: () => void;
  onRestart?: () => void;
  onKind?: (k: LocalKind) => void;
  onFolder?: (v: string) => void;

  add: { url: string; name: string };
  addError?: string | null;
  onAdd?: (d: { url: string; name: string }) => void;
  onAdded?: () => void;

  /** what the server in use says it is (GET /api/server); none: it isn't answering, or not asked yet */
  info?: ServerInfo | null;
  network?: Omit<NetworkSectionProps, "info"> | null;
  /** the app's own version, to tell an older server by; #/design pins it */
  app?: string | null;
  now?: number;
}

const WINDOWS = typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent);
const KIND_WORD: Record<LocalKind, string> = { builtIn: "Built in", checkout: "From a checkout" };

export function ServerPanelView(p: ServerPanelProps) {
  const root = useRef<HTMLDivElement>(null);
  const was = useRef(p.page);
  // the keyboard goes with the page: into it at Back, and home to the row it left
  useEffect(() => {
    const from = was.current;
    was.current = p.page;
    if (from === p.page || !root.current?.contains(document.activeElement ?? null) && document.activeElement !== document.body) return;
    const go =
      p.page.at === "list"
        ? root.current?.querySelector<HTMLElement>(from.at === "server" ? `[data-server="${CSS.escape(from.id)}"] .server-item-open` : ".server-add")
        : root.current?.querySelector<HTMLElement>(p.page.at === "add" ? "input" : ".server-back");
    go?.focus({ preventScroll: true });
  }, [p.page]);

  const row = p.page.at === "server" ? p.rows.find((r) => r.id === (p.page as { id: string }).id) : undefined;
  const list = () => p.onPage?.({ at: "list" });
  return (
    <div ref={root} className="server-page" data-page={row ? "server" : p.page.at}>
      {p.page.at === "network" && p.info?.network && p.network ? (
        <>
          <PageHead title="Share on your network" back="This computer" onBack={() => p.onPage?.({ at: "server", id: p.rows.find((r) => r.inUse)?.id ?? "here" })} />
          <NetworkSectionView info={p.info} {...p.network} now={p.now} />
        </>
      ) : p.page.at === "add" ? (
        <>
          <PageHead title="Add a server" back="Servers" onBack={list} />
          <AddServer {...p} />
        </>
      ) : row ? (
        <>
          <PageHead title={row.name} back="Servers" onBack={list} />
          <OneServer key={row.id} {...p} row={row} />
        </>
      ) : (
        <>
          <h2 className="server-title">Servers</h2>
          <ServerMap rows={p.rows} onOpen={(id) => p.onPage?.({ at: "server", id })} action={(r) => <RowAction row={r} {...p} />} />
          <button type="button" className="server-add" onClick={() => p.onPage?.({ at: "add" })}>
            <PlusGlyph /> Add a server
          </button>
        </>
      )}
    </div>
  );
}

function PageHead({ title, back, onBack }: { title: string; back: string; onBack?: () => void }) {
  return (
    <header className="server-head">
      <button type="button" className="server-back" onClick={onBack} aria-label={`Back to ${back}`} data-tip={back}>
        <ChevronGlyph />
      </button>
      <h2 className="server-title">{title}</h2>
    </header>
  );
}

/** the one thing to do with a server from the list */
function RowAction({ row, desktop, onUse, onStart }: { row: ServerRow } & Pick<ServerPanelProps, "desktop" | "onUse" | "onStart">) {
  if (row.inUse && row.state !== "stopped" && row.state !== "failed" && row.state !== "starting") return <span className="server-switch-tag">In use</span>;
  if (row.state === "up")
    return (
      <button type="button" className="f-pill server-item-do" onClick={() => onUse?.(row)} aria-label={`Use ${row.name}`}>
        Use
      </button>
    );
  if (row.id === "here" && desktop && (row.state === "stopped" || row.state === "failed"))
    return (
      <button type="button" className="f-pill server-item-do" onClick={onStart} aria-label="Start this computer’s server">
        {row.state === "failed" ? "Try again" : "Start"}
      </button>
    );
  return null;
}

const FEW = 6;

function Grids({ row }: { row: ServerRow }) {
  const [all, setAll] = useState(false);
  const g = row.grids;
  if (row.state !== "up") return null;
  if (g.say === "asking") return <p className="server-switch-hint">Asking for its grids…</p>;
  if (g.say === "sign-in") return <p className="server-switch-lede">{row.inUse ? "Sign in to see its grids. A server shows them only to people signed in." : "You aren’t signed in there. It shows its grids once you are."}</p>;
  if (g.say === "unsaid") return <p className="server-switch-lede">It answers, but didn’t say which grids it has.</p>;
  const shown = all ? g.grids : g.grids.slice(0, FEW);
  return (
    <section className="server-grids" aria-label="Its grids">
      <h3>{gridCount(g.grids.length)}</h3>
      {shown.length > 0 && (
        <ul>
          {shown.map((b) => (
            <li key={b.id}>
              <SpaceGlyph space={{ id: b.id, kind: b.kind, app: b.app }} size={14} />
              <span title={b.name}>{b.name}</span>
              {b.role === "viewer" && <small>View only</small>}
            </li>
          ))}
        </ul>
      )}
      {g.grids.length > shown.length && (
        <button type="button" className="server-grids-more" onClick={() => setAll(true)}>
          {g.grids.length - shown.length} more
        </button>
      )}
    </section>
  );
}

function Fold({ title, word, children }: { title: string; word?: string; children: ReactNode }) {
  return (
    <details className="server-fold">
      <summary>
        <span>{title}</span>
        {word && <small>{word}</small>}
        <ChevronGlyph />
      </summary>
      <div className="server-fold-in">{children}</div>
    </details>
  );
}

function OneServer(p: ServerPanelProps & { row: ServerRow }) {
  const { row } = p;
  const here = row.id === "here";
  const info = row.inUse ? p.info : null;
  const running = here && (row.state === "up" || row.state === "checking");
  const older = info ? serverOlder(info.build, p.app === undefined ? CLIENT_DESCRIBE : p.app) : null;
  const starting = row.state === "starting";
  const help = p.message ? startHelp(p.message, p.windows ?? WINDOWS) : null;
  return (
    <>
      <ServerRoute row={row} />
      <p className="server-now">
        {row.state !== "you" && <StateDot state={row.state} />}
        {row.state === "up" ? (row.inUse ? "Connected" : "Ready to use") : rowLine(row)}
        {row.inUse && row.state === "up" && <span className="server-switch-tag">In use</span>}
      </p>

      {row.state === "down" && <p className="server-switch-lede">{DOWN_HELP[row.place]}</p>}
      {row.state === "nogrids" && <p className="server-switch-lede">It keeps conversations only, so there is nothing to open here yet.</p>}
      {(row.state === "stopped" || row.state === "you") && <p className="server-switch-lede">{p.desktop ? "Start Foundation’s own server here. Your grids stay on this computer." : "Start one in a Foundation checkout with "}{!p.desktop && <code>npm run dev</code>}{!p.desktop && "."}</p>}
      {row.state === "failed" && p.message && <ErrorCard message={p.message} {...(help ?? {})} onDismiss={p.onDismissError} />}
      {older && (
        <p className="server-about-older" role="status" data-older>
          <span>{older.words}</span>
          {here && p.localOurs ? (
            <button type="button" className="f-pill" onClick={p.onRestart}>
              Restart it
            </button>
          ) : (
            <span>Stop and start it where it runs.</span>
          )}
        </p>
      )}

      <Grids row={row} />

      {row.state === "up" && !row.inUse && (
        <button type="button" className="f-pill is-accent server-do" onClick={() => p.onUse?.(row)}>
          {row.grids.say === "sign-in" ? "Use it and sign in" : "Use this server"}
        </button>
      )}
      {row.state === "down" && (
        <div className="server-switch-actions">
          <button type="button" className="f-pill" onClick={p.onLookAgain}>
            Try again
          </button>
          {!row.inUse && (
            <button type="button" className="f-pill" onClick={() => p.onUse?.(row)} data-tip="Point Foundation at it now; it connects when the server answers">
              Use it anyway
            </button>
          )}
        </div>
      )}
      {here && p.desktop && (row.state === "stopped" || row.state === "failed" || starting) && (
        <button type="button" className="f-pill is-accent server-do" onClick={p.onStart} disabled={starting} aria-busy={starting || undefined}>
          {starting ? "Starting…" : row.state === "failed" ? "Try again" : "Start the server"}
        </button>
      )}

      <div className="server-folds">
        {info?.network && p.network && (
          <button type="button" className="server-fold-go" onClick={() => p.onPage?.({ at: "network" })} data-server-network>
            <WifiGlyph />
            <span>Share on your network</span>
            <small>{info.network.on || info.network.wide ? "On" : "Off"}</small>
            <ChevronGlyph />
          </button>
        )}
        {here && p.desktop && (
          <Fold title="How it runs" word={KIND_WORD[running ? (p.runningKind ?? p.kind) : p.kind]}>
            {running ? (
              p.localOurs ? (
                <div className="server-switch-actions">
                  <button type="button" className="f-pill" onClick={p.onRestart} data-tip="Stop it and start it again: it runs the code that's there now (after an update, say)">
                    Restart
                  </button>
                  <button type="button" className="f-pill" onClick={p.onStop}>
                    Stop
                  </button>
                </div>
              ) : (
                <p className="server-switch-hint">It was started outside this app, so it is stopped there too.</p>
              )
            ) : (
              <>
                {p.builtIn && (
                  <div className="server-switch-kinds" role="radiogroup" aria-label="Which server to start">
                    {(["builtIn", "checkout"] as const).map((k) => (
                      <button key={k} type="button" role="radio" aria-checked={p.kind === k} className="f-pill server-switch-kind" disabled={starting} onClick={() => p.onKind?.(k)}>
                        {KIND_WORD[k]}
                      </button>
                    ))}
                  </div>
                )}
                {p.kind === "checkout" ? (
                  <label className="server-field">
                    Checkout folder
                    <input className="f-input server-switch-field" value={p.folder} spellCheck={false} aria-label="Foundation checkout folder" disabled={starting} onChange={(e) => p.onFolder?.(e.target.value)} />
                  </label>
                ) : (
                  <p className="server-switch-hint">It comes with the app: nothing else to install.</p>
                )}
              </>
            )}
          </Fold>
        )}
        <Fold title="Details">
          <ServerFacts row={row} info={info} now={p.now} />
          {row.added && !row.inUse && (
            <button type="button" className="f-pill server-forget" onClick={() => p.onForget?.(row)}>
              Take off this list
            </button>
          )}
        </Fold>
      </div>
    </>
  );
}

function AddServer(p: ServerPanelProps) {
  return (
    <form
      className="server-form"
      onSubmit={(e) => {
        e.preventDefault();
        p.onAdded?.();
      }}
    >
      <label className="server-field">
        Address
        <input
          className="f-input server-switch-field"
          value={p.add.url}
          placeholder="foundation.example.com"
          spellCheck={false}
          autoCapitalize="none"
          inputMode="url"
          aria-invalid={p.addError ? true : undefined}
          aria-describedby={p.addError ? "server-add-error" : undefined}
          onChange={(e) => p.onAdd?.({ ...p.add, url: e.target.value })}
        />
      </label>
      {p.addError && (
        <p className="server-switch-error" role="alert" id="server-add-error">
          {p.addError}
        </p>
      )}
      <label className="server-field">
        Name, if you like
        <input className="f-input server-switch-field is-words" value={p.add.name} placeholder="Workshop" maxLength={60} onChange={(e) => p.onAdd?.({ ...p.add, name: e.target.value })} />
      </label>
      <button type="submit" className="f-pill is-accent server-do" disabled={!p.add.url.trim()}>
        Look for it
      </button>
    </form>
  );
}
