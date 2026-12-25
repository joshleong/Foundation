/**
 * Makes apps/client/src/chat/emojiData.ts: every fully-qualified emoji, in Unicode's order and groups, with the names
 * and words it is found by and how it takes a skin tone. Nothing is fetched while Foundation runs; run this when
 * Unicode publishes a new set:
 *
 *   node scripts/emoji-data.mjs            fetches the four files below
 *   node scripts/emoji-data.mjs <folder>   reads them from a folder (emoji-test.txt, annotations.json, derived.json, iamcal.json)
 *
 * Sources and licences (the notices are in apps/client/src/chat/emojiData.LICENSE.txt, beside the data):
 *  - Unicode emoji-test.txt: which emoji there are, their order, groups and versions. Unicode License V3.
 *  - Unicode CLDR annotations (English): the words an emoji is found by. Unicode License V3.
 *  - iamcal/emoji-data: the shortcodes people know from Slack (:+1:, :tada:). MIT, © 2013 Cal Henderson.
 */

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const RAW = "https://raw.githubusercontent.com";
const SOURCES = {
  "emoji-test.txt": "https://www.unicode.org/Public/emoji/latest/emoji-test.txt",
  "annotations.json": `${RAW}/unicode-org/cldr-json/main/cldr-json/cldr-annotations-full/annotations/en/annotations.json`,
  "derived.json": `${RAW}/unicode-org/cldr-json/main/cldr-json/cldr-annotations-derived-full/annotationsDerived/en/annotations.json`,
  "iamcal.json": `${RAW}/iamcal/emoji-data/master/emoji.json`,
};
const OUT = fileURLToPath(new URL("../apps/client/src/chat/emojiData.ts", import.meta.url));

const folder = process.argv[2];
const read = async (name) => {
  if (folder) return readFile(join(folder, name), "utf8");
  const res = await fetch(SOURCES[name]);
  if (!res.ok) throw new Error(`${SOURCES[name]} answered ${res.status}`);
  return res.text();
};

const [test, annotations, derived, iamcal] = await Promise.all(Object.keys(SOURCES).map(read));
const words = { ...JSON.parse(derived).annotationsDerived.annotations, ...JSON.parse(annotations).annotations.annotations };
const bare = (s) => s.replace(/\uFE0F/g, "");
const codes = new Map(JSON.parse(iamcal).map((e) => [e.unified.split("-").filter((c) => c !== "FE0F").join("-"), e.short_names]));
const TONES = ["\u{1F3FB}", "\u{1F3FC}", "\u{1F3FD}", "\u{1F3FE}", "\u{1F3FF}"];
const toneAt = (ch) => TONES.indexOf(ch);

/** the groups as people look for them (Unicode's own, by shorter names) */
const GROUPS = {
  "Smileys & Emotion": ["smileys", "Smileys and feelings"],
  "People & Body": ["people", "People and hands"],
  "Animals & Nature": ["nature", "Animals and nature"],
  "Food & Drink": ["food", "Food and drink"],
  Activities: ["activities", "Activities"],
  "Travel & Places": ["travel", "Travel and places"],
  Objects: ["objects", "Objects"],
  Symbols: ["symbols", "Symbols"],
  Flags: ["flags", "Flags"],
};

const version = /^# Version: (.+)$/m.exec(test)[1].trim();
const groups = new Map(Object.values(GROUPS).map(([id, name]) => [id, { id, name, rows: [] }]));
const toned = new Map(); // the base, bare of its tones → [{ tones, char }]
let group = null;
let total = 0;
for (const line of test.split(/\r?\n/)) {
  const g = /^# group: (.+)$/.exec(line);
  if (g) group = GROUPS[g[1]]?.[0] ?? null;
  const m = /^([0-9A-F ]+?)\s*; fully-qualified\s*# (\S+) E([\d.]+) (.+)$/.exec(line);
  if (!m) continue;
  if (!group) throw new Error(`an emoji in a group this doesn't know: ${line}`);
  total++;
  const char = String.fromCodePoint(...m[1].split(" ").map((h) => parseInt(h, 16)));
  const tones = [...char].map(toneAt).filter((t) => t >= 0);
  if (tones.length) {
    // "woman: light skin tone, red hair" belongs to "woman: red hair", "handshake: light skin tone, dark skin tone" to "handshake"
    const [head, said = ""] = m[4].split(": ");
    const rest = said.split(", ").filter((w) => !/ skin tone$/.test(w));
    const key = rest.length ? `${head}: ${rest.join(", ")}` : head;
    toned.set(key, [...(toned.get(key) ?? []), { tones, char }]);
    continue;
  }
  groups.get(group).rows.push({ char, label: m[4], version: Number(m[3]) });
}

const slug = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, "and").replace(/[’'“”.!()]/g, "").replace(/[^a-z0-9+-]+/g, "_").replace(/^_+|_+$/g, "");
const holes = (char, two) => {
  let n = 0;
  return [...char].map((c) => (toneAt(c) < 0 ? c : two && n++ ? "B" : "A")).join("");
};
const fill = (t, a, b = a) => t.replace(/A/g, TONES[a]).replace(/B/g, TONES[b]);
/** where most take their tone: after the first character, whose own FE0F goes */
const plain = (char) => {
  const [first, ...rest] = [...char];
  return `${first}A${(rest[0] === "\uFE0F" ? rest.slice(1) : rest).join("")}`;
};

/** how an emoji takes a tone: "" (it doesn't), "1" (the usual way), else its one-tone shape and, for two people, its two-tone one */
function toneRule(row) {
  // two tones of "kiss" are listed as "kiss: person, person"
  const keys = [row.label, `${row.label}: person, person`].filter((k) => toned.has(k));
  const have = keys.flatMap((k) => toned.get(k));
  if (!have.length) return "";
  keys.forEach((k) => toned.delete(k));
  const same = have.filter((v) => v.tones.every((t) => t === v.tones[0]));
  const mixed = have.filter((v) => v.tones.some((t) => t !== v.tones[0]));
  const one = holes(same[0].char, false);
  if (same.length !== 5 || same.some((v) => fill(one, v.tones[0]) !== v.char)) throw new Error(`${row.label}: its five tones don't follow one shape`);
  if (!mixed.length) return one === plain(row.char) ? "1" : one;
  const two = holes(mixed[0].char, true);
  if (mixed.length !== 20 || mixed.some((v) => fill(two, v.tones[0], v.tones[1]) !== v.char)) throw new Error(`${row.label}: its twenty mixed tones don't follow one shape (${mixed.length})`);
  return `${one}/${two}`;
}

const used = new Set();
const lines = [];
let base = 0;
for (const g of groups.values()) {
  const rows = g.rows.map((r) => {
    base++;
    const key = [...r.char].filter((c) => c !== "\uFE0F").map((c) => c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")).join("-");
    const own = slug(r.label);
    const names = [...new Set([...(codes.get(key) ?? []), own])].filter((n) => /^[a-z0-9_+-]+$/.test(n) && !used.has(n));
    if (!names.length) throw new Error(`${r.label} has no name of its own`);
    names.forEach((n) => used.add(n));
    const known = new Set(names.flatMap((n) => [n, ...n.split(/[_-]/)]));
    const entry = words[r.char] ?? words[bare(r.char)];
    const found = [...new Set((entry?.default ?? []).flatMap((w) => w.toLowerCase().split(/[\s|]+/)).map(slug))].filter((w) => w.length > 1 && !known.has(w));
    const label = slug(r.label) === names[0] ? "" : r.label;
    return [r.char, names.join(" "), label, found.join(" "), r.version >= 13 ? String(r.version) : "", toneRule(r)].join("\t").replace(/\t+$/, "");
  });
  lines.push(`  { id: ${JSON.stringify(g.id)}, name: ${JSON.stringify(g.name)}, rows: ${JSON.stringify(rows.join("\n"))} },`);
}
if (toned.size) throw new Error(`tones of no emoji: ${[...toned.keys()].slice(0, 5).join("; ")}`);

await writeFile(
  OUT,
  `/**
 * Every emoji of Unicode's Emoji ${version}, made by scripts/emoji-data.mjs: don't edit it by hand. ${base} emoji, ${total} with
 * their skin tones. A line is one emoji: the character, its shortcodes, its name (when the first shortcode doesn't say
 * it), more words it is found by, its version (13 and later: an older system may not draw it) and how it takes a tone.
 * Read by chat/emojiSet.ts, and only once a picker or a completion opens.
 *
 * Unicode data: © Unicode, Inc., Unicode License V3. Shortcodes: iamcal/emoji-data, MIT, © 2013 Cal
 * Henderson. The notices: emojiData.LICENSE.txt.
 */

export const EMOJI_VERSION = ${JSON.stringify(version)};
export const EMOJI_TOTAL = ${total};

export const EMOJI_DATA: ReadonlyArray<{ id: string; name: string; rows: string }> = [
${lines.join("\n")}
];
`,
);
console.log(`Emoji ${version}: ${base} emoji, ${total} with their tones → ${OUT}`);
