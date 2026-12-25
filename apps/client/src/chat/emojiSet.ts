/**
 * Every emoji there is (chat/emojiData.ts, made by scripts/emoji-data.mjs), read once: found by name and by word,
 * given a skin tone, and only those this system's font can draw. Loaded by chat/emojiUse.ts when a picker or a
 * completion first opens, never with the page.
 */

import { ALL_EMOJI } from "./emoji";
import { EMOJI_DATA, EMOJI_TOTAL, EMOJI_VERSION } from "./emojiData";
import { worth, type EmojiUse } from "./emojiUse";

export { EMOJI_TOTAL, EMOJI_VERSION };

export interface SetEmoji {
  char: string;
  /** its shortcodes, the usual one first */
  names: string[];
  /** its name in words */
  label: string;
  /** more words it is found by */
  words: string[];
  /** the Emoji version it came with (0: before 13, drawn everywhere) */
  since: number;
  /** its shape with one tone, and with two (A and B stand for them); null when it takes none */
  shape: { one: string; two?: string } | null;
}

export interface SetGroup {
  id: string;
  name: string;
  emoji: SetEmoji[];
}

const TONES = ["\u{1F3FB}", "\u{1F3FC}", "\u{1F3FD}", "\u{1F3FE}", "\u{1F3FF}"];
const TONE = /[\u{1F3FB}-\u{1F3FF}]/gu;
const bare = (s: string) => s.replace(/\uFE0F/g, "");

/** the usual shape: the tone right after the first character, whose own FE0F goes */
function usual(char: string): string {
  const [first, ...rest] = [...char];
  return `${first}A${(rest[0] === "\uFE0F" ? rest.slice(1) : rest).join("")}`;
}

export const EMOJI_SET: SetGroup[] = EMOJI_DATA.map((g) => ({
  id: g.id,
  name: g.name,
  emoji: g.rows.split("\n").map((row) => {
    const [char, names, label = "", words = "", since = "", rule = ""] = row.split("\t");
    const [one, two] = rule.split("/");
    const all = names.split(" ");
    return {
      char,
      names: all,
      label: label || all[0].replace(/[_-]/g, " "),
      words: words ? words.split(" ") : [],
      since: Number(since) || 0,
      shape: !rule ? null : rule === "1" ? { one: usual(char) } : { one, two },
    };
  }),
}));

const EVERY: SetEmoji[] = EMOJI_SET.flatMap((g) => g.emoji);
/** a character, whatever its tone → its emoji. The tones are left out of the key, so one entry serves them all */
const key = (char: string) => bare(char).replace(TONE, "");
const BY_CHAR = new Map<string, SetEmoji>();
for (const e of EVERY) {
  BY_CHAR.set(key(e.char), e);
  // two people of two tones are spelled out as two people (🫱🏻‍🫲🏿), one tone as the pair (🤝🏻)
  if (e.shape?.two) BY_CHAR.set(key(e.shape.two.replace(/[AB]/g, "")), BY_CHAR.get(key(e.shape.two.replace(/[AB]/g, ""))) ?? e);
}
/** the words people here already type for the common ones (`:ship:`, `:thanks:`), and which those are */
const ALSO = new Map(ALL_EMOJI.map((e) => [key(e.char), e.names]));
const BY_NAME = new Map<string, SetEmoji>();
for (const e of EVERY) for (const n of e.names) if (!BY_NAME.has(n)) BY_NAME.set(n, e);
for (const e of EVERY) for (const n of ALSO.get(key(e.char)) ?? []) if (!BY_NAME.has(n)) BY_NAME.set(n, e);

export const emojiOf = (char: string): SetEmoji | null => BY_CHAR.get(key(char)) ?? null;
export const byName = (name: string): SetEmoji | null => BY_NAME.get(name.toLowerCase()) ?? null;
export const nameOf = (char: string): string | null => {
  const e = emojiOf(char);
  return e ? `:${e.names[0]}:` : null;
};

/** `e` in a skin tone (1 lightest … 5 darkest; 0: none). Two people take the same one */
export function withTone(e: SetEmoji, tone: number): string {
  const t = TONES[tone - 1];
  return t && e.shape ? e.shape.one.replace(/A/g, t) : e.char;
}

// ---------------------------------------------------------------- finding one

/** each emoji's names (with the words people here type for the common ones) and the words in them, taken apart once */
const TERMS = new Map<SetEmoji, { names: string[]; parts: string[]; common: boolean }>();
for (const e of EVERY) {
  const also = ALSO.get(key(e.char));
  const names = also ? [...new Set([...e.names, ...also])] : e.names;
  TERMS.set(e, { names, parts: names.flatMap((n) => n.split(/[_-]/)), common: !!also });
}

/** how well one word asks for an emoji: its own name, the start of a name, a word in one, a word it is known by */
function fit(e: SetEmoji, q: string): number {
  if (e.names[0] === q) return 6;
  const { names, parts } = TERMS.get(e)!;
  if (names.includes(q)) return 5.5;
  // a number names an emoji only when it is all of the name (:100:), so 30 and 2030 ask for nothing
  if (/^\d+$/.test(q)) return 0;
  if (names.some((n) => n.startsWith(q))) return 4;
  let best = 0;
  for (const w of parts) if (w.startsWith(q)) best = Math.max(best, w === q ? 3.3 : 3);
  if (best) return best;
  for (const w of e.words) if (w.startsWith(q)) best = Math.max(best, w === q ? 2.5 : 1.5);
  if (best) return best;
  return q.length > 2 && names.some((n) => n.includes(q)) ? 1 : 0;
}

/**
 * The emoji `query` asks for, best first: an exact name, then what this person uses among those that fit nearly as
 * well, then the common ones, then the shorter name. Several words must all fit ("red heart").
 */
export function searchEmoji(query: string, { uses = [], limit = 60, now = Date.now(), from = EVERY }: { uses?: EmojiUse[]; limit?: number; now?: number; from?: SetEmoji[] } = {}): SetEmoji[] {
  const q = query.toLowerCase().trim().replace(/^:|:$/g, "");
  if (!q) return [];
  const words = q.split(/\s+/);
  const joined = words.join("_");
  const used = new Map<SetEmoji, number>();
  for (const u of uses) {
    const e = emojiOf(u.char);
    if (e) used.set(e, (used.get(e) ?? 0) + worth(u, now));
  }
  const out: Array<{ e: SetEmoji; s: number; i: number }> = [];
  from.forEach((e, i) => {
    let s = fit(e, joined);
    if (words.length > 1) s = Math.max(s, Math.min(...words.map((w) => fit(e, w))));
    if (!s) return;
    s += Math.min(1.8, 0.6 * Math.log2(1 + (used.get(e) ?? 0)));
    if (TERMS.get(e)!.common) s += 0.4;
    out.push({ e, s, i });
  });
  return out
    .sort((a, b) => b.s - a.s || a.e.names[0].length - b.e.names[0].length || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.e);
}

// ---------------------------------------------------------------- what this system can draw

const CELL = 24;
/** kept for a font that has none: reserved for emoji, and never assigned */
const NONE = "\u{1FFFD}";
const REGION = /^[\u{1F1E6}-\u{1F1FF}]{2}$/u;
const TAGGED = /[\u{E0020}-\u{E007F}]/u;
const pen = () => {
  const c = document.createElement("canvas");
  c.width = c.height = CELL;
  return c.getContext("2d", { willReadFrequently: true });
};
const family = () => getComputedStyle(document.body).fontFamily || "sans-serif";
/** the first look at an emoji costs this system's font about a millisecond: a few at a time, letting go between */
const breath = () => new Promise<void>((r) => setTimeout(r));

/**
 * Those this system's font can't draw. What it can is all as wide as 😀; a box, two letters where a flag should be, or
 * a joined one in its parts is not, and those are drawn once in red to be sure: a box and letters take the ink they
 * are given, an emoji has colours of its own. Only what is new enough to be missing is asked about, and one region's
 * flag speaks for them all.
 */
async function undrawn(): Promise<Set<string>> {
  const out = new Set<string>();
  const g = pen();
  if (!g) return out;
  g.font = `16px ${family()}`;
  // the page brings its own flags (packages/ui tokens.css, "Foundation Flags"): asked for before they are looked at
  await document.fonts.load(g.font, "🇩🇪🏴").catch(() => []);
  g.textBaseline = "top";
  g.fillStyle = "red";
  const one = g.measureText("😀").width;
  const alike = (w: number) => Math.abs(w - one) < one * 0.02;
  const telling = !alike(g.measureText(NONE).width);
  const look = (char: string) => {
    g.clearRect(0, 0, CELL, CELL);
    g.fillText(char, 1, 2);
    const px = g.getImageData(0, 0, CELL, CELL).data;
    let coloured = false;
    let ink = 0;
    for (let o = 0; o < px.length; o += 4) {
      if (!px[o + 3]) continue;
      ink = (ink * 31 + px[o] + px[o + 1] * 3 + px[o + 2] * 7 + o) % 1_000_003;
      // a dark ink of its own counts too: not red, not see-through
      if (px[o + 3] > 80 && (px[o + 1] > 40 || px[o + 2] > 40 || px[o] < 160)) coloured = true;
    }
    return { coloured, ink };
  };
  const draws = (char: string) => {
    const w = g.measureText(char).width;
    return w < one * 1.5 && ((telling && alike(w)) || look(char).coloured);
  };
  const flags = draws("🇩🇪");
  const black = look("🏴").ink;
  let since = performance.now();
  for (const e of EVERY) {
    if (REGION.test(e.char)) {
      if (!flags) out.add(e.char);
      continue;
    }
    // a region inside a country falls back to the plain black flag
    if (TAGGED.test(e.char) ? look(e.char).ink === black : e.since >= 13 && !draws(e.char)) out.add(e.char);
    if (performance.now() - since > 8) {
      await breath();
      since = performance.now();
    }
  }
  return out;
}

const KEPT_AS = "chatform-emoji-undrawn";
const AGAIN = 14 * 86_400_000; // a system update can bring new ones
let hidden = new Set<string>();

/** what this system draws is known (asked once a fortnight, and kept): the set is offered after this */
export async function ready(): Promise<void> {
  if (typeof document === "undefined") return;
  const about = `${EMOJI_VERSION} ${navigator.userAgent}`;
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT_AS) ?? "null") as { about: string; at: number; chars: string[] } | null;
    if (kept?.about === about && Date.now() - kept.at < AGAIN && Array.isArray(kept.chars)) return void (hidden = new Set(kept.chars));
  } catch { /* asked again */ }
  hidden = await undrawn();
  try {
    localStorage.setItem(KEPT_AS, JSON.stringify({ about, at: Date.now(), chars: [...hidden] }));
  } catch { /* asked again next time */ }
}

let here: { groups: SetGroup[]; all: SetEmoji[] } | null = null;
/** the groups with only what this system draws, and all of those in one list */
export function drawnHere() {
  if (here) return here;
  const groups = EMOJI_SET.map((g) => ({ ...g, emoji: g.emoji.filter((e) => !hidden.has(e.char)) })).filter((g) => g.emoji.length);
  return (here = { groups, all: groups.flatMap((g) => g.emoji) });
}
export const drawn = (char: string) => {
  const e = emojiOf(char);
  return !e || !hidden.has(e.char);
};
