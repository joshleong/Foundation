/**
 * The servers a person can choose between, as the selector shows them (DESIGN §5 "Server switch"; Josh, 2026-12-23:
 * "There's no indication of the grids on the server or where it is"; "should it not refer to a server name instead of
 * an ip address"). Pure, so it's tested on its own (test/servers.test.ts): what each server is called, what it is,
 * where it is from this computer, whether it answers, and what this person may see on it.
 *
 * A server has a name first and an address second. The company's have theirs; this computer is "This computer"; one a
 * person added keeps the name they gave it, or the computer's name once it has said it.
 */
import { LOCAL_SERVER, isLocalServer, serverOrigin, shortAddress, type CompanyReach, type CompanyServer, type LocalPhase, type Reach, type ServerKind } from "./model";
import { PRIVATE } from "./where";

/** how far away it is: the stops on the line, nearest first */
export type ServerPlace = "here" | "network" | "tailnet" | "internet";
export const PLACES: ServerPlace[] = ["here", "network", "tailnet", "internet"];
export const PLACE_LABEL: Record<ServerPlace, string> = { here: "This computer", network: "Your network", tailnet: "Tailscale", internet: "Internet" };

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}
export const originOf = (url: string) => {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
};

export function placeOf(url: string): ServerPlace {
  if (isLocalServer(url)) return "here";
  const h = hostOf(url);
  // Tailscale's own names and its address block (100.64.0.0/10)
  if (h.endsWith(".ts.net") || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+$/.test(h)) return "tailnet";
  if (PRIVATE.test(h) || h.endsWith(".local") || (h && !h.includes("."))) return "network";
  return "internet";
}

/** a server a person added or used from this device: its address and the name it goes by here */
export interface KnownServer {
  url: string;
  name: string;
}
export const KNOWN_MAX = 12;

/** the kept list, read as untrusted: only http(s) origins, no repeats, never this computer */
export function readKnown(raw: string | null | undefined): KnownServer[] {
  try {
    const list = JSON.parse(raw ?? "[]");
    if (!Array.isArray(list)) return [];
    const out: KnownServer[] = [];
    for (const e of list) {
      if (!e || typeof e.url !== "string") continue;
      const o = serverOrigin(e.url);
      if (!o.ok || isLocalServer(o.origin) || out.some((k) => k.url === o.origin)) continue;
      out.push({ url: o.origin, name: typeof e.name === "string" ? e.name.trim().slice(0, 60) : "" });
    }
    return out.slice(0, KNOWN_MAX);
  } catch {
    return [];
  }
}
/** the list with this one in it: a new name replaces the old, no name keeps it */
export function withKnown(list: KnownServer[], add: KnownServer): KnownServer[] {
  const url = originOf(add.url);
  if (isLocalServer(url)) return list;
  const had = list.find((k) => k.url === url);
  const name = add.name.trim().slice(0, 60) || had?.name || "";
  if (had) return had.name === name ? list : list.map((k) => (k.url === url ? { url, name } : k));
  return [{ url, name }, ...list].slice(0, KNOWN_MAX);
}
export const withoutKnown = (list: KnownServer[], url: string) => list.filter((k) => k.url !== originOf(url));

/** what an address is called when nobody has named it */
export function nameFromAddress(url: string): string {
  const h = hostOf(url);
  if (isLocalServer(url)) return PLACE_LABEL.here;
  if (h.endsWith(".local")) return h.slice(0, -".local".length).toUpperCase();
  if (h && !h.includes(".")) return h.toUpperCase();
  if (/^[\d.]+$/.test(h) || h.startsWith("[")) return placeOf(url) === "internet" ? shortAddress(url) : "A computer on your network";
  return h || shortAddress(url);
}

/** the computer's own name, when the server says it to someone signed in (its `NAME.local` address: network.ts) */
export function computerName(info: { network?: { urls: Array<{ url: string }> } } | null | undefined): string | null {
  for (const u of info?.network?.urls ?? []) {
    const h = hostOf(u.url);
    if (h.endsWith(".local")) return h.slice(0, -".local".length).toUpperCase();
  }
  return null;
}

/** a grid on a server, as that server listed it to this person */
export interface GridSeen {
  id: string;
  name: string;
  kind?: "grid" | "deck" | "page" | "app";
  app?: string | null;
  role?: string;
}
/** what this person may know of a server's grids, and if nothing, why */
export type GridsSeen =
  | { say: "asking" }
  | { say: "list"; grids: GridSeen[] }
  /** nobody is signed in there from this device: it tells no one its grids before that */
  | { say: "sign-in" }
  /** signed in there, and it didn't answer the question */
  | { say: "unsaid" };

/** a server's own list, read as untrusted; its notes and Foundation's own grids aren't counted, as in the side menu */
export function readGrids(body: unknown): GridSeen[] | null {
  const list = (body as { boards?: unknown } | null)?.boards;
  if (!Array.isArray(list)) return null;
  const out: GridSeen[] = [];
  for (const b of list) {
    if (!b || typeof b.id !== "string" || typeof b.name !== "string") continue;
    if (b.kind === "note" || b.id.startsWith("foundation-")) continue;
    out.push({ id: b.id, name: b.name.slice(0, 120), ...(["grid", "deck", "page", "app"].includes(b.kind) ? { kind: b.kind } : {}), ...(typeof b.app === "string" ? { app: b.app } : {}), ...(typeof b.role === "string" ? { role: b.role } : {}) });
    if (out.length === 500) break;
  }
  return out;
}

/** how a server looks from here, asked when the selector opens (look.ts) */
export interface ServerLook {
  reach: CompanyReach;
  grids: GridsSeen;
}

/** what a row says of its server: as it answers, or (this computer's) as it runs; "you": none here and none to start, only where you are */
export type ServerState = CompanyReach | "stopped" | "starting" | "failed" | "you";

export interface ServerRow {
  /** "here", or its origin */
  id: string;
  name: string;
  url: string;
  place: ServerPlace;
  kind: ServerKind;
  about: string;
  inUse: boolean;
  state: ServerState;
  grids: GridsSeen;
  /** a person put it on the list, so a person can take it off */
  added: boolean;
}

export interface RowsFrom {
  /** the server this app uses */
  current: string;
  reach: Reach;
  /** its grids, as the app holds them (or that nobody is signed in) */
  currentGrids: GridsSeen;
  local: LocalPhase;
  /** something answers on this computer's port */
  listening: boolean;
  /** the desktop app: it can start a server here */
  desktop: boolean;
  companies: CompanyServer[];
  known: KnownServer[];
  /** what each of the others said, by origin */
  looks: Record<string, ServerLook | undefined>;
}

const ASKING: ServerLook = { reach: "checking", grids: { say: "asking" } };

/** every server on the list, nearest first; this computer always, for it is where the line starts */
export function serverRows(f: RowsFrom): ServerRow[] {
  const current = originOf(f.current);
  const hereNow = isLocalServer(current);
  const row = (r: Pick<ServerRow, "id" | "name" | "url" | "kind" | "about" | "added">): ServerRow => {
    const url = originOf(r.url);
    const inUse = url === current;
    const look = inUse ? { reach: f.reach, grids: f.currentGrids } : (f.looks[url] ?? ASKING);
    return { ...r, url, place: placeOf(url), inUse, state: look.reach, grids: look.grids };
  };
  const here = row({ id: "here", name: PLACE_LABEL.here, url: hereNow ? current : LOCAL_SERVER, kind: "computer", about: "", added: false });
  // this computer's is known by how it runs, not only by whether it answers
  if (f.local === "starting" || f.local === "failed") here.state = f.local;
  else if (hereNow ? f.reach === "down" : !f.listening) here.state = hereNow || f.desktop ? "stopped" : "you";

  const rest: ServerRow[] = f.companies.map((c) => row({ id: originOf(c.url), name: c.name, url: c.url, kind: c.kind ?? kindAt(c.url), about: c.about, added: false }));
  const add = (k: KnownServer, added: boolean) => {
    const url = originOf(k.url);
    if (isLocalServer(url) || rest.some((r) => r.url === url)) return;
    rest.push(row({ id: url, name: k.name || nameFromAddress(url), url, kind: kindAt(url), about: "", added }));
  };
  for (const k of f.known) add(k, true);
  // the one in use is on the list however the app came to it
  if (!hereNow) add({ url: current, name: "" }, false);
  return [here, ...PLACES.flatMap((p) => rest.filter((r) => r.place === p))];
}

/** what a server with nobody's word on it is, from where it is */
export function kindAt(url: string): ServerKind {
  return placeOf(url) === "internet" ? "rack" : "computer";
}

export const gridCount = (n: number) => (n === 0 ? "No grids yet" : n === 1 ? "1 grid" : `${n} grids`);

/** the one line under a server's name: whether it answers, then what this person has there */
export function rowLine(r: Pick<ServerRow, "state" | "grids">): string {
  switch (r.state) {
    case "checking":
      return "Checking…";
    case "starting":
      return "Starting…";
    case "failed":
      return "Didn’t start";
    case "stopped":
      return "No server running";
    case "you":
      return "You are here";
    case "down":
      return "Can’t reach it";
    case "nogrids":
      return "ChatForm only, no grids";
  }
  switch (r.grids.say) {
    case "list":
      return gridCount(r.grids.grids.length);
    case "sign-in":
      return "Sign in to see its grids";
    case "unsaid":
      return "Answers";
    case "asking":
      return "Checking…";
  }
}

/** what a person can do about one that doesn't answer */
export const DOWN_HELP: Record<ServerPlace, string> = {
  here: "Nothing answers on this computer.",
  network: "Nothing answers there. That computer may be off, or not sharing on your network.",
  tailnet: "Nothing answers there. Check that Tailscale is on, on this computer and that one.",
  internet: "Nothing answers there. Check your connection, or the address.",
};

/** the dot: green answers, amber on its way, red doesn't; none for a server that simply isn't running */
export function stateTone(s: ServerState): "ok" | "warn" | "bad" | undefined {
  if (s === "up" || s === "nogrids") return "ok";
  if (s === "checking" || s === "starting") return "warn";
  return s === "stopped" || s === "you" ? undefined : "bad";
}
