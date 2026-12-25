/**
 * Asks a server the app isn't on how it looks from here: whether it answers, and which grids it has for this person.
 *
 * It tells its grids only to someone signed in, so they are asked for only when this device already holds a session
 * with that very server (lib/api.ts `sessionAt`); the session goes there and nowhere else (a redirect is refused).
 * Without one, nothing is asked and the selector says to sign in. Reading is all this does.
 */
import { companyReachOf, type CompanyReach } from "./model";
import { originOf, readGrids, type GridsSeen, type ServerLook } from "./servers";

type Fetch = typeof fetch;

/** whether anything answers, and whether it says it shares grids */
async function reachOf(origin: string, get: Fetch, signal: AbortSignal): Promise<CompanyReach> {
  try {
    const res = await get(`${origin}/api/health`, { cache: "no-store", credentials: "omit", signal });
    return companyReachOf(await res.json().catch(() => null), true);
  } catch {
    // it may answer and not let this page read it: an opaque answer still says the name resolved and something is there
    try {
      await get(`${origin}/api/health`, { mode: "no-cors", cache: "no-store", credentials: "omit", signal });
      return companyReachOf(null, true);
    } catch {
      return companyReachOf(null, false);
    }
  }
}

async function gridsOf(origin: string, session: string | null, get: Fetch, signal: AbortSignal): Promise<GridsSeen> {
  if (!session) return { say: "sign-in" };
  try {
    const res = await get(`${origin}/api/boards`, { cache: "no-store", credentials: "omit", redirect: "error", headers: { authorization: `Bearer ${session}` }, signal });
    // the session ended there: the person signs in again when they go
    if (res.status === 401 || res.status === 403) return { say: "sign-in" };
    const grids = res.ok ? readGrids(await res.json()) : null;
    return grids ? { say: "list", grids } : { say: "unsaid" };
  } catch {
    return { say: "unsaid" };
  }
}

export async function lookAt(url: string, session: string | null, get: Fetch = (...a) => fetch(...a), ms = 5000): Promise<ServerLook> {
  const origin = originOf(url);
  const stop = new AbortController();
  const t = setTimeout(() => stop.abort(), ms);
  try {
    const reach = await reachOf(origin, get, stop.signal);
    return { reach, grids: reach === "up" ? await gridsOf(origin, session, get, stop.signal) : { say: "sign-in" } };
  } finally {
    clearTimeout(t);
  }
}
