/**
 * The servers this device knows by name (servers.ts `KnownServer`): one a person added, or used and learnt the name
 * of. Kept on the device; no session, grid or person is in it.
 */
import { COMPANY_SERVERS } from "./company";
import type { ServerKind } from "./model";
import { kindAt, nameFromAddress, originOf, readKnown, withKnown, withoutKnown, type KnownServer } from "./servers";

const KEY = "foundation-servers";
/** before 2026-12-23 the selector remembered one address, the last a person connected to */
const LAST_KEY = "foundation-server-remote";

export function knownServers(): KnownServer[] {
  try {
    const list = readKnown(localStorage.getItem(KEY));
    const last = localStorage.getItem(LAST_KEY);
    return last ? readKnown(JSON.stringify([...list, { url: last }])) : list;
  } catch {
    return [];
  }
}
function keep(list: KnownServer[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    localStorage.removeItem(LAST_KEY);
  } catch {
    /* private window */
  }
  return list;
}
export const rememberServer = (s: KnownServer) => keep(withKnown(knownServers(), s));
export const forgetServer = (url: string) => keep(withoutKnown(knownServers(), url));

/** what a server is called on this device: the company's own name, the one it was given or said, else from its address */
export function currentName(url: string): string {
  const o = originOf(url);
  return COMPANY_SERVERS.find((c) => originOf(c.url) === o)?.name ?? (knownServers().find((k) => k.url === o)?.name || nameFromAddress(o));
}
/** and what it is: the company's own word for it, else from where it is */
export function currentKind(url: string): ServerKind {
  const o = originOf(url);
  return COMPANY_SERVERS.find((c) => originOf(c.url) === o)?.kind ?? kindAt(o);
}
