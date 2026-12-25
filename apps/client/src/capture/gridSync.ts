/**
 * A recording's or a meeting's notes, kept as a note on a grid.
 *
 * A person puts them there once, choosing the grid and the section. From then on the note follows
 * the clipboard: what is written or heard here is written to it, through the grid's own tools, as
 * the person signed in (the server refuses a viewer, and stamps who placed it). It goes one way.
 * If someone changed the note on the grid it is not written over: the clipboard says so and the
 * person chooses.
 */
import { useEffect, useSyncExternalStore } from "react";
import { api, ApiError } from "../lib/api";
import { clipTitle, gridMarkdown, type Clip, type OnGrid } from "./clip";
import { salt } from "./take";
import { getClips, patchClip, useClips } from "./store";

export interface Grid {
  id: string;
  name: string;
}

type Row = { id: string; name: string; kind?: string; role?: string; archivedAt?: unknown };
/** the grids this person can write to */
export const listGrids = () => api<{ boards: Row[] }>("/api/boards").then((r) => r.boards.filter((b) => b.role !== "viewer" && (!b.kind || b.kind === "grid")).map(({ id, name }) => ({ id, name })));

const tool = <T>(board: string, name: string, input: Record<string, unknown>) =>
  api<{ result: T }>(`/api/boards/${encodeURIComponent(board)}/tools/${name}`, { method: "POST", json: input }).then((r) => r.result);

/** a press of "Put on the grid" that failed is tried again as the same write, never as a second note */
export const newRequest = () => `clip-${Date.now().toString(36)}-${salt()}`;

export async function putOnGrid(clip: Clip, to: { grid: Grid; section: string; transcript: boolean }, request: string): Promise<void> {
  const name = clipTitle(clip);
  const markdown = gridMarkdown(clip, to.transcript);
  const { id } = await tool<{ id: string }>(to.grid.id, "add_note", { ...(to.section.trim() ? { section: to.section.trim() } : {}), title: name, markdown, request_id: request });
  await patchClip(clip.id, { grid: { board: to.grid.id, boardName: to.grid.name, section: to.section.trim(), note: id, transcript: to.transcript, name, pushed: markdown, at: Date.now() } });
}

export type SyncState = "writing" | "changed" | "gone" | "failed";
let states: ReadonlyMap<string, SyncState> = new Map();
const subs = new Set<() => void>();
function setState(id: string, s: SyncState | null) {
  if ((states.get(id) ?? null) === s) return;
  const next = new Map(states);
  if (s) next.set(id, s);
  else next.delete(id);
  states = next;
  subs.forEach((f) => f());
}
/** how a clip's note on its grid stands; undefined is "in step" */
export const useSyncState = (id: string) => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => states.get(id), () => undefined);

const behind = (c: Clip) => !!c.grid && (gridMarkdown(c, c.grid.transcript) !== c.grid.pushed || clipTitle(c) !== c.grid.name);
/** an editor hands words back with its own line ends: only the words count as a change */
const same = (a: string, b: string) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();

/** write what is new here to the note there. `over` writes it even though someone changed the note. */
export async function writeToGrid(id: string, over = false): Promise<void> {
  const run = async () => {
    const clip = getClips().find((c) => c.id === id);
    if (!clip?.grid || (!over && !behind(clip))) return;
    const grid: OnGrid = clip.grid;
    setState(id, "writing");
    try {
      const there = await tool<{ name?: string; markdown?: string }>(grid.board, "read_card", { id: grid.note });
      if (!over && (!same(there.markdown ?? "", grid.pushed) || (there.name ?? "") !== grid.name)) return setState(id, "changed");
      const name = clipTitle(clip);
      const markdown = gridMarkdown(clip, grid.transcript);
      await tool(grid.board, "update_card", { id: grid.note, name, markdown });
      await patchClip(id, { grid: { ...grid, name, pushed: markdown, at: Date.now() } });
      setState(id, null);
    } catch (e) {
      setState(id, e instanceof ApiError && e.status === 404 ? "gone" : "failed");
    }
  };
  // the clipboard may be open in two windows: one of them writes
  if (navigator.locks) await navigator.locks.request(`foundation-clip-grid-${id}`, run);
  else await run();
}

/** the note on the grid stays as it is, and is followed no more */
export const leaveGrid = async (id: string) => {
  await patchClip(id, { grid: undefined });
  setState(id, null);
};

/** while the clipboard is open, notes on grids follow it: a moment after the last change */
export function useGridSync(): void {
  const clips = useClips();
  const waiting = clips.filter((c) => behind(c) && states.get(c.id) !== "changed" && states.get(c.id) !== "gone").map((c) => c.id).join(" ");
  useEffect(() => {
    if (!waiting) return;
    const t = window.setTimeout(() => waiting.split(" ").forEach((id) => void writeToGrid(id)), 1500);
    return () => window.clearTimeout(t);
  }, [waiting, clips]);
}
