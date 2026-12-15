/**
 * Sign-ins the built-in browser remembers (2026-12-10, Josh: "in the case of partform it needs a onshape login, please
 * implement a remember login feature to the app, and please automatically log me in to onshape when it detects it").
 *
 * Two things, both for the browser on the server's computer (hostbrowser.ts), which only an admin opens, in person:
 *
 *  - **A sign-in, remembered.** When a person signs in on a page in it (a form with a password, sent), the browser
 *    tells their socket "Remember this sign-in for <site>?" with the name only. Only their own yes stores it: the
 *    password, sealed (AES-256-GCM with data/secret.key, flowformlink.ts `seal`), under the site (`onshape.com`). It is
 *    never returned to any client, never logged, never given to an agent (no tool reads it); the audit log records
 *    that it was kept or forgotten, by whom, for which site and name (never the password). Kept unsealed in memory
 *    only while the process runs.
 *  - **Filled in when it is asked for.** A page of that site that asks for it (a password field, or the name field of
 *    a two-step sign-in) is filled and sent by the browser, in the page's own form; a page that offers "Sign in with
 *    <site>" (PartForm's sign-in) is pressed. Never an OAuth consent ("Authorize", "Allow"): granting is a person's.
 *    At most once every 20 s per tab and three times in ten minutes, so a password that has changed is not tried
 *    until the site locks the account; after that it says so and waits for the person.
 *
 * Its sessions are kept too (hostbrowser.ts `keepSessions`): the cookies that last only "until the browser closes",
 * sealed in the browser's work folder when it stops and put back when it starts, so a site signed in to stays
 * signed in although the browser stops whenever nobody is looking.
 */

import { audit } from "./audit.ts";
import { all, db, run } from "./db.ts";
import { seal, unseal } from "./flowformlink.ts";
import type { UserInfo } from "@foundation/protocol";

let made = false;
function table() {
  if (made) return;
  made = true;
  db.exec(`
  create table if not exists host_browser_signins (
    site text primary key,
    username text not null,
    sealed text not null,
    set_by text not null,
    set_by_name text not null,
    set_at integer not null
  );
  `);
}

/** a host's site: its last two labels (oauth.onshape.com → onshape.com), or the host itself for an address or localhost */
export function siteOfHost(host: string): string {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!h.includes(".") || /^[\d.]+$/.test(h) || h.includes(":")) return h;
  return h.split(".").slice(-2).join(".");
}
export function siteOfUrl(url: string): string {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? siteOfHost(u.hostname) : "";
  } catch {
    return "";
  }
}
/** the word a site goes by on a "Sign in with …" button: onshape.com → onshape */
export const siteWord = (site: string) => site.split(".")[0] ?? site;

const cache = new Map<string, { username: string; password: string }>();
let loaded = false;
function load() {
  if (loaded) return;
  loaded = true;
  table();
  for (const r of all<{ site: string; username: string; sealed: string }>("select site, username, sealed from host_browser_signins")) {
    try {
      cache.set(r.site, { username: r.username, password: unseal(r.sealed) });
    } catch {
      // sealed with another key (data/secret.key replaced): as good as never kept
    }
  }
}

/** what is remembered, for a socket: each site and the name signed in as. Never a password */
export function rememberedSignIns(): Array<{ site: string; username: string }> {
  load();
  return [...cache.entries()].map(([site, v]) => ({ site, username: v.username })).sort((a, b) => a.site.localeCompare(b.site));
}

/** the browser's own use, to fill a page of this site: never returned to a client or a tool */
export function signInFor(site: string): { username: string; password: string } | undefined {
  load();
  return cache.get(site);
}

/** is this the sign-in already kept (so nothing need be asked)? */
export function alreadyRemembered(site: string, username: string, password: string): boolean {
  const had = signInFor(site);
  return Boolean(had && had.password === password && (!username || had.username === username));
}

/** a person's yes: keep it, sealed. The caller is the socket of an admin, in person */
export function rememberSignIn(user: Pick<UserInfo, "id" | "name">, site: string, username: string, password: string) {
  if (!site || !password || password.length > 1000 || username.length > 320) return;
  load();
  run(
    `insert into host_browser_signins (site, username, sealed, set_by, set_by_name, set_at) values (?, ?, ?, ?, ?, ?)
     on conflict(site) do update set username = excluded.username, sealed = excluded.sealed, set_by = excluded.set_by, set_by_name = excluded.set_by_name, set_at = excluded.set_at`,
    site, username, seal(password), user.id, user.name, Date.now(),
  );
  cache.set(site, { username, password });
  audit({ actor_kind: "person", actor_id: user.id, actor_name: user.name, door: "socket", action: "browser.signin.remember", target: `${site}:${username}`, decision: "allowed", result: "ok" });
}

export function forgetSignIn(user: Pick<UserInfo, "id" | "name">, site: string) {
  load();
  if (!cache.has(site)) return;
  const name = cache.get(site)!.username;
  run("delete from host_browser_signins where site = ?", site);
  cache.delete(site);
  audit({ actor_kind: "person", actor_id: user.id, actor_name: user.name, door: "socket", action: "browser.signin.forget", target: `${site}:${name}`, decision: "allowed", result: "ok" });
}

/** tests: drop what is in memory, so the next read is the database's */
export function _forgetCacheForTest() {
  loaded = false;
  cache.clear();
}
