/**
 * The council: the agents that belong to a section, or to the whole grid, as characters.
 *
 * Who is on it: the agents a person assigned there (lib/posted.ts: they stay, at work or not), and
 * any agent at work there right now. An assigned agent that is working takes the name, the colour and
 * the words of its cursor; at rest it waits under its own name.
 *
 * Where it stands (2026-11-17: "animate up from the top of the section, covering up the section
 * partially above it. Don't make it a solid panel"): it is no panel at all. The agents come up from
 * behind the section's top edge and stand on it, over whatever is above, cut off below the chest by
 * that edge. Beside them stand silhouettes: places an agent could take, drawn from characters of the
 * different kinds. Press one to add an agent; when every place is taken there is always one more.
 * The grid's council stands the same way on the window's bottom edge.
 *
 * 2026-12-15 (Josh): every piece of it is quiet glass, each tag and its thoughts stand centred right over the head, and
 * all of it keeps clear of the bars and panes around it (clearOf); the council's box folds to its mark until pressed.
 *
 * Above each head (2026-11-24, Josh: one bar): one bar with its model's mark, its name, whether
 * it runs in the cloud or on this computer, and how it stands (a pulled plug when it can't be reached;
 * it also looks the part: grey, head down). While it works, the same bar says what it's doing, alive,
 * with Follow, and Open and Stop for the one who asked; beside its head, the run card (RunCard.tsx):
 * its plan and its latest reasoning, the same for everyone on the grid.
 *
 * Talking: press an agent and the bar over its head becomes a line with a microphone; what you write
 * or say goes to that agent alone. At the council's right: speak to all of them at once, open the
 * agents panel's Council tab (the long conversation with all of them), close.
 *
 * A seat fits both its figure and the name and controls above it. Opening the shared line lifts
 * every figure to stand on its upper edge. Beside the agents, one
 * silhouette asleep with the + on it (pressed, it adds an agent): full size on an empty council, and
 * half size peeking out from behind the last agent's right side once there are agents.
 */

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useSyncExternalStore } from "react";
import type { CouncilRole, CrewAct, CrewLook, CrewPlan, Mood } from "@foundation/protocol";
import { closeCouncil, councilSelection, keepLine, logSaid, placeOf, selectSeat, useCouncilLines, useCouncilOpen, useSayAllRequest, takeSayAll, answersBySeat, type SeatAnswer, type CouncilScope } from "../lib/councilOpen";
import { useCrew, boardWhere } from "../lib/crewWatch";
import { crewIsIn, sectionOfCrew } from "../lib/sectionCrew";
import { GRID_PLACE, useCouncilNotice, usePosted, type PostedAgent } from "../lib/posted";
import { councilHome, councilPlaces } from "./councilPlaces";
import { useAvailable } from "../lib/agentsAvailable";
import { useCapabilities } from "../lib/capabilities";
import { FLOWFORM } from "../backend/line";
import { listen, type Listening } from "../lib/voice";
import { CloseGlyph, CloudGlyph, ComputerGlyph, MicGlyph, OfflineGlyph, PanelGlyph, PlusGlyph, PopOutGlyph, SendGlyph, StopGlyph } from "../shell/glyphs";
import { AboutGlyph, CouncilGlyph } from "./CouncilGlyph";
import { api } from "../lib/api";
import { activeBoard } from "../sync/board";
import { useActiveBoard } from "../shell/Presence";
import { followCrew, useFollowing, type CrewPeer } from "../shell/Crew";
import { askCrew, crewAsk, sendOrWait, stopSession, titleOf, useSession } from "../state/sessions";
import { getState, requestSnap, subscribe } from "../state/store";
import { camera, onCamera } from "../state/camera";
import { floorInsets, getUi, openSession, setUi, toast, useUi } from "../state/ui";
import { Avatar, StageContext, Still, stillRole } from "./Avatar";
import { PlainFigure } from "./PlainFigure";
import { AvatarStage } from "./actor";
import { useMoods } from "./mood";
import { PROVIDER_NAME, ProviderMark, providerOf, type Provider } from "./providers";
import { AgentIcon } from "./AgentIcon";
import { characterBytes, readyCharacters, seats as seatCharacters, useRoster, type Roster, type RosterCharacter } from "./roster";
import { RUN_DONE_MS } from "./RunCard";
import { clearOf, lightFacets, type Facet } from "./councilClear";
import { ThoughtChain } from "./ThoughtChain";
import { chainOf, emptyLog, noteRun, pairsOf, talkOf, type RunSnap, type ThoughtLog } from "./thoughts";
import { LookShapes } from "../shell/LookMark";
import "./council.css";

export interface CouncilSeat {
  id: string;
  /** the name it goes by right now: its cursor's while it works, its own at rest */
  name: string;
  /** the agent it is, when that differs from the name ("Wren" is Claude at work) */
  agentName?: string;
  /** "claude", "t3:<id>" */
  agentKey?: string;
  /** its seat on the council (posted.ts), when it has one of its own: what takes it off */
  seatId?: string;
  /** the seat's own name ("Zephyr"): what it wears over its head and what its character is chosen by */
  alias?: string;
  /** what its seat plays when the council works in dialog (absent: it builds) */
  role?: CouncilRole;
  provider: Provider;
  where?: "cloud" | "local";
  service?: string;
  model?: string;
  tools?: boolean;
  /** where it's assigned (a section id, or the grid); absent for an agent only passing through */
  place?: string;
  postedBy?: string;
  /** 0–5: the crew colour (its cursor's while it works) */
  hue: number;
  status: "idle" | "working" | "done" | "stopped" | "error";
  doing?: string;
  /** its step reads or writes the grid (the server's word, from the tool); nothing between steps */
  act?: CrewAct | null;
  /** what its attention is on while it works: its cursor's shape, beside its name */
  look?: CrewLook | null;
  task?: string;
  askerName?: string;
  leadName?: string;
  mine?: boolean;
  /** its cursor's id while it works */
  crewId?: string;
  character?: RosterCharacter;
  mood: Mood;
  /** it can't be reached right now (its service is off, signed out, or gone), and why */
  offline?: boolean;
  /** A seat shared on a server without an agent runtime. */
  shared?: boolean;
  sharedHome?: string;
  why?: string;
  /** its run's plan, latest reasoning and start, from its cursor (docs/agent-harness.md §2; an older server sends none) */
  plan?: CrewPlan | null;
  thought?: string;
  started?: number;
  /** the card it points at while it works (its cursor's target), for the look at it over its head */
  on?: string;
  /** a person here just sent it something and its agent hasn't joined yet (this window's, optimistic) */
  pending?: boolean;
  /** the session its run is in, when this window knows it (Open and Stop are the asker's) */
  session?: string;
}

export { COUNCIL_PLACES } from "./places";
/** the room a council takes above its edge: the figures and the marks over their heads */
export const COUNCIL_ROOM = 234;
const FOLDED_ROOM = 170;

export const SEAT_STATUS: Record<CouncilSeat["status"], string> = { idle: "at rest", working: "at work", done: "done", stopped: "stopped", error: "hit an error" };
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// ---------------------------------------------------------------- who sits here

/**
 * The agents of a scope, as seats: the ones seated there (working or at rest), then anyone else at work there.
 * Section councils keep their own membership. Only a shared Grid's read-only directory also shows the
 * other councils. It keeps each seat's original place for profile updates, removals and selection.
 */
export function buildSeats(scope: CouncilScope, posted: Record<string, PostedAgent[]>, crew: CrewPeer[], roster: Roster, me: string | undefined, moods: Record<string, Mood>, sharedSections?: ReturnType<typeof sectionsOf>): CouncilSeat[] {
  // an agent asked from a council is that council's while it works, wherever it works (on the asker's screen); others
  // belong where they work: in a section, that section's council; outside any, the grid's
  const here = scopeKey(scope);
  const inScope = (p: CrewPeer) => {
    const from = askedFrom(p.crew.id);
    if (from) return from === here;
    return scope.kind === "board" ? !sectionOfCrew(p.crew, boardWhere) : crewIsIn(p.crew, scope.id, boardWhere);
  };
  // a seat with a name of its own is found at work by that name, wherever it works
  const named = (p: CrewPeer, alias: string) => p.user.name === alias || p.user.name.startsWith(`${alias} `);
  const live = crew;
  const taken = new Set<string>();
  const places = councilPlaces(scope, sharedSections);
  const out: CouncilSeat[] = [];
  const fromPeer = (p: CrewPeer): Partial<CouncilSeat> => ({ name: p.user.name, hue: p.crew.hue, status: p.crew.status, doing: p.crew.doing, act: p.crew.act, look: p.crew.look, task: p.crew.task, askerName: p.crew.askerName, leadName: p.crew.leadName, mine: p.crew.asker === me, crewId: p.crew.id, mood: moods[p.crew.id] ?? "idle", plan: p.crew.plan ?? null, thought: p.crew.thought, started: p.crew.started, on: p.crew.target?.kind === "object" ? p.crew.target.id : undefined });

  for (const place of places) {
    for (const a of posted[place] ?? []) {
      // its cursor, if it's at work: by its own name; an older seat (no name of its own), the same agent in this place
      const peer = live.find((p) => !taken.has(p.crew.id) && (a.alias ? named(p, a.alias) : (p.crew.via ?? "claude") === a.key && inScope(p)));
      if (peer) taken.add(peer.crew.id);
      out.push({
        id: `${place}:${a.id ?? a.key}`,
        name: a.alias ?? a.name,
        agentName: a.name,
        agentKey: a.key,
        seatId: a.id,
        alias: a.alias,
        ...(a.role ? { role: a.role } : {}),
        provider: providerOf(a),
        where: a.where,
        service: a.service,
        model: a.model,
        tools: a.tools,
        place,
        postedBy: a.byName,
        hue: hash(`${place}:${a.key}`) % 6,
        status: "idle",
        mood: "idle",
        ...(peer ? { ...fromPeer(peer), name: a.alias ?? peer.user.name } : {}),
      });
    }
  }
  // names seated on other councils of this grid: at work here, they're still theirs, not this council's
  const elsewhere = Object.entries(posted).filter(([p]) => !places.includes(p)).flatMap(([, l]) => l.map((a) => a.alias).filter((x): x is string => !!x));
  for (const p of live) {
    if (taken.has(p.crew.id) || !inScope(p) || elsewhere.some((n) => named(p, n))) continue;
    const via = p.crew.via ?? "claude";
    out.push({ id: p.crew.id, name: p.user.name, agentName: via === "claude" ? "Claude" : undefined, agentKey: via, provider: via === "claude" ? "claude" : providerOf({ name: p.user.name }), hue: p.crew.hue, status: p.crew.status, mood: "idle", ...fromPeer(p) });
  }
  // who each wears: by its agent's name (what Settings → Avatars assigns), unless another seat already wears that one
  const wearAs: string[] = [];
  for (const s of out) {
    // a seat with a name of its own wears what was chosen for that name; an older one, its agent's
    const pick = s.alias ? s.alias : s.agentName && !wearAs.includes(s.agentName) ? s.agentName : s.name;
    wearAs.push(wearAs.includes(pick) ? `${pick} ${wearAs.length}` : pick);
  }
  const worn = seatCharacters(roster, wearAs);
  return out.map((s, i) => ({ ...s, character: worn[wearAs[i]] }));
}

const sectionsOf = () => getState().allSections;

/** can this seat's agent be reached? Unknown until the list of agents has answered; an agent at work is, plainly */
export function reach(s: Pick<CouncilSeat, "agentKey" | "status" | "place">, available: { agents: Array<{ key: string; ready: boolean; why?: string }>; loaded: boolean }): { offline?: boolean; why?: string } {
  if (!available.loaded || s.status === "working" || !s.place) return {};
  const a = available.agents.find((x) => x.key === (s.agentKey ?? "claude"));
  if (!a) return { offline: true, why: "It isn't on this server any more" };
  return a.ready ? {} : { offline: true, why: a.why || "Not connected" };
}

/**
 * The silhouettes beside the agents: characters nobody on this council wears, one kind after another
 * (a drawn person, an animal, a shape…) so the row shows what an agent could look like.
 */
export function ghostsFor(roster: Roster, seats: Array<Pick<CouncilSeat, "character">>, n: number): Array<RosterCharacter | undefined> {
  const worn = new Set(seats.map((s) => s.character?.id));
  const kinds = new Map<string, RosterCharacter[]>();
  for (const ch of readyCharacters(roster)) {
    if (worn.has(ch.id) || !stillRole(ch, "bust")) continue;
    const kind = `${ch.form}:${(ch as { set?: string }).set ?? ""}`;
    kinds.set(kind, [...(kinds.get(kind) ?? []), ch]);
  }
  const lists = [...kinds.values()];
  const out: Array<RosterCharacter | undefined> = [];
  for (let i = 0; out.length < n && lists.some((l) => l.length); i++) {
    const next = lists[i % lists.length].shift();
    if (next) out.push(next);
  }
  while (out.length < n) out.push(undefined);
  return out;
}

/** the open council's seats (Council and the agent's pane both read this) */
export function useCouncilSeats(scope: CouncilScope | null): { seats: CouncilSeat[]; title: string; sectionId: string | null } {
  const board = useActiveBoard();
  const crew = useCrew();
  const roster = useRoster();
  const posted = usePosted();
  const sections = useSyncExternalStore(subscribe, sectionsOf);
  const moods = useMoods(crew.map((p) => ({ id: p.crew.id, status: p.crew.status, doing: p.crew.doing, asking: Boolean(p.crew.guide), act: p.crew.act })));
  const me = board?.user.id;
  const moodKey = JSON.stringify(moods);
  const caps = useCapabilities();
  const shared = !FLOWFORM && caps.grids === "sync";
  const directory = shared && scope?.kind === "board" ? sections : undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const built = useMemo(() => (scope ? buildSeats(scope, posted, crew, roster, me, moods, directory) : []), [scope, posted, crew, roster, me, moodKey, directory]);
  // how each stands with its service: one that can't be reached says so, and looks it
  const available = useAvailable();
  const seats = useMemo(() => built.map((s) => shared
    ? { ...s, where: undefined, tools: undefined, shared: true, sharedHome: s.place && directory ? councilHome(s.place, directory) : undefined }
    : { ...s, ...reach(s, available) }), [built, available, shared, directory]);
  const section = scope?.kind === "section" ? sections[scope.id] : undefined;
  return { seats, title: scope?.kind === "section" ? (section?.name ?? "a section") : "this grid", sectionId: scope?.kind === "section" ? scope.id : null };
}

/**
 * Fetch what the assigned agents' characters need before anyone opens a council: the 3D clips, the mesh
 * avatars and the code that plays them.
 */
export function preloadCouncil(characters: Array<RosterCharacter | undefined>) {
  let mesh = false;
  for (const c of characters) {
    if (!c) continue;
    if (c.form === "model" && c.files.clips) void characterBytes(c.id, "clips", c.files.clips).catch(() => {});
    if (c.form === "mesh" && c.files.mavatar) {
      mesh = true;
      void characterBytes(c.id, "mavatar", c.files.mavatar).catch(() => {});
    }
  }
  if (mesh) void import("mesh-avatar").catch(() => {});
}
// ---------------------------------------------------------------- what this window knows ahead of the grid

/**
 * A seat a person here just sent something to, before its agent has joined (2026-11-24: the card shows the run is alive
 * from the first moment). Cleared when the seat's agent appears, when the ask fails or ends without it, or after 90 s.
 */
interface Pending {
  at: number;
  session?: string;
}
export const PENDING_MS = 90_000;
let pending: ReadonlyMap<string, Pending> = new Map();
const pendSubs = new Set<() => void>();
const setPending = (next: Map<string, Pending>) => {
  pending = next;
  pendSubs.forEach((f) => f());
};
export function markPending(seatId: string) {
  const next = new Map(pending);
  next.set(seatId, { at: Date.now() });
  setPending(next);
}
function pendingSession(seatId: string, session: string) {
  const p = pending.get(seatId);
  if (!p || p.session === session) return;
  setPending(new Map(pending).set(seatId, { ...p, session }));
}
export function clearPending(seatId: string) {
  if (!pending.has(seatId)) return;
  const next = new Map(pending);
  next.delete(seatId);
  setPending(next);
}
const subPending = (f: () => void) => {
  pendSubs.add(f);
  return () => pendSubs.delete(f);
};
export const usePending = () => useSyncExternalStore(subPending, () => pending);

/**
 * The agent under the pointer (2026-11-25, Josh: "when you have your mouse over the agent … the panel to the right should
 * minimize his profile to the top, and show his chain of reasoning"). Pointing at an agent a moment shows its pane, as a
 * sheet over the grid so nothing under the pointer moves; leaving the agent (and the sheet) puts it away. With the pane
 * already open, pointing at an agent shows that one in it.
 */
let peek: string | null = null;
let peekTimer = 0;
const peekSubs = new Set<() => void>();
export function peekAt(id: string | null, delay = 0) {
  window.clearTimeout(peekTimer);
  const set = () => {
    if (id && getUi().agentInfo) {
      selectSeat(id, true);
      return;
    }
    if (peek === id) return;
    peek = id;
    peekSubs.forEach((f) => f());
  };
  if (delay > 0) peekTimer = window.setTimeout(set, delay);
  else set();
}
/** the pointer came onto the sheet: it stays */
export function holdPeek() {
  window.clearTimeout(peekTimer);
}
export const usePeek = () =>
  useSyncExternalStore(
    (f) => {
      peekSubs.add(f);
      return () => peekSubs.delete(f);
    },
    () => peek,
  );

/** the crew members the open council shows over their heads: the strip above the bottom bar leaves them out (shell/Talk.tsx) */
let onCouncil: ReadonlySet<string> = new Set();
let onCouncilKey = "";
const onSubs = new Set<() => void>();
function showOnCouncil(ids: string[]) {
  const key = [...ids].sort().join("|");
  if (key === onCouncilKey) return;
  onCouncilKey = key;
  onCouncil = new Set(ids);
  onSubs.forEach((f) => f());
}
export function useCrewOnCouncil(): ReadonlySet<string> {
  return useSyncExternalStore(
    (f) => {
      onSubs.add(f);
      return () => onSubs.delete(f);
    },
    () => onCouncil,
  );
}

/**
 * The council's box (2026-12-15, Josh: "collapsed into an icon by default"): folded, it is the council's mark alone; pressed
 * it opens to what it is (ⓘ), the conversation, everyone at once and close. Folded or open is this window's, kept.
 */
const BOX_KEY = "foundation-council-box";
let boxOpen = (() => {
  try {
    return localStorage.getItem(BOX_KEY) === "open";
  } catch {
    return false;
  }
})();
const boxSubs = new Set<() => void>();
export function setCouncilBox(open: boolean) {
  if (open === boxOpen) return;
  boxOpen = open;
  try {
    localStorage.setItem(BOX_KEY, open ? "open" : "folded");
  } catch {
    /* a window that keeps nothing still folds and opens */
  }
  boxSubs.forEach((f) => f());
}
export const useCouncilBox = () =>
  useSyncExternalStore(
    (f) => {
      boxSubs.add(f);
      return () => boxSubs.delete(f);
    },
    () => boxOpen,
  );

/** what the council keeps clear of besides the panes: the bottom bar's pills */
const AWAY = "[data-hud] > *, [data-hud-search], [data-hud-right]";
/** the pieces that move on their own: each head's tag with its thoughts, and the box */
const MOVERS = ".council-head, .council-tools, .council-about";

/** mounted with the shell: keeps the open grid's council warm (when its agents change, a moment after) */
export function CouncilPreload() {
  const posted = usePosted();
  const roster = useRoster();
  const crew = useCrew();
  useEffect(() => {
    if (!roster.loaded) return;
    const seats = buildSeats({ kind: "board" }, posted, crew, roster, undefined, {});
    if (!seats.length) return;
    const idle = window.setTimeout(() => preloadCouncil(seats.map((s) => s.character)), 600);
    return () => window.clearTimeout(idle);
  }, [posted, roster, crew]);
  return null;
}

// ---------------------------------------------------------------- the view

/** One draft for this council while the icon is folded. It never leaves this view. */
export function useCouncilComposer() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = () => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  return { id, open, setOpen, draft, setDraft, trigger, close };
}

type Composer = ReturnType<typeof useCouncilComposer>;

export function CouncilComposeButton({ composer, to, panel, onOpen }: { composer: Composer; to: string; panel?: boolean; onOpen?: () => void }) {
  const { open, draft, setOpen, trigger, id } = composer;
  const title = open ? "Collapse message" : draft.trim() ? `Continue draft to ${to}` : `Write to ${to}`;
  return (
    <button
      ref={trigger}
      type="button"
      className={`council-tool council-compose${open ? " is-on" : draft.trim() ? " has-draft" : ""}`}
      aria-expanded={open}
      aria-controls={open ? id : undefined}
      aria-label={title}
      data-tip={title}
      data-council-compose
      data-council-all={panel ? undefined : ""}
      onClick={() => {
        if (!open) onOpen?.();
        setOpen(!open);
      }}
    >
      <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 2.5h8a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H8L4.5 14v-2.5H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2Z" />
        <path d="M5.5 5.8h5M5.5 8.3h3" />
      </svg>
    </button>
  );
}

/** Group messages have room for several lines. A seat's one-line input still fits over its head. */
export function SayBox({ label, placeholder, onSay, focus, onClose, lead, composer, onVoice }: { onVoice?: (words: string) => void; label: string; placeholder: string; onSay: (text: string) => void; focus?: boolean; onClose?: () => void; lead?: React.ReactNode; composer?: Composer }) {
  const [line, setLine] = useState("");
  const text = composer?.draft ?? line;
  const setText = composer?.setDraft ?? setLine;
  const [hearing, setHearing] = useState<Listening | null>(null);
  useEffect(() => () => hearing?.cancel(), [hearing]);
  const preview = () => {
    if (!onVoice) return;
    hearing?.cancel();
    setHearing(null);
    onVoice(text);
    setText("");
  };
  const send = (raw: string) => {
    const t = raw.trim();
    if (!t) return;
    onSay(t);
    setText("");
    composer?.close();
  };
  const mic = () => {
    if (hearing) return hearing.stop();
    const words = (t: string) => composer && text.trim() ? `${text.trimEnd()} ${t}` : t;
    setHearing(
      listen({
        heard: (t) => setText(words(t)),
        done: (t) => {
          setHearing(null);
          if (t.trim()) send(words(t));
        },
        failed: (m) => {
          setHearing(null);
          toast(m, "bad");
        },
      }),
    );
  };
  const field = {
    className: "council-say-text",
    value: text,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setText(e.target.value),
    placeholder: hearing ? "Listening…" : placeholder,
    "aria-label": label,
    autoFocus: focus,
  };
  return (
    <form
      id={composer?.id}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
        e.preventDefault();
        e.stopPropagation();
        if (composer) composer.close();
        else if (text) setText("");
        else onClose?.();
      }}
      className={`council-say${composer ? " is-message" : ""}${text || hearing ? " has-words" : ""}`}
      data-council-say
      onSubmit={(e) => {
        e.preventDefault();
        send(text);
      }}
    >
      {lead}
      {composer ? (
        <textarea
          {...field}
          rows={2}
          aria-description="Enter sends. Shift + Enter adds a line. Escape folds the draft."
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            if (!hearing) send(text);
          }}
        />
      ) : (
        <input {...field} />
      )}
      {onVoice && <button type="button" className="council-say-btn" data-council-sight
        aria-label="Preview grid and desktop actions" data-tip="Preview a grid action or choose a desktop area" onClick={preview}>
        <svg aria-hidden width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 6V3a1 1 0 011-1h3m6 0h3a1 1 0 011 1v3M2 12v3a1 1 0 001 1h3M8 8l8 3-3.6 1.4L11 16Z"/>
        </svg>
      </button>}
      <button type="button" className={`council-say-btn${hearing ? " is-live" : ""}`} aria-pressed={Boolean(hearing)} aria-label={hearing ? "Stop listening" : `Talk: ${label}`} data-tip={hearing ? "Stop and send" : onVoice ? "Talk · Right-click for voice control" : "Talk instead"} data-council-mic onClick={mic}
        onContextMenu={onVoice ? e => {
          e.preventDefault();
          preview();
        } : undefined}>
        <MicGlyph size={14} />
      </button>
      {onClose ? (
        text.trim() ? (
          <button type="submit" className="council-say-btn is-send" aria-label="Send">
            <SendGlyph size={14} />
          </button>
        ) : (
          <button type="button" className="council-say-btn" aria-label="Close input" data-tip="Close" data-council-say-close onClick={onClose}>
            <CloseGlyph size={12} />
          </button>
        )
      ) : (
        <button type="submit" className="council-say-btn is-send" disabled={!text.trim() || Boolean(hearing)} aria-label="Send" data-tip="Send">
          <SendGlyph size={14} />
        </button>
      )}
    </form>
  );
}

/** where a silhouette's closed eyes go, as shares of its picture: each eye's centre, and an eye's width */
export interface Eyes {
  left: number;
  right: number;
  y: number;
  w: number;
  /** Bounds of the bust, excluding transparent padding. */
  bust: { center: number; width: number; top: number; bottom: number };
}
/** the plain figure's: its head is 52 × 53 from (24, 14) of 100 × 150, drawn at 88 % × 92 % from (6 %, 8 %) */
const PLAIN_EYES: Eyes = { left: 0.06 + 0.88 * 0.4, right: 0.06 + 0.88 * 0.6, y: 0.08 + 0.92 * (46 / 150), w: 0.12,
  bust: { center: 0.5, width: 0.88, top: 0.08 + 0.92 * (14 / 150), bottom: 0.8 } };
/** each picture silhouette's eyes, by character: null when its picture can't be read (it then stands as the plain figure) */
const ghostEyes = new Map<string, Eyes | null>();
/** every council showing that silhouette redraws once its eyes are found */
let eyesV = 0;
const eyeSubs = new Set<() => void>();
function setGhostEyes(id: string, eyes: Eyes | null) {
  ghostEyes.set(id, eyes);
  eyesV++;
  eyeSubs.forEach((f) => f());
}
const subEyes = (f: () => void) => {
  eyeSubs.add(f);
  return () => eyeSubs.delete(f);
};

/**
 * Where a picture's head is, from its own alpha (2026-11-24, Josh: the sleeping eyes sit on the head): the opaque bounds
 * of the top 28 % of the figure are the head; the eyes go at its vertical middle, a third in from each side. A picture
 * with no clear ground around the figure (or one that can't be read) has no head to find: null.
 */
export function eyesOf(img: HTMLImageElement): Eyes | null {
  try {
    const k = Math.min(1, 192 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k));
    const h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    const solid = (x: number, y: number) => d[(y * w + x) * 4 + 3] > 96;
    // a ground that wasn't cut away: every corner solid
    if (solid(0, 0) && solid(w - 1, 0) && solid(0, h - 1) && solid(w - 1, h - 1)) return null;
    let top = -1;
    let bottom = -1;
    for (let y = 0; y < h && top < 0; y++) for (let x = 0; x < w; x++) if (solid(x, y)) { top = y; break; }
    for (let y = h - 1; y >= 0 && bottom < 0; y--) for (let x = 0; x < w; x++) if (solid(x, y)) { bottom = y; break; }
    if (top < 0 || bottom - top < h * 0.2) return null;
    const headEnd = top + Math.round((bottom - top) * 0.28);
    let l = w;
    let r = -1;
    for (let y = top; y <= headEnd; y++)
      for (let x = 0; x < w; x++)
        if (solid(x, y)) {
          if (x < l) l = x;
          if (x > r) r = x;
        }
    if (r - l < w * 0.08) return null;
    const third = (r - l) / 3;
    const eyes = { left: (l + third) / w, right: (r - third) / w, y: (top + headEnd) / 2 / h,
      w: Math.min(0.14, Math.max(0.05, (r - l) / w / 4.5)) };
    // A wide shoulder can extend well beyond the head. Fit the whole visible bust.
    const cut = top + Math.round((bottom - top) * BUST);
    for (let y = headEnd + 1; y <= cut; y++) {
      for (let x = 0; x < l; x++) if (solid(x, y)) { l = x; break; }
      for (let x = w - 1; x > r; x--) if (solid(x, y)) { r = x; break; }
    }
    return { ...eyes, bust: { center: (l + r + 1) / (2 * w), width: (r - l + 1) / w, top: top / h, bottom: cut / h } };
  } catch {
    return null;
  }
}

/** how much of a figure, from the top, a bust is */
const BUST = 0.74;

/** asleep (2026-11-24): two closed eyes over a silhouette, in the paper's own ink, so they read as a gap in the figure */
function SleepingEyes({ eyes }: { eyes: Eyes }) {
  return (
    <>
      {[eyes.left, eyes.right].map((x, i) => (
        <svg key={i} className="council-ghost-eye" viewBox="0 0 12 6" style={{ left: `${x * 100}%`, top: `${eyes.y * 100}%`, width: `${eyes.w * 100}%` }} aria-hidden data-council-eye>
          <path d="M1.5 1.5q4.5 4.5 9 0" />
        </svg>
      ))}
    </>
  );
}

/** The same character cutout, resting eyes and neutral fallback in Council and Quick Add. */
function GhostFigure({ ghost, seen }: { ghost?: RosterCharacter; seen?: Eyes | null }) {
  return <span className={`council-figure${ghost && !seen ? " is-reading" : ""}`} data-fig-id={ghost?.id} data-ghost={seen ? "picture" : "plain"}>
    {ghost && seen !== null && <Still character={ghost} role={stillRole(ghost, "bust") ?? "thumb"} />}
    {!seen && <PlainFigure className="council-ghost-plain" />}
    <SleepingEyes eyes={seen ?? PLAIN_EYES} />
  </span>;
}

/** Huddle's lineup uses the same crop for sleeping agents and people wearing a character. */
export function CouncilSilhouette({ character, portrait = false }: { character?: RosterCharacter; portrait?: boolean }) {
  useSyncExternalStore(subEyes, () => eyesV);
  const seen = character && ghostEyes.get(character.id);
  const worn = portrait && character;
  const ratio = seen || worn ? figureAr(character, true) : PLAIN_AR;
  const { center, width, top, bottom } = seen?.bust ?? (worn ? { center: 0.5, width: 1, top: 0, bottom: 0.8 } : PLAIN_EYES.bust);
  // where the drawing itself ends: a picture may have empty rows under the feet
  const foot = Math.min(1, top + (bottom - top) / BUST);
  // --raise: how much of the stand is behind something in front of it, where more of the body shows (panels/together.css)
  const height = `calc(var(--ghost-k, 1) * min((100cqh - var(--raise, 0px)) / ${bottom - top}, ${88 / (ratio * width)}cqw))`;
  return <span className={worn ? "together-worn" : "council-ghost meeting-agent-shadow"} aria-hidden
    style={{ position: "absolute", inset: "auto auto 0 50%", aspectRatio: ratio, height, translate: `${-center * 100}% max(${(1 - foot) * 100}% + 1px - var(--dock-through, 0px), ${(1 - bottom) * 100}% - var(--raise, 0px))` }}
    onLoadCapture={e => {
      const img = e.target;
      if (!character || !(img instanceof HTMLImageElement) || !img.naturalHeight || ghostEyes.has(character.id)) return;
      stillAr.set(character.id, img.naturalWidth / img.naturalHeight);
      setGhostEyes(character.id, eyesOf(img));
    }}>
    {worn ? <Avatar character={worn} mood="idle" framing="bust" still /> : <GhostFigure ghost={character} seen={seen} />}
  </span>;
}

/** the width a figure takes for its height: a mesh avatar's picture, a 3D figure's frame, a still's own picture */
const MESH_AR = 896 / 1200;
const MODEL_AR = 0.72;
const PLAIN_AR = 100 / 150;
const NONE_AR = 0.62;
const STILL_AR = 0.75;
/** a still's own width over height, by character, once its picture has loaded */
const stillAr = new Map<string, number>();
export function figureAr(c: RosterCharacter | undefined, still = false): number {
  if (!c) return NONE_AR;
  if (!still && c.form === "mesh" && c.files.mavatar) return MESH_AR;
  if (!still && c.form === "model" && c.files.clips) return MODEL_AR;
  return stillAr.get(c.id) ?? STILL_AR;
}
/** a figure's full height, at full size (148 of it shows above the edge: council.css) */
const FIG_H = 190;

type BarSeat = Pick<CouncilSeat, "name" | "provider" | "where" | "offline" | "shared" | "sharedHome" | "why" | "status" | "doing" | "look" | "crewId" | "mine" | "session" | "pending">;

function seatState(seat: BarSeat) {
  if (seat.shared) return seat.sharedHome ? `shared seat · ${seat.sharedHome}` : "shared seat";
  if (seat.offline) return `not connected${seat.why ? ` (${seat.why})` : ""}`;
  return seat.pending ? "starting" : SEAT_STATUS[seat.status];
}

/** one clock for every light, so the tags turn together rather than flicker apart */
export const LIGHT_MS = 2600;
let lightTick = 0;
let lightTimer = 0;
const lightSubs = new Set<() => void>();
const subLight = (f: () => void) => {
  lightSubs.add(f);
  if (!lightTimer) lightTimer = window.setInterval(() => {
    lightTick++;
    lightSubs.forEach((g) => g());
  }, LIGHT_MS);
  return () => {
    lightSubs.delete(f);
    if (!lightSubs.size) {
      window.clearInterval(lightTimer);
      lightTimer = 0;
    }
  };
};

/**
 * The small light at a tag's end (2026-12-15): one round, 16 px, that turns every 2.6 s between the agent's model mark,
 * a cloud or a computer, and its state (a dot: ok, breathing in its colour at work, red on an error; a pulled plug when it
 * can't be reached, which it then keeps). All three are always in it, stacked, so each can be named and pointed at; with
 * reduced motion it rests on the state.
 */
function SeatLight({ seat, state }: { seat: BarSeat; state: string }) {
  const tick = useSyncExternalStore(subLight, () => lightTick);
  const facets = lightFacets(seat);
  const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const on: Facet = still ? "state" : facets[tick % facets.length]!;
  const where = seat.where === "local" ? "Runs on this computer" : seat.where ? "Remote: runs in the cloud" : "";
  const tip = [PROVIDER_NAME[seat.provider] ?? seat.provider, where, seat.offline ? `Not connected${seat.why ? `: ${seat.why}` : ""}` : `Connected · ${state}`].filter(Boolean).join(" · ");
  return (
    <span className={`council-light${seat.offline ? " is-off" : ""}`} role="img" aria-label={tip} data-tip={tip} data-council-light={on}>
      <span className={`council-light-face${on === "source" ? " is-on" : ""}`} aria-hidden>
        <ProviderMark provider={seat.provider} size={16} />
      </span>
      {seat.where && (
        <span className={`council-light-face council-mark${on === "where" ? " is-on" : ""}`} aria-hidden data-council-where={seat.where}>
          {seat.where === "local" ? <ComputerGlyph size={12} /> : <CloudGlyph size={12} />}
        </span>
      )}
      {seat.offline ? (
        <span className={`council-light-face council-mark is-off${on === "state" ? " is-on" : ""}`} aria-hidden data-council-offline>
          <OfflineGlyph size={12} />
        </span>
      ) : (
        <span className={`council-light-face${on === "state" ? " is-on" : ""}`} aria-hidden>
          <span className={`council-mark is-state is-${seat.pending ? "working" : seat.status}`} />
        </span>
      )}
    </span>
  );
}

/**
 * Over each head, one bar (2026-11-24, Josh: "one unified bar above the agent's head"): its model's mark, its name in full,
 * where it runs and how it stands. While it works the same bar says what it is doing, alive, with Follow, and Open and
 * Stop for the one who asked. Quiet glass (2026-12-15, Josh: "all the agent council ui should be glass morphism and
 * more transparent for the backs"). Pressed, the line to it is a pill under the bar, with no box around the two (2026-11-26).
 */
export function SeatBar({ seat, onAbout, say, onLeave }: { seat: BarSeat; onAbout?: () => void; say?: React.ReactNode; onLeave?: () => void }) {
  const following = useFollowing();
  const ask = seat.crewId ? crewAsk(seat.crewId) : undefined;
  const session = seat.session ?? ask?.session;
  const run = useSession(session ?? null);
  const working = seat.status === "working" && !seat.offline;
  // a run this window follows is stoppable while it streams; one it never loaded (the design page) is shown as it would be
  const live = run.busy || !run.loaded;
  const state = seatState(seat);
  // 2026-12-02 (Josh: "it should animate into the text box when clicking on the agent"): at rest, pressing the agent
  // turns its pill into the line to it. Both stand on the head's bottom-left corner, so the pill's size is all the
  // morph needs: the box is drawn whole and its clip opens from the pill's outline to its own on the spring, while
  // the agent's mark stays where it was. At work the bar keeps Follow and Stop, and the line comes in under it.
  const morph = Boolean(say) && !working;
  const barRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const pill = useRef<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    if (!morph && barRef.current) {
      pill.current = { w: barRef.current.offsetWidth, h: barRef.current.offsetHeight };
    }
  });
  useLayoutEffect(() => {
    const box = boxRef.current;
    const from = pill.current;
    if (!morph || !box || !from || typeof box.animate !== "function") return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    // the shadow lies outside the box: the clip ends a little outside it (and then goes), so nothing is cut at the end
    const pad = 14;
    const spring = getComputedStyle(box).getPropertyValue("--ease-spring").trim() || "cubic-bezier(0.22, 1.4, 0.36, 1)";
    box.animate(
      [
        { clipPath: `inset(${Math.max(0, h - from.h)}px ${Math.max(0, w - from.w)}px 0px 0px round ${from.h / 2}px)` },
        { clipPath: `inset(${-pad}px ${-pad}px ${-pad}px ${-pad}px round ${h / 2 + pad}px)` },
      ],
      { duration: 420, easing: spring },
    );
    box.querySelectorAll<HTMLElement>(".council-say-text, .council-say-btn").forEach((el) =>
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 140, easing: "ease-out", fill: "backwards" }),
    );
  }, [morph]);
  return (
    <div
      className={`council-bar-wrap${say ? " is-saying" : ""}${morph ? " is-morph" : ""}`}
      onBlur={(e) => {
        // the field is put away when focus leaves the bar and its line with nothing in it
        if (!say || e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        if (!e.currentTarget.querySelector("input")?.value) onLeave?.();
      }}
    >
      {!morph && (
        <div ref={barRef} className={`council-bar f-paper${working ? " is-working" : ""}${seat.pending ? " is-pending" : ""}`} data-council-bar>
          <button type="button" className="council-bar-who" onClick={onAbout} aria-label={`${seat.name}: ${state}. Open its details`}>
            {/* 2026-12-15 (Josh: "just having a profile image and their name, and … a small light icon that cycles between
                their agent source, cloud status and etc"): its picture, its name, and one light that turns through the rest */}
            <AgentIcon name={seat.name} size={22} className="council-bar-icon" />
            {!FLOWFORM && working && seat.look && (
              <span className="council-look" data-council-look={seat.look}>
                <LookShapes look={seat.look} size={16} />
              </span>
            )}
            <b className="council-mark-name" data-council-name data-tip={working && seat.doing ? `${seat.name} · ${seat.doing}` : seat.sharedHome ? `${seat.name} · ${seat.sharedHome}` : seat.name}>
              {seat.name}
            </b>
            {seat.shared ? (
              <span className="council-mark" role="img" aria-label="Shared seat" data-tip={seat.sharedHome ?? "Shared seat"} data-council-shared>
                <CouncilGlyph size={12} />
              </span>
            ) : (
              <SeatLight seat={seat} state={state} />
            )}
          </button>
          {working && (
            <>
              <span className="council-bar-acts">
                {seat.crewId && (
                  <button type="button" className={`council-bar-btn${following === seat.crewId ? " is-on" : ""}`} onClick={() => followCrew(following === seat.crewId ? null : seat.crewId!)} data-tip={following === seat.crewId ? "Stop following" : `Follow ${seat.name}: your view rides along until you move`} data-council-follow>
                    {following === seat.crewId ? "Following" : "Follow"}
                  </button>
                )}
                {seat.mine && session && (
                  <button type="button" className="council-bar-btn is-icon" onClick={() => openSession({ id: session, kind: "agent", title: titleOf(ask?.prompt ?? seat.name) })} aria-label="Open its session" data-tip="Open its session: what it did, step by step" data-council-open-run>
                    <PopOutGlyph size={13} />
                  </button>
                )}
                {seat.mine && session && live && (
                  <button type="button" className="council-bar-btn is-icon is-stop" onClick={() => stopSession(session)} aria-label={`Stop ${seat.name}`} data-tip={`Stop ${seat.name}`} data-council-stop>
                    <StopGlyph size={13} />
                  </button>
                )}
              </span>
            </>
          )}
        </div>
      )}
      {/* pressed at rest, the pill itself became the line (its mark kept at the left); at work, the line is a pill under the bar */}
      {say && (
        <div ref={boxRef} className={`council-bar-say f-paper${morph ? " is-morph" : ""}`} data-council-say-box={morph ? "morph" : "under"}>
          {say}
        </div>
      )}
    </div>
  );
}


interface ViewProps {
  title: string;
  /** a section's stands on the section's top edge; the grid's on the window's bottom edge */
  kind: "section" | "board";
  seats: CouncilSeat[];
  /** the one silhouette beside the agents (undefined: a plain figure) */
  ghost?: RosterCharacter;
  notice?: string;
  canAsk: boolean;
  onVoice?: (words: string) => void;
  onSay?: (text: string, to: CouncilSeat[], all: boolean) => void;
  /** press the small silhouette: add an agent */
  onAdd?: () => void;
  /** press an agent, or its card: what it is, on the right */
  onAbout?: (seat: CouncilSeat) => void;
  /** the pointer comes onto an agent, or leaves it: its pane shows a moment later, its trace first */
  onHover?: (seat: CouncilSeat, on: boolean) => void;
  /** the agents panel, on its Council tab */
  onPanel?: () => void;
  panelOpen?: boolean;
  onClose?: () => void;
  /** design page: in the page's flow */
  inline?: boolean;
  /** design page: this seat's line already open */
  hot?: string;
  /** what each seat said back to the last line, by name */
  answers?: Map<string, SeatAnswer>;
  /** design page: the box held folded or open (and its line about the council out), whatever this window keeps */
  box?: "folded" | "open" | "about";
}

/** what a seat's run is doing, for its thoughts */
const statusOf = (s: CouncilSeat): RunSnap["status"] => (s.offline ? "idle" : s.pending && s.status !== "working" ? "pending" : s.status);

const TALK_W = 320;
const figW = (s: CouncilSeat) => FIG_H * figureAr(s.character, s.offline);

export function CouncilView({ title, kind, seats, ghost, notice, canAsk, onSay, onVoice, onAdd, onAbout, onHover, onPanel, panelOpen, onClose, inline, hot, answers, box }: ViewProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<AvatarStage | null>(null);
  const composer = useCouncilComposer();
  const { open: all, setOpen: setAll } = composer;
  // the box: folded to the council's mark unless this window opened it (the design page holds it either way)
  const kept = useCouncilBox();
  const open = box ? box !== "folded" : kept;
  const [aboutOut, setAbout] = useState(box === "about");
  const about = open && aboutOut;
  // a tap of Space on the grid (councilOpen.askAllOnCouncil): the line to all of them, out (the bar's Ask line was here)
  const askAll = useSayAllRequest();
  useEffect(() => {
    if (!takeSayAll()) return;
    setCouncilBox(true);
    setAbout(false);
    setAll(true);
    setSaying(null);
  }, [askAll, setAll]);
  // 2026-11-24 (Josh): pressing an agent turns the bar over its head into the line to it
  const hovered = useRef<string | null>(null);
  const [saying, setSaying] = useState<string | null>(hot ?? null);
  // the eyes found on the silhouette's picture (re-render when they are)
  useSyncExternalStore(subEyes, () => eyesV);
  // a still's own proportions, once its picture has loaded (the seat is as wide as its figure needs)
  const [, setMeasured] = useState(0);
  const [widths, setWidths] = useState<number[]>([]);
  // A vertical mouse wheel can reach every seat, just like a sideways swipe or a trackpad.
  useEffect(() => {
    const row = root.current!.querySelector<HTMLElement>(".council-row")!;
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.deltaX || !event.deltaY || row.scrollWidth <= row.clientWidth) return;
      event.preventDefault();
      row.scrollBy({ left: event.deltaY * (event.deltaMode === 1 ? 16 : 1) });
    };
    row.addEventListener("wheel", wheel, { passive: false });
    return () => row.removeEventListener("wheel", wheel);
  }, []);

  // one renderer for every 3D figure; without WebGL they keep their stills
  useEffect(() => {
    if (!canvas.current) return;
    let s: AvatarStage | null = null;
    try {
      s = new AvatarStage(canvas.current);
    } catch {
      return;
    }
    setStage(s);
    return () => {
      setStage(null);
      s.dispose();
    };
  }, []);

  // the pictures' own proportions: read when each loads (and any already loaded)
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const take = (img: HTMLImageElement) => {
      if (!img.naturalWidth || !img.naturalHeight || img.closest(".avatar-3d, .avatar-mesh")) return;
      const id = img.closest<HTMLElement>("[data-fig-id]")?.dataset.figId;
      if (!id) return;
      if (img.closest(".council-ghost") && !ghostEyes.has(id)) {
        setGhostEyes(id, eyesOf(img));
      }
      const r = img.naturalWidth / img.naturalHeight;
      if (Math.abs((stillAr.get(id) ?? 0) - r) < 0.004) return;
      stillAr.set(id, r);
      setMeasured((n) => n + 1);
    };
    const onLoad = (e: Event) => e.target instanceof HTMLImageElement && take(e.target);
    el.addEventListener("load", onLoad, true);
    el.querySelectorAll("img").forEach((i) => i.complete && take(i));
    return () => el.removeEventListener("load", onLoad, true);
  });

  // keep clear (2026-12-15): each head's tag and thoughts, and the box, step off the top bar, the side panes, the
  // timeline and the bottom bar's pills, and back onto the paper you see; at most once a frame, while the grid moves.
  // A section's council is drawn in the grid's space, so a move is divided by the grid's scale (read off the element)
  const clearRaf = useRef(0);
  const kickClear = useRef<() => void>(() => {});
  useEffect(() => {
    const el = root.current;
    if (!el || inline) return;
    const row = el.querySelector<HTMLElement>(".council-row")!;
    // the grid moving: each step follows it at once; anything else (a pane, a line, the box) glides there
    let calm = true;
    const run = () => {
      clearRaf.current = 0;
      const glide = calm;
      calm = true;
      const ins = floorInsets(getUi());
      const room = { left: ins.left, top: ins.top, right: window.innerWidth - ins.right, bottom: window.innerHeight - ins.bottom };
      const away = [...document.querySelectorAll<HTMLElement>(AWAY)].map((n) => n.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
      const movers = [...el.querySelectorAll<HTMLElement>(MOVERS)];
      const scrolls = row.scrollWidth > row.clientWidth;
      // read every box first, then write: one layout a frame
      const moves = movers.map((n) => {
        const was = { x: Number(n.dataset.clearX ?? 0), y: Number(n.dataset.clearY ?? 0) };
        const own = n.getBoundingClientRect();
        const k = n.offsetWidth ? own.width / n.offsetWidth : n.offsetHeight ? own.height / n.offsetHeight : 1;
        const parts = [own, ...[...n.querySelectorAll<HTMLElement>(".council-bar-wrap, .thought-chain")].map((c) => c.getBoundingClientRect())].filter((r) => r.width > 0 || r.height > 0);
        if (!parts.length) return null;
        // where it would stand unmoved
        const r = { left: Math.min(...parts.map((p) => p.left)) - was.x * k, right: Math.max(...parts.map((p) => p.right)) - was.x * k, top: Math.min(...parts.map((p) => p.top)) - was.y * k, bottom: Math.max(...parts.map((p) => p.bottom)) - was.y * k };
        // Scrolling reveals the other seats. Pulling their tags back on screen would stack them over the visible seat.
        if (scrolls && row.contains(n)) return { n, x: 0, y: 0, was };
        const { dx, dy } = clearOf(r, room, away);
        return { n, x: k ? Math.round(dx / k) : 0, y: k ? Math.round(dy / k) : 0, was };
      });
      for (const m of moves) {
        if (!m || (m.x === m.was.x && m.y === m.was.y)) continue;
        m.n.dataset.clearX = String(m.x);
        m.n.dataset.clearY = String(m.y);
        m.n.style.transitionDuration = glide ? "" : "0s";
        m.n.style.translate = m.x || m.y ? `${m.x}px ${m.y}px` : "";
        m.n.toggleAttribute("data-council-cleared", Boolean(m.x || m.y));
      }
    };
    const kick = () => {
      if (!clearRaf.current) clearRaf.current = requestAnimationFrame(run);
    };
    kickClear.current = kick;
    kick();
    const off = onCamera(() => {
      calm = false;
      kick();
    });
    const ro = new ResizeObserver(kick);
    ro.observe(el);
    window.addEventListener("resize", kick);
    return () => {
      off();
      ro.disconnect();
      window.removeEventListener("resize", kick);
      cancelAnimationFrame(clearRaf.current);
      clearRaf.current = 0;
    };
  }, [inline]);
  // anything that changes what's drawn (a thought, a line opened, a pane, the box) is measured again; the box's height is
  // where the line about the council stands at the window's foot (council.css)
  useLayoutEffect(() => {
    const h = root.current?.querySelector<HTMLElement>(".council-tools")?.offsetHeight;
    if (h) root.current!.style.setProperty("--box-h", `${h}px`);
    kickClear.current();
  });
  const ghostSeen = ghost ? ghostEyes.get(ghost.id) : undefined;
  const ghostAr = ghost && ghostSeen ? figureAr(ghost, true) : PLAIN_AR;

  // what each has been thinking, as this window saw it (thoughts.ts): read on every render, a new log only when it changed
  const logs = useRef(new Map<string, ThoughtLog>());
  const logOf = (s: CouncilSeat) => {
    const was = logs.current.get(s.id) ?? emptyLog();
    const next = noteRun(was, { status: statusOf(s), started: s.started, plan: s.plan, thought: s.thought, doing: s.doing, act: s.act, on: s.on, answer: answers?.get(s.name) });
    if (next !== was) logs.current.set(s.id, next);
    return next;
  };
  const seatLogs = new Map(seats.map((s) => [s.id, logOf(s)]));
  // agents working together stand side by side and face each other (2026-12-10, Josh)
  const { order, face } = pairsOf(seats);
  // Measure in layout pixels. The grid's zoom and the bubbles' entrance springs change screen rects.
  const seatKeys = JSON.stringify(order.map((s) => s.id));
  useLayoutEffect(() => {
    const stacks = Array.from(root.current!.querySelectorAll<HTMLElement>(".council-stack"));
    const measure = () => {
      const next = stacks.map((stack) => Math.ceil(parseFloat(getComputedStyle(stack).width) || stack.offsetWidth));
      setWidths((prev) => prev.length === next.length && prev.every((w, i) => w === next[i]) ? prev : next);
    };
    const ro = new ResizeObserver(measure);
    stacks.forEach((stack) => ro.observe(stack));
    measure();
    return () => ro.disconnect();
  }, [seatKeys]);
  const last = order.at(-1);
  const lastWidth = widths[order.length - 1] ?? 0;
  const overhang = !last || face.has(last.id) ? 0 : (lastWidth - figW(last)) / 2;

  const mid = (order.length - 1) / 2;
  const where = title === "this grid" ? "on this grid" : `in ${title}`;

  return (
    <div ref={root} className={`council is-${kind}${inline ? " is-inline" : ""}`} data-council={seats.length} role="group" aria-label={`Council of ${title}`}>
      <canvas ref={canvas} className="council-stage" aria-hidden="true" />
      <StageContext.Provider value={stage}>
        <div className="council-row" role="list" data-touch-own>
          {order.map((s, i) => {
            const say = saying === s.id && canAsk && !!onSay;
            const f = face.get(s.id);
            const partner = f ? order.find((o) => o.id === f.with) : undefined;
            // a lead's conversation with its helper; a helper's thoughts are in it; anyone else's are its own
            const chain = f?.side === "right" && partner ? { ...talkOf(seatLogs.get(s.id)!, seatLogs.get(partner.id)!), side: "talk" as const } : f?.side === "left" ? null : { ...chainOf(seatLogs.get(s.id)!), side: "right" as const };
            const talkW = f?.side === "right" && partner ? Math.max(TALK_W, (widths[i] ?? 0) + (widths[i + 1] ?? 0) + 8) : 0;
            return (
              <div
                key={s.id}
                role="listitem"
                className={`council-seat is-${s.status}${s.offline ? " is-offline" : ""}${s.pending ? " is-pending" : ""}${say ? " is-saying" : ""}${f ? ` is-facing-${f.side}` : ""}`}
                style={{ ["--crew" as string]: `var(--color-crew-${s.hue % 6})`, ["--i" as string]: i, ["--fig-ar" as string]: figureAr(s.character, s.offline).toFixed(4), ...(talkW ? { ["--talk-w" as string]: `${Math.round(talkW)}px` } : {}) } as CSSProperties}
                data-council-seat={s.name}
                data-council-place={s.place}
                data-council-agent={s.agentKey}
                data-mood={s.offline ? "sad" : s.mood}
                data-facing={f ? f.with : undefined}
                // Opening the profile moves the council under a stationary pointer.
                // Wait for pointer motion before switching away from the chosen seat.
                onPointerMove={(e) => {
                  if (e.pointerType === "touch" || hovered.current === s.id) return;
                  hovered.current = s.id;
                  onHover?.(s, true);
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType === "touch" || hovered.current !== s.id) return;
                  hovered.current = null;
                  onHover?.(s, false);
                }}
              >
                <div className="council-col" style={f ? undefined : { minWidth: widths[i] }}>
                  <div className={`council-head${f ? "" : " is-centred"}`}>
                    <div className="council-stack">
                      {/* at rest the pressed pill becomes the line, and what it said back steps aside; at work its thoughts stay over it */}
                      {chain && (!say || s.status === "working") && (
                        <ThoughtChain
                          shown={chain.shown}
                          folded={chain.folded}
                          side={chain.side}
                          status={statusOf(s)}
                          label={partner ? `${s.name} and ${partner.name}, working together` : `What ${s.name} is thinking`}
                          onHistory={onAbout ? () => onAbout(s) : undefined}
                          onAnswer={onPanel}
                          endsAfter={RUN_DONE_MS}
                        />
                      )}
                      <SeatBar
                        seat={s}
                        onAbout={onAbout ? () => onAbout(s) : undefined}
                        onLeave={() => setSaying(null)}
                        say={
                          say ? (
                            <SayBox
                              lead={s.status === "working" && !s.offline ? undefined : <span className="council-say-lead"><ProviderMark provider={s.provider} size={22} /></span>}
                              focus={hot !== s.id}
                              label={`Say something to ${s.name}`}
                              placeholder={s.offline ? `${s.why ?? "Not connected"}` : `To ${s.name}${s.agentName && s.agentName !== s.name ? ` (${s.agentName})` : ""}…`}
                              onSay={(t) => {
                                onSay!(t, [s], false);
                                setSaying(null);
                              }}
                              onClose={() => setSaying(null)}
                            />
                          ) : undefined
                        }
                      />
                    </div>
                  </div>
                  <div className="council-crop">
                    <button
                      type="button"
                      className="council-figure"
                      data-fig-id={s.character?.id}
                      aria-label={`${s.name}${s.character ? `, as ${s.character.name}` : ""}: ${seatState(s)}. ${canAsk && onSay ? "Press to talk to it" : "View profile"}`}
                      onClick={() => {
                        onAbout?.(s);
                        if (!canAsk || !onSay || saying === s.id) return;
                        // one line open at a time: the line to all of them goes when one agent is pressed
                        setAll(false);
                        setSaying(s.id);
                      }}
                    >
                      <Avatar character={s.character} mood={s.offline ? "sad" : s.mood} framing="bust" turn={f ? (f.side === "right" ? 0.42 : -0.42) : (mid - i) * 0.1} still={s.offline} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          {canAsk && onAdd && !notice && (
            // 2026-11-25 (Josh): one silhouette, asleep, and the + is on it: the silhouette itself adds an agent. Alone on
            // the council it stands full size; beside agents it is much smaller and peeks out from behind the last one's
            // right side, as if around a wall. The room the last one keeps for its tag and thoughts is at its
            // head's height, so the silhouette at its feet takes it back (--last-room) and still tucks behind it
            <div className={`council-ghosts${seats.length ? " is-peek" : ""}`} role="none" data-council-ghosts={1} data-council-peek={seats.length ? "" : undefined} style={{ ["--fig-ar" as string]: ghostAr.toFixed(4), ["--i" as string]: seats.length, ["--last-room" as string]: `${Math.max(0, overhang)}px` } as CSSProperties}>
              <button type="button" className="council-ghost-add" aria-label="Add an agent to this council" data-tip="Add an agent here" data-council-add onClick={onAdd}>
                <span className="council-ghost-fade" role="none">
                  <span className="council-seat council-ghost" role="none">
                    <span className="council-crop">
                      <GhostFigure ghost={ghost} seen={ghostSeen} />
                    </span>
                  </span>
                </span>
                <span className="council-mark is-plus" aria-hidden>
                  <PlusGlyph size={11} />
                </span>
              </button>
            </div>
          )}
          {!seats.length && (!canAsk || notice) && <p className="council-none" role="status">{notice ?? "No agents are on this council."}</p>}
        </div>

        <div className={`council-tools${open ? " is-open" : " is-folded"}`} data-council-tools data-council-box={open ? "open" : "folded"}>
          {/* the council's own mark heads the box: folded, it is all there is; pressed, the box opens or folds again */}
          <button
            type="button"
            className="council-tool is-head"
            aria-expanded={open}
            aria-label={open ? `Fold the council of ${title}` : `The council of ${title}: open its box`}
            data-tip={open ? "Fold to its mark" : `Council of ${title}${seats.length ? ` · ${seats.length} agent${seats.length === 1 ? "" : "s"}` : ""}`}
            data-council-box-toggle
            onClick={() => {
              if (box) return;
              setCouncilBox(!open);
              if (open) {
                setAll(false);
                setAbout(false);
              }
            }}
          >
            <CouncilGlyph size={18} />
            {seats.length > 1 && (
              <span className="council-tool-n" aria-hidden>
                {seats.length}
              </span>
            )}
          </button>
          {open && (
            <button type="button" className={`council-tool${about ? " is-on" : ""}`} aria-pressed={about} aria-label="What the council is" data-tip="What is the council?" data-council-about onClick={() => { setAll(false); setAbout((a) => !a); }}>
              <AboutGlyph size={16} />
            </button>
          )}
          {open && onPanel && (
            <button type="button" className={`council-tool${panelOpen ? " is-on" : ""}`} aria-pressed={panelOpen} aria-label={panelOpen ? "Close agents panel" : "Open agents panel"} data-tip={onSay ? `The council of ${title}: its conversation, in the agents panel` : "Members by section"} data-council-panel onClick={onPanel}>
              <PanelGlyph />
            </button>
          )}
          {open && canAsk && onSay && (
            <CouncilComposeButton composer={composer} to={seats.length > 1 ? `all ${seats.length} council members` : seats[0]?.name ?? "an agent"} onOpen={() => { setAbout(false); setSaying(null); }} />
          )}
          {open && onClose && (
            <button type="button" className="council-tool" aria-label="Close council" data-tip="Close" data-kbd="Esc" data-council-close onClick={onClose}>
              <CloseGlyph />
            </button>
          )}
        </div>
        {/* what it is, said once in a line by the box: outside it, as the line to all is (glass inside glass can't blur the grid) */}
        {about && (
          <p className="council-about f-paper" role="note" data-council-about-line>
            <b>The council</b> shows the agents assigned to {kind === "board" ? onSay ? "this grid" : "this grid and its sections" : title}. {canAsk && onSay ? "Choose an agent to talk to them or use the message button to address everyone. Open the agents panel for the full conversation." : "Select an agent to view their profile."}
          </p>
        )}
        {all && canAsk && onSay && (
          <div className="council-tools-say f-paper">
            <SayBox
              composer={composer}
              onVoice={onVoice}
              focus
              label={seats.length > 1 ? `Message all ${seats.length} council members` : seats[0] ? `Message ${seats[0].name}` : "Ask an agent"}
              placeholder={seats.length > 1 ? `To all ${seats.length}…` : seats.length ? `To ${seats[0].name}…` : `What should an agent do ${where}?`}
              onSay={(t) => onSay(t, seats, true)}
            />
          </div>
        )}
      </StageContext.Provider>
    </div>
  );
}

// ---------------------------------------------------------------- who was asked from where

const scopeKey = (s: CouncilScope) => (s.kind === "board" ? GRID_PLACE : s.id);
/** the sessions a council started, and which council: so its agent stays on it while it works */
const launched = new Map<string, string>();
/** the council an agent at work was asked from, if it was asked from one in this window */
function askedFrom(crewId: string): string | undefined {
  const ask = crewAsk(crewId);
  return ask ? launched.get(ask.session) : undefined;
}

/** send one line to a seat's agent, in a section: the server's own agent through a session, one of this computer's through its host. The session, when it's the server's */
export async function tellSeat(seat: (Pick<CouncilSeat, "agentKey" | "name" | "alias"> & Partial<Pick<CouncilSeat, "status" | "mine" | "session" | "crewId">>) | null, text: string, section: { id: string; name: string } | null, from?: CouncilScope, focus?: string, session?: string): Promise<string | undefined> {
  const key = seat?.agentKey ?? "claude";
  if (!key.startsWith("t3:")) {
    const said = section ? `In the “${section.name}” section: ${text}` : text;
    // at work on your ask: the line goes on in the same conversation, the moment this run ends (plan council-conversation)
    const busy = seat?.status === "working" && seat.mine ? (seat.session ?? (seat.crewId ? crewAsk(seat.crewId)?.session : undefined)) : undefined;
    // or the conversation it is said in (a node's terminal), free or not
    const on = busy ?? session;
    if (on) {
      const pref = localStorage.getItem("foundation-runtime");
      if (sendOrWait(on, said, pref && pref !== "auto" ? pref : undefined, seat?.alias, section?.id, focus) === "waiting") toast(`${seat?.name ?? "It"} is at work: it takes this up next, in the same conversation`, "agent");
      if (from) launched.set(on, scopeKey(from));
      return on;
    }
    const fresh = askCrew(said, seat?.alias, section?.id, focus);
    if (from) launched.set(fresh, scopeKey(from));
    return fresh;
  }
  const board = activeBoard()?.boardId;
  const sec = section ?? Object.values(getState().sections).find((s) => !s.parent) ?? null;
  if (!board || !sec) throw new Error("There's no section for it to work in.");
  await api("/api/t3host/threads", { method: "POST", json: { board, section: sec.id, agent: key.slice(3), text, as: seat?.alias } });
  return undefined;
}

/** say one line to some of a council (none: the server's own agent takes it), and keep it for the panel's Council tab */
export function sayToCouncil(scope: CouncilScope, text: string, to: CouncilSeat[], all: boolean, sec: { id: string; name: string } | null, focus?: string, session?: string): Array<Promise<{ name: string; session?: string }>> {
  const list: Array<CouncilSeat | null> = to.length ? to : [null];
  const asks = list.map((s) => {
    // its card shows the run starting at once, before the agent has joined (a seat already at work shows its work)
    if (s && !s.crewId && !s.offline) markPending(s.id);
    return tellSeat(s, text, sec, scope, focus, session).then(
      (session) => {
        if (s && session) pendingSession(s.id, session);
        return { name: s?.name ?? "Claude", ...(session ? { session } : {}) };
      },
      (e: Error) => {
        if (s) clearPending(s.id);
        toast(`${s?.name ?? "Claude"} couldn't take it: ${e.message}`, "bad");
        return { name: s?.name ?? "Claude" };
      },
    );
  });
  logSaid(scope, text, to.length ? to.map((s) => s.name) : ["Claude"], all);
  // the line is kept on the server with the sessions it started, so the conversation outlives this window and reaches the grid
  const board = activeBoard()?.boardId;
  const requestId = `cl_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  if (board) void Promise.all(asks).then((sent) => keepLine(board, scope, text, sent, all, requestId)).catch((e: Error) => toast(`The council's conversation didn't keep that line: ${e.message}`, "bad"));
  // a node's terminal shows the answer itself: no toast there
  if (!focus) toast(to.length > 1 ? `Sent to ${to.length} agents` : `Sent to ${to[0]?.name ?? "Claude"}`, "agent");
  return asks;
}

/** a seat waiting for its agent: it stops waiting when the ask ends without one, or after a while */
function PendingWatch({ id, session, at }: { id: string; session?: string; at: number }) {
  const run = useSession(session ?? null);
  const last = run.turns.at(-1);
  const over = Boolean(session && last && last.status !== "running" && !run.busy);
  useEffect(() => {
    if (over) clearPending(id);
  }, [over, id]);
  useEffect(() => {
    const t = window.setTimeout(() => clearPending(id), Math.max(0, at + PENDING_MS - Date.now()));
    return () => window.clearTimeout(t);
  }, [id, at]);
  return null;
}

// ---------------------------------------------------------------- wired to the open grid

/** the council, wired to the open grid */
export function Council() {
  const scope = useCouncilOpen();
  const ui = useUi();
  if (!scope || ui.presenting) return null;
  return <CouncilLive scope={scope} />;
}

/** the one silhouette a grid shows: chosen at random, once per grid for this window */
const ghostPick = new Map<string, number>();

function CouncilLive({ scope }: { scope: CouncilScope }) {
  const ui = useUi();
  const caps = useCapabilities();
  const shared = !FLOWFORM && caps.grids === "sync";
  const roster = useRoster();
  const board = useActiveBoard();
  const { seats: built, title, sectionId } = useCouncilSeats(scope);
  const notice = useCouncilNotice();
  const waiting = usePending();
  const seats = useMemo(() => built.map((s) => (waiting.has(s.id) && !s.crewId ? { ...s, pending: true } : s)), [built, waiting]);
  // the conversation the server keeps for this council: each seat's answer to the last line rests under its bar
  const kept = useCouncilLines(shared ? null : board?.boardId ?? null, placeOf(scope));
  const answers = useMemo(() => answersBySeat(kept.lines), [kept.lines]);
  const sections = useSyncExternalStore(subscribe, sectionsOf);
  const section = sectionId ? sections[sectionId] : undefined;
  const canAsk = ui.role !== "viewer";
  const ghostKey = seats.map((s) => s.character?.id ?? "").join("|");
  const boardId = board?.boardId ?? "";
  const ghost = useMemo(() => {
    const free = ghostsFor(roster, seats, 64).filter((c): c is RosterCharacter => !!c);
    if (!free.length) return undefined;
    if (!ghostPick.has(boardId)) ghostPick.set(boardId, Math.floor(Math.random() * 1e6));
    return free[ghostPick.get(boardId)! % free.length];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roster, ghostKey, boardId]);

  // a seat's agent has joined: it isn't waiting any more
  useEffect(() => {
    for (const s of built) if (s.crewId && waiting.has(s.id)) clearPending(s.id);
  }, [built, waiting]);
  // what's over the heads here isn't also in the strip over the bar
  useEffect(() => {
    showOnCouncil(seats.flatMap((s) => (s.crewId ? [s.crewId] : [])));
  }, [seats]);
  useEffect(
    () => () => {
      showOnCouncil([]);
      peekAt(null);
    },
    [],
  );

  // a section that's gone takes its council with it
  useEffect(() => {
    if (scope.kind === "section" && !section) closeCouncil();
  }, [scope, section]);
  // a seat that left is no longer the one the agent's pane shows
  useEffect(() => {
    for (const id of councilSelection()) if (!seats.some((s) => s.id === id)) selectSeat(id);
  }, [seats]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || getUi().voice) return;
      const t = e.target as HTMLElement | null;
      // A composer handles Escape itself and returns focus to its own trigger.
      if (t?.closest(".council-say, .search-pop") || document.querySelector(".context-menu, .talk-sheet.is-open")) return;
      // Esc closes the council and nothing else: the grid's own Esc (step up a level, reframe) waits for the next press
      e.stopPropagation();
      closeCouncil();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const boxOpen = useCouncilBox();
  // a section's council stands on its section's card (which comes forward so the figures cover what's above it)
  const [card, setCard] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (scope.kind !== "section") return setCard(null);
    const node = document.querySelector<HTMLElement>(`.section-card[data-section-id="${CSS.escape(scope.id)}"]`);
    setCard(node);
    // an attribute, not a class: the section's own render rewrites its class list (active, picked, confirming …) and a
    // class added here went with it, which left the row line's grab strip over the council's buttons
    node?.setAttribute("data-council", "");
    // they stand above the section: if that's off the top of the paper, the grid moves down to show them (the open box
    // stands taller than the figures, so opening it there makes room too, rather than its keeping clear of the top bar
    // pushing it down onto the section's edge)
    if (node) {
      const cam = camera;
      const need = floorInsets(getUi()).top + ((boxOpen ? COUNCIL_ROOM : FOLDED_ROOM) + 12) * cam.scale;
      const top = node.getBoundingClientRect().top;
      if (top < need) requestSnap({ kind: "view", x: cam.x, y: cam.y + (need - top), scale: cam.scale });
    }
    return () => node?.removeAttribute("data-council");
  }, [scope, section?.id, boxOpen]);

  // a section wider than the window: its buttons keep to the part of its top edge you can see
  const standEl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!card) return;
    const fit = () => {
      const el = standEl.current;
      if (!el) return;
      const rect = card.getBoundingClientRect();
      const inset = floorInsets(getUi());
      const scale = camera.scale || 1;
      el.style.setProperty("--council-start", `${Math.max(0, (inset.left - rect.left) / scale)}px`);
      el.style.setProperty("--council-shift", `${Math.max(0, (rect.right - window.innerWidth + inset.right) / scale)}px`);
    };
    fit();
    const off = onCamera(fit);
    window.addEventListener("resize", fit);
    return () => {
      off();
      window.removeEventListener("resize", fit);
    };
  }, [card, ui.agents, ui.agentInfo, ui.search]);

  // the grid's council at the bottom right: how wide it stands, so the bottom bar's room leaves it clear (GridViewport)
  useLayoutEffect(() => {
    if (scope.kind !== "board") return;
    const el = standEl.current;
    if (!el) return;
    const council = el.querySelector<HTMLElement>(".council")!;
    const measure = () => {
      const row = el.querySelector(".council-row")?.getBoundingClientRect();
      const stand = el.getBoundingClientRect();
      const width = row?.width ? Math.ceil(stand.right - row.left + 16) : 0;
      // The grid tools need a clear row of their own when they no longer fit beside the council.
      const above = stand.width - width < 360;
      el.classList.toggle("above-hud", above);
      const height = Math.ceil(stand.bottom - council.getBoundingClientRect().top);
      if (getUi().councilW !== (above ? 0 : width) || getUi().councilH !== height) {
        setUi({ councilW: above ? 0 : width, councilH: height });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(council);
    for (const n of el.querySelectorAll(".council-row, .council-tools")) ro.observe(n);
    return () => {
      ro.disconnect();
      setUi({ councilW: 0, councilH: 0 });
    };
  }, [scope.kind, seats.length]);

  const sec = section ? { id: section.id, name: section.name } : null;
  const f = floorInsets(ui);
  const stand = (
    <div ref={standEl} className={`council-place is-${scope.kind}`} style={scope.kind === "board" ? { left: f.left, right: f.right, bottom: f.bottom } : undefined} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
      {[...waiting].map(([id, p]) => (
        <PendingWatch key={id} id={id} session={p.session} at={p.at} />
      ))}
      <CouncilView
        key={`${boardId}:${board?.user.id}:${placeOf(scope)}`}
        title={title}
        kind={scope.kind}
        seats={seats}
        ghost={ghost}
        notice={shared && !seats.length ? notice : undefined}
        canAsk={canAsk}
        panelOpen={ui.agents && ui.agentsTab === "council"}
        onClose={closeCouncil}
        onAbout={(s) => {
          // a press keeps it: the sheet becomes the pane
          peekAt(null);
          selectSeat(s.id, true);
          setUi({ agentInfo: true });
        }}
        onHover={(s, on) => (on ? peekAt(s.id, 260) : peekAt(null, 420))}
        onPanel={() => setUi(ui.agents && ui.agentsTab === "council" ? { agents: false } : { agents: true, agentsTab: "council" })}
        onAdd={() => setUi({ agents: true, agentsTab: "add" })}
        onVoice={!FLOWFORM && caps.loaded && !shared && boardId && scope.kind === "board" && board?.user.role !== "viewer" ? (words) => setUi({ voice: { board: boardId, words } }) : undefined}
        onSay={shared ? undefined : (text, to, all) => sayToCouncil(scope, text, to, all, sec)}
        answers={answers}
      />
    </div>
  );
  // a section's lives with its section, in the grid's own space; the grid's is the shell's
  if (scope.kind === "section") return card ? createPortal(stand, card) : null;
  return stand;
}
