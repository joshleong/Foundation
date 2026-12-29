/**
 * The server switch (SPEC §3 "The server switch"): a pill that names the server this app uses, with a dot for whether
 * it answers, and the selector it opens (ServerPanel.tsx): the servers as a map, then one server's own page.
 * Signed in, it sits right of Settings in the side menu's foot and opens in the menu's own flow; before sign-in it
 * keeps the bottom-right corner, over everything, since it can be what lets a person sign in.
 *
 * This file owns the calls: whether the server in use answers, what the others say (look.ts), starting and stopping
 * this computer's (the desktop app, src-tauri/src/local_server.rs; one a person started and didn't stop starts again
 * when the app next opens), and pointing the app at another (it reloads there, to sign in if need be).
 * `ServerSwitchView` is presentational for `#/design`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { springs } from "@foundation/ui";
import { BEARER, SERVER, chooseServer, sessionAt } from "../lib/api";
import { useConfirmedGrids } from "../lib/grids";
import { inDesktop } from "../update/updater";
import { useUi } from "../state/ui";
import { RESTART_EVENT, answers, localStatus, startLocal, stopLocal } from "./desktop";
import { FOLDER_DEFAULT, LOCAL_SERVER, initialKind, isAbsoluteFolder, isLocalServer, pillState, serverOrigin, startsAtLaunch, type LocalKind, type LocalPhase, type Reach } from "./model";
import { takeServerPanelWish, type NetworkSectionProps } from "./ServerAbout";
import { OPEN_SERVER_PANEL, buildPage, copyText, listSessions, makeInvite, setNetwork, signOutSession, useServerInfo, type Invite, type NetworkSession } from "./info";
import { COMPANY_SERVERS } from "./company";
import { forgetServer, knownServers, rememberServer } from "./known";
import { lookAt } from "./look";
import { ServerGlyph } from "./ServerMap";
import { ServerPanelView, type ServerPage, type ServerPanelProps } from "./ServerPanel";
import { computerName, originOf, readGrids, serverRows, type GridsSeen, type ServerLook } from "./servers";
import "./server.css";
import "./servers.css";
import { FLOWFORM } from "../backend/line";

const FOLDER_KEY = "foundation-server-folder";
/** which kind "This computer" offers (the person's last pick) */
const KIND_KEY = "foundation-server-kind";
/** the kind a person started here and hasn't stopped: started again when the app opens */
const LAST_KEY = "foundation-server-started";

export interface ServerSwitchViewProps extends ServerPanelProps {
  open: boolean;
  reach: Reach;
  local: LocalPhase;
  /** a still for #/design: no glass motion */
  still?: boolean;
  /** in the top bar: the panel drops down from the pill instead of rising from the corner */
  drop?: boolean;
  /** in the side menu (2026-11-18): the panel is drawn into this element, in the menu's own flow above the
   * Settings band, on the menu's paper instead of glass */
  host?: HTMLElement | null;
  /** #/design: the side menu's open panel alone, drawn where it stands (its pill is drawn in the band) */
  panelOnly?: boolean;
  onToggle?: () => void;
}

export function ServerSwitchView(p: ServerSwitchViewProps) {
  const now = p.rows.find((r) => r.inUse) ?? p.rows[0];
  const pill = pillState(p.reach, p.local, now.id === "here");
  const panel = (
    <section
      className={`server-switch-panel${p.host !== undefined ? " is-inline" : " f-glass"}`}
      role={p.host === undefined && !p.still ? "dialog" : "region"}
      aria-modal={p.host === undefined && !p.still ? "true" : undefined}
      aria-label="Servers"
      id="server-switch-panel"
    >
      <ServerPanelView {...p} />
    </section>
  );

  // in the side menu: the panel grows in place above the Settings band, pushing the grids up
  const inline = p.host !== undefined;
  if (p.panelOnly) return <div className="server-switch-inline">{panel}</div>;
  const inlinePanel =
    inline &&
    (p.still ? (
      p.open && panel
    ) : (
      <AnimatePresence initial={false}>
        {p.open && (
          <motion.div
            key="panel"
            className="server-switch-inline"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0, transition: { duration: 0.16 } }}
            transition={{ type: "spring", ...springs.camera }}
          >
            {panel}
          </motion.div>
        )}
      </AnimatePresence>
    ));
  return (
    <div className="server-switch" data-open={p.open || undefined} data-still={p.still || undefined} data-drop={p.drop || undefined} data-inline={inline || undefined}>
      {inline ? (
        p.host ? createPortal(inlinePanel, p.host) : null
      ) : p.still ? (
        p.open && panel
      ) : (
        <AnimatePresence>
          {p.open && (
            <motion.div
              key="panel"
              className="server-switch-lift f-paper"
              initial={{ opacity: 0, y: p.drop ? -8 : 10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98, transition: { duration: 0.14 } }}
              transition={{ type: "spring", ...springs.pop }}
            >
              {panel}
            </motion.div>
          )}
        </AnimatePresence>
      )}
      <button
        type="button"
        className={`server-switch-pill${p.drop ? "" : " f-glass"}`}
        aria-expanded={p.open}
        aria-controls="server-switch-panel"
        aria-label={`Server: ${now.name}, ${pill.word.toLowerCase()}`}
        data-tip={p.open ? undefined : `${pill.word} · see the servers`}
        onClick={p.onToggle}
      >
        <i className="server-switch-dot" data-tone={pill.tone} />
        <span className="server-pill-glyph" aria-hidden>
          <ServerGlyph kind={now.kind} size={14} />
        </span>
        <span className="server-switch-addr">{now.name}</span>
        <span className="server-switch-caret" aria-hidden>
          {p.open !== !!p.drop ? "▾" : "▴"}
        </span>
      </button>
    </div>
  );
}

const read = (k: string, d: string) => {
  try {
    return localStorage.getItem(k) ?? d;
  } catch {
    return d;
  }
};
const keep = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private window */
  }
};

/** the launch check runs once per page, though the switch is mounted again as the app moves past sign-in */
let launchChecked = false;

/**
 * The switch itself. Signed in, it is a small pill right of Settings in the side menu's foot (`where="pane"`, 2026-11-17;
 * from 2026-11-15 it was in the top bar, `where="bar"`: always there, so the server this app talks to is
 * never a mystery); before that there is no bar, and it keeps the bottom-right
 * corner wherever the app can point at another server. `day` pins day tokens over the sign-in page.
 */
export function ServerSwitch({ day = false, where = "corner", host }: { day?: boolean; where?: "corner" | "bar" | "pane"; host?: HTMLElement | null }) {
  const current = (SERVER || window.location.origin).replace(/\/$/, "");
  // signed in: in the side menu's foot, above Settings (2026-11-17), or in the top bar
  const bar = where !== "corner";
  const shown = bar || inDesktop || BEARER;
  const ui = useUi();
  const [open, setOpen] = useState(false);
  const [reach, setReach] = useState<Reach>("checking");
  const [local, setLocal] = useState<LocalPhase>("unknown");
  const [listening, setListening] = useState(false);
  const [ours, setOurs] = useState(false);
  const [adopted, setAdopted] = useState<LocalKind | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [folder, setFolder] = useState(() => read(FOLDER_KEY, FOLDER_DEFAULT));
  const [builtIn, setBuiltIn] = useState(false);
  const [kindPick, setKindPick] = useState<string | null>(() => read(KIND_KEY, "") || null);
  const kind = initialKind(kindPick, read(FOLDER_KEY, "") !== "", builtIn);
  const [page, setPage] = useState<ServerPage>({ at: "list" });
  const [known, setKnown] = useState(knownServers);
  const [running, setRunning] = useState<{ kind: LocalKind | null; folder: string | null }>({ kind: null, folder: null });
  const [add, setAdd] = useState({ url: "", name: "" });
  const [addError, setAddError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const startingRef = useRef(false);
  /** the failure a person put away: the app still reports that exit, and it isn't shown again */
  const dismissedRef = useRef<string | null>(null);
  // what the server says it is, and On your network (ServerAbout.tsx)
  const { info, setInfo, refresh: refreshInfo } = useServerInfo(shown && open && reach !== "down", 5000);
  // a computer that has said its name is known by it from then on
  const said = isLocalServer(current) ? null : computerName(info);
  useEffect(() => {
    if (said && !COMPANY_SERVERS.some((c) => originOf(c.url) === originOf(current)) && !knownServers().find((k) => k.url === originOf(current))?.name) setKnown(rememberServer({ url: current, name: said }));
  }, [said, current]);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [sessions, setSessions] = useState<NetworkSession[]>([]);
  const [netBusy, setNetBusy] = useState<string | null>(null);
  const [netError, setNetError] = useState<string | null>(null);
  const [draft, setDraft] = useState({ name: "", email: "" });
  const [copied, setCopied] = useState<string | null>(null);
  const managing = Boolean(info?.canManage && info.network?.on);
  useEffect(() => {
    if (!open || !managing) return;
    const load = () => void listSessions().then((r) => setSessions(r.sessions)).catch(() => null);
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [open, managing]);
  // asked from elsewhere (ChatForm's strip): open, now or as the switch mounts in the side menu's foot
  useEffect(() => {
    if (!shown) return;
    if (takeServerPanelWish()) setOpen(true);
    const go = () => {
      takeServerPanelWish();
      setOpen(true);
    };
    window.addEventListener(OPEN_SERVER_PANEL, go);
    return () => window.removeEventListener(OPEN_SERVER_PANEL, go);
  }, [shown]);
  const netDo = async (what: string, fn: () => Promise<unknown>) => {
    setNetBusy(what);
    setNetError(null);
    try {
      await fn();
    } catch (e) {
      setNetError(e instanceof Error ? e.message : String(e));
    } finally {
      setNetBusy(null);
    }
  };
  const network: Omit<NetworkSectionProps, "info"> = {
    invite,
    sessions,
    busy: netBusy,
    error: netError,
    draft,
    copied,
    onToggle: (on) => void netDo("switch", async () => setInfo(await setNetwork(on))),
    onDraft: setDraft,
    onInvite: () =>
      void netDo("invite", async () => {
        setInvite(await makeInvite(draft.email.trim(), draft.name.trim()));
        setDraft({ name: "", email: "" });
      }),
    onDoneInvite: () => setInvite(null),
    onSignOut: (id) =>
      void netDo(id, async () => {
        await signOutSession(id);
        setSessions((list) => list.filter((s) => s.id !== id));
      }),
    onBuild: () =>
      void netDo("build", async () => {
        await buildPage();
        await refreshInfo();
      }),
    onCopy: (text) =>
      void copyText(text).then((ok) => {
        if (!ok) return;
        setCopied(text);
        setTimeout(() => setCopied((c) => (c === text ? null : c)), 1600);
      }),
  };

  // the corner is shared: the call chip and the upload tray move up while the switch is there (server.css)
  useEffect(() => {
    if (!shown || bar || ui.presenting) return;
    document.documentElement.setAttribute("data-server-switch", "");
    return () => document.documentElement.removeAttribute("data-server-switch");
  }, [shown, bar, ui.presenting]);

  // does the server this app uses answer? now, then every 15 s (5 s while open)
  useEffect(() => {
    if (!shown) return;
    let alive = true;
    const check = () => void answers(current).then((ok) => alive && setReach(ok ? "up" : "down"));
    check();
    const t = setInterval(check, open ? 5000 : 15000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [shown, current, open]);

  // what's on this computer's port: the desktop app asks itself; a page elsewhere asks the port
  const refreshLocal = useCallback(async () => {
    if (inDesktop) {
      const s = await localStatus().catch(() => null);
      if (!s) return null;
      setListening(s.listening);
      setOurs(s.ours);
      setAdopted(s.adopted ?? null);
      setBuiltIn(s.builtIn);
      setRunning({ kind: s.kind, folder: s.folder });
      if (startingRef.current) return s;
      if (s.exited && s.exited !== dismissedRef.current) {
        setLocal("failed");
        setMessage(s.exited);
      } else setLocal(s.listening ? "running" : "stopped");
      return s;
    } else {
      const ok = await answers(LOCAL_SERVER, 1500);
      setListening(ok);
      setLocal(ok ? "running" : "stopped");
      return null;
    }
  }, []);
  // what the others say, asked as the selector opens, when one is added and on Try again (look.ts)
  const [looks, setLooks] = useState<Record<string, ServerLook>>({});
  const [asked, lookAgain] = useState(0);
  const others = useMemo(() => {
    const list = [...COMPANY_SERVERS, ...known].map((s) => originOf(s.url));
    if (listening && !isLocalServer(current)) list.push(LOCAL_SERVER);
    return [...new Set(list)].filter((o) => o !== originOf(current)).join(" ");
  }, [known, listening, current]);
  useEffect(() => {
    if (!shown || !open || !others) return;
    let live = true;
    setLooks({});
    for (const o of others.split(" ")) void lookAt(o, sessionAt(o)).then((look) => live && setLooks((l) => ({ ...l, [o]: look })));
    return () => {
      live = false;
    };
  }, [shown, open, others, asked]);
  // the one in use: its grids are the app's own list; in the corner nobody is signed in
  const mine = useConfirmedGrids();
  const currentGrids: GridsSeen = useMemo(() => (!bar ? { say: "sign-in" } : mine ? { say: "list", grids: readGrids({ boards: mine }) ?? [] } : { say: "asking" }), [bar, mine]);
  const rows = serverRows({ current, reach, currentGrids, local, listening, desktop: inDesktop, companies: COMPANY_SERVERS, known, looks });
  // it opens on the choice, unless something is happening on a page of its own
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current && !startingRef.current) setPage({ at: "list" });
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (!shown || !open) return;
    void refreshLocal();
    const t = setInterval(() => void refreshLocal(), 3000);
    return () => clearInterval(t);
  }, [shown, open, refreshLocal]);

  // Esc and a press outside put it away (Escape restores focus to the pill)
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      // one step at a time: a page goes back to the list, the list closes
      if (page.at !== "list") return setPage(page.at === "network" ? { at: "server", id: isLocalServer(current) ? "here" : originOf(current) } : { at: "list" });
      setOpen(false);
      root.current?.querySelector<HTMLButtonElement>(".server-switch-pill")?.focus();
    };
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (root.current && !root.current.contains(t) && !host?.contains(t)) setOpen(false);
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", down, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", down, true);
    };
  }, [open, host, page, current]);

  const goLocal = () => (isLocalServer(current) ? window.location.reload() : chooseServer(LOCAL_SERVER));

  const start = async (k: LocalKind = kind) => {
    const f = folder.trim();
    if (k === "checkout" && !isAbsoluteFolder(f)) {
      setPage({ at: "server", id: "here" });
      setLocal("failed");
      setMessage("Give the checkout's full path, like C:\\Dev\\Foundation.");
      return;
    }
    if (k === "checkout") keep(FOLDER_KEY, f);
    setMessage(null);
    setPage({ at: "server", id: "here" });
    // a new try: the same failure, if it comes again, is shown again
    dismissedRef.current = null;
    setLocal("starting");
    startingRef.current = true;
    try {
      await startLocal(k, k === "checkout" ? f : undefined);
      // up when it answers; a server stops by itself when it can't start (its log says why)
      const until = Date.now() + 45_000;
      while (Date.now() < until) {
        if (await answers(LOCAL_SERVER, 1500)) {
          startingRef.current = false;
          setLocal("running");
          setListening(true);
          // started by a person: started again when the app next opens, until they press Stop
          keep(LAST_KEY, k);
          goLocal();
          return;
        }
        const s = await localStatus().catch(() => null);
        if (s?.exited) throw new Error(s.exited);
        await new Promise((r) => setTimeout(r, 700));
      }
      throw new Error("The server didn't answer within 45 seconds. Its log is local-server.log in Foundation's log folder.");
    } catch (e) {
      startingRef.current = false;
      setLocal("failed");
      setMessage(e instanceof Error ? e.message : String(e));
    }
  };

  // as the app opens: what this build carries, and the server a person started here last time, again
  useEffect(() => {
    if (!shown || !inDesktop || launchChecked) return;
    launchChecked = true;
    void refreshLocal().then((s) => {
      const k = s ? startsAtLaunch(read(LAST_KEY, "") || null, isLocalServer(current), s.listening) : null;
      if (!k || (k === "builtIn" && !s?.builtIn)) return;
      setOpen(true);
      void start(k);
    });
    // once per page: start reads the latest state when it runs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  const stop = async () => {
    await stopLocal().catch(() => null);
    // a person stopped it: not again at the next launch
    try {
      localStorage.removeItem(LAST_KEY);
    } catch {
      /* private window */
    }
    setOurs(false);
    setListening(false);
    setLocal("stopped");
    if (isLocalServer(current)) setReach("down");
  };

  // stop, then start the same kind again: it runs what's in its folder now
  const restart = async () => {
    const k = running.kind ?? adopted ?? kind;
    setOpen(true);
    setLocal("starting");
    startingRef.current = true;
    await stopLocal().catch(() => null);
    setOurs(false);
    setAdopted(null);
    setListening(false);
    await start(k);
  };
  const restartRef = useRef(restart);
  restartRef.current = restart;
  // asked from elsewhere (a machine's card found the server older than the app)
  useEffect(() => {
    if (!shown || !inDesktop) return;
    const go = () => void restartRef.current();
    window.addEventListener(RESTART_EVENT, go);
    return () => window.removeEventListener(RESTART_EVENT, go);
  }, [shown]);

  /** a typed address goes on the list and opens on its own page, which says what is there before anyone goes */
  const addServer = () => {
    const r = serverOrigin(add.url);
    if (!r.ok) return setAddError(r.reason);
    if (!isLocalServer(r.origin)) setKnown(rememberServer({ url: r.origin, name: add.name }));
    setAdd({ url: "", name: "" });
    setPage({ at: "server", id: isLocalServer(r.origin) ? "here" : r.origin });
  };

  if (!shown || ui.presenting) return null;
  // beside the search pane when it's open, not over its clipboard
  const right = 16 + (!day && ui.search ? ui.searchW : 0);
  return (
    <div ref={root} className={`server-switch-place${bar ? " is-bar" : ""}${where === "pane" ? " is-pane" : ""}${day && FLOWFORM ? " f-day" : ""}`} style={bar ? undefined : { right }} data-server-where={where}>
      <ServerSwitchView
        drop={where === "bar"}
        host={where === "pane" ? (host ?? null) : undefined}
        open={open}
        page={page}
        onPage={(to) => {
          setPage(to);
          setAddError(null);
        }}
        rows={rows}
        reach={reach}
        local={local}
        desktop={inDesktop}
        localOurs={ours || Boolean(adopted)}
        kind={kind}
        builtIn={builtIn}
        runningKind={running.kind ?? adopted}
        folder={folder}
        message={message}
        onToggle={() => setOpen((o) => !o)}
        onUse={(r) => {
          if (r.id === "here") return goLocal();
          chooseServer(r.url);
        }}
        onLookAgain={() => {
          lookAgain((n) => n + 1);
          void answers(current).then((ok) => setReach(ok ? "up" : "down"));
        }}
        onForget={(r) => {
          setKnown(forgetServer(r.url));
          setPage({ at: "list" });
        }}
        onDismissError={() => {
          dismissedRef.current = message;
          setLocal("stopped");
          setMessage(null);
        }}
        onStart={() => void start()}
        onStop={() => void stop()}
        onRestart={() => void restart()}
        onKind={(k) => {
          setKindPick(k);
          keep(KIND_KEY, k);
          if (local === "failed") {
            setLocal("stopped");
            setMessage(null);
          }
        }}
        onFolder={setFolder}
        add={add}
        addError={addError}
        onAdd={(d) => {
          setAdd(d);
          setAddError(null);
        }}
        onAdded={addServer}
        info={reach === "down" ? null : info}
        network={network}
      />
    </div>
  );
}
