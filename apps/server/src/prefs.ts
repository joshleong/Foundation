/**
 * A person's own preferences: small named values that follow them across
 * devices and boards (`person_prefs`: user, key, value). Only the keys named
 * in PREFS exist, each with the values it may take and its default; a value
 * nobody set reads as the default. A person reads and sets their own, from
 * their browser (index.ts: GET /api/prefs, POST /api/prefs); an agent's token
 * may read them and can't change them.
 *
 * `computer_use`: may agents use a machine's desktop (look at it, move the
 * pointer, type)?
 *   - "ask" (the default): agents may ask; a person lets them, machine by
 *     machine, with **Let agents use this desktop** on the machine's card.
 *   - "never": this person's agents don't use desktops, and this person's
 *     press of that button is refused (machinedesktop.ts).
 */

import { all, one, run } from "./db.ts";
import { HttpError } from "./http.ts";

run(`create table if not exists person_prefs (
  user_id text not null,
  key text not null,
  value text not null,
  updated_at integer not null,
  primary key (user_id, key)
)`);

export const PREFS = {
  computer_use: { values: ["ask", "never"], default: "ask" },
  /** a note's and a table's formatting row, open or folded to its one button on the card's bar (client lib/formatBar.ts) */
  "format.bar": { values: ["folded", "open"], default: "open" },
  /** the grid's timeline: its lanes alone, or tall with the story of what happened under them (client timeline/size.ts) */
  "timeline.size": { values: ["lanes", "tall"], default: "lanes" },
} as const satisfies Record<string, { values: readonly string[]; default: string }>;

export type PrefKey = keyof typeof PREFS;
export type PrefValue<K extends PrefKey> = (typeof PREFS)[K]["values"][number];

const isKey = (k: string): k is PrefKey => Object.hasOwn(PREFS, k);

export function getPref<K extends PrefKey>(userId: string, key: K): PrefValue<K> {
  const row = one<{ value: string }>("select value from person_prefs where user_id = ? and key = ?", userId, key);
  const v = row?.value;
  return (v && (PREFS[key].values as readonly string[]).includes(v) ? v : PREFS[key].default) as PrefValue<K>;
}

/** every preference of a person, defaults filled in */
export function prefsOf(userId: string): { [K in PrefKey]: PrefValue<K> } {
  const set = new Map(all<{ key: string; value: string }>("select key, value from person_prefs where user_id = ?", userId).map((r) => [r.key, r.value]));
  const out: Record<string, string> = {};
  for (const k of Object.keys(PREFS) as PrefKey[]) {
    const v = set.get(k);
    out[k] = v && (PREFS[k].values as readonly string[]).includes(v) ? v : PREFS[k].default;
  }
  return out as { [K in PrefKey]: PrefValue<K> };
}

/**
 * Preferences that are an ordered list of ids rather than one of a few words. None of them touches what
 * an agent may do: they only arrange what a person sees.
 *
 * `chat.pinned`: the ChatForm conversations this person keeps in the side menu (channel ids, in their
 * order). At most 100, each a short id, no repeats. A pin to a channel they can no longer see is
 * harmless (the client drops it quietly: it lists only channels the chat list gives it).
 */
export const LIST_PREFS = {
  "chat.pinned": { max: 100, maxLength: 120 },
  /** the kinds folded in the side menu's All Grids (grid, deck, app, page): client lib/gridOrder.ts */
  "menu.kinds-folded": { max: 10, maxLength: 20 },
  /** how the side menu's All Grids is sorted: a sort ("manual", "name", "changed") and "flat" when not in kind groups */
  "menu.sort": { max: 4, maxLength: 20 },
  /** the grids this person pinned to the top of the side menu, in their order: client lib/gridOrder.ts */
  "menu.pinned": { max: 40, maxLength: 120 },
} as const satisfies Record<string, { max: number; maxLength: number }>;

export type ListPrefKey = keyof typeof LIST_PREFS;
const isListKey = (k: string): k is ListPrefKey => Object.hasOwn(LIST_PREFS, k);

/** every list preference of a person (empty when never set, or when what's stored no longer reads) */
export function listPrefsOf(userId: string): { [K in ListPrefKey]: string[] } {
  const set = new Map(all<{ key: string; value: string }>("select key, value from person_prefs where user_id = ?", userId).map((r) => [r.key, r.value]));
  const out: Record<string, string[]> = {};
  for (const k of Object.keys(LIST_PREFS) as ListPrefKey[]) {
    let v: unknown = [];
    try {
      v = JSON.parse(set.get(k) ?? "[]");
    } catch { /* unreadable: empty */ }
    out[k] = Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, LIST_PREFS[k].max) : [];
  }
  return out as { [K in ListPrefKey]: string[] };
}

/** an ordered list of distinct short strings, or a 400 saying what's wrong */
function readList(key: ListPrefKey, value: unknown): string[] {
  const { max, maxLength } = LIST_PREFS[key];
  if (!Array.isArray(value)) throw new HttpError(400, `${key} is a list of ids`);
  if (value.length > max) throw new HttpError(400, `${key} holds at most ${max}`);
  const out: string[] = [];
  for (const v of value) {
    if (typeof v !== "string" || !v || v.length > maxLength || /[\u0000-\u001f]/.test(v)) throw new HttpError(400, `${key} is a list of ids (each 1–${maxLength} characters)`);
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

/**
 * Preferences that are lists by name: for each name (a parent grid's id, or "" for the top of a list), an
 * ordered list of ids. Like the lists, they only arrange what a person sees.
 *
 * `menu.grid-order`: the order this person put grids in, in the side menu (2026-12-15, Josh: "re-arrange the
 * grids on the left panel" … "sync it"). It writes no board and changes no one else's menu; an id of a grid
 * they can't see is harmless (the client orders only the grids it is given).
 * `menu.grid-marks`: for each grid, the icon this person gave it in their menu and its colour, by name.
 */
export const MAP_PREFS = {
  "menu.grid-order": { maxNames: 300, max: 500, total: 3000, maxLength: 120 },
  "menu.grid-marks": { maxNames: 500, max: 2, total: 1000, maxLength: 120 },
} as const satisfies Record<string, { maxNames: number; max: number; total: number; maxLength: number }>;

export type MapPrefKey = keyof typeof MAP_PREFS;
const isMapKey = (k: string): k is MapPrefKey => Object.hasOwn(MAP_PREFS, k);
const isShortText = (v: unknown, maxLength: number, empty = false): v is string =>
  typeof v === "string" && (empty || !!v) && v.length <= maxLength && !/[\u0000-\u001f]/.test(v);

/** every map preference of a person (empty when never set; what no longer reads is left out, not an error) */
export function mapPrefsOf(userId: string): { [K in MapPrefKey]: Record<string, string[]> } {
  const set = new Map(all<{ key: string; value: string }>("select key, value from person_prefs where user_id = ?", userId).map((r) => [r.key, r.value]));
  const out: Record<string, Record<string, string[]>> = {};
  for (const k of Object.keys(MAP_PREFS) as MapPrefKey[]) {
    let v: unknown = {};
    try {
      v = JSON.parse(set.get(k) ?? "{}");
    } catch { /* unreadable: empty */ }
    const m: Record<string, string[]> = {};
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const [name, ids] of Object.entries(v as Record<string, unknown>)) {
        if (Array.isArray(ids) && name !== "__proto__") m[name] = ids.filter((x): x is string => typeof x === "string").slice(0, MAP_PREFS[k].max);
      }
    }
    out[k] = m;
  }
  return out as { [K in MapPrefKey]: Record<string, string[]> };
}

/** names to ordered lists of distinct short ids, within the bounds, or a 400 saying what's wrong */
function readMap(key: MapPrefKey, value: unknown): Record<string, string[]> {
  const { maxNames, max, total, maxLength } = MAP_PREFS[key];
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, `${key} is lists of ids by name`);
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > maxNames) throw new HttpError(400, `${key} holds at most ${maxNames} lists`);
  const out: Record<string, string[]> = {};
  let n = 0;
  for (const [name, ids] of entries) {
    if (!isShortText(name, maxLength, true)) throw new HttpError(400, `${key}: each name is at most ${maxLength} characters`);
    if (!Array.isArray(ids)) throw new HttpError(400, `${key} is lists of ids by name`);
    if (ids.length > max) throw new HttpError(400, `${key}: a list holds at most ${max}`);
    const list: string[] = [];
    for (const id of ids) {
      if (!isShortText(id, maxLength)) throw new HttpError(400, `${key} is lists of ids (each 1–${maxLength} characters)`);
      if (!list.includes(id)) list.push(id);
    }
    n += list.length;
    if (n > total) throw new HttpError(400, `${key} holds at most ${total} ids in all`);
    // a name that would reach the object's prototype is no list's
    if (list.length && name !== "__proto__") out[name] = list;
  }
  return out;
}

/** set one of a person's preferences; an unknown key or value is refused (400) */
export function setPref(userId: string, key: string, value: unknown) {
  if (isMapKey(key)) {
    run(
      "insert into person_prefs (user_id, key, value, updated_at) values (?, ?, ?, ?) on conflict (user_id, key) do update set value = excluded.value, updated_at = excluded.updated_at",
      userId,
      key,
      JSON.stringify(readMap(key, value)),
      Date.now(),
    );
    return prefsOf(userId);
  }
  if (isListKey(key)) {
    run(
      "insert into person_prefs (user_id, key, value, updated_at) values (?, ?, ?, ?) on conflict (user_id, key) do update set value = excluded.value, updated_at = excluded.updated_at",
      userId,
      key,
      JSON.stringify(readList(key, value)),
      Date.now(),
    );
    return prefsOf(userId);
  }
  if (!isKey(key)) throw new HttpError(400, `no preference called “${key}” (there is: ${[...Object.keys(PREFS), ...Object.keys(LIST_PREFS), ...Object.keys(MAP_PREFS)].join(", ")})`);
  if (typeof value !== "string" || !(PREFS[key].values as readonly string[]).includes(value)) {
    throw new HttpError(400, `${key} is one of: ${PREFS[key].values.join(", ")}`);
  }
  run(
    "insert into person_prefs (user_id, key, value, updated_at) values (?, ?, ?, ?) on conflict (user_id, key) do update set value = excluded.value, updated_at = excluded.updated_at",
    userId,
    key,
    value,
    Date.now(),
  );
  return prefsOf(userId);
}

/**
 * May agents use machine desktops, as far as this person is concerned:
 * "ask" (a person grants it per machine) or "never". The service token's
 * agent has no person, so it asks.
 */
export function computerUseDefault(userId: string): "ask" | "never" {
  return getPref(userId, "computer_use");
}
