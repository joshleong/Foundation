/**
 * The games' art books, live on a grid (docs/art-books.md; the card's shape is in packages/protocol/src/art.ts).
 *
 * Frontier and Wild Child each keep an art book on their own computer and answer the same requests there. This server
 * follows both: it reads the items, hears changes as they happen, and keeps one grid a book in step.
 *
 *   - Where a book answers is an admin's to say, at this computer (PUT /api/art/books/:book), and only an address on
 *     this computer. It is never taken from a card, a request or the book itself.
 *   - What a book sends is untrusted: each item is read field by field, a bad one is dropped alone, its file goes out
 *     under a type from our list, and a picture that could hold a script can't run one.
 *   - `reconcile` lays a section a kind, newest first. The first time it brings the newest few of each; from then on
 *     every new item gets a card (never more at once than that first few: the rest wait to be asked for), and a new
 *     version of one moves its card to the top. A card a person removed stays
 *     removed, and a person's own arrangement stays. Its writes carry ORIGIN, so nobody's undo takes them back.
 *   - A verdict or a note is not kept here: it goes to the book, signed with the name of the session that gave it (a
 *     name a request claims is never read), and comes back with the item. Nothing here starts a painting: a redraw
 *     is a request in the game's own queue.
 *   - Who sees an item is who can see its book's grid, wherever a card of it lies.
 */

import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  ART_ABOUT,
  ART_ANSWER_MAX,
  ART_BOOKS,
  ART_BOOK_IDS,
  ART_CONTRACT,
  ART_KINDS,
  ART_NOTE_MAX,
  ART_VERDICTS,
  artSectionId,
  artSource,
  boardMaps,
  isArtBook,
  logActivity,
  type ArtAnswered,
  type ArtBookId,
  type ArtBookState,
  type ArtItem,
  type ArtKind,
  type ArtVerdict,
  type GridTracks,
  type PanelDoc,
  type SectionDoc,
  type UserInfo,
} from "@foundation/protocol";
import type * as Y from "yjs";
import { audit } from "./audit.ts";
import { isPerson, requirePerson, requireUser } from "./auth.ts";
import { editBoard, ensureBoardRow } from "./boards.ts";
import { all, db, one, run } from "./db.ts";
import { requireLocalFeature } from "./localfeatures.ts";
import { HttpError, readJson, sse, type Req, type Router } from "./http.ts";
import { boardIsRestricted, canSeeBoard, requireBoard, setBoardAudience } from "./members.ts";
import { getSetting, requireAdminHere, setSetting } from "./network.ts";
import { requireWriter } from "./roles.ts";

const ORIGIN = "artbooks";

db.exec(`
create table if not exists art_laid (
  book text not null,
  item text not null,
  v text not null,
  at integer not null,
  primary key (book, item)
);
`);

// ---------- what a book sends, read as untrusted ----------

/** the types a file of each kind may go out under */
const TYPES: Record<ArtKind, ReadonlySet<string>> = {
  picture: new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"]),
  film: new Set(["video/mp4", "video/webm"]),
  model: new Set(["model/gltf-binary"]),
};
const ITEMS_MAX = 5000;
const LIST_BYTES = 16 * 1024 * 1024;

const words = (v: unknown, most: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").slice(0, most) : "");
const time = (v: unknown) => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : "");

/** an item as this server keeps it, or null when it isn't one */
export function readItem(raw: unknown): ArtItem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const kind = ART_KINDS.find((k) => k === r.kind);
  if (!kind || typeof r.id !== "string" || !/^[^\u0000-\u001f\u007f/\\@][^\u0000-\u001f\u007f/\\]{0,159}$/.test(r.id) || r.id === "..") return null;
  if (typeof r.v !== "string" || !/^[\w.-]{1,40}$/.test(r.v) || typeof r.type !== "string" || !TYPES[kind].has(r.type)) return null;
  const verdict = ART_VERDICTS.find((x) => x === r.verdict) ?? "";
  return {
    id: r.id,
    kind,
    title: words(r.title, 200).trim() || r.id,
    say: words(r.say, 2000),
    group: words(r.group, 120),
    made: time(r.made),
    v: r.v,
    no: words(r.no, 20),
    type: r.type,
    size: typeof r.size === "number" && Number.isSafeInteger(r.size) && r.size >= 0 ? r.size : 0,
    small: r.small === true,
    verdict,
    note: words(r.note, 8000),
    by: words(r.by, 80),
    at: time(r.at),
  };
}

// ---------- the books, followed ----------

interface Book {
  id: ArtBookId;
  address: string;
  state: ArtBookState["state"];
  seen: number | null;
  error?: string;
  redraw: string;
  /** in the book's own order (made, then place): the newest last */
  items: Map<string, ArtItem>;
  /** reading the list now, and whether it changed again meanwhile */
  reading: Promise<void> | null;
  again: boolean;
  stop: AbortController | null;
  retry: ReturnType<typeof setTimeout> | null;
  tries: number;
}
const books = new Map<ArtBookId, Book>();

/** what the clients follow: a book's state, and the items that changed (with those gone, by id) */
export const artEvents = new EventEmitter();
artEvents.setMaxListeners(200);

/** an address on this computer, as an origin; null for anything else */
export function artAddress(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 200) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" || url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "/api/art/v1")) return null;
  if (!["127.0.0.1", "localhost"].includes(url.hostname) || !url.port) return null;
  return `http://127.0.0.1:${url.port}`;
}

const settingKey = (book: ArtBookId) => `art_book:${book}`;

/**
 * One request to a book: never followed elsewhere, never waited on for long. A read is tried once more when it gets no
 * answer at all: a connection kept open from before may have been closed at the other end.
 */
async function ask(address: string, path: string, init: RequestInit = {}, ms = 15_000): Promise<Response> {
  const go = () => fetch(`${address}/api/art/v1${path}`, { redirect: "error", ...init, signal: init.signal ?? AbortSignal.timeout(ms) });
  try {
    return await go();
  } catch (e) {
    if (init.method === "POST" || init.signal?.aborted || (e as Error).name === "TimeoutError") throw e;
    return go();
  }
}
async function askJson(address: string, path: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const res = await ask(address, path, init);
  if (Number(res.headers.get("content-length")) > LIST_BYTES) throw new Error("It sent more than a list of pictures.");
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of res.body ?? []) {
    size += part.length;
    if (size > LIST_BYTES) throw new Error("It sent more than a list of pictures.");
    parts.push(part);
  }
  let body: unknown = null;
  try {
    body = JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    /* said below */
  }
  const said = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  if (!res.ok) throw new HttpError(res.status >= 400 && res.status < 500 ? res.status : 502, words(said?.error, 300) || `It answered with ${res.status}.`);
  if (!said) throw new Error("It didn't answer with JSON.");
  return said;
}

/** is this the book it should be? What it says of itself, or why it isn't */
async function greet(book: ArtBookId, address: string): Promise<{ redraw: string }> {
  let about: Record<string, unknown>;
  try {
    about = await askJson(address, "", { signal: AbortSignal.timeout(8_000) });
  } catch (e) {
    if (e instanceof HttpError) throw new HttpError(502, `Something answered there, but it isn't an art book Foundation can read. Is it the newest version?`, "art-answer");
    throw new HttpError(502, `Nothing answered there. Is ${ART_BOOKS[book].name}'s art book open?`, "art-unreachable");
  }
  if (about.contract !== ART_CONTRACT) throw new HttpError(502, "That art book speaks another version than this server reads.", "art-contract");
  if (about.book !== book) throw new HttpError(409, `That is ${isArtBook(about.book) ? `${ART_BOOKS[about.book].name}'s` : "another"} art book, not ${ART_BOOKS[book].name}'s.`, "art-other");
  return { redraw: words(about.redraw, 300) };
}

const mark = (b: Book, patch: Partial<Pick<Book, "state" | "error" | "seen">>) => {
  const was = `${b.state} ${b.error ?? ""}`;
  Object.assign(b, patch);
  if (`${b.state} ${b.error ?? ""}` !== was) artEvents.emit("change", { type: "book", book: b.id });
};

/** read the list, tell what changed, bring the grid in step. One at a time; a change meanwhile reads once more */
function refresh(b: Book): Promise<void> {
  if (b.reading) {
    b.again = true;
    return b.reading;
  }
  b.reading = (async () => {
    do {
      b.again = false;
      const { items } = await askJson(b.address, "/items");
      if (!Array.isArray(items)) throw new Error("It sent no list of items.");
      if (books.get(b.id) !== b) return;
      const next = new Map<string, ArtItem>();
      const order = items.slice(0, ITEMS_MAX).map((raw, at) => ({ item: readItem(raw), at })).filter((x): x is { item: ArtItem; at: number } => !!x.item);
      order.sort((x, y) => (x.item.made < y.item.made ? -1 : x.item.made > y.item.made ? 1 : x.at - y.at));
      for (const { item } of order) next.set(item.id, item);
      const changed = [...next.values()].filter((i) => JSON.stringify(b.items.get(i.id)) !== JSON.stringify(i));
      const gone = [...b.items.keys()].filter((id) => !next.has(id));
      b.items = next;
      mark(b, { state: "live", error: undefined, seen: Date.now() });
      try {
        reconcile(b.id);
      } catch (e) {
        console.error(`art book ${b.id}: couldn't bring its grid in step`, e);
      }
      if (changed.length || gone.length) artEvents.emit("change", { type: "items", book: b.id, items: changed, gone });
    } while (b.again);
  })().finally(() => {
    b.reading = null;
  });
  return b.reading;
}

/** follow a book: its list now, then again at every change it tells of. When it goes away, try again, slower each time */
async function follow(b: Book): Promise<void> {
  const stop = new AbortController();
  b.stop = stop;
  try {
    b.redraw = (await greet(b.id, b.address)).redraw;
    const res = await ask(b.address, "/events", { signal: stop.signal });
    if (!res.ok || !res.body) throw new Error("It doesn't tell when something changes.");
    // listening first, reading second: a change in between is heard, not lost
    await refresh(b);
    b.tries = 0;
    let line = "";
    const text = new TextDecoder();
    for await (const part of res.body) {
      line = (line + text.decode(part, { stream: true })).slice(-4096);
      const heard = /^event: ?changed\r?$/m.test(line);
      if (line.includes("\n\n")) line = line.slice(line.lastIndexOf("\n\n") + 2);
      if (heard) {
        line = "";
        void refresh(b).catch(() => stop.abort());
      }
    }
    throw new Error("The art book closed.");
  } catch (e) {
    if (books.get(b.id) !== b) return;
    stop.abort();
    mark(b, { state: "lost", error: e instanceof HttpError ? e.message : "It stopped answering. It is followed again when it comes back." });
    b.retry = setTimeout(() => void follow(b), Math.min(30_000, 1000 * 2 ** Math.min(b.tries++, 5)));
    b.retry.unref();
  }
}

function letGo(id: ArtBookId) {
  const b = books.get(id);
  books.delete(id);
  if (b?.retry) clearTimeout(b.retry);
  b?.stop?.abort();
}

function start(id: ArtBookId, address: string): Book {
  letGo(id);
  const b: Book = { id, address, state: "connecting", seen: null, redraw: "", items: new Map(), reading: null, again: false, stop: null, retry: null, tries: 0 };
  books.set(id, b);
  void follow(b);
  return b;
}

/** when the server starts: follow every book that was connected */
export function startArtBooks() {
  for (const id of ART_BOOK_IDS) {
    const address = artAddress(getSetting(settingKey(id)));
    if (address) start(id, address);
  }
}
/** stop following (tests, and a server going down) */
export function stopArtBooks() {
  for (const id of ART_BOOK_IDS) letGo(id);
}

// ---------- the grid ----------

/** an artcard at rest (the client's PANEL_SIZE says the same), and how many a section holds across */
export const ARTCARD_SIZE: [number, number] = [380, 360];
/** the client's flow: gaps, a section's padding and the room around it, its head and a card's bar (store.ts) */
const GAP = 26;
const PAD = 28;
const ROOM = 20;
const HEAD = 42;
const BAR = 36;
/** `most`: how many of a kind may come at once, the first time and after */
const COLUMNS: Array<{ of: ArtKind | "about"; name: string; across: number; most: number }> = [
  { of: "about", name: "Art book", across: 1, most: 0 },
  { of: "picture", name: "Pictures", across: 8, most: 60 },
  { of: "film", name: "Films", across: 4, most: 24 },
  { of: "model", name: "3D objects", across: 4, most: 24 },
];
const span = (n: number, size: number) => n * size + (n - 1) * GAP + (PAD + ROOM) * 2 + 8;
/** how many older ones one press brings in */
export const ART_MORE = 24;

const isArtCard = (o: unknown): o is PanelDoc => !!o && (o as PanelDoc).kind === "panel" && (o as PanelDoc).panel === "artcard";

/**
 * Bring a grid in step with its book. Pure on the doc: `laid` is what was ever put on it (item → version), and what
 * it returns is what was laid now. `more` brings in that many older ones of a kind. Twice in a row changes nothing.
 */
export function reconcileDoc(doc: Y.Doc, book: ArtBookId, items: ArtItem[], laid: Map<string, string>, more?: { kind: ArtKind; count: number }, now = Date.now()): Map<string, string> {
  const m = boardMaps(doc);
  const put = new Map<string, string>();
  const first = m.sections.size === 0;
  if (first) {
    COLUMNS.forEach((c, i) => m.sections.set(artSectionId(c.of), { id: artSectionId(c.of), name: c.name, c0: i, r0: 0, c1: i, r1: 0 } satisfies SectionDoc));
    m.grid.set("tracks", { ...(m.grid.get("tracks") as GridTracks | undefined), cols: COLUMNS.map((c) => span(c.across, ARTCARD_SIZE[0])), rows: [span(1, ARTCARD_SIZE[1] + BAR) + HEAD] } satisfies GridTracks);
  }
  const [w, h] = ARTCARD_SIZE;
  const objects = [...m.objects.values()];
  const cards = new Map(objects.filter(isArtCard).map((c) => [c.source, c]));
  // the earliest card stands first in its section: one that goes to the top is born just before it
  const top = new Map<string, number>();
  const last = new Map<string, number>();
  for (const o of objects) {
    top.set(o.sectionId, Math.min(top.get(o.sectionId) ?? Infinity, o.bornAt));
    last.set(o.sectionId, Math.max(last.get(o.sectionId) ?? 0, o.bornAt));
  }
  const above = (section: string) => {
    const at = Math.min(now, top.get(section) ?? now) - 1;
    top.set(section, at);
    return at;
  };
  const below = (section: string) => {
    const at = Math.max(now, last.get(section) ?? now) + 1;
    last.set(section, at);
    return at;
  };
  const lay = (item: string, name: string, sectionId: string, bornAt: number) => {
    const id = `art-${book}-${item}`;
    m.objects.set(id, { id, kind: "panel", panel: "artcard", source: artSource(book, item), sectionId, name: name.slice(0, 80), x: 0, y: 0, float: false, bornAt, w, h, ports: [] } satisfies PanelDoc);
  };
  if (first) lay(ART_ABOUT, ART_BOOKS[book].name, artSectionId("about"), now);

  const empty = laid.size === 0;
  let added = 0;
  let renewed = 0;
  for (const c of COLUMNS) {
    if (c.of === "about") continue;
    const section = artSectionId(c.of);
    const mine = items.filter((i) => i.kind === c.of);
    const fresh = mine.filter((i) => !laid.has(i.id));
    if (m.sections.has(section)) {
      // what waits is remembered as waiting ("?<id>"), so a new item is told from an older one that never came
      const older = more?.kind === c.of ? fresh.filter((i) => laid.has(`?${i.id}`)).slice(-more.count) : [];
      const unheard = fresh.filter((i) => !laid.has(`?${i.id}`));
      // the first time, none that was already turned down
      const incoming = unheard.filter((i) => !empty || i.verdict !== "disapproved").slice(-c.most);
      for (const i of incoming) {
        lay(i.id, i.title, section, above(section));
        put.set(i.id, i.v);
        added++;
      }
      for (const i of older.reverse()) {
        lay(i.id, i.title, section, below(section));
        put.set(i.id, i.v);
        added++;
      }
      for (const i of unheard) if (!put.has(i.id)) put.set(`?${i.id}`, i.v);
    }
    for (const i of mine) {
      const v = laid.get(i.id);
      if (v === undefined || v === i.v) continue;
      put.set(i.id, i.v);
      const card = cards.get(artSource(book, i.id));
      // drawn again: to the top, unless a person took it to a section of their own
      if (card?.sectionId === section) {
        m.objects.set(card.id, { ...card, bornAt: above(section), name: i.title.slice(0, 80) });
        renewed++;
      }
    }
  }
  // the row grows to hold the fullest section (never shrinks: a person may have made it larger)
  const tracks = m.grid.get("tracks") as GridTracks | undefined;
  const held = [...m.objects.values()].reduce((n, o) => n.set(o.sectionId, (n.get(o.sectionId) ?? 0) + 1), new Map<string, number>());
  const rows = Math.max(1, ...COLUMNS.map((c) => Math.ceil((held.get(artSectionId(c.of)) ?? 0) / c.across)));
  const tall = span(rows, h + BAR) + HEAD;
  if (added && tracks?.rows.length && tracks.rows[0] < tall) m.grid.set("tracks", { ...tracks, rows: [tall, ...tracks.rows.slice(1)] });
  if (added || renewed) logActivity(doc, { who: ART_BOOKS[book].name, role: "agent", text: [added ? `${added} from the art book` : "", renewed ? `${renewed} drawn again` : ""].filter(Boolean).join(", ") });
  return put;
}

const laidOf = (book: ArtBookId) => new Map(all<{ item: string; v: string }>("select item, v from art_laid where book = ?", book).map((r) => [r.item, r.v]));

function reconcile(book: ArtBookId, more?: { kind: ArtKind; count: number }): number {
  const b = books.get(book);
  const { grid } = ART_BOOKS[book];
  // a grid a person archived stays as it is until the book is connected again
  if (!b || !one("select 1 from boards where id = ? and archived_at is null", grid)) return 0;
  const put = editBoard(grid, ORIGIN, (doc) => reconcileDoc(doc, book, [...b.items.values()], laidOf(book), more));
  const now = Date.now();
  for (const [item, v] of put) {
    run("insert into art_laid (book, item, v, at) values (?, ?, ?, ?) on conflict(book, item) do update set v = excluded.v", book, item, v, now);
    if (!item.startsWith("?")) run("delete from art_laid where book = ? and item = ?", book, `?${item}`);
  }
  return [...put.keys()].filter((k) => !k.startsWith("?")).length;
}

// ---------- how a book stands, for a person ----------

function stateOf(id: ArtBookId, user: UserInfo): ArtBookState {
  const b = books.get(id);
  const counts = { picture: 0, film: 0, model: 0 };
  const waiting = { picture: 0, film: 0, model: 0 };
  if (b) {
    const laid = laidOf(id);
    for (const i of b.items.values()) {
      counts[i.kind]++;
      if (!laid.has(i.id)) waiting[i.kind]++;
    }
  }
  return {
    id,
    name: ART_BOOKS[id].name,
    grid: ART_BOOKS[id].grid,
    state: b?.state ?? "off",
    seen: b?.seen ?? null,
    counts,
    waiting,
    redraw: b?.redraw ?? "",
    ...(b?.error && { error: b.error }),
    ...(user.role === "admin" && b && { address: b.address, everyone: !boardIsRestricted(ART_BOOKS[id].grid) }),
  };
}

/** a book that is not there for someone who can't open its grid: not connected looks the same to them */
const mayRead = (user: UserInfo, id: ArtBookId) => user.role === "admin" || (!!one("select 1 from boards where id = ?", ART_BOOKS[id].grid) && canSeeBoard(user, ART_BOOKS[id].grid));

function bookFor(req: Req): { user: UserInfo; id: ArtBookId; book: Book } {
  const user = requireUser(req);
  const id = req.params.book;
  if (!isArtBook(id) || !mayRead(user, id)) throw new HttpError(404, "No such art book");
  requireBoard(user, ART_BOOKS[id].grid);
  const book = books.get(id);
  if (!book) throw new HttpError(409, `${ART_BOOKS[id].name}'s art book isn't connected to this server yet.`, "art-off");
  return { user, id, book };
}

/** connect a book: it must answer as itself; then its address is kept, its grid made, and it is followed */
export async function connectBook(by: UserInfo, id: ArtBookId, raw: { address?: unknown; everyone?: unknown }): Promise<ArtBookState> {
  const address = artAddress(raw.address);
  if (!address) throw new HttpError(400, `Give the address as ${ART_BOOKS[id].usual}: a port on this computer.`, "art-address");
  await greet(id, address);
  const { grid, name } = ART_BOOKS[id];
  ensureBoardRow(grid, name);
  run("update boards set archived_at = null where id = ?", grid);
  setBoardAudience(grid, by.id, raw.everyone === true);
  setSetting(settingKey(id), address, by.id);
  audit({ actor_kind: "person", actor_id: by.id, actor_name: by.name, board_id: grid, door: "route", action: "art_book.connect", target: id, decision: "allowed", approved_by: by.id, result: "ok" });
  const b = start(id, address);
  // the grid has its cards when this answers, if the book is quick
  for (let n = 0; n < 40 && b.state === "connecting"; n++) await new Promise((r) => setTimeout(r, 100));
  return stateOf(id, by);
}

export function disconnectBook(by: UserInfo, id: ArtBookId): ArtBookState {
  letGo(id);
  setSetting(settingKey(id), "", by.id);
  audit({ actor_kind: "person", actor_id: by.id, actor_name: by.name, board_id: ART_BOOKS[id].grid, door: "route", action: "art_book.disconnect", target: id, decision: "allowed", approved_by: by.id, result: "ok" });
  artEvents.emit("change", { type: "book", book: id });
  return stateOf(id, by);
}

// ---------- what people say ----------

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 80);

/**
 * An answer to one item or several, sent on to the book under the session's name. The book keeps it, and says no to
 * one for a version that is no longer the newest. The same request_id again changes nothing there.
 */
export async function answerItems(by: { name: string }, id: ArtBookId, asked: { items?: unknown; verdict?: unknown; note?: unknown; request_id?: unknown }): Promise<ArtAnswered> {
  const book = books.get(id);
  if (!book) throw new HttpError(409, `${ART_BOOKS[id].name}'s art book isn't connected to this server yet.`, "art-off");
  const { verdict, request_id } = asked;
  const note = typeof asked.note === "string" ? asked.note.trim() : "";
  if (typeof request_id !== "string" || !/^[\w-]{6,60}$/.test(request_id)) throw new HttpError(400, "request_id required");
  if (verdict !== undefined && !ART_VERDICTS.includes(verdict as ArtVerdict)) throw new HttpError(400, "A verdict is approved, disapproved, redraw or empty");
  if (note.length > ART_NOTE_MAX) throw new HttpError(400, `A note is at most ${ART_NOTE_MAX} characters`);
  if (verdict === undefined && !note) throw new HttpError(400, "Say something, or give a verdict");
  const wanted = Array.isArray(asked.items) ? asked.items : [];
  if (!wanted.length || wanted.length > ART_ANSWER_MAX) throw new HttpError(400, `Choose 1 to ${ART_ANSWER_MAX} items`);
  const out: ArtAnswered = { items: [], failed: [] };
  const seen = new Set<string>();
  for (const w of wanted as Array<{ id?: unknown; v?: unknown }>) {
    const item = typeof w?.id === "string" ? book.items.get(w.id) : undefined;
    if (!item) {
      out.failed.push({ id: words(w?.id, 160), error: "It is no longer in the art book." });
      continue;
    }
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    try {
      const said = await askJson(book.address, `/items/${encodeURIComponent(item.id)}/answer`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ request_id: `fnd-${request_id}`, v: typeof w.v === "string" ? w.v : item.v, by: oneLine(by.name), ...(verdict !== undefined && { verdict }), ...(note && { note }) }),
      });
      const now = readItem(said.item);
      if (!now || now.id !== item.id) throw new Error("no item");
      book.items.set(now.id, now);
      out.items.push(now);
    } catch (e) {
      out.failed.push({ id: item.id, error: e instanceof HttpError ? e.message : "The art book didn't answer. Nothing was kept there; try again." });
    }
  }
  if (out.items.length) artEvents.emit("change", { type: "items", book: id, items: out.items, gone: [] });
  return out;
}

// ---------- routes ----------

const settle = (v: string | null) => (v !== null && /^\d{1,15}$/.test(v) ? v : null);

export function artBookRoutes(r: Router) {
  r.get("/api/art/books", (req) => {
    const u = requireUser(req);
    return { books: ART_BOOK_IDS.filter((id) => mayRead(u, id)).map((id) => stateOf(id, u)) };
  });
  r.on("PUT", "/api/art/books/:book", async (req) => {
    const u = requireAdminHere(req, "Connecting an art book");
    requireLocalFeature("artbooks");
    if (!isArtBook(req.params.book)) throw new HttpError(404, "No such art book");
    return { book: await connectBook(u, req.params.book, await readJson(req)) };
  });
  r.delete("/api/art/books/:book", async (req) => {
    const u = requireAdminHere(req, "Disconnecting an art book");
    if (!isArtBook(req.params.book)) throw new HttpError(404, "No such art book");
    if ((await readJson<{ confirm?: unknown }>(req)).confirm !== true) throw new HttpError(400, "Disconnecting needs confirm: true. The grid and its cards stay; they stop changing.");
    return { book: disconnectBook(u, req.params.book) };
  });
  r.get("/api/art/books/:book/items", (req) => {
    const { id, user, book } = bookFor(req);
    return { book: stateOf(id, user), items: [...book.items.values()] };
  });
  /** older ones, brought onto the grid: a write on it */
  r.post("/api/art/books/:book/more", async (req) => {
    const { id, user } = bookFor(req);
    requireWriter(user, ART_BOOKS[id].grid);
    const { kind } = await readJson<{ kind?: unknown }>(req);
    if (!ART_KINDS.includes(kind as ArtKind)) throw new HttpError(400, "kind is picture, film or model");
    const brought = reconcile(id, { kind: kind as ArtKind, count: ART_MORE });
    artEvents.emit("change", { type: "book", book: id });
    return { brought, book: stateOf(id, user) };
  });
  /**
   * A verdict, a note or a redraw, for one item or several. A person gives a verdict; an agent may add a note, under
   * its person's name and its own kind.
   */
  r.post("/api/art/books/:book/answers", async (req) => {
    const { id, user } = bookFor(req);
    requireWriter(user, ART_BOOKS[id].grid);
    const body = await readJson<{ items?: unknown; verdict?: unknown; note?: unknown; request_id?: unknown }>(req);
    if (body.verdict !== undefined) requirePerson(req, "Giving a verdict on art");
    const person = isPerson(req);
    const out = await answerItems({ name: person ? user.name : user.id === "agent" ? user.name : `${user.name}'s agent` }, id, body);
    audit({ actor_kind: person ? "person" : "agent", actor_id: user.id, actor_name: user.name, board_id: ART_BOOKS[id].grid, door: "route", action: "art.answer", target: `${id}: ${out.items.length} item(s)${body.verdict !== undefined ? `, ${String(body.verdict) || "taken back"}` : ""}`, decision: "allowed", result: out.items.length ? "ok" : "error" });
    return out;
  });
  /** an item's file, through this server: whole or in part, under a type from our list */
  r.get("/api/art/books/:book/items/:item/file", async (req, res) => {
    const { book } = bookFor(req);
    const item = book.items.get(req.params.item);
    if (!item) throw new HttpError(404, "No such item");
    const size = req.query.get("size") ?? "full";
    if (!["small", "large", "full"].includes(size) || (size !== "full" && !item.small)) throw new HttpError(404, "No such copy");
    // a page may still ask for the version it drew a moment ago; it gets the newest, which it isn't to keep
    const newest = req.query.get("v") === item.v;
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
    const stop = new AbortController();
    res.on("close", () => stop.abort());
    let from: Response;
    try {
      from = await ask(book.address, `/items/${encodeURIComponent(item.id)}/file?size=${size}`, { method: req.method === "HEAD" ? "HEAD" : "GET", signal: stop.signal, headers: range ? { range: range[0] } : {} });
    } catch {
      if (stop.signal.aborted) return;
      throw new HttpError(502, "The art book didn't answer.");
    }
    if (from.status === 416) {
      void from.body?.cancel();
      res.writeHead(416);
      return void res.end();
    }
    const type = (from.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!from.ok || !(size === "full" ? TYPES[item.kind] : TYPES.picture).has(type)) {
      void from.body?.cancel();
      throw new HttpError(from.status === 404 ? 404 : 502, "The art book has no such file now.");
    }
    const length = settle(from.headers.get("content-length"));
    const part = /^bytes \d+-\d+\/\d+$/.exec(from.headers.get("content-range") ?? "");
    res.writeHead(from.status === 206 && part ? 206 : 200, {
      "content-type": type,
      ...(length && { "content-length": length }),
      ...(part && { "content-range": part[0] }),
      "accept-ranges": "bytes",
      "cache-control": newest ? "private, max-age=31536000, immutable" : "private, no-store",
      "x-content-type-options": "nosniff",
      // a drawing can carry a script: opened by itself, it runs none and reaches nothing
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    });
    if (req.method === "HEAD" || !from.body) return void res.end();
    await pipeline(Readable.fromWeb(from.body as import("node:stream/web").ReadableStream), res).catch(() => res.destroy());
  });
  /** the books' changes, as they happen: only those whose grid this person can see, asked anew at each */
  r.get("/api/art/events", (req, res) => {
    const u = requireUser(req);
    const send = sse(res);
    const on = (e: { type: string; book: ArtBookId }) => {
      if (mayRead(u, e.book)) send(e.type === "book" ? { ...e, book: e.book, state: stateOf(e.book, u) } : e);
    };
    artEvents.on("change", on);
    // one that comes back after a cut reads what it missed
    send({ type: "hello" });
    const ping = setInterval(() => res.write(": ping\n\n"), 20_000);
    res.on("close", () => {
      clearInterval(ping);
      artEvents.off("change", on);
    });
  });
}
