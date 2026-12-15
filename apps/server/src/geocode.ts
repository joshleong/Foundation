/**
 * Looking an address up for a map (2026-12-09, Josh: "The maps object should also be able to put in an address and
 * have google maps like features to create a map and data associated with a location"). `POST /api/geocode?board=`
 *
 * The typed words leave Foundation, so the policy lives here, in one place:
 *
 *  - **A person's own press only.** The session is a person's (their browser's cookie or their app's sign-in bearer):
 *    an agent's bearer and the service token are refused (requirePerson, audited), and so is anyone who can only view
 *    the grid the place is for.
 *  - **One host, never the request's.** The upstream is OpenStreetMap's Nominatim, or the Nominatim-compatible host an
 *    admin sets in `FOUNDATION_GEOCODER` (or `off`). Nothing in the request names a host, a path or a port: the words
 *    go only in the `q` parameter, and a redirect is refused, so the server never fetches an address a request chose
 *    (no private, loopback or link-local address can be reached through it).
 *  - **Within Nominatim's policy** (https://operations.osmfoundation.org/policies/nominatim/): at most one request a
 *    second from this server (a short queue waits its turn; past it, refused), a generic User-Agent with no one's
 *    details, answers kept ten minutes so the same words are asked once.
 *  - **Trimmed.** An answer is cut to name, address, lat and lng; anything else from the upstream is dropped, and an
 *    answer that is not a list of places is a clean error.
 */

import type { GeocodeAnswer, GeocodeHit, UserInfo } from "@foundation/protocol";
import { HttpError, type Req } from "./http.ts";
import { requirePerson } from "./auth.ts";
import { requireBoard } from "./members.ts";
import { requireWriter } from "./roles.ts";

const OSM = "https://nominatim.openstreetmap.org";
const USER_AGENT = "Foundation-maps/1.0 (self-hosted workspace; address search on a map card)";
/** Nominatim's policy: one request a second */
const SPACING_MS = 1000;
/** how many lookups may wait their turn; past this they are refused */
const MAX_WAITING = 4;
const TIMEOUT_MS = 8000;
const CACHE_MS = 10 * 60_000;
const CACHE_MAX = 500;
const MAX_HITS = 5;

export interface Upstream {
  /** the base the search path is put on (no path of the request's) */
  base: URL;
  /** what the search line says it was looked up with */
  source: string;
}

/** the host the server asks, from its own settings alone; null when an admin turned lookups off */
export function upstream(env: NodeJS.ProcessEnv = process.env): Upstream | null {
  const set = (env.FOUNDATION_GEOCODER ?? "").trim();
  if (/^(off|0|false|no)$/i.test(set)) return null;
  if (!set) return { base: new URL(OSM), source: "OpenStreetMap" };
  let base: URL;
  try {
    base = new URL(set);
  } catch {
    return null; // a setting that is not an address turns it off rather than guessing
  }
  if (base.protocol !== "https:" && base.protocol !== "http:") return null;
  if (base.username || base.password) return null;
  base.search = "";
  base.hash = "";
  return { base, source: base.host === new URL(OSM).host ? "OpenStreetMap" : base.host };
}

// ---------- the queue, the cache and the call ----------

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
let fetcher: Fetch = (url, init) => fetch(url, init);
let clock = () => Date.now();
let sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** the next moment a request may go out, and how many are waiting for theirs */
let nextSlot = 0;
let waiting = 0;
const cache = new Map<string, { at: number; answer: GeocodeAnswer }>();

/** tests: a stand-in upstream, clock and sleep; everything kept is forgotten */
export function standIn(o: { fetch?: Fetch; now?: () => number; sleep?: (ms: number) => Promise<void> } = {}) {
  fetcher = o.fetch ?? ((url, init) => fetch(url, init));
  clock = o.now ?? (() => Date.now());
  sleep = o.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  nextSlot = 0;
  waiting = 0;
  cache.clear();
}

const normal = (q: string) => q.trim().replace(/\s+/g, " ").toLowerCase();

/** the upstream's answer cut to what a map keeps; anything that is not a list of places is an error */
export function trimHits(body: unknown): GeocodeHit[] {
  if (!Array.isArray(body)) throw new HttpError(502, "The address lookup answered with something unexpected. Try again in a moment.");
  const hits: GeocodeHit[] = [];
  for (const h of body) {
    if (!h || typeof h !== "object") continue;
    const o = h as Record<string, unknown>;
    const lat = Number(o.lat);
    const lng = Number(o.lon ?? o.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    const address = typeof o.display_name === "string" ? o.display_name.slice(0, 400) : "";
    const named = typeof o.name === "string" && o.name.trim() ? o.name.trim() : address.split(",")[0]?.trim();
    hits.push({ name: (named || "Place").slice(0, 200), address, lat, lng });
    if (hits.length >= MAX_HITS) break;
  }
  return hits;
}

/** look the words up: from the cache, or in turn with every other lookup on this server */
export async function lookup(q: string, env: NodeJS.ProcessEnv = process.env): Promise<GeocodeAnswer> {
  const up = upstream(env);
  if (!up) throw new HttpError(503, "Looking addresses up is off on this server.", "geocoder_off");
  const words = q.trim().replace(/\s+/g, " ");
  if (words.length < 2) throw new HttpError(400, "Type an address or a place to look up.");
  if (words.length > 200) throw new HttpError(400, "That is too long to look up: 200 characters at most.");

  const key = `${up.base.href}|${normal(words)}`;
  const kept = cache.get(key);
  if (kept && clock() - kept.at < CACHE_MS) return kept.answer;

  // one request a second: take the next slot, or be refused when too many are already waiting
  if (waiting >= MAX_WAITING) throw new HttpError(429, "Too many address lookups at once. Try again in a few seconds.", "geocoder_busy");
  const slot = Math.max(clock(), nextSlot);
  nextSlot = slot + SPACING_MS;
  waiting++;
  try {
    const wait = slot - clock();
    if (wait > 0) await sleep(wait);
  } finally {
    waiting--;
  }

  const url = new URL("search", up.base.href.endsWith("/") ? up.base : new URL(up.base.href + "/"));
  url.searchParams.set("q", words);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", String(MAX_HITS));
  url.searchParams.set("addressdetails", "0");
  let res: Response;
  try {
    res = await fetcher(url.href, {
      headers: { "user-agent": USER_AGENT, accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new HttpError(504, `${up.source} didn't answer. Try again in a moment.`, "geocoder_down");
  }
  if (res.status === 429) throw new HttpError(429, `${up.source} asked us to slow down. Try again in a minute.`, "geocoder_busy");
  if (!res.ok) throw new HttpError(502, `${up.source} couldn't look that up (it answered ${res.status}).`, "geocoder_down");
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new HttpError(502, "The address lookup answered with something unexpected. Try again in a moment.");
  }
  const answer: GeocodeAnswer = { hits: trimHits(body), source: up.source };
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: clock(), answer });
  return answer;
}

/** who may look an address up for a grid: a person who can change it (its map is what the place goes on) */
export function mayLookUp(user: UserInfo, board: string | null) {
  if (!board) throw new HttpError(400, "Which grid is the place for? (board)");
  requireBoard(user, board);
  requireWriter(user, board);
}

/**
 * `POST /api/geocode?board=<id>` with `{ q }`: the words travel in the body, so they are in no address the server,
 * a proxy or a browser's history keeps
 */
export async function geocodeRoute(req: Req, readBody: () => Promise<unknown>): Promise<GeocodeAnswer> {
  const u = requirePerson(req, "Looking up an address");
  mayLookUp(u, req.query.get("board"));
  const body = (await readBody()) as { q?: unknown } | null;
  return lookup(typeof body?.q === "string" ? body.q : "");
}
