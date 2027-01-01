/**
 * The neuron view, drawn (2026-11-30; a level deeper 2026-12-01, Josh: "free floating on the left side, and have
 * the angled thick roads into the node … outlining the grid to distinguish the inputs and outputs … inputs are
 * somewhat labeled before they enter the node … animation and detail and physicality"). The model is
 * neuron/model.ts, the roads' geometry neuron/roads.ts, the live wiring NeuronView.tsx.
 *
 * A stage. The subject is a column down its middle, outlined edge to edge: its council on top, the subject
 * itself, its console at the foot. Everything that feeds it floats in the field to its left, everything it feeds
 * or could feed in the field to its right. Each of those is a node: a card with what it is, its tags, and a look
 * at what it carries. A thick road runs from each node to a port on the column's edge, on the grid's own rules
 * (square out, one long 45°, square in), tinted by the type of data on it; packets ride it only while its source
 * holds a value; a road that isn't wired yet is dashed. Just before a road meets the column it carries its
 * label: the type, what it is, and what the far end is doing with it.
 *
 * Physical: every node sits on a pair of springs (physics/spring.ts). Pick one up and its road follows as you
 * move it; let go and it glides on and settles, kept inside its field. Nodes rise in one after another, roads
 * draw themselves in. Nothing on that path goes through React: springs write the node's `translate` and the
 * roads' `d` directly, one frame at a time.
 *
 * Narrow (under 1040 px), the stage folds: the subject first, then its nodes in two plain lists, no roads.
 *
 * Presentational: it holds no board. `#/design` draws it from a made-up model.
 */

import "./neuron.css";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { Outlet } from "@foundation/protocol";
import { inTone, toneOf } from "../shell/ports";
import { peek } from "../shell/flowPeek";
import { Spring, type SpringConfig } from "../physics/spring";
import type { NeuronEnd, NeuronLane, NeuronMake, NeuronModel, NeuronSubject, NeuronSystem, NeuronTemplate } from "./model";
import type { WireEntry } from "./history";
import { clampTo, curvePath, fieldBottom, floatNodes, portYs, type P } from "./roads";
import { vehicleOf, VEHICLE_SHAPES } from "./vehicles";
import { fieldsOf } from "./carries";
import type { GroundRoad } from "./ground";
import { playFlow } from "../shell/flowPlayer";
import { amountOf, passOf, type Amount } from "../shell/flowScore";
import { sameValue } from "@foundation/protocol";
import { arrivedWords } from "../shell/deliveries";
import { NeuronGround, type GroundHandle } from "./NeuronGround";
import { NeuronPlan } from "./NeuronPlan";
import { CardFace, hasFace } from "./CardFace";
import { DataEmpty, DataView, Thumb } from "./DataView";
import { amountWords, lookOf, rowsLook, type DataLook } from "./dataLook";
import { DataFigure } from "./DataFigure";
import { CentreView } from "./CentreView";
import { BackToGrid } from "../components/BackToGrid";

export interface OutletsState {
  state: "loading" | "ok";
  outlets: Outlet[];
  why?: string;
}
export interface LaneWork {
  kind: "idle" | "working" | "error" | "ok" | "empty";
  text?: string;
}
export interface ConsoleLine {
  id: string;
  at: number;
  who: string;
  /** a person, an agent, or the system */
  by: "person" | "agent" | "system";
  text: string;
  bad?: boolean;
}
/** where an app's code lives (the server's gitsource.ts) */
export interface SourceView {
  kind: "github" | "gitea" | "local";
  name: string;
  url: string;
  branch?: string;
  ahead?: number;
  dirty?: number;
  commits: Array<{ sha: string; message: string; author?: string; at: number; url?: string }>;
}
export interface SourceState {
  card: string;
  /** the card's name */
  name: string;
  state: "loading" | "ok";
  source?: SourceView;
  why?: string;
}
export interface WireHistoryState {
  state: "loading" | "ok" | "error";
  entries: WireEntry[];
  why?: string;
  canUndo: boolean;
  canRedo: boolean;
}
/**
 * A template of what the node could give (2026-12-03, Josh: "the output … should actually be on the right side of
 * the central node as a potential data format that can be pulled from the node, as well as the MCP … potential
 * templates of information can be pulled out of the node, and when it does it creates a live data output node").
 * Each sits on the node's right edge as a tap; pulled out (dragged, or pressed), it makes its output.
 */
export interface NeuronTap {
  id: string;
  /** outlet: a list a card could give (a table, wired); port: an open out port (a table wired from it); csv: a
   *  table's rows as a file; mcp: the grid's address for other programs; look/why: still looking, or nothing now;
   *  pictures: a pile's pictures, as a table beside it (its data out, 2026-12-09: here, not on the pile's bar) */
  kind: "outlet" | "port" | "csv" | "mcp" | "look" | "why" | "golive" | "refresh" | "pictures";
  name: string;
  type: string;
  says: string;
  /** the card it comes out of, and its list or port */
  card?: string;
  outlet?: Outlet;
  /** a port: what is on it now */
  value?: unknown;
  port?: { id: string; name: string; type?: string };
  /** a reason it can't be pulled now (shown, and the tap is held back) */
  held?: string;
  busy?: boolean;
}

export interface NeuronCrumb {
  label: string;
  subject: NeuronSubject;
}

export interface NeuronFrameProps {
  model: NeuronModel;
  /** the way up and down: the grid, the section, the card */
  crumbs?: NeuronCrumb[];
  /** the council over the subject (CouncilView, inline) */
  council?: React.ReactNode;
  /** nothing is happening on the council (no agent at work): it folds to a line, opened by a press */
  councilIdle?: boolean;
  /** the folded council's words ("2 agents") */
  councilWord?: string;
  /** the subject's own picture, when it has one (a page's kept picture) */
  portrait?: React.ReactNode;
  /** what each system card could give, by card id */
  outlets?: Record<string, OutletsState>;
  /** what the far end of a lane is doing with it (the server's word on a fed table) */
  work?: (lane: NeuronLane) => LaneWork | undefined;
  /** when the value on a lane last arrived, as this window saw it */
  arrivedAt?: (lane: NeuronLane) => number | undefined;
  /** an agent on its council is at work: its pane opens on the terminal, where that work is */
  atWork?: boolean;
  console?: { state: "loading" | "ok" | "error" | "off"; lines: ConsoleLine[]; why?: string };
  /** the grid's address for other programs; null: not shown (a viewer, or no server address) */
  mcp?: { all: string; code: string } | null;
  canWrite?: boolean;
  /** an outlet being pulled or fetched now: `${card}:${outlet}` */
  busy?: string | null;
  onClose?: () => void;
  onSubject?: (s: NeuronSubject) => void;
  /** go to a card on the grid (the view closes) */
  onGo?: (id: string) => void;
  onPull?: (card: string, outlet: Outlet) => void;
  onCsv?: (card: string, outlet: Outlet, how: "copy" | "download") => void;
  onRefresh?: (card: string) => void;
  /** start a page card's live page (the view closes and goes to it) */
  onGoLive?: (card: string) => void;
  /** a table inside the subject, as CSV */
  onTableCsv?: (table: string, how: "copy" | "download") => void;
  onCopy?: (text: string, what: string) => void;
  /** make a key and put the command that adds this grid to Claude Code on the clipboard (code mode: one scripting tool) */
  onConnect?: (codeMode: boolean) => void;
  onTerminal?: () => void;
  /** blank templates for a section's empty sides (model.ts blankTemplates); picked, the view makes that primitive in it */
  templates?: NeuronTemplate[];
  onTemplate?: (t: NeuronTemplate) => void;
  /** the company's apps, a blank section's neurons to choose from (the registry's, as on an empty section's shelf) */
  apps?: Array<{ id: string; name: string; says?: string }>;
  onApp?: (id: string) => void;
  /** ask an agent to build the section: the words go to its council, as from the grid */
  onAskBuild?: (text: string) => void;
  /** where the code of each app in it lives: GitHub, Gitea, or a folder on this computer */
  sources?: SourceState[];
  /** the wires touching it, made and taken off, with what putting each back would take */
  history?: WireHistoryState;
  onRevert?: (entry: WireEntry) => void;
  /** take back every change to its wires after this one */
  onRevertTo?: (entry: WireEntry) => void;
  onUndoWire?: () => void;
  onRedoWire?: () => void;
  /** the node's terminal (its first tab in the pane at its foot): NeuronTerminal, live */
  terminal?: React.ReactNode;
  /** a template pulled out of the node's taps (its right edge): it becomes a live output node */
  onTap?: (tap: NeuronTap) => void;
  /** where a pulled table goes, over the stage while it's chosen (the stage zooms out under it) */
  placing?: React.ReactNode;
  /** design page: in the page's flow, not over the window */
  inline?: boolean;
  /** where the floor leaves it room (the panes either side) */
  style?: React.CSSProperties;
}

const GLYPH: Record<string, string> = {
  table: "⊞",
  note: "¶",
  map: "◍",
  media: "▣",
  section: "▢",
  app: "◳",
  link: "↗",
  file: "▣",
  machine: "▣",
  agent: "✦",
  connector: "◉",
  ask: "✉",
  stage: "◆",
  huddle: "◐",
  slack: "◇",
  character: "☺",
  grid: "▦",
  kanban: "▥",
  plancard: "▤",
  artcard: "▨",
  pipeline: "⇢",
  collection: "❖",
  chat: "#",
  chart: "▟",
  gone: "∅",
};
const glyph = (kind: string) => GLYPH[kind] ?? "◳";

const HOW: Record<NeuronSystem["how"], string> = {
  connector: "its system, read by the server",
  page: "a live page in the built-in browser",
  frame: "a page in a frame",
  machine: "a machine",
  file: "a CSV file on the grid",
};
const MAKE_GLYPH: Record<NeuronMake, string> = { app: "◳", file: "⇪", connector: "◉", table: "⊞", map: "◍", note: "¶" };
const SUBJECT_WORD: Record<NeuronSubject["kind"], string> = { grid: "Grid", section: "Section", card: "Card" };

const time = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

// ---- the stage's measures (px)
/** under this the stage folds into plain lists */
const NARROW = 1040;
/** kept clear beside the column: a road's straight lead, where its label rides */
const RESERVE = 190;
const LEAD = 168;
/** how far apart roads meet the column: room for a two-line label over each */
const PITCH = 56;
const FIELD_TOP = 44;
const NODE_GAP = 18;
/** where a road leaves a node: level with its title */
const ATTACH = 21;
/** how far a road's words sit off its hairline, and how far a vehicle pulls off it to show what it carries */
const ROAD_W = 8;
const PULL = 22;
/** a road's strands (row 12s): one per field it carries (carries.ts `fieldsOf`), bowed apart and gathered at its start and
 *  stop; a road that carries one field, or nothing yet, is its one line */
const strandsOf = (fields: number) => (fields > 1 ? Array.from({ length: fields }, (_, k) => k) : []);
/** a label rides this far from where the road meets the column */
const TEXT_IN = 16;
/** a node glides on after it's let go, on a spring a little loose so it settles rather than stops */
const NODE_SPRING: SpringConfig = { stiffness: 210, damping: 24, mass: 1, restDelta: 0.05, restSpeed: 0.05 };

type RoadKind = "live" | "idle" | "maybe";
const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * A road's words, fitted to its straight lead so they never climb its bends onto a neighbour's: the full words are
 * set, measured once, and cut with an ellipsis where they'd run past `room`. The type keeps its own tone.
 */
function fitWords(tp: SVGTextPathElement, words: { type?: string; text: string }, room: number): number {
  const text = tp.parentNode as SVGTextElement | null;
  const put = (type: string, rest: string) => {
    tp.textContent = "";
    if (type) {
      const t = document.createElementNS(SVG_NS, "tspan");
      t.setAttribute("class", "neuron-road-text-type");
      t.textContent = type;
      tp.appendChild(t);
    }
    tp.appendChild(document.createTextNode(rest));
    // the measure leaves out letter-spacing (the caps' tracking): add it per character
    const track = text ? parseFloat(getComputedStyle(text).letterSpacing) || 0 : 0;
    return (text?.getComputedTextLength?.() ?? 0) + track * (type.length + rest.length);
  };
  const cutTo = (type: string, rest: string, w: number) => {
    const all = type.length + rest.length;
    const n = Math.floor((all * room) / w) - 1 - type.length;
    return n >= 3 ? put(type, `${rest.slice(0, n).trimEnd()}…`) : Infinity;
  };
  const type = words.type && words.text ? `${words.type} · ` : "";
  const w = put(type, words.text);
  if (!w || w <= room) return w;
  // cut the words, keeping the type; where even that won't fit, the words alone; where nothing fits, nothing
  if (type && cutTo(type, words.text, w) <= room) return room;
  const w2 = put("", words.text);
  if (w2 <= room || cutTo("", words.text, w2) <= room) return Math.min(w2, room);
  return put("", "");
}
/** more roads than this on one side, and its cards fold to their heads */
const CROWD = 4;
/** the view's own entrance is over before what is on the wires comes in, ms */
const OPENING = 1100;
/** about how long a road is, px: when the next one sets off is timed by it */
const ROAD_PX = 420;
interface NodeSpec {
  id: string;
  side: "in" | "out";
  cls: string;
  tone: string;
  road: RoadKind;
  /** how many fields its road carries (one strand each); one when unset */
  fields?: number;
  /** how much is on it (flowScore.ts), when that is known */
  amount?: Amount | null;
  /** what its road says just before it meets the column */
  label: { type?: string; title: string; says?: string; bad?: boolean; busy?: boolean };
  attrs?: Record<string, string>;
  body: React.ReactNode;
}

function Head({ end, onGo, sub }: { end: NeuronEnd; onGo?: (id: string) => void; sub?: string }) {
  const body = (
    <>
      <i className="neuron-glyph" aria-hidden>
        {glyph(end.kind)}
      </i>
      <span className="neuron-end-name">{end.name}</span>
      {(sub ?? (end.kind !== "section" ? end.section : undefined)) && <span className="neuron-end-where">{sub ?? end.section}</span>}
    </>
  );
  if (!onGo || end.kind === "gone" || end.kind === "section")
    return (
      <span className="neuron-end" data-neuron-end={end.id}>
        {body}
      </span>
    );
  return (
    <button type="button" className="neuron-end is-press" data-neuron-end={end.id} data-tip={`Go to ${end.name} on the grid`} onClick={() => onGo(end.id)}>
      {body}
    </button>
  );
}

/**
 * A blank section's start (2026-12-08, Josh: "allow you to select a neuron or primitive in neuron view, or have the
 * agent help you build one"): in the subject's own card, where its cards would be listed. A primitive, one of the
 * company's apps (a neuron: something with its own ins and outs), or a line to an agent, violet because an agent acts.
 */
function NeuronStart({ title, templates, apps, onTemplate, onApp, onAskBuild }: { title: string; templates: NeuronTemplate[]; apps: Array<{ id: string; name: string; says?: string }>; onTemplate?: (t: NeuronTemplate) => void; onApp?: (id: string) => void; onAskBuild?: (text: string) => void }) {
  const [ask, setAsk] = useState("");
  const send = () => {
    const text = ask.trim();
    if (!text || !onAskBuild) return;
    onAskBuild(text);
    setAsk("");
  };
  if (!templates.length && !apps.length && !onAskBuild) return <p className="neuron-note">Nothing in it yet.</p>;
  return (
    <div className="neuron-start" data-neuron-start>
      <p className="neuron-note">Nothing in it yet. Start it here.</p>
      {onAskBuild && (
        <form
          className="neuron-start-ask"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <span className="neuron-start-mark" aria-hidden>
            ✦
          </span>
          <input
            className="neuron-start-field"
            value={ask}
            onChange={(e) => setAsk(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            placeholder="Ask an agent to build it"
            aria-label={`Ask an agent to build ${title}`}
            data-neuron-start-ask
          />
          <button type="submit" className="f-pill neuron-start-send" disabled={!ask.trim()} data-tip="It works in this section under its own name, where you can watch">
            Ask
          </button>
        </form>
      )}
      {templates.length > 0 && onTemplate && (
        <div className="neuron-start-row">
          <span className="f-eyebrow">A primitive</span>
          <ul className="neuron-cards">
            {templates.map((t) => (
              <li key={t.id}>
                <button type="button" className="neuron-card-chip" onClick={() => onTemplate(t)} data-tip={t.says} data-neuron-start-make={t.make}>
                  <i className="neuron-glyph" aria-hidden>
                    {MAKE_GLYPH[t.make]}
                  </i>
                  <span>{t.name.replace(/^An? /, "").replace(/^./, (c) => c.toUpperCase())}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {apps.length > 0 && onApp && (
        <div className="neuron-start-row">
          <span className="f-eyebrow">A company app</span>
          <ul className="neuron-cards">
            {apps.slice(0, 8).map((a) => (
              <li key={a.id}>
                <button type="button" className="neuron-card-chip" onClick={() => onApp(a.id)} data-tip={a.says ?? `Open ${a.name} in ${title}`} data-neuron-start-app={a.id}>
                  <i className="neuron-glyph" aria-hidden>
                    ◳
                  </i>
                  <span>{a.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const Tags = ({ children }: { children: React.ReactNode }) => <span className="neuron-tags">{children}</span>;
const Tag = ({ children, tone }: { children: React.ReactNode; tone?: boolean }) => <span className={`neuron-tag${tone ? " is-type" : ""}`}>{children}</span>;

/** every node around the subject, in the order they float (top to bottom): what feeds it, what it feeds or could */
function nodesOf(p: NeuronFrameProps, opened: string[], onClose: (id: string) => void): NodeSpec[] {
  const m = p.model;
  const out: NodeSpec[] = [];
  // many roads on a side: each card is its name and what is on its wire, so the side can be taken in at once
  const crowded = { in: m.inputs.length > CROWD, out: m.outputs.length > CROWD };
  const lane = (l: NeuronLane): NodeSpec => {
    const work = p.work?.(l);
    const live = l.value !== undefined;
    const arrived = live ? p.arrivedAt?.(l) : undefined;
    const face = crowded[l.dir] ? undefined : m.face(l.outer.id);
    const look = live ? lookOf(l.value) : undefined;
    // the card's own face where that is something else than the data: a picture, a page, a map, the note being written to
    const kind = face?.primitive.kind;
    const shows = hasFace(face) && (!!face.picture || kind === "media" || kind === "map" || (kind === "note" && l.dir === "out") || (!live && kind !== "panel")) ? face : undefined;
    const beyond = l.beyond.slice(0, 3).map((e) => e.name).join(", ") + (l.beyond.length > 3 ? ` and ${l.beyond.length - 3} more` : "");
    const open = p.onSubject && l.outer.kind !== "gone" ? () => p.onSubject!(l.outer.kind === "section" ? { kind: "section", id: l.outer.id } : { kind: "card", id: l.outer.id }) : undefined;
    const state = work?.kind ?? (live ? "ok" : "idle");
    return {
      id: `${l.dir}:${l.id}`,
      side: l.dir,
      cls: `is-lane is-${state}${live ? " is-live" : ""}`,
      tone: toneOf(l.type),
      road: live || state === "ok" || state === "working" ? "live" : "idle",
      fields: fieldsOf(l.value),
      amount: amountOf(l.value),
      label: { type: l.type, title: l.label || l.port, says: `${work?.text ?? (live ? peek(l.value) : "nothing on it yet")}${arrived ? ` · ${arrivedWords(arrived, Date.now())}` : ""}`, bad: state === "error", busy: state === "working" },
      attrs: { "data-neuron-lane": l.id, "data-neuron-type": l.type },
      body: (
        <>
          <Head end={l.outer} onGo={p.onGo} />
          <Tags>
            <Tag tone>{l.type}</Tag>
            <Tag>
              {l.dir === "in" ? "into" : "out of"} {l.inner.name} · {l.port}
            </Tag>
          </Tags>
          {shows && (
            <button type="button" className="neuron-face" onClick={open} disabled={!open} data-neuron-face={l.outer.id} aria-label={`The neuron view of ${l.outer.name}`} data-tip={open ? `The neuron view of ${l.outer.name}` : undefined}>
              <CardFace face={shows} />
            </button>
          )}
          {/* the data itself, as it came in or as it left */}
          {look && look.kind !== "none" && (
            <button type="button" className={`neuron-carries${crowded[l.dir] ? " is-line" : ""}`} onClick={open} disabled={!open} data-neuron-carries={l.id} aria-label={`The neuron view of ${l.outer.name}`}>
              <span className="neuron-carries-head">
                <b>{amountWords(look) || peek(l.value)}</b>
                {arrived ? <span>{arrivedWords(arrived, Date.now())}</span> : null}
              </span>
              {!crowded[l.dir] && <DataView look={look} />}
            </button>
          )}
          {!live && <DataEmpty says={l.dir === "in" ? "Nothing has come in on this wire yet" : "Nothing has gone out on this wire yet"} />}
          {beyond && (
            <p className="neuron-beyond" data-neuron-beyond={l.beyond.length}>
              {l.dir === "in" ? "fed by" : "goes on to"} <b>{beyond}</b>
            </p>
          )}
        </>
      ),
    };
  };
  const open = (card: NeuronEnd, port: { id: string; name: string; type?: string }, side: "in" | "out"): NodeSpec => ({
    id: `p${side}:${card.id}:${port.id}`,
    side,
    cls: "is-port",
    tone: toneOf(port.type),
    road: "maybe",
    label: { type: port.type ?? "json", title: port.name, says: side === "in" ? "nothing wired into it" : "nothing wired out of it" },
    body: (
      <>
        <span className="neuron-end">
          <i className="neuron-port-dot" aria-hidden />
          <span className="neuron-end-name">{port.name}</span>
          <span className="neuron-end-where">on {card.name}</span>
        </span>
        <Tags>
          <Tag tone>{port.type ?? "json"}</Tag>
          <Tag>an open port</Tag>
        </Tags>
      </>
    ),
  });

  const blank = (t: NeuronTemplate): NodeSpec => ({
    id: t.id,
    side: t.side,
    cls: "is-template",
    tone: toneOf(t.type),
    road: "maybe",
    label: { type: t.type, title: t.name, says: "a blank template" },
    attrs: { "data-neuron-template": t.make },
    body: (
      <>
        <span className="neuron-end">
          <i className="neuron-glyph" aria-hidden>
            {MAKE_GLYPH[t.make]}
          </i>
          <span className="neuron-end-name">{t.name}</span>
        </span>
        <Tags>
          <Tag tone>{t.type}</Tag>
          <Tag>a blank template</Tag>
        </Tags>
        <p className="neuron-note">{t.says}</p>
        {p.onTemplate && p.canWrite && (
          <span className="neuron-presses">
            <button type="button" className="f-pill" onClick={() => p.onTemplate!(t)} data-neuron-make={t.make} data-tip={`Make ${t.name.toLowerCase()} in ${m.title}`}>
              {t.make === "file" ? "Choose a file" : t.make === "app" ? "Open one here" : t.make === "connector" ? "Choose one" : "Add it"}
            </button>
          </span>
        )}
      </>
    ),
  });

  // ---- what feeds it
  for (const l of m.inputs) out.push(lane(l));
  for (const s of m.systems)
    out.push({
      id: `sys:${s.card.id}`,
      side: "in",
      cls: "is-system",
      tone: toneOf(s.how === "connector" ? "bom" : "json"),
      road: "maybe",
      label: { type: "outside", title: s.where || s.card.name, says: `into ${s.card.name}` },
      attrs: { "data-neuron-from": s.card.id },
      body: (
        <>
          <span className="neuron-end">
            <i className="neuron-glyph" aria-hidden>
              {s.how === "connector" ? "◉" : s.how === "machine" ? "▣" : "◈"}
            </i>
            <span className="neuron-end-name">{s.where || s.card.name}</span>
          </span>
          <Tags>
            <Tag>outside Foundation</Tag>
            <Tag>{HOW[s.how]}</Tag>
          </Tags>
        </>
      ),
    });
  for (const { card, port } of m.openIn) out.push(open(card, port, "in"));
  for (const t of p.templates ?? []) if (t.side === "in") out.push(blank(t));

  // ---- what it feeds (what it could give sits on its right edge as taps: tapsOf)
  for (const l of m.outputs) out.push(lane(l));
  for (const t of p.templates ?? []) if (t.side === "out") out.push(blank(t));
  // a tap pulled out as a node of its own: a table's rows as a file, or the address for other programs
  for (const id of opened) {
    const close = (
      <button type="button" className="neuron-node-close" onClick={() => onClose(id)} aria-label="Put it back on the node" data-tip="Put it back on the node's edge" data-neuron-tap-back={id}>
        ✕
      </button>
    );
    if (id === "mcp" && p.mcp)
      out.push({
        id: "mcp",
        side: "out",
        cls: "is-programs is-made",
        tone: "var(--color-agent)",
        road: "idle",
        label: { type: "mcp", title: "other programs", says: "not connected yet" },
        body: (
          <>
            {close}

        <>
          <span className="neuron-end">
            <i className="neuron-glyph" aria-hidden>
              ⌁
            </i>
            <span className="neuron-end-name">Other programs, over MCP</span>
          </span>
          <Tags>
            <span className="neuron-state" data-neuron-mcp-state>
              <i aria-hidden /> Not connected yet
            </span>
          </Tags>
          <p className="neuron-note">
            Let Claude Code, Cursor or any MCP client use {m.subject.kind === "grid" ? "this grid's" : "the whole grid's"} tools, as you.
            {m.subject.kind !== "grid" && " A section or card has no narrower address yet."}
          </p>
          <ol className="neuron-steps">
            <li>
              <span>Copy the command. It makes you a key that lasts 7 days.</span>
              {p.onConnect && (
                <span className="neuron-presses">
                  <button type="button" className="f-pill" onClick={() => p.onConnect!(false)} data-neuron-connect="tools" data-tip="A key, and the command that adds this grid to Claude Code, on the clipboard">
                    Copy for Claude Code
                  </button>
                  <button type="button" className="f-pill" onClick={() => p.onConnect!(true)} data-neuron-connect="code" data-tip="The same, in code mode: one tool that runs a script against the grid's tools">
                    Code mode
                  </button>
                </span>
              )}
            </li>
            <li>
              <span>Paste it in a terminal and start Claude Code. The grid's tools are there.</span>
            </li>
            <li>
              <span>
                Another client: give it this address, and the key as <code className="neuron-inline-code">Authorization: Bearer</code>.
              </span>
              <div className="neuron-address" data-neuron-mcp>
                <code>{p.mcp.all}</code>
                <button type="button" className="f-pill" onClick={() => p.onCopy?.(p.mcp!.all, "The MCP address")}>
                  Copy
                </button>
              </div>
            </li>
          </ol>
        </>
          </>
        ),
      });
    const t = id.startsWith("csv:") ? m.cards.find((c) => c.id === id.slice(4)) : undefined;
    if (t && p.onTableCsv)
      out.push({
        id,
        side: "out",
        cls: "is-file is-made",
        tone: toneOf("data"),
        road: "idle",
        label: { type: "csv", title: t.name, says: "its rows, as a file" },
        attrs: { "data-neuron-table": t.id },
        body: (
          <>
            {close}
            <Head end={t} onGo={m.subject.kind === "card" ? undefined : p.onGo} />
            <Tags>
              <Tag tone>csv</Tag>
              <Tag>its rows, as a file</Tag>
            </Tags>
            <span className="neuron-presses">
              <button type="button" className="f-pill" onClick={() => p.onTableCsv!(t.id, "copy")} data-tip="Its rows, as CSV, on the clipboard">
                Copy CSV
              </button>
              <button type="button" className="f-pill" onClick={() => p.onTableCsv!(t.id, "download")} data-tip="Its rows, as a .csv file">
                Download CSV
              </button>
            </span>
          </>
        ),
      });
  }
  return out;
}

/** what the node could give, as taps on its right edge: each list a card in it could put out, its open out ports, a table's rows as a file, the address for other programs */
export function tapsOf(p: NeuronFrameProps): NeuronTap[] {
  const m = p.model;
  const taps: NeuronTap[] = [];
  for (const s of m.systems) {
    if (s.how === "machine") continue;
    const st = p.outlets?.[s.card.id];
    if (s.outlets && (!st || st.state === "loading")) {
      taps.push({ id: `look:${s.card.id}`, kind: "look", name: s.card.name, type: "data", says: "looking at what it could give…", card: s.card.id, busy: true });
      continue;
    }
    const note = !s.outlets ? (s.mcp ? "It answers through its own MCP tools. Ask an agent what it can do." : "A page in a frame gives only what it emits itself. Show it in the real browser to read its tables.") : st?.why;
    // a page that isn't live: pressing its tap goes live on it (the person's press, on the card)
    if (note && s.how === "page" && p.onGoLive && /Go live/.test(note)) taps.push({ id: `why:${s.card.id}`, kind: "golive", name: `Go live on ${s.card.name}`, type: "page", says: note, card: s.card.id });
    else if (note) taps.push({ id: `why:${s.card.id}`, kind: "why", name: s.card.name, type: "—", says: "nothing to give right now", card: s.card.id, held: note });
    if (s.how === "page" && p.canWrite && p.onRefresh && st?.state === "ok" && st.outlets.some((o) => o.port))
      taps.push({ id: `again:${s.card.id}`, kind: "refresh", name: `Read ${s.card.name} again`, type: "page", says: "its pulled tables, as the live page shows them now", card: s.card.id });
    for (const o of st?.state === "ok" ? st.outlets : []) {
      // pulled already: pulled again, it shows the table it feeds
      taps.push({ id: `ol:${s.card.id}:${o.id}`, kind: "outlet", name: o.name, type: "data", says: `${o.rows} row${o.rows === 1 ? "" : "s"} × ${o.columns.length} column${o.columns.length === 1 ? "" : "s"}${o.port ? " · pulled" : ""}`, card: s.card.id, outlet: o, busy: p.busy === `${s.card.id}:${o.id}`, ...(p.canWrite ? {} : { held: "Only someone who can change this grid pulls it out" }) });
    }
  }
  for (const { card, port, value } of m.openOut)
    taps.push({ value, id: `pout:${card.id}:${port.id}`, kind: "port", name: `${card.name} · ${port.name}`, type: port.type ?? "json", says: `out of ${card.name} · nothing wired yet`, card: card.id, port, ...(p.canWrite ? {} : { held: "Only someone who can change this grid wires it" }) });
  // a pile of pictures: what it holds, as a table beside it
  const prim = m.centre?.primitive;
  if (m.subject.kind === "card" && prim?.kind === "media" && prim.pictures.length > 1)
    taps.push({ id: `pictures:${m.subject.id}`, kind: "pictures", name: "Its pictures", type: "data", says: `${prim.pictures.length} pictures, a row each, as a table beside it`, card: m.subject.id, ...(p.canWrite ? {} : { held: "Only someone who can change this grid makes the table" }) });
  if (p.onTableCsv) for (const t of m.cards.filter((c) => c.kind === "table").slice(0, 6)) taps.push({ id: `csv:${t.id}`, kind: "csv", name: t.name, type: "csv", says: "its rows, as a file", card: t.id });
  if (p.mcp) taps.push({ id: "mcp", kind: "mcp", name: "Other programs", type: "mcp", says: "this grid's tools, over MCP" });
  return taps;
}

/** a chevron: down folds away (or opens what is above), up opens */
const FoldGlyph = ({ up = false }: { up?: boolean }) => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden style={up ? { rotate: "180deg" } : undefined}>
    <path d="M3 4.5 6 7.5l3-3" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const SOURCE_WORD: Record<SourceView["kind"], string> = { github: "GitHub", gitea: "Gitea", local: "This computer" };
const ago = (at: number) => {
  const s = Math.max(0, (Date.now() - at) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
};

/** where the code of each app in it lives: its repository's branch and its last commits */
function Sources({ list }: { list: SourceState[] }) {
  return (
    <section className="neuron-record neuron-source" aria-label="Where its code lives" data-neuron-source>
      <header className="neuron-record-head">
        <span className="f-eyebrow">Source</span>
        <span className="neuron-record-what">where its code lives</span>
      </header>
      {list.map((s) => (
        <div key={s.card} className="neuron-repo" data-neuron-repo={s.card} data-neuron-repo-kind={s.source?.kind ?? (s.state === "loading" ? "loading" : "none")}>
          <div className="neuron-repo-head">
            <span className={`neuron-repo-kind is-${s.source?.kind ?? "none"}`}>{s.source ? SOURCE_WORD[s.source.kind] : s.state === "loading" ? "…" : "—"}</span>
            {s.source ? (
              s.source.kind === "local" ? (
                <span className="neuron-repo-name" title={s.source.url}>
                  {s.source.name}
                </span>
              ) : (
                <a className="neuron-repo-name" href={s.source.url} target="_blank" rel="noreferrer">
                  {s.source.name}
                </a>
              )
            ) : (
              <span className="neuron-repo-name">{s.name}</span>
            )}
            {s.source?.branch && (
              <span className="neuron-repo-branch" data-tip={s.source.kind === "local" ? "The branch checked out there" : "Its default branch"}>
                ⎇ {s.source.branch}
              </span>
            )}
            {!!s.source?.ahead && <span className="neuron-repo-flag">{s.source.ahead} not pushed</span>}
            {!!s.source?.dirty && <span className="neuron-repo-flag">{s.source.dirty} changed</span>}
          </div>
          {s.state === "loading" && <p className="neuron-note">Reading its repository…</p>}
          {s.why && <p className="neuron-note is-why">{s.why}</p>}
          {s.source && s.source.commits.length > 0 && (
            <ol className="neuron-commits" aria-label={`The last commits to ${s.source.name}`}>
              {s.source.commits.slice(0, 5).map((c, i) => (
                <li key={`${c.sha}${i}`} className="neuron-commit">
                  <i className="neuron-commit-dot" aria-hidden />
                  {c.url ? (
                    <a className="neuron-commit-sha" href={c.url} target="_blank" rel="noreferrer">
                      {c.sha}
                    </a>
                  ) : (
                    <code className="neuron-commit-sha">{c.sha}</code>
                  )}
                  <span className="neuron-commit-msg">{c.message}</span>
                  <span className="neuron-commit-when">{c.at ? ago(c.at) : ""}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      ))}
    </section>
  );
}

/** the wires touching it, made and taken off: each can be put back, and the putting back taken back */
function History({ h, canWrite, onRevert, onRevertTo, onUndo, onRedo }: { h: WireHistoryState; canWrite: boolean; onRevert?: (e: WireEntry) => void; onRevertTo?: (e: WireEntry) => void; onUndo?: () => void; onRedo?: () => void }) {
  const list = h.entries.slice(-12).reverse();
  return (
    <section className="neuron-record neuron-history" aria-label="Its connections, over time" data-neuron-history>
      <header className="neuron-record-head">
        <span className="f-eyebrow">Connections</span>
        <span className="neuron-record-what">made and taken off</span>
        {canWrite && (
          <span className="neuron-history-steps">
            <button type="button" className="top-btn" disabled={!h.canUndo} onClick={onUndo} aria-label="Undo your last change to a wire" data-tip="Undo your last change to a wire" data-neuron-wire-undo>
              ↶
            </button>
            <button type="button" className="top-btn" disabled={!h.canRedo} onClick={onRedo} aria-label="Redo it" data-tip="Redo it" data-neuron-wire-redo>
              ↷
            </button>
          </span>
        )}
      </header>
      {h.state === "loading" && <p className="neuron-note">Reading its history…</p>}
      {h.state === "error" && <p className="neuron-note is-why">{h.why ?? "Its history couldn't be read."}</p>}
      {h.state === "ok" && list.length === 0 && <p className="neuron-note">No wire has been made or taken off here yet.</p>}
      {list.length > 0 && (
        <ol className="neuron-wires">
          {list.map((e, i) => (
            <li key={e.id} className={`neuron-wire is-${e.did}`} data-neuron-wire={e.wire} data-neuron-did={e.did}>
              <i className="neuron-wire-mark" aria-hidden>
                {e.did === "connected" ? "+" : "−"}
              </i>
              <span className="neuron-wire-text">
                <b>{e.text}</b>
                <span>
                  {e.did} by {e.who} · {ago(e.at)}
                </span>
              </span>
              {canWrite && (
                <span className="neuron-wire-acts">
                  <button type="button" className="f-pill" disabled={!e.undo} onClick={() => onRevert?.(e)} data-tip={e.undo ? (e.undo.kind === "remove" ? "Take this wire off" : "Put this wire back") : e.why} data-neuron-revert>
                    {e.did === "connected" ? "Disconnect" : "Reconnect"}
                  </button>
                  {i > 0 && (
                    <button type="button" className="f-pill" onClick={() => onRevertTo?.(e)} data-tip="Put every wire here back as it was just after this" data-neuron-revert-to>
                      Back to here
                    </button>
                  )}
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

interface Sim {
  sx: Spring;
  sy: Spring;
  side: "in" | "out";
  w: number;
  h: number;
  /** where a person put it (kept inside its field) */
  user?: P;
  off: Array<() => void>;
}
interface Geo {
  fields: Record<"in" | "out", { x: number; y: number; w: number; h: number }>;
  colL: number;
  colR: number;
  band: { top: number; bottom: number; centre: number; card?: { l: number; r: number; t: number; b: number } };
  w: number;
  h: number;
}

/** where people left nodes, by view and node, for this window's visit */
const placed = new Map<string, P>();
/** the taps pulled out as nodes of their own, by view */
const openedBy = new Map<string, string[]>();

/** the column's width, as a person left it (it stays centred: both its edges move) */
const COL_KEY = "foundation-neuron-col-w";
const PANE_KEY = "foundation-neuron-pane-h";
/** something happened in the pane this recently: it opens by itself */
const PANE_RECENT = 5 * 60_000;
const readNum = (k: string) => {
  try {
    const v = Number(localStorage.getItem(k));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
};
const keepNum = (k: string, v: number) => {
  try {
    localStorage.setItem(k, String(Math.round(v)));
  } catch {
    /* private window: for this visit only */
  }
};

type PaneTab = "terminal" | "connections" | "source" | "activity";

export function NeuronFrame(p: NeuronFrameProps) {
  const { model: m } = p;
  const viewKey = `${m.board}/${m.subject.kind}/${"id" in m.subject ? m.subject.id : ""}`;
  const [opened, setOpened] = useState<string[]>(() => openedBy.get(viewKey) ?? []);
  useEffect(() => {
    openedBy.set(viewKey, opened);
  }, [viewKey, opened]);
  const taps = tapsOf(p).filter((t) => !opened.includes(t.id));
  // ---- what it could give, pressed: it becomes its output (a node of its own, a live table, the page live)
  const pullTap = (t: NeuronTap) => {
    if (t.held || t.kind === "look" || t.kind === "why" || t.busy) return;
    if (t.kind === "csv" || t.kind === "mcp") setOpened((o) => (o.includes(t.id) ? o : [...o, t.id]));
    else if (t.kind === "golive" && t.card) p.onGoLive?.(t.card);
    else if (t.kind === "refresh" && t.card) p.onRefresh?.(t.card);
    else p.onTap?.(t);
  };
  // what it gives and could give, on its right: the wired outputs first, then each tap as a ghosted output node on a
  // could-be road (2026-12-10, Josh: "put the potential outputs as ghosted templates on the right side")
  const pile = m.centre?.primitive.kind === "media" && m.centre.primitive.media === "image" ? m.centre.primitive.pictures : undefined;
  const nodes = [...nodesOf(p, opened, (id) => setOpened((o) => o.filter((x) => x !== id))), ...taps.map((t) => ghostOf(t, pullTap, taps.length <= GLIMPSES, m, pile, p.mcp?.all))];
  const ins = nodes.filter((n) => n.side === "in");
  const outs = nodes.filter((n) => n.side === "out");
  const ids = nodes.map((n) => n.id).join("|");
  const tabs: Array<{ id: PaneTab; name: string }> = [
    ...(p.terminal ? [{ id: "terminal" as const, name: "Terminal" }] : []),
    ...(p.history ? [{ id: "connections" as const, name: "Connections" }] : []),
    ...((p.sources?.length ?? 0) > 0 ? [{ id: "source" as const, name: "Source" }] : []),
    ...(p.console && p.console.state !== "off" ? [{ id: "activity" as const, name: "Activity" }] : []),
  ];
  const [tab, setTab] = useState<PaneTab | null>(null);
  const shownTab = tab && tabs.some((t) => t.id === tab) ? tab : (tabs[0]?.id ?? null);
  const [colW, setColW] = useState<number | null>(() => readNum(COL_KEY));
  const [paneH, setPaneH] = useState<number>(() => readNum(PANE_KEY) ?? 300);
  // the council and the pane fold away while nothing is happening in them (2026-12-09, Josh: "The console can be
  // collapsed as well as the agent council during neuron view if there is nothing happening"); a press opens either,
  // and a person's own press holds until they press again
  const [councilOpen, setCouncilOpen] = useState<boolean | null>(null);
  const councilShown = councilOpen ?? !p.councilIdle;
  const paneBusy = !!p.console?.lines.some((l) => Date.now() - l.at < PANE_RECENT);
  const [paneOpen, setPaneOpen] = useState<boolean | null>(null);
  const paneShown = paneOpen ?? (paneBusy || !!p.atWork);
  const words = (
    <div className="neuron-core-words">
      <span className="f-eyebrow neuron-kind">{SUBJECT_WORD[m.subject.kind]}</span>
      <p className="neuron-what">
        {m.what}
        {m.inside > 0 && ` · ${m.inside} wire${m.inside === 1 ? "" : "s"} inside it`}
      </p>
    </div>
  );
  const lanesRef = useRef<NeuronLane[]>([]);
  const linkEls = useRef(new Map<string, SVGPathElement>());
  const roadsEl = useRef<SVGSVGElement>(null);
  const linksEl = useRef<SVGSVGElement>(null);
  const ground = useRef<GroundHandle>(null);
  /** each road's tone and load, for the ground under it */
  const loads = useRef(new Map<string, { tone: string; road: RoadKind; amount: Amount | null }>());
  /** where each road's gate stands in the card's edge (NeuronPlan, or the ledger's own line), down the stage */
  const gates = useRef(new Map<string, number>());

  const stage = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const core = useRef<HTMLDivElement>(null);
  const councilEl = useRef<HTMLDivElement>(null);
  const consoleEl = useRef<HTMLDivElement>(null);
  const fieldEls = useRef<Record<"in" | "out", HTMLDivElement | null>>({ in: null, out: null });
  const nodeEls = useRef(new Map<string, HTMLElement>());
  const roadEls = useRef(new Map<string, SVGGElement>());
  const sims = useRef(new Map<string, Sim>());
  const geo = useRef<Geo | null>(null);
  const order = useRef<Record<"in" | "out", string[]>>({ in: [], out: [] });
  order.current = { in: ins.map((n) => n.id), out: outs.map((n) => n.id) };
  const [narrow, setNarrow] = useState(false);
  const [hot, setHot] = useState<string | null>(null);
  const hotRef = useRef<string | null>(null);
  /** each road's words, for fitting them to its lead in draw() */
  const wordsOf = useRef(new Map<string, { type?: string; title: string; says?: string; key: string }>());
  hotRef.current = hot;
  const callout = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/[^\w-]/g, "");
  const [held, setHeld] = useState<string | null>(null);
  const frame = useRef(0);

  /** the roads, their ports and their labels, from where the springs are now (one frame's work, no layout read) */
  const draw = useCallback(() => {
    frame.current = 0;
    const g = geo.current;
    if (!g) return;
    /** where each road meets the column, by side: the node's own light connectors run from there to its card */
    const met: Record<"in" | "out", Array<{ id: string; y: number }>> = { in: [], out: [] };
    const beds: Array<GroundRoad & { tone: string }> = [];
    const lay = (id: string, bed: string, d: string, dx = 0, clear?: GroundRoad["clear"]) => {
      const load = loads.current.get(id);
      if (d && load && load.road !== "maybe") beds.push({ id: bed, d, dx, live: load.road === "live", amount: load.amount, tone: load.tone, clear });
    };
    for (const side of ["in", "out"] as const) {
      const f = g.fields[side];
      const list = order.current[side].flatMap((id) => {
        const s = sims.current.get(id);
        return s ? [{ id, s, y: f.y + s.sy.value + Math.min(ATTACH, s.h / 2) }] : [];
      });
      const ys = portYs(list.map((n) => n.y), g.band, PITCH);
      list.forEach(({ id, s, y }, i) => {
        const port = ys[i];
        met[side].push({ id, y: port });
        // in: node → port, its straight lead (where its words ride) beside the column; out: port → node, the lead first
        const nodeX = side === "in" ? f.x + s.sx.value + s.w : f.x + s.sx.value;
        const portX = side === "in" ? g.colL : g.colR;
        const way = (bow = 0) =>
          side === "in" ? curvePath({ x: nodeX, y }, { x: portX, y: port }, { leadOut: 18, leadIn: LEAD, bow }) : curvePath({ x: portX, y: port }, { x: nodeX, y }, { leadOut: LEAD, leadIn: 18, bow });
        const main = way();
        const leadRun = side === "in" ? main.leadIn : main.leadOut;
        const road = roadEls.current.get(id);
        if (road) {
          for (const path of road.querySelectorAll<SVGPathElement>(".neuron-road-core, .neuron-road-hit")) path.setAttribute("d", main.d);
          // one strand per field it carries: bowed apart along the curve, gathered into its start and its stop
          const threads = road.querySelectorAll<SVGPathElement>(".neuron-road-strand");
          const spread = Math.min(16, threads.length * 2.2);
          threads.forEach((el, k) => {
            const t = threads.length > 1 ? k / (threads.length - 1) - 0.5 : 0;
            el.setAttribute("d", way(t * 2 * spread).d);
          });
          // the data leaves at its start mark and arrives at its stop: an input's at its node and the column, an output's the other way
          const [from, to] = side === "in" ? [{ x: nodeX, y }, { x: portX, y: port }] : [{ x: portX, y: port }, { x: nodeX, y }];
          road.querySelector(".neuron-road-start")?.setAttribute("transform", `translate(${from.x.toFixed(1)} ${from.y.toFixed(1)})`);
          road.querySelector(".neuron-road-stop")?.setAttribute("transform", `translate(${to.x.toFixed(1)} ${to.y.toFixed(1)})`);
        }
        // its words ride the road itself, ending where it meets the column (in) or starting there (out)
        const core = road?.querySelector<SVGPathElement>(".neuron-road-core");
        let wordsW = 0;
        const total = core?.getTotalLength?.() ?? 0;
        if (road && core && total) {
          // a road drawn in on pathLength=1 reads its offsets on that scale
          const unit = core.hasAttribute("pathLength") ? Number(core.getAttribute("pathLength")) / total : 1;
          const off = (side === "in" ? Math.max(0, total - TEXT_IN) : TEXT_IN) * unit;
          for (const tp of road.querySelectorAll("textPath")) tp.setAttribute("startOffset", off.toFixed(5));
          // fitted again only when its lead's room changes (in 8 px steps), not on every frame of a drag
          // (under 56 px there's no room for words: the callout says them)
          const room = Math.floor((leadRun - TEXT_IN - 6) / 8) * 8;
          const spec = wordsOf.current.get(id);
          if (spec && road.dataset.room !== `${room}|${spec.key}`) {
            road.dataset.room = `${room}|${spec.key}`;
            const [top, says] = road.querySelectorAll<SVGTextPathElement>("textPath");
            const fits = room >= 56;
            road.classList.toggle("is-wordless", !fits);
            const a = top ? fitWords(top, { type: spec.type, text: fits ? spec.title : "" }, room) : 0;
            const b = says ? fitWords(says, { text: fits ? (spec.says ?? "") : "" }, room) : 0;
            road.dataset.words = String(Math.ceil(Math.max(a, b)));
          }
          wordsW = Number(road.dataset.words) || 0;
          // under the pointer, one of its vehicles pulls off to the side of the lead and says what it carries
          if (hotRef.current === id) {
            const at = side === "in" ? Math.max(0, total - LEAD * 0.62) : Math.min(total, LEAD * 0.62);
            const pt = core.getPointAtLength(at);
            road.querySelector(".neuron-parked")?.setAttribute("transform", `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`);
            const call = callout.current;
            if (call) {
              call.style.left = `${pt.x}px`;
              call.style.top = `${pt.y - PULL - 10}px`;
            }
          }
        }
        // the ground swells under it, clear of its words
        lay(id, id, main.d, 0, wordsW ? { x: side === "in" ? portX - TEXT_IN - wordsW - 6 : portX + TEXT_IN - 6, y: port - 22, w: wordsW + 12, h: 44 } : undefined);
      });
    }
    // the node's connectors: each real road carried on from its port on the column's edge to the card's edge, spread
    // down it in the order the roads arrive, so what comes in and goes out is seen to start and stop at the node itself.
    // A road that only could be doesn't reach the card yet: it ends at the column, in its hollow mark
    const card = g.band.card;
    const reach = (id: string, d: string) => {
      linkEls.current.get(id)?.setAttribute("d", d);
      roadEls.current.get(id)?.classList.toggle("has-link", !!d);
    };
    for (const side of ["in", "out"] as const) {
      const all = met[side].slice().sort((a, b) => a.y - b.y);
      const list = all.filter(({ id }) => !roadEls.current.get(id)?.classList.contains("is-maybe"));
      for (const { id } of all) if (!list.some((n) => n.id === id)) reach(id, "");
      list.forEach(({ id, y }, i) => {
        if (!card) return reach(id, "");
        const span = Math.max(0, card.b - card.t - 40);
        // to its own gate: the card it feeds in the plan, or its line in the ledger, while that is in sight
        const gate = gates.current.get(id);
        const at = gate !== undefined ? Math.max(card.t + 8, Math.min(card.b - 8, gate)) : card.t + 20 + (list.length === 1 ? span / 2 : (span * i) / (list.length - 1));
        const from = side === "in" ? { x: 0, y } : { x: card.r - g.colL, y: at };
        const to = side === "in" ? { x: card.l - g.colL, y: at } : { x: g.colR - g.colL, y };
        const run = to.x - from.x;
        if (run < 12) return reach(id, "");
        const d = curvePath(from, to, { leadOut: 6, leadIn: 6 }).d;
        reach(id, d);
        lay(id, `link:${id}`, d, g.colL);
      });
    }
    ground.current?.lay(beds, { w: g.w, h: g.h });
  }, []);
  const drawSoon = useCallback(() => {
    if (!frame.current) frame.current = requestAnimationFrame(draw);
  }, [draw]);

  /** where roads may meet the column, in the stage's own space: beside the subject, between its council and its console */
  const readBand = useCallback((): Geo["band"] | null => {
    const st = stage.current;
    if (!st) return null;
    const top = st.getBoundingClientRect().top;
    const rel = (el: HTMLElement | null) => (el ? { top: el.getBoundingClientRect().top - top, bottom: el.getBoundingClientRect().bottom - top } : null);
    const c = rel(core.current) ?? { top: 0, bottom: st.clientHeight };
    const under = rel(councilEl.current)?.bottom ?? c.top - 80;
    const over = rel(consoleEl.current)?.top ?? c.bottom + 80;
    const box = core.current?.getBoundingClientRect();
    const left = st.getBoundingClientRect().left;
    gates.current.clear();
    for (const el of core.current?.querySelectorAll<HTMLElement>("[data-neuron-gate]") ?? []) {
      const r = el.getBoundingClientRect();
      gates.current.set(el.dataset.neuronGate!, r.top + r.height / 2 - top);
    }
    // a card's own ways in and out: a road meets the line that names its port, several at one port a little apart
    const at = new Map<string, number>();
    for (const l of [...lanesRef.current]) {
      const li = core.current?.querySelector<HTMLElement>(`[data-neuron-give-dir="${l.dir}"][data-neuron-give="${CSS.escape(l.at)}" i]`);
      if (!li) continue;
      const r = li.getBoundingClientRect();
      const nth = at.get(`${l.dir}:${l.at}`) ?? 0;
      at.set(`${l.dir}:${l.at}`, nth + 1);
      gates.current.set(`${l.dir}:${l.id}`, r.top + 10 + nth * 9 - top);
    }
    return { top: under + 30, bottom: Math.max(under + 30, over - 14), centre: (c.top + c.bottom) / 2 + 8, ...(box ? { card: { l: box.left - left, r: box.right - left, t: box.top - top, b: box.bottom - top } } : {}) };
  }, []);
  /** the fields scrolled under the column: its ports moved with it */
  const onScroll = useCallback(() => {
    const band = readBand();
    if (!geo.current || !band) return;
    geo.current.band = band;
    drawSoon();
  }, [readBand, drawSoon]);

  /** read the stage once, say where every node should float, and send each there on its springs */
  const measure = useCallback(() => {
    const st = stage.current;
    const col = column.current;
    if (!st || !col) return;
    const w = st.clientWidth;
    const isNarrow = w < NARROW;
    setNarrow(isNarrow);
    if (isNarrow) {
      geo.current = null;
      for (const el of nodeEls.current.values()) el.style.translate = "";
      st.style.removeProperty("--need");
      return;
    }
    // the column's inside holds still while the fields scroll: it is as tall as what can be seen
    st.style.setProperty("--view-h", `${st.parentElement?.clientHeight ?? st.clientHeight}px`);
    const fields = {} as Geo["fields"];
    let need = 0;
    for (const side of ["in", "out"] as const) {
      const el = fieldEls.current[side];
      if (!el) continue;
      const f = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
      fields[side] = f;
      const list = order.current[side].flatMap((id) => {
        const node = nodeEls.current.get(id);
        return node ? [{ id, node }] : [];
      });
      const heights = list.map((n) => n.node.offsetHeight);
      const nodeW = Math.max(240, ...list.map((n) => n.node.offsetWidth));
      const at = floatNodes(heights, { w: f.w, h: f.h, nodeW, reserve: RESERVE, top: FIELD_TOP, gap: NODE_GAP });
      need = Math.max(need, f.y + fieldBottom(heights, at) + 28);
      list.forEach(({ id, node }, i) => {
        const size = { w: node.offsetWidth, h: heights[i] };
        const auto = { x: side === "in" ? at[i].x : f.w - size.w - at[i].x, y: at[i].y };
        const mine = placed.get(`${viewKey}/${id}`);
        const to = mine ? clampTo(mine, size, f) : auto;
        let s = sims.current.get(id);
        if (!s) {
          const sx = new Spring(to.x, NODE_SPRING);
          const sy = new Spring(to.y, NODE_SPRING);
          const write = () => {
            node.style.translate = `${sx.value.toFixed(1)}px ${sy.value.toFixed(1)}px`;
            drawSoon();
          };
          s = { sx, sy, side, ...size, off: [sx.onChange(write), sy.onChange(write)] };
          sims.current.set(id, s);
          write();
        } else {
          s.w = size.w;
          s.h = size.h;
          s.side = side;
          // re-point the writer at this element (a node can be remounted), then send it on
          s.off.forEach((f0) => f0());
          const s0 = s;
          const write = () => {
            node.style.translate = `${s0.sx.value.toFixed(1)}px ${s0.sy.value.toFixed(1)}px`;
            drawSoon();
          };
          s.off = [s.sx.onChange(write), s.sy.onChange(write)];
          write();
          if (held !== id) {
            s.sx.to(to.x);
            s.sy.to(to.y);
          }
        }
      });
    }
    for (const [id, s] of sims.current)
      if (!order.current.in.includes(id) && !order.current.out.includes(id)) {
        s.off.forEach((f0) => f0());
        sims.current.delete(id);
      }
    st.style.setProperty("--need", `${Math.ceil(need)}px`);
    geo.current = { fields, colL: col.offsetLeft, colR: col.offsetLeft + col.offsetWidth, band: readBand() ?? { top: 0, bottom: st.clientHeight, centre: st.clientHeight / 2 }, w, h: st.offsetHeight };
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewKey, draw, drawSoon, held, readBand]);

  // measure after every render that changes what's on the stage, and whenever anything on it changes size
  useLayoutEffect(() => {
    measure();
  }, [measure, ids, narrow, m.missing]);
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    });
    for (const el of [stage.current, core.current, core.current?.querySelector("[data-neuron-plan]"), councilEl.current, consoleEl.current, ...nodeEls.current.values()]) if (el) ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [measure, ids, narrow]);
  // the parked vehicle and its callout go where the hot road's lead is now
  useLayoutEffect(() => {
    draw();
  }, [hot, draw]);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      for (const s of sims.current.values()) s.off.forEach((f0) => f0());
      sims.current.clear();
    },
    [],
  );

  // ---- picking a node up: it follows the pointer, its road with it; let go and it glides on, kept in its field
  const drag = useRef<{ id: string; px: number; py: number; x0: number; y0: number; moved: boolean; last: { t: number; x: number; y: number }; v: P } | null>(null);
  const onDown = (id: string) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (narrow || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, a, input, code, .flow-sample")) return;
    const s = sims.current.get(id);
    if (!s) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id, px: e.clientX, py: e.clientY, x0: s.sx.value, y0: s.sy.value, moved: false, last: { t: performance.now(), x: e.clientX, y: e.clientY }, v: { x: 0, y: 0 } };
    setHeld(id);
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const s = d && sims.current.get(d.id);
    if (!d || !s) return;
    const dx = e.clientX - d.px;
    const dy = e.clientY - d.py;
    if (!d.moved && Math.hypot(dx, dy) < 3) return;
    d.moved = true;
    const now = performance.now();
    const dt = Math.max(1, now - d.last.t) / 1000;
    d.v = { x: (e.clientX - d.last.x) / dt, y: (e.clientY - d.last.y) / dt };
    d.last = { t: now, x: e.clientX, y: e.clientY };
    s.sx.set(d.x0 + dx);
    s.sy.set(d.y0 + dy);
    // a held card leans into its motion, at most 2.5° (DESIGN §1.5)
    nodeEls.current.get(d.id)?.style.setProperty("--lean", `${Math.max(-2.5, Math.min(2.5, d.v.x / 600)).toFixed(2)}deg`);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    setHeld(null);
    if (d) nodeEls.current.get(d.id)?.style.setProperty("--lean", "0deg");
    const s = d && sims.current.get(d.id);
    const f = d && s && geo.current?.fields[s.side];
    if (!d || !s || !f || !d.moved) return;
    // it glides on with the speed it had, to a rest inside its field
    const cap = (v: number) => Math.max(-2400, Math.min(2400, v));
    s.sx.fling(cap(d.v.x));
    s.sy.fling(cap(d.v.y));
    const rest = clampTo({ x: s.sx.goal, y: s.sy.goal }, s, f);
    s.sx.to(rest.x);
    s.sy.to(rest.y);
    placed.set(`${viewKey}/${d.id}`, rest);
  };

  // ---- the column's edges: either one widens it, both move, so the node stays in the middle
  const grip = useRef<{ x0: number; w0: number; dir: 1 | -1 } | null>(null);
  const onGripDown = (dir: 1 | -1) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !column.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    grip.current = { x0: e.clientX, w0: column.current.offsetWidth, dir };
  };
  const onGripMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = grip.current;
    const st = stage.current;
    if (!g || !st) return;
    // the fields either side keep room for a node each
    const max = Math.max(360, st.clientWidth - 2 * 250);
    setColW(Math.round(Math.max(340, Math.min(max, g.w0 + 2 * g.dir * (e.clientX - g.x0)))));
  };
  const onGripUp = () => {
    if (grip.current && column.current) keepNum(COL_KEY, column.current.offsetWidth);
    grip.current = null;
  };
  const resetCol = () => {
    setColW(null);
    try {
      localStorage.removeItem(COL_KEY);
    } catch {
      /* nothing kept */
    }
  };
  // ---- the pane at its foot: its top edge sets how tall it is
  const paneGrip = useRef<{ y0: number; h0: number } | null>(null);
  const onPaneDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    paneGrip.current = { y0: e.clientY, h0: paneH };
  };
  const onPaneMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = paneGrip.current;
    if (!g) return;
    const max = Math.max(160, (stage.current?.parentElement?.clientHeight ?? 800) * 0.7);
    setPaneH(Math.round(Math.max(120, Math.min(max, g.h0 - (e.clientY - g.y0)))));
  };
  const onPaneUp = () => {
    if (paneGrip.current) keepNum(PANE_KEY, paneH);
    paneGrip.current = null;
  };
  useLayoutEffect(() => {
    measure();
  }, [colW, paneH, measure]);

  const refOf = <T extends Element>(map: React.RefObject<Map<string, T>>, id: string) => (el: T | null) => {
    if (el) map.current.set(id, el);
    else map.current.delete(id);
  };

  const blanks = (side: "in" | "out") => (p.templates ?? []).filter((t) => t.side === side).length;
  const field = (side: "in" | "out", list: NodeSpec[]) => (
    <div
      className={`neuron-field is-${side}`}
      data-neuron-side={side}
      ref={(el) => {
        fieldEls.current[side] = el;
      }}
    >
      <div className="neuron-field-cap">
        <span className="f-eyebrow">{side === "in" ? "In" : "Out"}</span>
        <span className="neuron-field-count">
          {side === "in"
            ? `${m.inputs.length} wired${m.systems.length ? ` · ${m.systems.length} from outside` : ""}${m.openIn.length ? ` · ${m.openIn.length} open` : ""}${blanks("in") ? ` · ${blanks("in")} it could take` : ""}`
            : `${m.outputs.length} wired${list.length - m.outputs.length > 0 ? ` · ${list.length - m.outputs.length} it could give` : ""}`}
        </span>
      </div>
      {list.length === 0 && <p className="neuron-note neuron-field-none">{side === "in" ? (m.subject.kind === "grid" ? "A grid's wires all run inside it." : "Nothing comes into it from outside.") : "Nothing leaves it."}</p>}
      {list.map((n, i) => (
        <div
          key={n.id}
          ref={refOf(nodeEls, n.id)}
          className={`neuron-node ${n.cls}${hot === n.id ? " is-hot" : ""}${held === n.id ? " is-held" : ""}`}
          style={{ "--tone": n.tone, "--i": i } as React.CSSProperties}
          data-neuron-node={n.id}
          {...n.attrs}
          onPointerDown={onDown(n.id)}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onPointerEnter={() => setHot(n.id)}
          onPointerLeave={() => setHot((h) => (h === n.id ? null : h))}
        >
          <div className="neuron-node-body">
            {/* what it carries, drawn: filled where it is real, dotted where it could be (row 12s) */}
            <DataFigure className="neuron-figure" type={n.label.type} real={n.road !== "maybe"} />
            {n.body}
            {/* folded, there is no road to carry it: the node says it itself */}
            <p className="neuron-node-says">
              <b>{n.label.title}</b> {n.label.says}
            </p>
          </div>
        </div>
      ))}
    </div>
  );

  // ---- what moves, moves because data did (row 7m): a value that has just arrived runs its road and on to its card. When
  // the view opens, what is on the wires comes in once the way it came: into the card, across it, and out
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set());
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const later = useCallback((fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, ms);
    timers.current.add(t);
  }, []);
  const send = useCallback(
    (id: string, after: number) =>
      later(() => {
        setSending((was) => new Set(was).add(id));
        ground.current?.pulse(id);
        // the mark only wakes it: the player finishes the pass it is on (shell/flowPlayer.ts)
        later(() => setSending((was) => new Set([...was].filter((x) => x !== id))), 260);
      }, after),
    [later],
  );
  const lanes = [...m.inputs, ...m.outputs];
  lanesRef.current = lanes;
  const seen = useRef<Map<string, unknown> | null>(null);
  useEffect(() => {
    const now = new Map<string, unknown>([...lanes.map((l) => [`${l.dir}:${l.id}`, l.value] as const), ...m.wires.map((l) => [l.id, l.value] as const)]);
    const was = seen.current;
    seen.current = now;
    // the next line sets off as the light on this one comes home, on a road of the usual length
    const leg = passOf(ROAD_PX) * 1000 * 0.8;
    const run = (id: string, at: number) => {
      if (id.startsWith("in:")) {
        send(id, at);
        send(`link:${id}`, at + leg);
      } else if (id.startsWith("out:")) {
        send(`link:${id}`, at);
        send(id, at + leg * 0.5);
      } else send(id, at);
    };
    if (!was) {
      const live = (id: string) => now.get(id) !== undefined;
      const ins = m.inputs.map((l) => `in:${l.id}`).filter(live);
      const inner = m.wires.map((l) => l.id).filter(live);
      ins.forEach((id, i) => run(id, OPENING + i * 160));
      const mid = OPENING + (ins.length ? leg * 1.6 : 0);
      inner.forEach((id, i) => run(id, mid + Math.min(i, 12) * 120));
      m.outputs.map((l) => `out:${l.id}`).filter(live).forEach((id, i) => run(id, mid + (inner.length ? leg : 0) + i * 160));
      return;
    }
    for (const [id, v] of now) if (v !== undefined && was.has(id) && !sameValue(was.get(id), v)) run(id, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m]);
  useEffect(() => {
    const all = timers.current;
    return () => {
      all.forEach(clearTimeout);
      seen.current = null;
    };
  }, []);
  useEffect(() => {
    const svg = roadsEl.current;
    if (!svg) return;
    // a view scrolled off the screen rests
    let seen = true;
    const eye = new IntersectionObserver((es) => (seen = es[es.length - 1].isIntersecting));
    eye.observe(svg);
    const play = (on: SVGSVGElement, line: string, path: string) =>
      playFlow(on, {
        resting: () => !seen,
        awake: `${line}.is-live:is(.is-sending, .is-hot)`,
        path,
        host: ".neuron-road-traffic",
        score: (road) => ({ amount: (Number(road.dataset.amount) || null) as Amount | null }),
      });
    const stops = [play(svg, ".neuron-road", ".neuron-road-core"), ...(linksEl.current ? [play(linksEl.current, ".neuron-link-run", ".neuron-link")] : [])];
    return () => {
      eye.disconnect();
      stops.forEach((stop) => stop());
    };
  }, [narrow, m.missing]);
  const roads = nodes.map((n, i) => ({ id: n.id, tone: n.tone, road: n.road, side: n.side, i, label: n.label, fields: n.fields ?? 1, amount: n.amount ?? null, vehicle: vehicleOf(n.label.type) }));
  const hotRoad = hot ? roads.find((r) => r.id === hot) : undefined;
  loads.current = new Map(roads.map((r) => [r.id, { tone: r.tone, road: r.road, amount: r.amount }]));
  // a value came or went without anything moving: the ground says so
  const loadKey = roads.map((r) => `${r.id}${r.road}${r.amount}${r.tone}`).join("|");
  useLayoutEffect(() => {
    draw();
  }, [loadKey, draw]);
  wordsOf.current = new Map(roads.map((r) => [r.id, { type: r.label.type, title: r.label.title, says: r.label.says, key: `${r.label.type ?? ""}|${r.label.title}|${r.label.says ?? ""}` }]));

  return (
    <div className={`neuron${p.inline ? " is-inline" : ""}`} role={p.inline ? "group" : "dialog"} aria-modal={p.inline ? undefined : true} aria-label={`Neuron view of ${m.title}`} data-neuron={m.subject.kind} style={p.style} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <header className="neuron-head">
        <span className="f-eyebrow">Neuron view</span>
        <nav className="neuron-crumbs" aria-label="Where this is">
          {(p.crumbs ?? []).map((c, i) => (
            <span key={i} className="neuron-crumb">
              {i > 0 && <i aria-hidden>›</i>}
              <button type="button" className="neuron-crumb-btn" aria-current={i === (p.crumbs?.length ?? 0) - 1 ? "page" : undefined} onClick={() => p.onSubject?.(c.subject)}>
                {c.label}
              </button>
            </span>
          ))}
        </nav>
        <span className="neuron-head-what">{m.what}</span>
        {/* the way back said in words, as on every overlay (it was a lone ✕ in the corner) */}
        {p.onClose && <BackToGrid onClick={p.onClose} data-neuron-close />}
      </header>

      {m.missing ? (
        <p className="neuron-gone">It isn't on this grid any more.</p>
      ) : (
        <div className="neuron-scroll" onScroll={onScroll}>
          <div
            ref={stage}
            className={`neuron-stage${narrow ? " is-narrow" : ""}${nodes.length === 0 ? " is-alone" : ""}${hot ? " has-hot" : ""}${held ? " has-held" : ""}${p.placing ? " is-placing" : ""}`}
            style={colW ? ({ "--col-w": `${colW}px` } as React.CSSProperties) : undefined}
            data-neuron-stage={narrow ? "folded" : "open"}
          >
            {/* the ground's own drawing of the flow, then the roads on it; a delivery runs along them */}
            {!narrow && <NeuronGround ref={ground} />}
            {!narrow && (
              <svg ref={roadsEl} className="neuron-roads" aria-hidden>
                <defs>
                  {/* the vehicles' shapes, one per kind of data: drawn once, used by every road */}
                  {Object.entries(VEHICLE_SHAPES).map(([k, d]) => (
                    <path key={k} id={`${uid}-v-${k}`} className={`neuron-vehicle-shape is-${k}`} d={d} />
                  ))}
                  {/* which way it flows: a chevron where a real road's curve begins and ends */}
                  <marker id={`${uid}-way`} className="neuron-road-way" viewBox="-5 -5 10 10" markerWidth={10} markerHeight={10} markerUnits="userSpaceOnUse" orient="auto">
                    <path d="M-2 -3.4L1.8 0L-2 3.4" />
                  </marker>
                </defs>
                {roads.map((r) => {
                  const core = `${uid}-c${r.i}`;
                  const isHot = hot === r.id;
                  return (
                    <g
                      key={r.id}
                      ref={refOf(roadEls, r.id)}
                      className={`neuron-road is-${r.road} is-${r.side}${isHot ? " is-hot" : ""}${held === r.id ? " is-held" : ""}${r.label.bad ? " is-bad" : ""}${sending.has(r.id) ? " is-sending" : ""}`}
                      style={{ "--tone": r.tone, "--i": r.i } as React.CSSProperties}
                      data-road={r.id}
                      data-vehicle={r.vehicle}
                      data-amount={r.amount ?? undefined}
                    >
                      {/* a road that carries several fields is a bundle of them, one strand each */}
                      {strandsOf(r.fields).map((k) => (
                        <path key={k} className="neuron-road-strand" pathLength={1} style={{ "--k": k } as React.CSSProperties} />
                      ))}
                      <path id={core} className="neuron-road-core" pathLength={r.road === "maybe" ? undefined : 1} markerMid={r.road === "maybe" ? undefined : `url(#${uid}-way)`} />
                      {r.road === "live" && (
                        // what rides it is drawn by the player (shell/flowPlayer.ts), as on the grid's own lines
                        <g className="neuron-road-traffic" />
                      )}
                      <path className="neuron-road-hit" onPointerEnter={() => setHot(r.id)} onPointerLeave={() => setHot((h) => (h === r.id ? null : h))} />
                      {/* its words: set and fitted to its lead by draw() (fitWords); the full words are the callout's */}
                      <g className="neuron-road-text" data-neuron-label={r.id} data-words={`${r.label.type ? `${r.label.type} · ` : ""}${r.label.title}${r.label.says ? ` — ${r.label.says}` : ""}`}>
                        <text className="neuron-road-text-top" dy={-(ROAD_W / 2 + 5)}>
                          <textPath href={`#${core}`} textAnchor={r.side === "in" ? "end" : "start"} />
                        </text>
                        <text className="neuron-road-text-says" dy={ROAD_W / 2 + 13}>
                          <textPath href={`#${core}`} textAnchor={r.side === "in" ? "end" : "start"} />
                        </text>
                      </g>
                      {/* its ends: it starts at a source mark (a ring round a disc) and terminates at a stop (an arrowhead into a
                          bar); a potential one's are hollow. Placed by draw() */}
                      <g className="neuron-road-start" data-neuron-start-mark>
                        <circle className="neuron-road-start-ring" r={5.5} />
                        <circle className="neuron-road-start-dot" r={2.5} />
                      </g>
                      {/* every road runs left to right, so the stop always faces right */}
                      <g className="neuron-road-stop" data-neuron-stop-mark>
                        <path className="neuron-road-stop-head" d="M-7.5 -3.5L-2 0L-7.5 3.5Z" />
                        <path className="neuron-road-stop-bar" d="M0 -5.5V5.5" />
                      </g>
                      {isHot && !r.id.startsWith("tap:") && (
                        <g className="neuron-parked">
                          <g className="neuron-parked-car">
                            <use href={`#${uid}-v-${r.vehicle}`} />
                          </g>
                        </g>
                      )}
                    </g>
                  );
                })}
              </svg>
            )}

            {field("in", ins)}

            {/* ---- the node: a column outlined down the stage, its council on top, the node in the middle, its pane at its foot ---- */}
            <div ref={column} className="neuron-column" data-neuron-core>
              {!narrow && (
                <>
                  {/* its edges: either widens it, both move */}
                  <div className="neuron-col-grip is-l" role="separator" aria-orientation="vertical" aria-label="Widen the node" data-tip="Drag to widen · double-click: back to its width" onPointerDown={onGripDown(-1)} onPointerMove={onGripMove} onPointerUp={onGripUp} onPointerCancel={onGripUp} onDoubleClick={resetCol} data-neuron-grip="l" />
                  <div className="neuron-col-grip is-r" role="separator" aria-orientation="vertical" aria-label="Widen the node" data-tip="Drag to widen · double-click: back to its width" onPointerDown={onGripDown(1)} onPointerMove={onGripMove} onPointerUp={onGripUp} onPointerCancel={onGripUp} onDoubleClick={resetCol} data-neuron-grip="r" />
                  {/* its connectors: from each port on its edges to the card */}
                  <svg ref={linksEl} className="neuron-links" aria-hidden>
                    <defs>
                      {/* the data's ends at the card: an input stops there, an output starts there (only a real road reaches it) */}
                      <marker id={`${uid}-stop`} className="neuron-mark is-stop" viewBox="-9 -7 14 14" markerWidth={14} markerHeight={14} markerUnits="userSpaceOnUse" orient="auto">
                        <path className="neuron-mark-head" d="M-7.5 -3.5L-2 0L-7.5 3.5Z" />
                        <path className="neuron-mark-bar" d="M0 -5.5V5.5" />
                      </marker>
                      <marker id={`${uid}-start`} className="neuron-mark is-start" viewBox="-7 -7 14 14" markerWidth={14} markerHeight={14} markerUnits="userSpaceOnUse" orient="auto">
                        <circle className="neuron-mark-ring" r={5.5} />
                        <circle className="neuron-mark-dot" r={2.5} />
                      </marker>
                    </defs>
                    {roads.map((r) => {
                      return (
                        <g key={r.id} className={`neuron-link-run is-${r.road}${hot === r.id ? " is-hot" : ""}${sending.has(`link:${r.id}`) ? " is-sending" : ""}`} style={inTone(r.tone)} data-vehicle={r.vehicle} data-amount={r.amount ?? undefined}>
                          <path
                            ref={refOf(linkEls, r.id)}
                            className={`neuron-link is-${r.side} is-${r.road}${hot === r.id ? " is-hot" : ""}`}
                            data-neuron-link={r.id}
                            markerEnd={r.side === "in" ? `url(#${uid}-stop)` : undefined}
                            markerStart={r.side === "out" ? `url(#${uid}-start)` : undefined}
                          />
                          <g className="neuron-road-traffic" />
                        </g>
                      );
                    })}
                  </svg>
                </>
              )}
              <div className="neuron-column-in">
                {p.council &&
                  (councilShown ? (
                    <div ref={councilEl} className="neuron-council" data-neuron-council>
                      {p.council}
                      {p.councilIdle && (
                        <button type="button" className="neuron-fold is-council" onClick={() => setCouncilOpen(false)} aria-label="Fold the council away" data-tip="Fold the council away" data-neuron-fold="council">
                          <FoldGlyph up />
                        </button>
                      )}
                    </div>
                  ) : (
                    <button ref={councilEl as unknown as React.Ref<HTMLButtonElement>} type="button" className="neuron-council-line" onClick={() => setCouncilOpen(true)} aria-expanded={false} data-neuron-council="folded">
                      <span className="f-eyebrow">Council</span>
                      <span className="neuron-council-word">{p.councilWord ?? "resting"}</span>
                      <FoldGlyph />
                    </button>
                  ))}
                <div className="neuron-subject" onScroll={onScroll}>
                  {/* its name, drawn on the ground above it: the card keeps its room for its picture */}
                  <h2 className="neuron-title neuron-backname" data-neuron-title>
                    {m.title}
                  </h2>
                  {/* a picture or a pile lies on the ground itself, no card round it, its words drawn on the ground under it
                      (2026-12-10, Josh: "the stack shouldn't be in a card in the center, all of that meta data should
                      drawn on the background") */}
                  <div ref={core} className={`neuron-core-card${p.portrait ? " has-portrait" : ""}${m.centre?.primitive.kind === "media" ? " is-bare" : ""}`}>
                    {p.portrait && <div className="neuron-portrait">{p.portrait}</div>}
                    {/* a picture, a pile or any media: the media first and large, its ledger under it (2026-12-09, Josh:
                        "the meta data should be below the Stack preview"); what it is is said once, in the head */}
                    {m.centre?.primitive.kind !== "media" && words}
                    {/* a card: itself, and what comes in and leaves it, typed (centre.ts) */}
                    {m.centre && <CentreView centre={m.centre} glyph={glyph(m.cards[0]?.kind ?? "app")} kindWord={m.cards[0]?.kind ?? "card"} cardId={m.subject.kind === "card" ? m.subject.id : undefined} />}
                    {/* a section or the grid: what stands in it, where it stands, and how it is wired (plan.ts) */}
                    {m.plan.length > 0 && <NeuronPlan model={m} glyph={glyph} hot={hot} sending={sending} onSubject={p.onSubject} />}
                    {m.subject.kind !== "card" && m.cards.length === 0 && (
                      <NeuronStart title={m.title} templates={p.canWrite ? (p.templates ?? []) : []} apps={p.canWrite ? (p.apps ?? []) : []} onTemplate={p.onTemplate} onApp={p.onApp} onAskBuild={p.canWrite ? p.onAskBuild : undefined} />
                    )}
                    {m.subject.kind === "card" && p.onGo && (
                      <span className="neuron-presses">
                        <button type="button" className="f-pill" onClick={() => p.onGo!(m.cards[0]?.id ?? "")} data-neuron-go>
                          Go to it on the grid
                        </button>
                      </span>
                    )}
                  </div>
                </div>
                {/* its pane: a terminal, its connections over time, where its code lives, what happened */}
                {tabs.length > 0 && (
                  <div ref={consoleEl} className={`neuron-pane neuron-console${paneShown ? "" : " is-folded"}`} style={paneShown ? { height: paneH } : undefined} data-neuron-console data-neuron-pane={shownTab ?? ""} data-neuron-pane-open={paneShown}>
                    <div className="neuron-pane-grip" role="separator" aria-orientation="horizontal" aria-label="Make the pane taller" onPointerDown={onPaneDown} onPointerMove={onPaneMove} onPointerUp={onPaneUp} onPointerCancel={onPaneUp} />
                    <div className="neuron-pane-tabs" role="tablist" aria-label="The node's pane">
                      {tabs.map((t) => (
                        <button key={t.id} type="button" role="tab" aria-selected={shownTab === t.id} className="neuron-pane-tab" onClick={() => {
                          setTab(t.id);
                          if (!paneShown) setPaneOpen(true);
                        }} data-neuron-tab={t.id}>
                          {t.name}
                          {t.id === "connections" && p.history?.entries.length ? <span className="neuron-pane-count">{p.history.entries.length}</span> : null}
                        </button>
                      ))}
                      <button type="button" className="neuron-fold is-pane" onClick={() => setPaneOpen(!paneShown)} aria-expanded={paneShown} aria-label={paneShown ? "Fold the pane away" : "Open the pane"} data-tip={paneShown ? "Fold the pane away" : "Open the pane"} data-neuron-fold="pane">
                        <FoldGlyph up={!paneShown} />
                      </button>
                      {p.onTerminal && (
                        <button type="button" className="f-pill neuron-pane-more" onClick={p.onTerminal} data-tip="The server computer's own terminal, in the tools pane">
                          Server terminal
                        </button>
                      )}
                    </div>
                    {p.terminal && (
                      <div className="neuron-pane-body is-terminal" role="tabpanel" hidden={shownTab !== "terminal"}>
                        {p.terminal}
                      </div>
                    )}
                    {p.history && (
                      <div className="neuron-pane-body" role="tabpanel" hidden={shownTab !== "connections"}>
                        <History h={p.history} canWrite={!!p.canWrite} onRevert={p.onRevert} onRevertTo={p.onRevertTo} onUndo={p.onUndoWire} onRedo={p.onRedoWire} />
                      </div>
                    )}
                    {(p.sources?.length ?? 0) > 0 && (
                      <div className="neuron-pane-body" role="tabpanel" hidden={shownTab !== "source"}>
                        <Sources list={p.sources!} />
                      </div>
                    )}
                    {p.console && p.console.state !== "off" && (
                      <div className="neuron-pane-body" role="tabpanel" hidden={shownTab !== "activity"}>
                        <ol className="neuron-console-lines" tabIndex={0} aria-label="What happened here">
                          {p.console.state === "loading" && <li className="neuron-console-line is-quiet">reading…</li>}
                          {p.console.state === "error" && <li className="neuron-console-line is-bad">{p.console.why ?? "Its history couldn't be read."}</li>}
                          {p.console.state === "ok" && p.console.lines.length === 0 && <li className="neuron-console-line is-quiet">nothing has happened here yet</li>}
                          {p.console.lines.map((l) => (
                            <li key={l.id} className={`neuron-console-line is-${l.by}${l.bad ? " is-bad" : ""}`}>
                              <time dateTime={new Date(l.at).toISOString()}>{time(l.at)}</time>
                              <b>{l.who}</b>
                              <span>{l.text}</span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {field("out", outs)}

            {/* under the pointer: what the vehicle pulled off its road carries, in full */}
            {/* (a could-give node says all of it itself: its road has no callout) */}
            {!narrow && hotRoad && !hotRoad.id.startsWith("tap:") && (
              <div ref={callout} className={`neuron-callout is-${hotRoad.side}${hotRoad.label.bad ? " is-bad" : ""}`} style={inTone(hotRoad.tone)} data-neuron-callout={hotRoad.id} role="status">
                <span className="neuron-callout-top">
                  <span className="neuron-callout-type">{hotRoad.label.type ?? "—"}</span>
                  <b>{hotRoad.label.title}</b>
                </span>
                {hotRoad.label.says && (
                  <span className="neuron-callout-says">
                    {hotRoad.label.busy && <i className="f-dot is-live" aria-hidden />}
                    {hotRoad.label.says}
                  </span>
                )}
              </div>
            )}
          </div>
          {p.placing}
        </div>
      )}
      {/* a tap being pulled out: it follows the pointer, and says what letting go will make */}
    </div>
  );
}

/** what a tap gives, drawn in its orb: rows for a table, a sheet for a file, a socket for other programs, a pulse for a
 * page going live, the turn for reading again, a mark for what can't be given now, an eye while it is looked at */
function TapMark({ kind }: { kind: NeuronTap["kind"] }) {
  const common = { width: 16, height: 16, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (kind) {
    case "pictures":
      return (
        <svg {...common}>
          <rect x="2.5" y="3" width="11" height="10" rx="1.8" />
          <path d="M2.5 6.4h11M2.5 9.7h11M6.2 3v10" opacity="0.7" />
        </svg>
      );
    case "outlet":
    case "port":
      return (
        <svg {...common}>
          <rect x="2.5" y="3" width="11" height="10" rx="1.8" />
          <path d="M2.5 6.4h11M2.5 9.7h11" opacity="0.7" />
          <circle cx="13.5" cy="8" r="1.6" fill="currentColor" stroke="none" />
        </svg>
      );
    case "csv":
      return (
        <svg {...common}>
          <path d="M4 2h5.5L12.5 5v9H4z" />
          <path d="M9.5 2v3h3M6 8.5h4.5M6 11h4.5" opacity="0.7" />
        </svg>
      );
    case "mcp":
      return (
        <svg {...common}>
          <path d="M6 2.5v3M10 2.5v3" />
          <path d="M4 5.5h8v2.5a4 4 0 0 1-8 0z" />
          <path d="M8 12v2" />
        </svg>
      );
    case "golive":
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="2" fill="currentColor" stroke="none" />
          <path d="M4.5 4.5a5 5 0 0 0 0 7M11.5 4.5a5 5 0 0 1 0 7" />
        </svg>
      );
    case "refresh":
      return (
        <svg {...common}>
          <path d="M12.5 7.5a4.5 4.5 0 1 1-1.4-3.3M12.6 2.5v2.4h-2.4" />
        </svg>
      );
    case "why":
      return (
        <svg {...common}>
          <path d="M8 4.5v4.2" />
          <circle cx="8" cy="11.4" r="0.9" fill="currentColor" stroke="none" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M1.8 8s2.3-4 6.2-4 6.2 4 6.2 4-2.3 4-6.2 4-6.2-4-6.2-4z" />
          <circle cx="8" cy="8" r="1.7" />
        </svg>
      );
  }
}

/** up to this many things it could give, each shows its data; past it they are their head, how much there is and a press */
const GLIMPSES = 12;

/** what pressing a tap makes, as the node's kind word (the carrier's small caps line) */
const BECOMES: Record<NeuronTap["kind"], string> = {
  pictures: "Table",
  outlet: "Live table",
  port: "Live table",
  csv: "CSV file",
  mcp: "MCP address",
  golive: "Live page",
  refresh: "Live page",
  look: "Looking",
  why: "Nothing now",
};
/** what the press says, at the node's foot */
const PRESS: Partial<Record<NeuronTap["kind"], string>> = { golive: "Go live", refresh: "Read again", mcp: "Connect", csv: "Take the file" };

/** what a tap would put out, as data that is there now */
function tapLook(t: NeuronTap, m: NeuronModel): DataLook {
  if (t.outlet) return rowsLook(t.outlet.columns, t.outlet.sample.map((r) => t.outlet!.columns.map((c) => r[c])), t.outlet.rows);
  if (t.kind === "port") return lookOf(t.value);
  const prim = t.kind === "csv" && t.card ? m.face(t.card)?.primitive : undefined;
  return prim?.kind === "table" ? rowsLook(prim.columns.map((c) => c.name), prim.body, prim.rows, prim.columns.map((c) => c.type)) : { kind: "none" };
}

/**
 * What the subject could put out, as a card not made yet (2026-12-30, Josh: "give them all a more card like feel and more
 * visualizations as to the actual data"): paper with a dashed edge, what it would be, the data that would be in it, how
 * much of it there is, and the press that makes it. Made, or wired, it is a card with a whole edge.
 */
function ghostOf(t: NeuronTap, pull: (t: NeuronTap) => void, full: boolean, m: NeuronModel, pictures?: Array<{ src: string; name: string }>, address?: string): NodeSpec {
  const off = !!t.held || t.kind === "look" || t.kind === "why";
  const says = t.held && t.kind === "why" ? t.held : t.says;
  const look = tapLook(t, m);
  const page = (t.kind === "golive" || t.kind === "refresh") && t.card ? m.face(t.card) : undefined;
  const amount = [amountWords(look) || (t.kind === "pictures" && pictures ? `${pictures.length} pictures` : ""), t.outlet?.port ? "pulled" : ""].filter(Boolean).join(" · ");
  const from = t.outlet && t.card ? m.cards.find((c) => c.id === t.card)?.name : undefined;
  return {
    id: `tap:${t.id}`,
    side: "out",
    cls: `is-ghost${off ? " is-off-ghost" : ""}`,
    tone: toneOf(t.type === "csv" ? "data" : t.type),
    road: "maybe",
    label: { type: t.type, title: t.name, says, busy: t.busy },
    attrs: { "data-neuron-could": t.id },
    body: (
      <button
        type="button"
        className={`neuron-could is-${t.kind}${t.held ? " is-held" : ""}${t.busy ? " is-busy" : ""}`}
        aria-disabled={off || undefined}
        data-tip={t.held ?? (t.kind === "golive" || t.kind === "refresh" ? t.says : `Press to ${t.kind === "outlet" ? (t.outlet?.port ? "show its table" : "pull it into a live table") : t.kind === "port" ? "wire a live table from it" : t.kind === "csv" ? "take its rows as a file" : t.kind === "mcp" ? "connect another program" : "make it beside this"}`)}
        data-neuron-tap={t.id}
        data-neuron-tap-kind={t.kind}
        {...(t.kind === "golive" ? { "data-neuron-golive": "" } : t.kind === "refresh" ? { "data-neuron-refresh": "" } : t.kind === "why" ? { "data-neuron-why": "", "data-neuron-system": t.card ?? "" } : {})}
        {...(t.outlet ? { "data-neuron-outlet": t.outlet.id, "data-neuron-system": t.card ?? "" } : {})}
        onClick={() => pull(t)}
      >
        <span className="neuron-could-head">
          <span className="neuron-could-tile" aria-hidden>
            {t.busy ? <i className="f-dot is-live" /> : <TapMark kind={t.kind} />}
          </span>
          <span className="neuron-could-title">
            <b>{t.name}</b>
            <small>
              {BECOMES[t.kind]}
              {from && ` from ${from}`}
            </small>
          </span>
        </span>
        {look.kind === "none" && !(pictures && t.kind === "pictures") && <span className="neuron-could-says">{says}</span>}
        {full && look.kind !== "none" && <DataView look={look} />}
        {full && (t.kind === "port" || t.kind === "csv") && look.kind === "none" && <DataEmpty says={t.kind === "csv" ? "No rows in it yet" : "Nothing on it yet"} />}
        {full && t.kind === "pictures" && pictures && (
          <span className="data-view is-pictures" data-data-view="pictures">
            {pictures.slice(0, 4).map((x, i) => (
              <Thumb key={i} src={x.src} />
            ))}
          </span>
        )}
        {full && page?.picture && (
          <span className="neuron-face">
            <CardFace face={page} />
          </span>
        )}
        {full && t.kind === "mcp" && address && <code className="neuron-could-code">{address}</code>}
        {(amount || !off) && (
          <span className="neuron-could-foot">
            <span>{amount}</span>
            {!off && (
              <span className="neuron-could-press" aria-hidden>
                {t.busy ? "Pulling…" : (PRESS[t.kind] ?? "Pull out")}
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2.5 6h7M6.5 3l3 3-3 3" />
                </svg>
              </span>
            )}
          </span>
        )}
      </button>
    ),
  };
}
