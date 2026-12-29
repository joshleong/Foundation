/**
 * Screens, in the Clipboard (docs/screens.md): the room's displays paired with this server. Pick a grid,
 * and one of its sections if only that is wanted, and press Show to put it on one, live; Stop clears it. Follow me puts up the grid open in this window
 * and keeps the screen on what this window shows (lead.ts). Pair a screen takes the code the display
 * shows. A grid open in a window of its own to stream (presentation/Stream.tsx) is a row here too, whatever shares it.
 * `ScreensView` draws (and #/design feeds it a specimen); `ScreensPane` feeds it from the server.
 */
import { useCallback, useEffect, useState } from "react";
import { FLOWFORM } from "../backend/line";
import { isListedGrid, loadGrids, useGrids, type BoardRow } from "../lib/grids";
import { CloseGlyph } from "../shell/glyphs";
import { Select } from "../ui/Select";
import { forgetScreen, gridSections, listScreens, pairScreen, screenState, showOnScreen, SCREEN_KINDS, stopScreen, type Screen, type ScreenKind } from "./api";
import { canStream, openOutput, StreamRow } from "../presentation/Stream";
import { useOutputs, type Output } from "../presentation/streamStatus";
import { useAsked } from "./ask";
import { dropFollower, followMe, stopFollowing, useLead } from "./lead";
import "./screens.css";

export const ScreenGlyph = ({ size = 16, kind = "browser" }: { size?: number; kind?: ScreenKind }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round">
    {kind === "projector" ? (
      <>
        <rect x="1.8" y="5" width="12.4" height="6.4" rx="1.4" />
        <circle cx="10.6" cy="8.2" r="1.6" />
        <path d="M4 8.2h2.4M4 13l1-1.6M12 13l-1-1.6" />
      </>
    ) : (
      <>
        <rect x="1.6" y="2.6" width="12.8" height={kind === "vibe_board" ? 9.2 : 8.4} rx="1.2" />
        {kind === "vibe_board" ? <path d="M4.5 13.6v-1.8M11.5 13.6v-1.8M3.6 13.6h8.8" /> : <path d="M6 13.6h4M8 11v2.6" />}
      </>
    )}
  </svg>
);

export interface ScreensViewProps {
  screens: Screen[];
  grids: BoardRow[];
  /** the grid each screen's picker starts on: the one open here */
  current: string;
  pairing: boolean;
  busy: string | null;
  said: string | null;
  onPairStart(): void;
  onPairCancel(): void;
  onPair(code: string, name: string, kind: ScreenKind): void;
  onShow(screen: string, board: string, section?: string): void;
  /** a grid's sections, asked for when it is picked */
  sectionsOf(board: string): Promise<Array<{ id: string; name: string }>>;
  onStop(screen: string): void;
  /** the screens following this window; null where no grid is open to follow (the tray's window) */
  leading: string[] | null;
  onFollow(screen: string, on: boolean): void;
  onForget(screen: string): void;
  /** the grids open in windows of their own, to stream */
  windows: Array<{ name: string; output: Output }>;
  /** the grid picked here and how to open its window; null where there is none to open (the tray's window) */
  stream: { name: string; open(): void } | null;
  onDismiss(): void;
}

function ScreenRow({ s, grids, current, busy, leading, onShow, sectionsOf, onStop, onFollow, onForget }: { s: Screen; grids: BoardRow[]; current: string } & Pick<ScreensViewProps, "busy" | "leading" | "onShow" | "sectionsOf" | "onStop" | "onFollow" | "onForget">) {
  const [pick, setPick] = useState(s.showing?.board ?? (grids.some((g) => g.id === current) ? current : (grids[0]?.id ?? "")));
  const [section, setSection] = useState(s.showing?.section ?? "");
  const [sections, setSections] = useState<Array<{ id: string; name: string }>>([]);
  const [forgetting, setForgetting] = useState(false);
  const follows = !!leading?.includes(s.id);
  // Follow me, or someone else's Show, moves the screen to another grid: the picker says the one that is up
  const up = s.showing?.board;
  const upSection = s.showing?.section ?? "";
  useEffect(() => {
    if (!up) return;
    setPick(up);
    setSection(upSection);
  }, [up, upSection]);
  useEffect(() => {
    let gone = false;
    setSections([]);
    if (pick) void sectionsOf(pick).then((all) => !gone && setSections(all));
    return () => {
      gone = true;
    };
  }, [pick, sectionsOf]);
  // the grid's own menu asked for this grid (ask.ts), after what is up: the person is about to change that
  const asked = useAsked();
  useEffect(() => {
    if (!asked || !grids.some((g) => g.id === asked)) return;
    setPick(asked);
    setSection("");
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  // a section that was removed since is the whole grid
  const part = sections.some((x) => x.id === section) ? section : "";
  const here = !!s.showing && s.showing.board === pick && (!sections.length || (sections.some((x) => x.id === upSection) ? upSection : "") === part);
  return (
    <div role="listitem" className={`scr-row${s.online ? " is-online" : ""}${s.showing ? " is-showing" : ""}`} data-screen-id={s.id}>
      <span className="scr-glyph">
        <ScreenGlyph kind={s.kind} />
      </span>
      <span className="scr-words">
        <b>{s.name}</b>
        <span>
          <i className="scr-dot" aria-hidden />
          {screenState(s)}
        </span>
      </span>
      <span className="scr-acts">
        {forgetting ? (
          <>
            <button type="button" className="cb-act" onClick={() => setForgetting(false)}>
              Keep
            </button>
            <button type="button" className="cb-act is-live" onClick={() => onForget(s.id)}>
              Forget
            </button>
          </>
        ) : (
          <>
            <Select className="scr-pick" value={pick} options={grids.map((g) => ({ value: g.id, label: g.name }))} onChange={(g) => (setPick(g), setSection(""))} label={`The grid to show on ${s.name}`} />
            {sections.length > 1 && <Select className="scr-pick" value={part} options={[{ value: "", label: "Whole grid" }, ...sections.map((x) => ({ value: x.id, label: x.name || "Untitled section" }))]} onChange={setSection} label={`The part of it to show on ${s.name}`} />}
            {s.showing && here ? (
              <button type="button" className="cb-act" disabled={busy === s.id} onClick={() => onStop(s.id)}>
                Stop
              </button>
            ) : (
              <button type="button" className="cb-act is-main" disabled={!pick || busy === s.id} onClick={() => onShow(s.id, pick, part || undefined)}>
                Show
              </button>
            )}
            {leading && (
              <button type="button" className={`cb-act scr-follow${follows ? " is-on" : ""}`} aria-pressed={follows} disabled={busy === s.id} onClick={() => onFollow(s.id, !follows)} data-tip={follows ? "Go back to the whole grid" : "Show what this window shows, as you move and present"}>
                Follow me
              </button>
            )}
            <button type="button" className="cb-x" aria-label={`Forget ${s.name}`} data-tip="Forget this screen" onClick={() => setForgetting(true)}>
              <CloseGlyph size={12} />
            </button>
          </>
        )}
      </span>
    </div>
  );
}

function PairForm({ busy, onPair, onCancel }: { busy: boolean; onPair: ScreensViewProps["onPair"]; onCancel(): void }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ScreenKind>("vibe_board");
  const ready = code.replace(/[\s-]/g, "").length === 6 && name.trim().length > 0;
  return (
    <form
      className="scr-pair"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onPair(code, name, kind);
      }}
    >
      <p className="scr-hint">On the display, open this server's address with <code>#/screen</code> at the end. It shows a code: type it here.</p>
      <div className="scr-fields">
        <input className="scr-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="K7P 3QX" maxLength={8} autoFocus spellCheck={false} autoComplete="off" aria-label="The code on the screen" />
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Review wall" maxLength={60} aria-label="What to call this screen" />
        <Select value={kind} options={SCREEN_KINDS} onChange={setKind} label="What kind of display it is" />
      </div>
      <div className="scr-pair-acts">
        <button type="button" className="cb-act" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="cb-act is-main" disabled={!ready || busy}>
          Pair
        </button>
      </div>
    </form>
  );
}

export function ScreensView(p: ScreensViewProps) {
  return (
    <section className="cb-send scr" aria-label="Screens">
      <header className="send-head">
        <span className="send-title">
          <ScreenGlyph size={14} />
          <b>Screens</b>
        </span>
        {!p.pairing && (
          <button type="button" className="send-link" onClick={p.onPairStart}>
            Pair a screen
          </button>
        )}
      </header>
      {p.said && (
        <p className="send-said" role="alert">
          <span>{p.said}</span>
          <button type="button" className="cb-x" aria-label="Dismiss" onClick={p.onDismiss}>
            <CloseGlyph size={12} />
          </button>
        </p>
      )}
      {p.pairing && <PairForm busy={p.busy === "pair"} onPair={p.onPair} onCancel={p.onPairCancel} />}
      {p.screens.length === 0 && !p.windows.length && !p.pairing ? (
        <p className="send-empty">No screens yet. Pair the Vibe Board, a TV or any computer's browser, then put a grid on it from here.</p>
      ) : (
        <div className="scr-list" role="list" aria-label="The room's screens">
          {p.screens.map((s) => (
            <ScreenRow key={s.id} s={s} grids={p.grids} current={p.current} busy={p.busy} leading={p.leading} onShow={p.onShow} sectionsOf={p.sectionsOf} onStop={p.onStop} onFollow={p.onFollow} onForget={p.onForget} />
          ))}
          {p.windows.map((w) => (
            <StreamRow key={w.output.id} {...w} />
          ))}
        </div>
      )}
      {p.stream && !p.pairing && (
        <p className="scr-hint scr-stream">
          For a display that can't open Foundation, or a call:
          <button type="button" className="send-link" onClick={p.stream.open}>
            Open {p.stream.name} in a window to stream
          </button>
        </p>
      )}
    </section>
  );
}

export interface RoomScreens {
  /** null on the Beta line, for a viewer, and until the server has answered */
  screens: Screen[] | null;
  /** how many have a grid on them now, this computer's own windows included */
  showing: number;
  refresh(): void;
}

/** the room's screens, asked for while the board is on show: often while the pane is open, now and then for its mark */
export function useRoomScreens(shown: boolean, open: boolean): RoomScreens {
  // an answer that doesn't come leaves the last one: the mark and what is open under it don't blink out
  const [screens, setScreens] = useState<Screen[] | null>(null);
  const often = open || screens === null;
  const refresh = useCallback(() => void listScreens().then(setScreens, () => {}), []);
  useEffect(() => {
    if (FLOWFORM || !shown) return;
    refresh();
    // online and what each shows change on the screens' side
    const t = setInterval(refresh, often ? 5000 : 30_000);
    return () => clearInterval(t);
  }, [refresh, shown, often]);
  const windows = useOutputs().length;
  return { screens, showing: windows + (screens ?? []).filter((s) => s.showing).length, refresh };
}

/** the pane, fed by this server; on the Beta line and for a viewer, nothing */
export function ScreensPane({ screens, refresh }: Omit<RoomScreens, "showing">) {
  const all = useGrids();
  const grids = all.filter(isListedGrid);
  const lead = useLead();
  const asked = useAsked();
  const outputs = useOutputs();
  const [pairing, setPairing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    if (!all.length) void loadGrids().catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (screens === null) return null;
  const run = async (key: string, f: () => Promise<unknown>) => {
    setBusy(key);
    setSaid(null);
    try {
      await f();
      refresh();
    } catch (e) {
      setSaid(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  let current = "";
  try {
    current = asked || new URLSearchParams(window.location.search).get("board") || localStorage.getItem("foundation-board") || "";
  } catch {
    /* a private window */
  }
  // one window a grid: once it is open it is a row above, and there is nothing to offer
  const here = lead.window && grids.find((g) => g.id === current && canStream(g) && !outputs.some((o) => o.boardId === g.id));
  return (
    <ScreensView
      screens={screens}
      grids={grids}
      current={current}
      pairing={pairing}
      busy={busy}
      said={said}
      onPairStart={() => setPairing(true)}
      onPairCancel={() => setPairing(false)}
      onPair={(code, name, kind) => void run("pair", () => pairScreen(code, name, kind).then(() => setPairing(false)))}
      onShow={(id, board, section) => void run(id, () => (dropFollower(id), showOnScreen(id, board, { section })))}
      sectionsOf={gridSections}
      onStop={(id) => void run(id, () => (dropFollower(id), stopScreen(id)))}
      leading={lead.window && grids.some((g) => g.id === lead.window!.board) ? lead.screens.map((s) => s.id) : null}
      onFollow={(id, on) => void run(id, () => (on ? followMe(screens.find((s) => s.id === id)!) : stopFollowing(id)))}
      onForget={(id) => void run(id, () => forgetScreen(id))}
      windows={outputs.map((output) => ({ output, name: all.find((g) => g.id === output.boardId)?.name ?? "A grid" }))}
      stream={here ? { name: here.name, open: () => void openOutput(here) } : null}
      onDismiss={() => setSaid(null)}
    />
  );
}
