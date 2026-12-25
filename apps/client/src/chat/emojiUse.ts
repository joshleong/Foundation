/**
 * What this device keeps about emoji, and the way to the full set. Small, and always loaded: the set itself
 * (chat/emojiSet.ts with chat/emojiData.ts) comes only when a picker or a completion first opens.
 *
 *  - **Use.** Each pick counts one, and a count halves every 30 days, so "frequently used" is what this person uses
 *    now. It never leaves the device.
 *  - **The quick three** on a message: the most used, each keeping its place while it stays among them, so a press
 *    never lands on one that has just moved.
 *  - **The skin tone** once chosen (0: none).
 */

import { useEffect, useSyncExternalStore } from "react";
import { emojiName, loadRecents } from "./emoji";

export interface EmojiUse {
  char: string;
  /** what it was worth at `at` */
  n: number;
  at: number;
}

const HALF = 30 * 86_400_000;
export const USES_MAX = 80;
/** offered on a message until this device has favourites of its own */
export const QUICK_FIRST = ["👍", "✅", "👀"];

export const worth = (u: EmojiUse, now: number) => u.n * 0.5 ** (Math.max(0, now - u.at) / HALF);

/** one more use of `char`; the least worth keeping go once there are more than USES_MAX */
export function countUse(uses: EmojiUse[], char: string, now: number): EmojiUse[] {
  const was = uses.find((u) => u.char === char);
  return byWorth([{ char, n: (was ? worth(was, now) : 0) + 1, at: now }, ...uses.filter((u) => u.char !== char)], now).slice(0, USES_MAX);
}

/** the most used now first; between equals, the one used last */
export const byWorth = (uses: EmojiUse[], now: number): EmojiUse[] => [...uses].sort((a, b) => worth(b, now) - worth(a, now) || b.at - a.at);

/** the quick ones: the `n` most used (then the first three), those already shown staying where they are */
export function settleQuick(was: string[], used: string[], n = QUICK_FIRST.length): string[] {
  const want = [...new Set([...used, ...QUICK_FIRST])].slice(0, n);
  const fresh = want.filter((c) => !was.includes(c));
  return Array.from({ length: n }, (_, i) => (was[i] && want.includes(was[i]) ? was[i] : fresh.shift()!));
}

// ---------------------------------------------------------------- kept on this device

const USED_KEY = "chatform-emoji-used";
const TONE_KEY = "chatform-emoji-tone";

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch { /* a private window: kept as long as the page is */ }
}

const isUse = (u: unknown): u is EmojiUse => !!u && typeof (u as EmojiUse).char === "string" && Number.isFinite((u as EmojiUse).n) && Number.isFinite((u as EmojiUse).at);

function readUses(): EmojiUse[] {
  const v = read(USED_KEY);
  if (Array.isArray(v)) return v.filter(isUse).slice(0, USES_MAX);
  // before uses were counted, the last ones were kept: they start with less than one use each, the newest with most
  const now = Date.now();
  return loadRecents().map((char, i) => ({ char, n: 0.9 - i * 0.05, at: now }));
}

let uses: EmojiUse[] | null = null;
let quick: string[] | null = null;
let tone: number | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

export const emojiUses = (): EmojiUse[] => (uses ??= readUses());
/** the characters used most, most first */
export const oftenUsed = (): string[] => byWorth(emojiUses(), Date.now()).map((u) => u.char);

/** `char` was picked, completed or pressed as a reaction */
export function noteUse(char: string) {
  uses = countUse(readUses(), char, Date.now());
  write(USED_KEY, uses);
  quick = settleQuick(quickNow(), oftenUsed());
  emit();
}

const quickNow = () => (quick ??= settleQuick([], oftenUsed()));
/** the reactions one press away on a message */
export const useQuickEmoji = (): string[] => useSyncExternalStore(subscribe, quickNow, () => QUICK_FIRST);

const toneNow = (): number => {
  if (tone !== null) return tone;
  const v = read(TONE_KEY);
  return (tone = Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 5 ? (v as number) : 0);
};
export const emojiTone = toneNow;
export const useEmojiTone = (): number => useSyncExternalStore(subscribe, toneNow, () => 0);
export function setEmojiTone(t: number) {
  tone = t;
  write(TONE_KEY, t);
  emit();
}

// ---------------------------------------------------------------- the full set, when it is wanted

export type EmojiSetModule = typeof import("./emojiSet");
let set: EmojiSetModule | null = null;
let coming: Promise<EmojiSetModule> | null = null;

export const emojiSetNow = () => set;
/** asked for as a pointer nears the button, so the picker opens on it */
export function loadEmojiSet(): Promise<EmojiSetModule> {
  return (coming ??= import("./emojiSet").then((m) => m.ready().then(() => m)).then(
    (m) => {
      set = m;
      emit();
      return m;
    },
    (e) => {
      coming = null; // asked again at the next opening
      throw e;
    },
  ));
}

/** the full set once `want` has asked for it (null until it is here) */
export function useEmojiSet(want: boolean): EmojiSetModule | null {
  useEffect(() => {
    if (want) loadEmojiSet().catch(() => {});
  }, [want]);
  return useSyncExternalStore(subscribe, emojiSetNow, () => null);
}

/** ":fox_face:" for a roll-over: from the full set once it is here, else from the small one (or the character itself) */
export const nameOfEmoji = (char: string): string => set?.nameOf(char) ?? emojiName(char);
