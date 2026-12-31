/**
 * The node's terminal (2026-12-03, Josh: "The terminal on the bottom should be a real terminal … when you type into
 * the terminal the agent understands that it is working on the context of this node and its inputs and outputs";
 * 2026-12-30: "make that work in a real way if there is an agent attached to it").
 *
 * It is attached to the agent, not a box that sends to it. Opened, it shows the run the agent is in, from its first
 * step, and follows it; else the conversation this node's terminal had with it; else its last run. Three ways in:
 *
 *   - **Agent** (anyone who may ask): a line goes to the agent picked, with the node named as its focus (server
 *     focus.ts). The next line goes on in the same conversation, also while it works (it takes it up when its run
 *     ends). Ctrl-C stops the person's own run. An agent someone else asked, and one that answers in T3, show their
 *     steps, as far as the server gives them to this person.
 *   - **Machine** (a machine card, or a section with one): that machine's own shared terminal, as on its card.
 *   - **Shell** (an admin, on a Foundation that runs on their own computer): the server computer's shell, the same
 *     one-time-key socket as the tools pane's terminal (hostterm.ts).
 *
 * It presses nothing by itself: an ask starts only from a person's Enter, a shell or a machine only from their press.
 */

import "@xterm/xterm/css/xterm.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { onLook } from "@foundation/ui";
import { api, wsUrl } from "../lib/api";
import { HOLDS_KEYS } from "../lib/keysHeld";
import { mountTerminal } from "../panels/machineTerminal";
import { themeFromTokens } from "../panels/MachineView";
import type { CouncilSeat } from "../characters/Council";
import { useSeatTurns } from "../characters/RunTrace";
import { crewAsk, loadSession, stopSession, useSession } from "../state/sessions";
import type { TrailLane } from "../trail/model";
import { ink, keepSession, keptSession, KEEP_TURNS, laneBlocks, rowsOf, Screen, turnBlocks, widthOf, type Block } from "./terminalScreen";

export interface NeuronTerminalProps {
  board: string;
  /** the node: its name, and what tells it from every other */
  node: string;
  nodeKey: string;
  /** the agents on its council; none: the server's own agent answers */
  seats: CouncilSeat[];
  /** may this person ask (not a viewer) */
  canAsk: boolean;
  /** may this person open the server computer's shell (an admin, on a local server) */
  canShell: boolean;
  /** the machine that is this node, or stands in it */
  machine?: { id: string; name: string } | null;
  /** say a line to an agent, about this node: on in `session` when there is one, else in a new one, which it returns */
  onSay: (text: string, seat: CouncilSeat | null, session?: string) => Promise<{ name: string; session?: string }>;
}

const LANE_MS = 2500;

/** an xterm in the tokens, fitted to its box as it changes size */
function useXterm(host: React.RefObject<HTMLDivElement | null>, made: (term: XTerm) => (() => void) | void) {
  const madeRef = useRef(made);
  madeRef.current = made;
  const xt = useRef<XTerm | null>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const font = getComputedStyle(el).getPropertyValue("--font-code").trim() || "ui-monospace, monospace";
    const term = new XTerm({ fontFamily: font, fontSize: 12.5, lineHeight: 1.25, cursorBlink: true, scrollback: 4000, allowTransparency: true, theme: themeFromTokens(el) });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(el);
    xt.current = term;
    const doFit = () => {
      // folded or behind another tab it has no size: fitted when it is shown
      if (el.clientWidth && el.clientHeight) fit.fit();
    };
    doFit();
    const ro = new ResizeObserver(doFit);
    ro.observe(el);
    let waits: number[] = [];
    const offLook = onLook(() => {
      waits = [0, 760, 1500].map((ms) => window.setTimeout(() => (term.options.theme = themeFromTokens(el)), ms));
    });
    const undo = madeRef.current(term);
    return () => {
      undo?.();
      waits.forEach(clearTimeout);
      offLook();
      ro.disconnect();
      term.dispose();
      xt.current = null;
    };
  }, [host]);
  return xt;
}

/** typed characters, as edits to one line: what a terminal's own line editor does, small */
function typed(data: string, at: { line: string }, on: { enter: (text: string) => void; stop: () => void; clear: () => void; back: (dir: 1 | -1) => void }) {
  if (data === "\x1b[A" || data === "\x1b[B") return on.back(data === "\x1b[A" ? 1 : -1);
  if (data === "\x0c") return on.clear();
  if (data === "\x03") return on.stop();
  if (data.startsWith("\x1b") && !data.startsWith("\x1b[200~")) return;
  const text = data.replace(/\x1b\[20[01]~/g, "").replace(/\r\n/g, "\r");
  for (const ch of text) {
    if (ch === "\r" || ch === "\n") {
      const said = at.line;
      at.line = "";
      on.enter(said);
    } else if (ch === "\x7f" || ch === "\b") at.line = [...at.line].slice(0, -1).join("");
    else if (ch >= " ") at.line += ch;
  }
}

/** a conversation on a terminal, the line being typed under it. Presentational: the design page draws it from made-up runs */
export function AgentScreen({ who, blocks, canAsk, onLine, onStop }: { who: string; blocks: Block[]; canAsk: boolean; onLine: (text: string) => void; onStop?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const screen = useRef(new Screen());
  const at = useRef({ line: "" });
  const live = useRef({ who, blocks, canAsk, onLine, onStop });
  live.current = { who, blocks, canAsk, onLine, onStop };
  const paint = useCallback(() => {
    const term = xt.current;
    if (!term) return;
    const p = live.current;
    const lead = `${p.who} › `;
    const prompt = p.canAsk ? `${ink("agent", p.who)} ${ink("bold", "›")} ${at.current.line}` : "";
    term.write(screen.current.write(rowsOf(p.blocks, term.cols), prompt, p.canAsk ? widthOf(lead + at.current.line) : 1, term));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const xt = useXterm(host, (term) => {
    screen.current.reset();
    const history: string[] = [];
    let back = 0;
    const offs = [
      term.onData((data) => {
        if (!live.current.canAsk) return;
        typed(data, at.current, {
          enter: (text) => {
            back = 0;
            if (!text.trim()) return;
            history.push(text);
            live.current.onLine(text);
          },
          // the run first; with none, the line
          stop: () => (live.current.onStop ? live.current.onStop() : (at.current.line = "")),
          clear: () => {
            term.clear();
            term.write("\x1b[2J\x1b[H");
            screen.current.reset();
          },
          back: (dir) => {
            back = Math.max(0, Math.min(history.length, back + dir));
            at.current.line = back ? history[history.length - back] : "";
          },
        });
        paint();
      }),
      // rows are cut to the width: another width is another screen
      term.onResize(() => {
        term.write("\x1b[2J\x1b[3J\x1b[H");
        screen.current.reset();
        paint();
      }),
    ];
    return () => offs.forEach((o) => o.dispose());
  });
  useEffect(paint, [paint, blocks, who, canAsk]);
  return <div ref={host} className="neuron-term-screen" {...{ [HOLDS_KEYS]: "" }} onPointerDown={() => xt.current?.focus()} />;
}

/** the seat's own name on this council: an agent only passing through is the agent it is, whatever name it wears for the run */
const seatKey = (s: CouncilSeat | null) => (s?.place ? (s.alias ?? s.name) : (s?.agentKey ?? "claude"));
const NOBODY: CouncilSeat = { id: "claude", name: "Claude", alias: "", agentKey: "claude", provider: "claude", hue: 0, status: "idle", mood: "idle" };

/** the lane of an agent whose run isn't this window's to follow: read while it is looked at */
function useLane(board: string, seat: CouncilSeat, on: boolean): TrailLane | null {
  const [lane, setLane] = useState<TrailLane | null>(null);
  const { crewId } = seat;
  const name = seat.alias || seat.name;
  useEffect(() => {
    if (!on || !board) return setLane(null);
    let live = true;
    const read = () =>
      document.visibilityState === "visible" &&
      api<{ lanes: TrailLane[] }>(`/api/boards/${encodeURIComponent(board)}/trail`)
        .then((r) => live && setLane((crewId ? r.lanes.find((l) => l.crew === crewId) : r.lanes.find((l) => l.name === name || l.name.startsWith(`${name} `))) ?? null))
        .catch(() => undefined);
    void read();
    const t = setInterval(read, LANE_MS);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [board, crewId, name, on]);
  return lane;
}

function SeatTerminal({ p, seat: given, hidden }: { p: NeuronTerminalProps; seat: CouncilSeat | null; hidden: boolean }) {
  const seat = given ?? NOBODY;
  const t3 = !!seat.agentKey?.startsWith("t3:");
  const key = `${p.board}/${p.nodeKey}/${seatKey(given)}`;
  const [kept, setKept] = useState(() => keptSession(key));
  const mine = seat.status === "working" && seat.mine ? (seat.session ?? (seat.crewId ? crewAsk(seat.crewId)?.session : undefined)) : undefined;
  const session = t3 ? undefined : (mine ?? kept);
  const run = useSession(session ?? null);
  useEffect(() => {
    if (session) void loadSession(session);
  }, [session]);
  const past = useSeatTurns(seat);
  // at work for someone else, or in T3: its steps, never its asker's words
  const watching = t3 || (seat.status === "working" && !mine && !run.busy);
  const lane = useLane(p.board, seat, watching && !hidden);
  /** lines said that no run shows yet, and what became of them */
  const [notes, setNotes] = useState<Array<Block & { turns: number }>>([]);
  const turnsN = run.turns.length;
  const [cleared, setCleared] = useState(false);

  const blocks = useMemo<Block[]>(() => {
    const head: Block = { ink: "dim", text: p.canAsk ? `${seat.name} knows ${p.node}, what comes into it and what leaves it.` : "You can read this grid, not ask its agents." };
    const out: Block[] = [head, { ink: "plain", text: "" }];
    if (seat.offline) out.push({ ink: "warn", text: seat.why ?? `${seat.name} can't be reached now.` });
    if (run.turns.length) out.push(...turnBlocks(run.turns.slice(-KEEP_TURNS)));
    else if (lane) out.push(...laneBlocks(lane));
    else if (seat.status === "working") out.push({ ink: "agent", text: seat.doing ? `${seat.doing}…` : "working…" });
    else if (!cleared && past[0]) out.push({ ink: "dim", text: "Its last run for you on this grid. What you say here starts a new one." }, ...turnBlocks([past[0]]));
    // a line that started its run is shown by the run
    out.push(...notes.filter((n) => n.turns >= turnsN));
    out.push({ ink: "plain", text: "" });
    return out;
  }, [run.turns, turnsN, lane, past, notes, cleared, seat.name, seat.offline, seat.why, seat.status, seat.doing, p.node, p.canAsk]);

  const note = (ink: Block["ink"], text: string, mark?: string) => setNotes((was) => [...was.slice(-8), { ink, text, mark, turns: turnsN }]);
  const say = (text: string) => {
    if (run.busy || t3) note("bold", text, "› ");
    if (run.busy) note("dim", `${seat.name} takes this up when its run ends.`);
    p.onSay(text, given, session).then(
      (r) => {
        if (r.session) {
          keepSession(key, r.session);
          setKept(r.session);
        } else if (t3) note("dim", `${r.name} took it. Its steps show here; its answer is in its own thread in T3.`);
        else note("warn", `${r.name} couldn't take it.`);
      },
      (e: Error) => note("warn", e.message),
    );
  };
  const stop = run.busy && session ? () => stopSession(session) : undefined;
  const afresh = () => {
    keepSession(key, null);
    setKept(undefined);
    setNotes([]);
    setCleared(true);
  };
  return (
    <div className="neuron-term-pane" hidden={hidden} data-neuron-term-seat={seat.name} data-neuron-term-run={run.busy ? "working" : watching && lane ? "watching" : run.turns.length ? "kept" : "none"}>
      <div className="neuron-term-who">
        <span>{run.busy ? `${seat.name} is at work for you` : lane?.status === "working" ? `Watching ${lane.name}` : run.turns.length ? `Your conversation with ${seat.name}` : given ? `${seat.name} is free` : "Claude answers: no agent is on its council yet"}</span>
        {stop && (
          <button type="button" className="f-pill" onClick={stop} data-neuron-term-stop data-tip="End its run (Ctrl-C)">
            Stop
          </button>
        )}
        {!run.busy && run.turns.length > 0 && p.canAsk && (
          <button type="button" className="f-pill" onClick={afresh} data-neuron-term-new data-tip="The next line starts a new conversation. This one stays in its record.">
            New conversation
          </button>
        )}
      </div>
      <AgentScreen who={seat.name} blocks={blocks} canAsk={p.canAsk} onLine={say} onStop={stop} />
    </div>
  );
}

/** the server computer's shell, line by line, started by the press that showed it */
function ShellTerminal({ hidden }: { hidden: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const xt = useXterm(host, (term) => {
    const at = { line: "" };
    const history: string[] = [];
    let back = 0;
    let ws: WebSocket | null = null;
    let over = false;
    let prompts = 0;
    const send = (m: object) => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m));
    term.write(ink("dim", "Starting a shell on the server's computer…"));
    api<{ id: string; key: string }>("/api/host-terminal", { method: "POST", json: {} }).then(
      (o) => {
        if (over) return;
        ws = new WebSocket(wsUrl(`/host/terminal/${o.id}?key=${encodeURIComponent(o.key)}`));
        ws.onmessage = (ev) => {
          const m = JSON.parse(String(ev.data)) as { t: string; data?: string; cwd?: string; code?: number; err?: boolean };
          if (m.t === "out" && m.data) term.write(m.err ? `\x1b[33m${m.data}\x1b[0m` : m.data);
          else if (m.t === "prompt") term.write(`${prompts++ ? "\r\n" : "\r\n\r\n"}${ink("dim", m.cwd ?? "")} ${ink("bold", "❯")} ${at.line}`);
          else if (m.t === "exit") term.write(`\r\n${ink("dim", `The shell ended (exit ${m.code ?? "?"}).`)}\r\n`);
        };
        ws.onclose = () => !over && term.write(`\r\n${ink("dim", "The shell closed.")}\r\n`);
      },
      (e: Error) => !over && term.write(`\r\n${ink("warn", e.message)}`),
    );
    const sub = term.onData((data) => {
      const was = at.line;
      let ran = false;
      typed(data, at, {
        enter: (text) => {
          if (text.trim()) history.push(text);
          back = 0;
          ran = true;
          term.write(`${"\b \b".repeat([...was].length)}${text}\r\n`);
          send({ t: "line", text });
        },
        stop: () => {
          term.write("^C");
          at.line = "";
          ran = true;
          send({ t: "restart" });
        },
        clear: () => term.clear(),
        back: (dir) => {
          back = Math.max(0, Math.min(history.length, back + dir));
          at.line = back ? history[history.length - back] : "";
        },
      });
      if (!ran) term.write(at.line.startsWith(was) ? at.line.slice(was.length) : `${"\b \b".repeat([...was].length)}${at.line}`);
    });
    return () => {
      over = true;
      sub.dispose();
      ws?.close();
    };
  });
  useEffect(() => {
    if (!hidden) xt.current?.focus();
  }, [hidden, xt]);
  return <div ref={host} className="neuron-term-screen" hidden={hidden} {...{ [HOLDS_KEYS]: "" }} onPointerDown={() => xt.current?.focus()} />;
}

/** the machine's own terminal, the one its card and everyone else on it see */
function MachineTerminal({ board, id, canType, hidden }: { board: string; id: string; canType: boolean; hidden: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState<string | null>("Connecting…");
  useEffect(() => {
    if (!host.current) return;
    const t = mountTerminal(host.current, { boardId: board, panelId: id, canType, onNote: setNote });
    return () => t.dispose();
  }, [board, id, canType]);
  return (
    <div className="neuron-term-pane" hidden={hidden}>
      {note && <p className="neuron-term-who">{note}</p>}
      <div ref={host} className="neuron-term-screen" {...{ [HOLDS_KEYS]: "" }} />
    </div>
  );
}

type Mode = "agent" | "machine" | "shell";

export function NeuronTerminal(p: NeuronTerminalProps) {
  const [mode, setMode] = useState<Mode>("agent");
  /** the ones a press has started: they go on behind the others */
  const [started, setStarted] = useState<ReadonlySet<Mode>>(new Set());
  const [picked, setPicked] = useState<string | null>(null);
  // the one picked, else the one at work here, else the first
  const seat = p.seats.find((s) => seatKey(s) === picked) ?? p.seats.find((s) => s.status === "working") ?? p.seats[0] ?? null;
  const pick = (next: Mode) => {
    setMode(next);
    setStarted((was) => new Set(was).add(next));
  };
  const modes: Array<{ id: Mode; name: string; tip?: string }> = [
    { id: "agent", name: "Agent" },
    ...(p.machine ? [{ id: "machine" as const, name: p.machine.name, tip: "This machine's own terminal, shared with everyone on it" }] : []),
    ...(p.canShell ? [{ id: "shell" as const, name: "Shell", tip: "A shell on the server's computer: an admin's, started by this press" }] : []),
  ];
  return (
    <div className="neuron-term" data-neuron-terminal data-neuron-term-mode={mode}>
      <div className="neuron-term-bar">
        <span className="neuron-term-modes" role="radiogroup" aria-label="Who it talks to">
          {modes.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} className="neuron-term-mode" onClick={() => pick(m.id)} data-neuron-term={m.id} data-tip={m.tip}>
              {m.name}
            </button>
          ))}
        </span>
        {mode === "agent" && p.seats.length > 1 && (
          <select className="neuron-term-seat" value={seatKey(seat)} onChange={(e) => setPicked(e.target.value)} aria-label="Which agent">
            {p.seats.map((s) => (
              <option key={s.id} value={seatKey(s)}>
                {s.name}
                {s.status === "working" ? " · at work" : ""}
              </option>
            ))}
          </select>
        )}
      </div>
      <SeatTerminal key={seatKey(seat)} p={p} seat={seat} hidden={mode !== "agent"} />
      {p.machine && started.has("machine") && <MachineTerminal board={p.board} id={p.machine.id} canType={p.canAsk} hidden={mode !== "machine"} />}
      {p.canShell && started.has("shell") && <ShellTerminal hidden={mode !== "shell"} />}
    </div>
  );
}
