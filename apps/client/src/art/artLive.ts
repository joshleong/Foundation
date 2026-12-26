/**
 * The games' art books as the grids' cards read them (docs/art-books.md): one copy a book for the window, read from
 * the server and followed live, so a grid of cards makes one request and a new picture, or a verdict given in the
 * game, reaches every open grid at once (GET /api/art/events).
 *
 * Also this window's own state: which art cards are collected to answer together, which one is being told something,
 * and which came in a moment ago. Nothing of it goes on the board.
 */

import { useSyncExternalStore } from "react";
import { ART_ABOUT, ART_ANSWER_MAX, ART_BOOKS, artSourceOf, type ArtAnswered, type ArtBookId, type ArtBookState, type ArtItem, type ArtKind, type ArtVerdict } from "@foundation/protocol";
import { api, eventStream } from "../lib/api";
import { getState } from "../state/store";
import { camera, onCamera } from "../state/camera";
import { getUi, toast } from "../state/ui";

/** a small store: a value, and who hears it change */
function cell<T>(first: T) {
  let now = first;
  const subs = new Set<() => void>();
  const subscribe = (fn: () => void) => (subs.add(fn), () => void subs.delete(fn));
  return {
    get: () => now,
    set(next: T) {
      if (Object.is(next, now)) return;
      now = next;
      subs.forEach((f) => f());
    },
    use: () => useSyncExternalStore(subscribe, () => now),
  };
}

export interface ArtBookLive {
  state: ArtBookState | null;
  items: ReadonlyMap<string, ArtItem>;
  loaded: boolean;
  failed: string | null;
}
const NOTHING: ArtBookLive = { state: null, items: new Map(), loaded: false, failed: null };
const live: Record<ArtBookId, ReturnType<typeof cell<ArtBookLive>>> = { frontier: cell(NOTHING), wildchild: cell(NOTHING) };
const asked = new Set<ArtBookId>();

/** what came in while this window was open, by source: said on the card for a while */
const FRESH_MS = 10 * 60_000;
const fresh = cell<ReadonlySet<string>>(new Set());
function markFresh(sources: string[]) {
  if (!sources.length) return;
  fresh.set(new Set([...fresh.get(), ...sources]));
  window.setTimeout(() => fresh.set(new Set([...fresh.get()].filter((s) => !sources.includes(s)))), FRESH_MS);
}
export const useFresh = (source: string) => fresh.use().has(source);

async function read(book: ArtBookId) {
  try {
    const r = await api<{ book: ArtBookState; items: ArtItem[] }>(`/api/art/books/${book}/items`);
    live[book].set({ state: r.book, items: new Map(r.items.map((i) => [i.id, i])), loaded: true, failed: null });
  } catch (e) {
    live[book].set({ ...live[book].get(), loaded: true, failed: (e as Error).message });
  }
}

function keep(book: ArtBookId, items: ArtItem[], gone: string[] = [], tellNew = false) {
  const now = live[book].get();
  if (!now.loaded || now.failed) return void read(book);
  const next = new Map(now.items);
  if (tellNew) markFresh(items.filter((i) => next.get(i.id)?.v !== i.v).map((i) => `${book}/${i.id}`));
  for (const i of items) next.set(i.id, i);
  for (const id of gone) next.delete(id);
  live[book].set({ ...now, items: next });
}

let following = false;
function follow() {
  if (following) return;
  following = true;
  let first = true;
  eventStream("/api/art/events", (data) => {
    let e: { type?: string; book?: ArtBookId; items?: ArtItem[]; gone?: string[]; state?: ArtBookState };
    try {
      e = JSON.parse(data);
    } catch {
      return;
    }
    // the stream was cut and is back: whatever happened meanwhile is read once
    if (e.type === "hello") {
      if (!first) for (const b of asked) void read(b);
      first = false;
      return;
    }
    if (!e.book || !(e.book in live)) return;
    if (e.type === "book") {
      books.set(books.get()?.map((b) => (b.id === e.book ? { ...b, ...e.state } : b)) ?? null);
      if (!asked.has(e.book)) return;
      const now = live[e.book].get();
      if (now.failed) void read(e.book);
      else if (e.state) live[e.book].set({ ...now, state: e.state });
    }
    if (e.type === "items" && asked.has(e.book)) keep(e.book, e.items ?? [], e.gone, true);
  });
}

/** start reading a book, once for the window: the first card of it on screen asks */
function ensure(book: ArtBookId) {
  if (asked.has(book)) return;
  asked.add(book);
  void read(book);
  follow();
}
export function useArtBook(book: ArtBookId): ArtBookLive {
  const now = live[book].use();
  ensure(book);
  return now;
}

// ---------- the books themselves: Settings → Places, and ⌘K ----------

const books = cell<ArtBookState[] | null>(null);
export async function readBooks(): Promise<ArtBookState[]> {
  const r = await api<{ books: ArtBookState[] }>("/api/art/books");
  books.set(r.books);
  follow();
  return r.books;
}
export const useArtBooks = () => books.use();

export async function connectBook(book: ArtBookId, address: string, everyone: boolean) {
  await api(`/api/art/books/${book}`, { method: "PUT", json: { address, everyone } });
  window.dispatchEvent(new Event("foundation:boards"));
  if (asked.has(book)) void read(book);
  await readBooks();
}
export async function disconnectBook(book: ArtBookId) {
  await api(`/api/art/books/${book}`, { method: "DELETE", json: { confirm: true } });
  if (asked.has(book)) void read(book);
  await readBooks();
}
export async function bringMore(book: ArtBookId, kind: ArtKind): Promise<number> {
  return (await api<{ brought: number }>(`/api/art/books/${book}/more`, { method: "POST", json: { kind } })).brought;
}

/** a book's grid, or where to connect it */
export async function openArtGrid(book: ArtBookId) {
  try {
    const b = (await readBooks()).find((x) => x.id === book);
    if (b && b.state !== "off") window.dispatchEvent(new CustomEvent("foundation:board", { detail: ART_BOOKS[book].grid }));
    else if (b && getUi().role === "admin") location.hash = "#/settings/places";
    else toast(`${ART_BOOKS[book].name}'s art isn't connected, or isn't open to you.`, "bad");
  } catch (e) {
    toast((e as Error).message, "bad");
  }
}

// ---------- how close the camera is ----------

/** far: the picture and its verdict; near: its words too; close: drawn larger than its small copy */
export type ArtSight = "far" | "near" | "close";
const NEAR = 0.4;
const CLOSE = 1.3;
const sightAt = (scale: number): ArtSight => (scale < NEAR ? "far" : scale * window.devicePixelRatio < CLOSE ? "near" : "close");
const sight = cell<ArtSight>("near");
let watching = false;
export function useArtSight(): ArtSight {
  if (!watching) {
    watching = true;
    sight.set(sightAt(camera.scale));
    onCamera((c) => sight.set(sightAt(c.scale)));
  }
  return sight.use();
}

// ---------- collected cards, and the one being told something ----------

const collected = cell<readonly string[]>([]);
export const useCollected = () => collected.use();
export const clearCollected = () => collected.set([]);
const isArt = (id: string | null) => {
  const at = id ? artSourceOf(getState().panels[id]?.source) : null;
  return !!at && at.item !== ART_ABOUT;
};
/** put a card in the group, or take it out */
export function collect(panelId: string) {
  const now = collected.get();
  if (!now.includes(panelId) && now.length >= ART_ANSWER_MAX) return toast(`${ART_ANSWER_MAX} at a time is the most.`, "bad");
  collected.set(now.includes(panelId) ? now.filter((p) => p !== panelId) : [...now, panelId]);
}
/** a Shift-press: the card that was selected comes along with the one pressed */
export function collectWith(panelId: string) {
  const was = getState().activeObjectId;
  if (!collected.get().length && was && was !== panelId && isArt(was)) collected.set([was]);
  collect(panelId);
}

/** the card whose line is open, and what its words are for */
export interface Telling {
  panel: string;
  redraw: boolean;
}
const telling = cell<Telling | null>(null);
export const useTelling = () => telling.use();
export const tell = (t: Telling | null) => telling.set(t);

// ---------- an answer ----------

const rid = () => `a_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

/**
 * A verdict, a note, or both, for the items of these sources: one request a book. Says how many took it; what a
 * book refused is told once, in its words.
 */
export async function answer(sources: string[], said: { verdict?: ArtVerdict; note?: string }, request_id = rid()): Promise<number> {
  const by = new Map<ArtBookId, Array<{ id: string; v: string }>>();
  for (const s of new Set(sources)) {
    const at = artSourceOf(s);
    const item = at && live[at.book].get().items.get(at.item);
    if (at && item) by.set(at.book, [...(by.get(at.book) ?? []), { id: item.id, v: item.v }]);
  }
  let done = 0;
  const no: string[] = [];
  await Promise.all(
    [...by].map(async ([book, items]) => {
      try {
        const r = await api<ArtAnswered>(`/api/art/books/${book}/answers`, { method: "POST", json: { items, ...said, request_id } });
        keep(book, r.items);
        done += r.items.length;
        no.push(...r.failed.map((f) => f.error));
      } catch (e) {
        no.push((e as Error).message);
      }
    }),
  );
  if (no.length) toast(done ? `${no.length} didn't take it: ${no[0]}` : no[0], "bad");
  else if (!done) toast("It is no longer in the art book.", "bad");
  return done;
}
