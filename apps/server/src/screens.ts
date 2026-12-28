/**
 * Screens (docs/screens.md): a display in the room (a Vibe Board's browser, a TV, a kiosk computer)
 * paired with this server, showing the grid a person picked, live and read-only.
 *
 * - A screen is its own principal, `screen:<id>`, never a person's session: its cookie
 *   (`foundation_screen`) is HttpOnly, never in a URL, and kept only as a hash. It is never a person
 *   (requirePerson refuses it), its account role is viewer, it sees exactly the grid it shows
 *   (members.ts canSeeBoard) and it may make only the requests `screenGate` lists.
 * - Only a person pairs, shows, stops, renames or forgets one; a viewer does none of it, and showing
 *   a grid needs the person to see it. Forgetting needs confirm.
 * - A pairing code is random, hashed, single-use and lasts 10 minutes; a display asks for one only
 *   from this computer or a private-network peer, and wrong codes are rate-limited.
 * - When the grid a screen shows changes, its sockets are closed: it never keeps a grid it was taken off.
 * - A screen can follow a person's view of that grid: the one window (its presence) of the person who
 *   pressed Follow me, which their own sync socket must hold. It moves the screen's view and nothing else.
 */
import { createHash, randomBytes, randomInt } from "node:crypto";
import type { ServerResponse } from "node:http";
import { ART_BOOKS, isArtBook, type UserInfo } from "@foundation/protocol";
import { audit } from "./audit.ts";
import { fromLoopback, isPerson, requireUser, setScreenResolver, userFromRequest } from "./auth.ts";
import { holdsPresence } from "./boards.ts";
import { all, db, one, run } from "./db.ts";
import { HttpError, parseCookies, readJson, type Req, type Router } from "./http.ts";
import { SERVER_BUILD, SERVER_VERSION } from "./clientversion.ts";
import { canSeeBoard } from "./members.ts";
import { isPrivatePeer } from "./network.ts";

db.exec(`
  create table if not exists screens (
    id text primary key, token_hash text not null unique, name text, kind text not null default 'browser',
    code_hash text, code_expires integer, paired_by text, paired_at integer,
    showing_board text, showing_section text, showing_follow integer, showing_by text, showing_at integer,
    last_seen integer, created_at integer not null
  );
`);
// a table from before a screen could follow someone (2026-12-25)
if (!all<{ name: string }>("pragma table_info(screens)").some((c) => c.name === "showing_follow")) db.exec("alter table screens add column showing_follow integer");

export const SCREEN_COOKIE = "foundation_screen";
export const SCREEN_KINDS = ["vibe_board", "tv", "projector", "browser"] as const;
export type ScreenKind = (typeof SCREEN_KINDS)[number];
/** no 0/O, 1/I/L, 5/S, 2/Z, 8/B: read across a room */
const CODE_ALPHABET = "ACDEFGHJKMNPQRTUVWXY34679";
const CODE_LENGTH = 6;
export const CODE_MS = 10 * 60_000;
export const ONLINE_MS = 15_000;
const PENDING_MS = 24 * 3600_000;
/** displays waiting to be paired at once; one more takes the oldest's place, so a stray device can't fill the table */
export const PENDING_MAX = 40;
const COOKIE_DAYS = 400;

/** the time, through one door, so a test can move it */
export const screenClock = { now: () => Date.now() };

interface Row {
  id: string;
  token_hash: string;
  name: string | null;
  kind: string;
  code_hash: string | null;
  code_expires: number | null;
  paired_by: string | null;
  paired_at: number | null;
  showing_board: string | null;
  showing_section: string | null;
  showing_follow: number | null;
  showing_by: string | null;
  showing_at: number | null;
  last_seen: number | null;
  created_at: number;
}

export interface Showing {
  board: string;
  boardName: string;
  section: string | null;
  /** the presence (one window of whoever put it there) whose view the screen follows, while that window has the grid open */
  follow: number | null;
  by: string;
  at: number;
}

export interface ScreenView {
  id: string;
  name: string;
  kind: ScreenKind;
  pairedBy: string;
  pairedAt: number;
  online: boolean;
  lastSeen: number | null;
  showing: Showing | null;
}

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const kindOf = (k: unknown): ScreenKind => (SCREEN_KINDS.includes(k as ScreenKind) ? (k as ScreenKind) : "browser");
export const SCREEN_PREFIX = "screen:";
export const isScreen = (user: Pick<UserInfo, "id"> | null | undefined) => !!user && user.id.startsWith(SCREEN_PREFIX);

function newCode(): string {
  let c = "";
  for (let i = 0; i < CODE_LENGTH; i++) c += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return c;
}
/** what a person types: case and spaces and dashes don't matter */
const normalCode = (c: unknown) => (typeof c === "string" ? c.toUpperCase().replace(/[\s-]/g, "") : "");

function boardName(id: string): string {
  return one<{ name: string }>("select name from boards where id = ?", id)?.name ?? id;
}
function personName(id: string | null): string {
  return (id && one<{ name: string }>("select name from users where id = ?", id)?.name) || "Someone";
}

/** the window followed, read from who is on the grid now: closed or gone elsewhere, nobody is followed */
function followed(r: Row): number | null {
  return r.showing_board && r.showing_by && r.showing_follow !== null && holdsPresence(r.showing_board, r.showing_by, r.showing_follow) ? r.showing_follow : null;
}

function view(r: Row): ScreenView {
  return {
    id: r.id,
    name: r.name ?? "Screen",
    kind: kindOf(r.kind),
    pairedBy: personName(r.paired_by),
    pairedAt: r.paired_at ?? 0,
    online: !!r.last_seen && screenClock.now() - r.last_seen < ONLINE_MS,
    lastSeen: r.last_seen,
    showing: r.showing_board ? { board: r.showing_board, boardName: boardName(r.showing_board), section: r.showing_section, follow: followed(r), by: personName(r.showing_by), at: r.showing_at ?? 0 } : null,
  };
}

// ---------------------------------------------------------------- the screen, as a principal

function rowFromRequest(req: { headers: { cookie?: string } }): Row | null {
  const token = parseCookies(req.headers.cookie)[SCREEN_COOKIE];
  if (!token || token.length > 128) return null;
  return one<Row>("select * from screens where token_hash = ?", hash(token)) ?? null;
}

/** a paired screen, as the principal its requests are made by; a pending one is nobody yet */
export function screenFromRequest(req: { headers: { cookie?: string } }): UserInfo | null {
  const r = rowFromRequest(req);
  if (!r || !r.paired_at) return null;
  return { id: `${SCREEN_PREFIX}${r.id}`, email: "", name: r.name ?? "Screen", color: "#5f5b51", role: "viewer" };
}
setScreenResolver(screenFromRequest);


/**
 * What a screen may ask for: who it is and its own state, and of the one grid it shows, what its cards
 * draw (and their files, which files.ts holds to that grid). Everything else is refused, whatever the
 * route itself would allow: its timeline, its councils' sessions, a machine's functions, any write.
 */
const SCREEN_READS = [/^\/api\/me$/, /^\/api\/boards$/, /^\/files\/[^/]+$/, /^\/api\/faces$/, /^\/api\/server$/, /^\/auth\/config$/, /^\/api\/screens\/me$/, /^\/api\/art\/events$/];
const SCREEN_GRID_READS = /^(epoch|people|outline|marks|source|(machines|clusters)\/[^/]+|pages\/[^/]+\/picture|cities\/[^/]+\/day)$/;
export function screenGate(req: Req, path: string): string | null {
  // by who the request is, never by what it carries: a person's own session in the same browser is that person
  const user = userFromRequest(req);
  if (!isScreen(user)) return null;
  if (req.method === "GET" || req.method === "HEAD") {
    if (SCREEN_READS.some((p) => p.test(path))) return null;
    // a game's art, while the screen shows that art book's own grid: its items and their files, never the list of books
    const art = /^\/api\/art\/books\/([^/]+)\/items(\/[^/]+\/file)?$/.exec(path);
    if (art && isArtBook(art[1]) && canSeeBoard(user!, ART_BOOKS[art[1]].grid)) return null;
    const grid = /^\/api\/boards\/([^/]+)\/(.+)$/.exec(path);
    if (grid && SCREEN_GRID_READS.test(grid[2]) && canSeeBoard(user!, grid[1])) return null;
  }
  return "A screen only shows the grid it was given.";
}

// ---------------------------------------------------------------- open sockets, closed when the grid changes

const sockets = new Map<string, Set<{ close(code?: number, reason?: string): void }>>();
export function holdScreenSocket(user: Pick<UserInfo, "id">, ws: { close(code?: number, reason?: string): void; once(ev: "close", fn: () => void): void }) {
  if (!isScreen(user)) return;
  const id = user.id.slice(SCREEN_PREFIX.length);
  const set = sockets.get(id) ?? new Set();
  set.add(ws);
  sockets.set(id, set);
  ws.once("close", () => set.delete(ws));
}
function dropSockets(id: string) {
  for (const ws of sockets.get(id) ?? []) ws.close(4010, "this screen shows something else now");
  sockets.delete(id);
}

// ---------------------------------------------------------------- the display: hello, and what am I showing

function setCookie(res: ServerResponse, token: string) {
  res.setHeader("set-cookie", `${SCREEN_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${COOKIE_DAYS * 86400}`);
}

export interface MeView {
  state: "pending" | "paired";
  code?: string;
  codeExpires?: number;
  screen?: ScreenView;
  /** which build of this server answers: a display left open for weeks loads its page again when it changes */
  build: string;
}

const build = SERVER_BUILD ?? SERVER_VERSION;

/** a pending screen's code, made again once it has run out; only the display that asked ever sees it */
function freshCode(r: Row): { code: string; expires: number } {
  const code = newCode();
  const expires = screenClock.now() + CODE_MS;
  run("update screens set code_hash = ?, code_expires = ? where id = ?", hash(code), expires, r.id);
  return { code, expires };
}

/**
 * The display says hello (POST /api/screens/hello): from this computer or a private-network peer
 * only. A display that already has its cookie is told what it is; otherwise it becomes a pending
 * screen with a code. A pending screen's code is shown once per hello: a reload asks again.
 */
export function hello(req: Req, res: ServerResponse): MeView {
  const proxied = !!(req.headers["x-forwarded-for"] || req.headers.forwarded || req.headers["x-real-ip"]);
  if (proxied || !(fromLoopback(req) || isPrivatePeer(req.socket?.remoteAddress ?? "")))
    throw new HttpError(403, "A screen pairs only on this computer's own network.");
  run("delete from screens where paired_at is null and created_at < ?", screenClock.now() - PENDING_MS);
  const r = rowFromRequest(req);
  if (r?.paired_at) return { build, state: "paired", screen: view(r) };
  if (r) {
    const { code, expires } = freshCode(r);
    return { build, state: "pending", code, codeExpires: expires };
  }
  run("delete from screens where paired_at is null and id not in (select id from screens where paired_at is null order by created_at desc, rowid desc limit ?)", PENDING_MAX - 1);
  const token = randomBytes(32).toString("base64url");
  const id = randomBytes(9).toString("base64url");
  const code = newCode();
  const expires = screenClock.now() + CODE_MS;
  run("insert into screens (id, token_hash, code_hash, code_expires, created_at) values (?, ?, ?, ?, ?)", id, hash(token), hash(code), expires, screenClock.now());
  setCookie(res, token);
  return { build, state: "pending", code, codeExpires: expires };
}

/** the display asks what it is and what it shows (GET /api/screens/me); it is seen as it asks */
export function me(req: Req): MeView {
  const r = rowFromRequest(req);
  if (!r) throw new HttpError(401, "This display isn't a screen yet: say hello first.");
  run("update screens set last_seen = ? where id = ?", screenClock.now(), r.id);
  if (!r.paired_at) {
    // the code is the display's to keep: it got it from hello, and a run-out one is made again there
    return { build, state: "pending", codeExpires: r.code_expires ?? 0 };
  }
  return { build, state: "paired", screen: view({ ...r, last_seen: screenClock.now() }) };
}

// ---------------------------------------------------------------- a person: pair, list, show, stop, rename, forget

function teamPerson(req: Req, what: string): UserInfo {
  const u = requireUser(req);
  if (isScreen(u) || !isPerson(req, u)) throw new HttpError(403, `${what} needs a person, at their own Foundation.`);
  if (u.role === "viewer") throw new HttpError(403, `${what} isn't open to viewers.`);
  return u;
}

// wrong codes, per person and in all: a code has 25^6 ≈ 244 million values and lives 10 minutes
const PAIR_WINDOW = 15 * 60_000;
export const PAIR_TRIES = 10;
const pairMisses = new Map<string, number[]>();
let allMisses: number[] = [];
export function resetPairLimits() {
  pairMisses.clear();
  allMisses = [];
}

function cleanName(n: unknown): string {
  const s = typeof n === "string" ? n.replace(/[\u0000-\u001f\u007f]/g, "").trim() : "";
  if (!s) throw new HttpError(400, "A screen needs a name.");
  return [...s].slice(0, 60).join("");
}

export function pair(req: Req, body: Record<string, unknown>): ScreenView {
  const u = teamPerson(req, "Pairing a screen");
  const since = screenClock.now() - PAIR_WINDOW;
  const mine = (pairMisses.get(u.id) ?? []).filter((t) => t > since);
  allMisses = allMisses.filter((t) => t > since);
  if (mine.length >= PAIR_TRIES || allMisses.length >= PAIR_TRIES * 5) throw new HttpError(429, "Too many wrong codes. Wait a few minutes, then try the code on the screen again.");
  const code = normalCode(body.code);
  const name = cleanName(body.name);
  const r = code.length === CODE_LENGTH ? one<Row>("select * from screens where code_hash = ? and paired_at is null", hash(code)) : undefined;
  if (!r || (r.code_expires ?? 0) < screenClock.now()) {
    pairMisses.set(u.id, [...mine, screenClock.now()]);
    allMisses.push(screenClock.now());
    throw new HttpError(404, "No screen is showing that code. Check the code on the screen; it changes every 10 minutes.");
  }
  run("update screens set name = ?, kind = ?, paired_by = ?, paired_at = ?, code_hash = null, code_expires = null where id = ?", name, kindOf(body.kind), u.id, screenClock.now(), r.id);
  audit({ actor_kind: "person", actor_id: u.id, actor_name: u.name, door: "route", action: "screen.pair", target: r.id, decision: "allowed", result: "ok" });
  return view(one<Row>("select * from screens where id = ?", r.id)!);
}

export function listScreens(req: Req): { screens: ScreenView[] } {
  teamPerson(req, "Seeing the screens");
  return { screens: all<Row>("select * from screens where paired_at is not null order by name").map(view) };
}

function pairedScreen(id: string): Row {
  const r = one<Row>("select * from screens where id = ? and paired_at is not null", id);
  if (!r) throw new HttpError(404, "No such screen.");
  return r;
}

export function show(req: Req, id: string, body: Record<string, unknown>): ScreenView {
  const u = teamPerson(req, "Showing a grid on a screen");
  const r = pairedScreen(id);
  const board = typeof body.board === "string" ? body.board : "";
  if (!board || !one("select 1 from boards where id = ? and archived_at is null", board) || !canSeeBoard(u, board)) throw new HttpError(404, "no such board");
  const section = typeof body.section === "string" && body.section ? body.section.slice(0, 128) : null;
  const follow = body.follow === undefined || body.follow === null ? null : Number(body.follow);
  if (follow !== null && !holdsPresence(board, u.id, follow)) throw new HttpError(409, "Open that grid here first: a screen follows a window of yours that has it open.");
  run("update screens set showing_board = ?, showing_section = ?, showing_follow = ?, showing_by = ?, showing_at = ? where id = ?", board, section, follow, u.id, screenClock.now(), r.id);
  // the same grid framed another way keeps its socket; another grid, or none, never does
  if (r.showing_board !== board) dropSockets(r.id);
  audit({ actor_kind: "person", actor_id: u.id, actor_name: u.name, board_id: board, door: "route", action: "screen.show", target: r.id, decision: "allowed", result: "ok" });
  return view(pairedScreen(r.id));
}

export function stop(req: Req, id: string): ScreenView {
  const u = teamPerson(req, "Stopping a screen");
  const r = pairedScreen(id);
  run("update screens set showing_board = null, showing_section = null, showing_follow = null, showing_by = ?, showing_at = ? where id = ?", u.id, screenClock.now(), r.id);
  dropSockets(r.id);
  return view(pairedScreen(r.id));
}

export function rename(req: Req, id: string, body: Record<string, unknown>): ScreenView {
  teamPerson(req, "Renaming a screen");
  const r = pairedScreen(id);
  run("update screens set name = ?, kind = ? where id = ?", cleanName(body.name), body.kind === undefined ? r.kind : kindOf(body.kind), r.id);
  return view(pairedScreen(r.id));
}

export function forget(req: Req, id: string, body: Record<string, unknown>): { forgotten: string } {
  const u = teamPerson(req, "Forgetting a screen");
  if (body.confirm !== true) throw new HttpError(400, "Forgetting a screen needs confirm: true.");
  const r = pairedScreen(id);
  run("delete from screens where id = ?", r.id);
  dropSockets(r.id);
  audit({ actor_kind: "person", actor_id: u.id, actor_name: u.name, door: "route", action: "screen.forget", target: r.id, decision: "allowed", result: "ok" });
  return { forgotten: r.id };
}

export function screenRoutes(r: Router) {
  r.post("/api/screens/hello", (req, res) => hello(req, res));
  r.get("/api/screens/me", (req) => me(req));
  r.post("/api/screens/pair", async (req) => ({ screen: pair(req, await readJson(req)) }));
  r.get("/api/screens", (req) => listScreens(req));
  r.post("/api/screens/:id/show", async (req) => ({ screen: show(req, req.params.id, await readJson(req)) }));
  r.post("/api/screens/:id/stop", (req) => ({ screen: stop(req, req.params.id) }));
  r.post("/api/screens/:id/rename", async (req) => ({ screen: rename(req, req.params.id, await readJson(req)) }));
  r.delete("/api/screens/:id", async (req) => forget(req, req.params.id, await readJson(req).catch(() => ({}))));
}

