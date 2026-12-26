/**
 * Doing what a person just said to the grid, at once (quick/parse.ts reads it, no agent and no request in between).
 * Only a person's own words reach this (shell/Talk.tsx), it changes only the grid on screen, by the same writes a hand
 * makes, and each command is one step that "undo" or ⌘Z takes back.
 */
import { cap, kindWord } from "../components/cardMenu";
import type { QuickAnswer } from "@foundation/protocol";
import { api } from "../lib/api";
import { undoGrid } from "../lib/gridUndo";
import { readingOrder, type Placed } from "../lib/presentSteps";
import { camera, toWorld } from "../state/camera";
import { allObjects, effectivePos, gatherCards, getObject, getState, isHosted, isPanel, modeOf, objectPixelSize, requestSnap, sectionAtWorld, seeMoved, setActiveObject, setSectionMode, tidySection, type AnyObject, type AppState } from "../state/store";
import { getUi, toast } from "../state/ui";
import { activeBoard } from "../sync/board";
import { askBody } from "./ask";
import { changesBoard, parseQuick, type QuickCard, type QuickKind, type QuickPlan, type QuickWorld } from "./parse";

const KIND: Record<string, QuickKind> = { note: "note", text: "text", table: "table", map: "map", image: "picture", video: "video", "video note": "video", file: "file", chart: "chart", cad: "model", model: "model" };
/** the words of a note that "about …" looks through: enough to know its subject */
const WORDS = 2000;

/** what the last command moved: "these" in the next one */
let last: string[] = [];

/** the section "here" is: the one in use, else the one in the middle of the view */
function hereNow(): string | null {
  const s = getState();
  if (s.focusLevel !== "grid" && s.sections[s.activeSectionId]) return s.activeSectionId;
  const at = toWorld(camera.width / 2, camera.height / 2);
  return sectionAtWorld(at.x, at.y)?.id ?? (s.sections[s.activeSectionId] ? s.activeSectionId : null);
}

/** the cards a person can mean, in the order they are read, so a row of them is laid in that order. Kept while the grid
 *  stays as it is: it is asked for at every word heard */
let read: { of: AppState; cards: QuickCard[] } | null = null;
function cardsNow(): QuickCard[] {
  const s = getState();
  if (read?.of === s) return read.cards;
  const by = new Map(Object.values(s.sections).sort((a, b) => a.r0 - b.r0 || a.c0 - b.c0).map((x) => [x.id, [] as Array<QuickCard & Placed>]));
  for (const o of allObjects()) {
    const there = by.get(o.sectionId);
    // a note about a card goes where that card goes; an app that is its section, and a pinned card, stay
    if (!there || o.pinned || isHosted(o) || ("about" in o && o.about && getObject(o.about))) continue;
    there.push({ id: o.id, name: nameOf(o), words: "text" in o ? (o.text ?? "").slice(0, WORDS) : "", kind: KIND[kindWord(o)] ?? (isPanel(o) ? "panel" : "picture"), section: o.sectionId, ...effectivePos(o), ...objectPixelSize(o) });
  }
  read = { of: s, cards: [...by.values()].flatMap((there) => readingOrder(there)) };
  return read.cards;
}

export function quickWorld(): QuickWorld {
  const s = getState();
  const cards = cardsNow();
  const picked = s.focusLevel === "object" && s.activeObjectId ? [s.activeObjectId] : last;
  return { cards, sections: Object.values(s.sections).map(({ id, name }) => ({ id, name })), these: picked.filter((id) => cards.some((c) => c.id === id)), here: hereNow() };
}
/** a card's name; a note that has none is called by its first line */
function nameOf(o: AnyObject): string {
  if (o.name) return o.name;
  return "text" in o ? ((o.text ?? "").split("\n").find((l) => l.trim()) ?? "").replace(/^[#>*\-\s]+/, "").slice(0, 60) : "";
}

const HOW = { row: " in a row", column: " in a column", pack: "" };
/** a few words for what will be done, or was */
export function sayPlan(p: QuickPlan, done = false): string {
  const sec = (id: string) => getState().sections[id]?.name ?? "the section";
  switch (p.do) {
    case "fit": return "The whole grid";
    case "in": return "Closer";
    case "out": return "Further out";
    case "undo": return done ? "Taken back" : "Take back the last step";
    case "go": return p.kind === "section" ? sec(p.id) : getObject(p.id) ? nameOf(getObject(p.id)!) || cap(kindWord(getObject(p.id)!)) : "The card";
    case "tidy": return `${done ? "Tidied" : "Tidy"} ${sec(p.section)}`;
    case "mode": return `${sec(p.section)} ${done ? "is now" : "to"} ${cap(p.mode)}`;
    case "gather": {
      const ids = p.moves.flatMap((m) => m.ids);
      const kinds = new Set(ids.map((id) => getObject(id)).filter((o): o is AnyObject => !!o).map(kindWord));
      const what = kinds.size === 1 ? [...kinds][0] : "card";
      const [one] = p.moves;
      return `${ids.length} ${what}${ids.length === 1 ? "" : "s"} to ${p.moves.length === 1 ? `${sec(one.to)}${HOW[one.how]}` : `${p.moves.length} sections`}`;
    }
  }
}

function zoomBy(k: number) {
  // about the middle of the view; the viewport keeps the scale inside its own limits
  const at = toWorld(camera.width / 2, camera.height / 2);
  const scale = Math.max(0.05, Math.min(4, camera.scale * k));
  requestSnap({ kind: "view", x: camera.width / 2 - at.x * scale, y: camera.height / 2 - at.y * scale, scale });
}

/** what these words ask of the grid, if it needs no agent */
export const readQuick = (text: string): QuickPlan | null => (activeBoard() ? parseQuick(text, quickWorld()) : null);

/** do it; false when it could not be (a viewer's grid, nothing to take back), which has been said */
export function runQuick(p: QuickPlan): boolean {
  const board = activeBoard();
  if (!board) return false;
  if (changesBoard(p) && (getUi().role === "viewer" || board.isReadOnly)) {
    toast("You can look at this grid, not change it.", "warn");
    return false;
  }
  switch (p.do) {
    case "fit": requestSnap({ kind: "all" }); return true;
    case "in": zoomBy(1.6); return true;
    case "out": zoomBy(1 / 1.6); return true;
    case "go":
      if (p.kind === "object") setActiveObject(p.id);
      requestSnap({ kind: p.kind, id: p.id });
      return true;
    case "undo": {
      const did = undoGrid();
      toast(did ? sayPlan(p, true) : "Nothing of yours to take back here.", did ? "ok" : "warn");
      return did;
    }
  }
  // a step of its own on the undo stack
  board.gridStep();
  if (p.do === "tidy") tidySection(p.section);
  else if (p.do === "mode") {
    if (modeOf(getState().sections[p.section]) !== p.mode) setSectionMode(p.section, p.mode);
  } else {
    const { moves } = p;
    let done: typeof moves = [];
    seeMoved(moves.flatMap((m) => m.ids), () => {
      done = moves.map((m) => ({ ...m, ids: gatherCards(m.ids, m.to, m.how) })).filter((m) => m.ids.length);
    });
    if (!done.length) {
      toast(`Couldn’t put them in ${getState().sections[moves[0].to]?.name ?? "that section"}: an app fills it.`, "warn");
      return false;
    }
    last = done.flatMap((m) => m.ids);
    requestSnap(done.length === 1 ? { kind: "section", id: done[0].to } : { kind: "all" });
    p = { ...p, moves: done };
  }
  board.gridStep();
  toast(`${sayPlan(p, true)}. Say “undo” to take it back.`, "ok");
  return true;
}

/** the grid's Claude API agent (`seat`) is asked. Null: it wasn't sure, or can't be asked here; the grid's agents are asked as before */
export async function askQuick(text: string, seat: string, signal: AbortSignal): Promise<QuickPlan | null> {
  const board = activeBoard();
  const body = board && !board.isReadOnly ? askBody(text, seat, quickWorld()) : null;
  if (!body) return null;
  const answer = await api<QuickAnswer>(`/api/boards/${encodeURIComponent(board!.boardId)}/quick`, { method: "POST", signal, json: { ...body, request_id: crypto.randomUUID() } }).catch(() => null);
  return activeBoard() === board ? (answer?.plan ?? null) : null;
}
