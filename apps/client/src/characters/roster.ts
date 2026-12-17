/**
 * The characters the council can wear: every one whose card still stands on
 * the Character studio (or any) board, and which agent name wears which.
 * One fetch, shared by every seat; refreshed when a character on the open
 * board changes, when this server says its avatars changed (the chat socket's
 * `characters` event, whatever grid is open), and when someone picks an avatar.
 */

import { useSyncExternalStore } from "react";
import { boardMaps, type CharacterState } from "@foundation/protocol";
import { api, fetchFile } from "../lib/api";
import { fetchCapabilities } from "../lib/capabilities";
import { FLOWFORM } from "../backend/line";
import { cachedBytes } from "../lib/byteCache";
import { withVersion } from "../lib/imageCache";
import { activeBoard, onBoardChange } from "../sync/board";

export interface RosterCharacter extends CharacterState {
  boardId: string;
  panelId: string;
  /** Shared starter face. Keep it out of files so the Council never preloads every meeting rig. */
  meetingRig?: string;
}

export interface Roster {
  characters: RosterCharacter[];
  /** agent name → character id, where someone chose */
  avatars: Record<string, string>;
  loaded: boolean;
}

let roster: Roster = { characters: [], avatars: {}, loaded: false };
let starters: RosterCharacter[] | undefined;
const bundledPortraits = new Map<string, string>();
export async function starterCharacters() {
  const { starters } = await import("./sharedPortraits");
  for (const c of starters) if (c.files.portrait) bundledPortraits.set(c.id, c.files.portrait);
  return starters;
}
const subs = new Set<() => void>();
let loading: Promise<void> | null = null;
let watched: ReturnType<typeof activeBoard> = null;
let unwatch: (() => void) | null = null;
let again: number | undefined;

function set(next: Roster) {
  roster = next;
  subs.forEach((f) => f());
}

function sharedRoster() {
  if (!starters) return;
  const b = activeBoard();
  const avatars: Record<string, string> = Object.create(null);
  if (b) {
    for (const seats of boardMaps(b.doc).agents.values()) {
      if (!Array.isArray(seats)) continue;
      for (const seat of seats) if (seat?.avatarKey) avatars[seat.alias ?? seat.name] = seat.avatarKey;
    }
  }
  set({ characters: starters, avatars, loaded: true });
}

async function loadRoster() {
  if (!FLOWFORM && (await fetchCapabilities()).grids === "sync") {
    starters = await starterCharacters();
    return sharedRoster();
  }
  const { characters, avatars } = await api<Omit<Roster, "loaded">>("/api/characters");
  set({ characters, avatars, loaded: true });
}

export function refreshRoster(): Promise<void> {
  loading ??= loadRoster()
    .catch(() => set({ ...roster, loaded: true }))
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** a character on the open board changed (a stage finished): the roster follows, a moment later */
function watch() {
  const b = activeBoard();
  if (b === watched) return;
  unwatch?.();
  watched = b;
  unwatch = null;
  sharedRoster();
  if (!b) return;
  const { characters, agents } = boardMaps(b.doc);
  const on = () => {
    window.clearTimeout(again);
    again = window.setTimeout(() => void refreshRoster(), 400);
  };
  characters.observe(on);
  agents.observe(sharedRoster);
  unwatch = () => {
    characters.unobserve(on);
    agents.unobserve(sharedRoster);
  };
}

/** this server's avatars changed (chat/model.ts raises it from the chat socket): read them again */
const onServerChange = () => void refreshRoster();

function subscribe(fn: () => void) {
  subs.add(fn);
  if (!roster.loaded) void refreshRoster();
  watch();
  const off = onBoardChange(watch);
  if (subs.size === 1) window.addEventListener("foundation:characters", onServerChange);
  return () => {
    subs.delete(fn);
    off();
    if (!subs.size) window.removeEventListener("foundation:characters", onServerChange);
  };
}

export function useRoster(): Roster {
  return useSyncExternalStore(subscribe, () => roster);
}

export { meetingSeats, readyCharacters, seats } from "./seats";

export async function chooseAvatar(name: string, character: string | null) {
  const out = await api<{ avatars: Record<string, string> }>("/api/characters/avatars", { method: "POST", json: { name, character } });
  set({ ...roster, avatars: out.avatars });
}

/**
 * a character's file by role. `version` (the file's id, `character.files[role]`) names which file that is: the role's
 * file changes when a stage is pressed again, and a picture kept under the bare path would be shown for the new one
 * (lib/imageCache.ts withVersion). Pictures that are cached should always say it.
 */
export const characterFilePath = (id: string, role: string, version?: string | null) =>
  (role === "portrait" && bundledPortraits.get(id) === version && version) || withVersion(`/api/characters/${encodeURIComponent(id)}/files/${role}`, version);

// one download per file, however many seats and cards show it
const bytes = new Map<string, Promise<ArrayBuffer>>();
export function characterBytes(id: string, role: string, fileId: string): Promise<ArrayBuffer> {
  const key = `${id}/${role}/${fileId}`;
  let p = bytes.get(key);
  if (!p) {
    // and kept between launches (lib/byteCache.ts): the key names the file, so a new one is fetched anew
    const rig = role === "mavatar" && starters?.find(c => c.id === id)?.meetingRig;
    p = cachedBytes(`character/${key}`, async () => {
      // App assets live on the local client origin. Never route them through the shared server or attach its credentials.
      const r = await (rig ? fetch(rig, { mode: "same-origin", credentials: "omit" }) : fetchFile(characterFilePath(id, role)));
      if (!r.ok) throw new Error(`the character's ${role} didn't load (${r.status})`);
      return r.arrayBuffer();
    });
    p.catch(() => bytes.delete(key));
    bytes.set(key, p);
  }
  return p;
}
