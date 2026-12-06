/**
 * The plan as the Plan grid's cards read it (2026-12-05): one copy for the window, read from the server and followed
 * live. Every plancard on the grid draws from here, so 200 cards make one request, not 200, and a change to the file
 * (a sync, a move, a pull) or a card's feedback reaches every open grid at once (GET /api/plan/events).
 *
 * Also the grid's own state for this window: which plancards are picked (one, or several with Shift), and why a move
 * was refused (shown on the card a moment, after it went back).
 */

import { useSyncExternalStore } from "react";
import { PLAN_GRID, PLAN_SUMMARY, planColumnOf, type Plan, type PlanEvidence, type PlanFeedback } from "@foundation/protocol";
import { api, eventStream } from "../lib/api";
import { getState, moveObjectToSection } from "../state/store";
import { activeBoard } from "../sync/board";
import { toast } from "../state/ui";
import { camera, onCamera } from "../state/camera";

export interface PlanLive {
  plan: Plan | null;
  /** an admin moves cards and syncs (the server says, per person) */
  canMove: boolean;
  /** each card's feedback in sum: open rows, and whether a person's waits on an answer */
  feedback: Record<string, { open: number; waiting: boolean }>;
  evidence: Record<string, PlanEvidence[]>;
  loaded: boolean;
  failed: string | null;
}

let live: PlanLive = { plan: null, canMove: false, feedback: {}, evidence: {}, loaded: false, failed: null };
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
function patch(p: Partial<PlanLive>) {
  live = { ...live, ...p };
  tell();
}

/** each card's rows, read when its list is open, and again when the server says it changed */
const rows = new Map<string, PlanFeedback[]>();
const rowSubs = new Map<string, Set<() => void>>();

let stop: (() => void) | null = null;
let loading: Promise<void> | null = null;

async function readPlan() {
  try {
    const [p, g] = await Promise.all([api<{ plan: Plan | null; canMove: boolean }>("/api/plan"), api<{ feedback: PlanLive["feedback"]; evidence: PlanLive["evidence"] }>("/api/plan/grid")]);
    patch({ plan: p.plan, canMove: p.canMove, feedback: g.feedback, evidence: g.evidence, loaded: true, failed: null });
  } catch (e) {
    patch({ loaded: true, failed: (e as Error).message });
  }
}
async function readSummary() {
  try {
    const g = await api<{ feedback: PlanLive["feedback"]; evidence: PlanLive["evidence"] }>("/api/plan/grid");
    patch({ feedback: g.feedback, evidence: g.evidence });
  } catch {
    /* the next change reads it again */
  }
}

/** start reading and following, once for the window (the first card on screen asks) */
function ensure() {
  if (stop) return;
  loading = readPlan();
  stop = eventStream("/api/plan/events", (data) => {
    let e: { type?: string; card?: string } = {};
    try {
      e = JSON.parse(data);
    } catch {
      return;
    }
    if (e.type === "plan") void readPlan();
    if (e.type === "feedback" && e.card) {
      void readSummary();
      if (rowSubs.get(e.card)?.size) void loadRows(e.card);
    }
  });
}

export function usePlanLive(): PlanLive {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      ensure();
      return () => subs.delete(fn);
    },
    () => live,
  );
}

export const planReady = () => loading ?? Promise.resolve();

async function loadRows(card: string) {
  try {
    const r = await api<{ feedback: PlanFeedback[] }>(`/api/plan/cards/${encodeURIComponent(card)}/feedback`);
    rows.set(card, r.feedback);
    rowSubs.get(card)?.forEach((f) => f());
  } catch {
    /* shown as none */
  }
}

/** a card's feedback rows, read while something shows them */
export function useFeedbackRows(card: string | null): PlanFeedback[] | null {
  return useSyncExternalStore(
    (fn) => {
      if (!card) return () => {};
      if (!rowSubs.has(card)) rowSubs.set(card, new Set());
      rowSubs.get(card)!.add(fn);
      ensure();
      void loadRows(card);
      return () => rowSubs.get(card)?.delete(fn);
    },
    () => (card ? (rows.get(card) ?? null) : null),
  );
}

const rid = () => `pf_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/**
 * Feedback on one card or several: one row a card, the same words, one request_id (so a doubled press makes none
 * twice). Resolves when every card has it.
 */
export async function sendFeedback(cards: string[], text: string, fileId?: string): Promise<void> {
  const request_id = rid();
  await Promise.all(cards.map((c) => api(`/api/plan/cards/${encodeURIComponent(c)}/feedback`, { method: "POST", json: { text, file_id: fileId, request_id } })));
}

export async function resolveFeedback(card: string, id: string): Promise<void> {
  await api(`/api/plan/cards/${encodeURIComponent(card)}/feedback/${encodeURIComponent(id)}/resolve`, { method: "POST", json: {} });
}

export async function syncPlan(): Promise<string> {
  const r = await api<{ summary: { moved: number; created: number } }>("/api/plan/sync", { method: "POST", json: {} });
  await readPlan();
  return r.summary.moved || r.summary.created ? `Synced: ${r.summary.moved} moved, ${r.summary.created} new on GitHub.` : "Synced: GitHub and the plan agree.";
}

/** ⌘K and Settings → Plan: the Plan grid (the server lays it out the first time) */
export async function openPlanGrid() {
  try {
    const r = await api<{ id: string; made: boolean }>("/api/system-grids/plangrid", { method: "POST", json: {} });
    window.dispatchEvent(new CustomEvent("foundation:board", { detail: r.id }));
  } catch (e) {
    toast((e as Error).message, "bad");
  }
}

// ---------- near or far ----------

/**
 * Below this zoom a plancard's words can't be read: it draws its title and its count alone, and no pictures, so the
 * whole grid (200 and more cards) pans light. One camera listener for every card; they hear only the crossing.
 */
export const PLAN_NEAR_ZOOM = 0.4;
let near = camera.scale >= PLAN_NEAR_ZOOM;
const nearSubs = new Set<() => void>();
let nearWatched = false;
export function usePlanNear(): boolean {
  return useSyncExternalStore(
    (fn) => {
      nearSubs.add(fn);
      if (!nearWatched) {
        nearWatched = true;
        onCamera((c) => {
          const now = c.scale >= PLAN_NEAR_ZOOM;
          if (now === near) return;
          near = now;
          nearSubs.forEach((f) => f());
        });
      }
      return () => nearSubs.delete(fn);
    },
    () => near,
  );
}

// ---------- which plancards are picked, in this window ----------

let picked: string[] = [];
const pickSubs = new Set<() => void>();
const tellPick = () => pickSubs.forEach((f) => f());

/** a press on a plancard: alone, it is the one picked; with Shift, it joins (or leaves) the ones picked */
export function pickPlanCard(id: string, add: boolean) {
  picked = add ? (picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id]) : [id];
  tellPick();
}
export function clearPlanPick() {
  if (!picked.length) return;
  picked = [];
  tellPick();
}
export function usePlanPick(): string[] {
  return useSyncExternalStore(
    (fn) => {
      pickSubs.add(fn);
      return () => pickSubs.delete(fn);
    },
    () => picked,
  );
}

// ---------- a card moved by hand to another column ----------

/** why a card's last move was refused, for a moment, by panel id */
const refusals = new Map<string, string>();
const refusalSubs = new Set<() => void>();
export function useRefusal(panelId: string): string | null {
  return useSyncExternalStore(
    (fn) => {
      refusalSubs.add(fn);
      return () => refusalSubs.delete(fn);
    },
    () => refusals.get(panelId) ?? null,
  );
}
function refuse(panelId: string, why: string) {
  refusals.set(panelId, why);
  refusalSubs.forEach((f) => f());
  window.setTimeout(() => {
    if (refusals.get(panelId) !== why) return;
    refusals.delete(panelId);
    refusalSubs.forEach((f) => f());
  }, 6000);
}

/**
 * A person carried a plancard into another column's section on the Plan grid: that asks to move the card on the plan
 * (the server's rule: an admin, in person). Refused, the card goes back to the section it came from and says why.
 */
function onCarried(e: Event) {
  const { id, from, to } = (e as CustomEvent<{ id: string; from: string; to: string }>).detail;
  if (activeBoard()?.boardId !== PLAN_GRID.id || from === to) return;
  const panel = getState().panels[id];
  const column = planColumnOf(to);
  if (!panel || panel.panel !== "plancard" || !panel.source || panel.source === PLAN_SUMMARY || !column) return;
  const card = live.plan?.cards.find((c) => c.id === panel.source);
  if (!card || card.status === column) return;
  void api(`/api/plan/cards/${encodeURIComponent(card.id)}`, { method: "POST", json: { status: column } }).then(
    () => readPlan(),
    (err: Error) => {
      moveObjectToSection(id, from, null);
      refuse(id, err.message);
      toast(err.message, "bad");
    },
  );
}
if (typeof window !== "undefined") window.addEventListener("foundation:carried", onCarried);
