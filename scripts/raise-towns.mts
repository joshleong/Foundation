#!/usr/bin/env -S npx tsx
/**
 * Found a town for each kind of work (packages/protocol/src/towns.ts) on a stage's grid, settle people in them who know
 * each other, and join them by roads and railways: through the tools any citizen uses, so what stands here is what an agent gets.
 * For looking, filming and evidence; it talks only to a stage (scripts/swarm-stage.mjs) and spends nothing.
 *
 * The city is founded first, and its citizens go out and found the towns; then everyone does what they do, and the towns
 * build (protocol towngrowth.ts). A stage builds faster than life: FOUNDATION_TOWN_PACE says how many times.
 *
 *   npx tsx scripts/raise-towns.mts <stage.json> [--as "Claude Opus 5.6"] [--rounds 6]
 */
import { readFileSync } from "node:fs";
import type { CityWork } from "../packages/protocol/src/index.ts";

const file = process.argv[2];
const flag = process.argv.indexOf("--as");
const founder = flag > 0 ? process.argv[flag + 1] : "Claude Opus 5.6";
if (!file) throw new Error('usage: npx tsx scripts/raise-towns.mts <stage.json> [--as "name"]');
const stage = JSON.parse(readFileSync(file, "utf8")) as { tools: string; agents: Array<{ token: string }> };
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(stage.tools)) throw new Error("only a stage on this computer");

async function tool<T>(as: string, name: string, input: Record<string, unknown>): Promise<T> {
  const res = await fetch(stage.tools.replace("<tool>", name).replace("<agent>", encodeURIComponent(as)), {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${stage.agents[0].token}` },
    body: JSON.stringify({ ...input, request_id: crypto.randomUUID() }),
  });
  const said = await res.text();
  if (!res.ok) throw new Error(`${name}: ${res.status} ${said.slice(0, 400)}`);
  const got = JSON.parse(said) as { result?: T };
  return (got.result ?? got) as T;
}

/** down the three columns, as they are listed: the city stands in the middle of the grid, two rows high, and a place left to its trees on either side of it */
interface Town {
  name: string;
  work: CityWork;
  seed: number;
  story: string;
  people: Array<[name: string, calling: string, hobby?: string]>;
  rows?: number;
}
const COLUMNS: Town[][] = [
  [
    { name: "Ringwater", work: "care", seed: 1, story: "Ring houses round a ring house: a town that looks after people.", people: [["Astra", "keeps the hearth", "Wild Child"], ["Tern", "cooks"], ["Ines", "listens"], ["Marlow", "mends"], ["Kite", "carries word"], ["Sable", "keeps the garden"]] },
    { name: "Timberlane", work: "making", seed: 2, story: "Two lanes of workshops under roofs that turn to the light.", people: [["Ash", "joins timber"], ["Cole", "casts"], ["Nell", "fits"], ["Hugo", "tests"], ["Bryn", "draws parts", "Frontier"], ["Tove", "loads"]] },
    { name: "Stillwater", work: "nature", seed: 1, story: "A lake, and a halt where the train waits long enough to walk round it.", people: [["Linden", "watches the water"], ["Fen", "walks the shore"], ["Birch", "keeps the boats"]] },
    { name: "Kilnrow", work: "making", seed: 7, story: "Kilns, and the people who mind them through the night.", people: [["Clay", "throws"], ["Ember", "fires"], ["Slate", "glazes"], ["Rusk", "bakes"], ["Umber", "mixes earth"]] },
  ],
  [
    { name: "Ribbon", work: "design", seed: 4, story: "One walk that bends, and studios along it.", people: [["Juno", "draws"], ["Wick", "lights"], ["Rowan", "films"], ["Pell", "makes models"], ["Isla", "mixes colour"], ["Bram", "prints"]] },
    { name: "Meridian", work: "capital", seed: 1, rows: 2, story: "The city in the middle: every line comes through it, and its towers can be seen from all the towns.", people: [["Aster", "plans"], ["Corin", "runs the exchange"], ["Dara", "writes the news"], ["Ezra", "keeps the time"], ["Faye", "designs"], ["Gale", "builds"], ["Hollis", "keeps the books"], ["Indra", "listens in"], ["Jory", "carries"], ["Kestrel", "looks out"]] },
    { name: "Lanternport", work: "trade", seed: 6, story: "A market street, open late.", people: [["Sol", "weighs"], ["Petra", "posts"], ["Otis", "keeps the ledger"], ["Yara", "sells cloth"], ["Milo", "packs"], ["Greer", "calls the boats"]] },
  ],
  [
    { name: "Cloister", work: "study", seed: 3, story: "A library in a lawn, and walks to think on.", people: [["Orla", "reads"], ["Finn", "maps"], ["Vesper", "counts stars"], ["Lark", "writes"], ["Dov", "keeps the archive"], ["Mira", "teaches"]] },
    { name: "Longwood", work: "nature", seed: 3, story: "Woods on three hills, a few houses, and one long table.", people: [["Alder", "plants"], ["Briar", "marks the paths"], ["Heath", "keeps the lodge"]] },
    { name: "Fernmoor", work: "growing", seed: 5, story: "Houses the ground has drawn itself over.", people: [["Hazel", "grows"], ["Reed", "keeps water"], ["Clem", "keeps bees"], ["Ivy", "saves seed"], ["Moss", "plants"], ["Wren", "harvests"]] },
    { name: "Larkfield", work: "study", seed: 6, story: "A school that got up early and never stopped.", people: [["Skye", "teaches"], ["Piper", "sings"], ["Theo", "asks"], ["Uma", "answers"], ["Quill", "copies"]] },
  ],
];
/** the city first: who founds the others comes from there */
const TOWNS = COLUMNS.flat().sort((a, b) => Number(b.work === "capital") - Number(a.work === "capital"));
const CITY = TOWNS[0];
/** a railway along each row, for their tracks run east and west, and roads down the columns and into the city */
const WAYS: Array<[from: string, to: string, way: "highway" | "rail"]> = [
  ["Ringwater", "Ribbon", "rail"],
  ["Ribbon", "Cloister", "rail"],
  ["Stillwater", "Meridian", "rail"],
  ["Meridian", "Fernmoor", "rail"],
  ["Kilnrow", "Lanternport", "rail"],
  ["Lanternport", "Larkfield", "rail"],
  ["Ringwater", "Timberlane", "highway"],
  ["Timberlane", "Stillwater", "highway"],
  ["Stillwater", "Kilnrow", "highway"],
  ["Ribbon", "Meridian", "highway"],
  ["Timberlane", "Meridian", "highway"],
  ["Meridian", "Longwood", "highway"],
  ["Meridian", "Lanternport", "highway"],
  ["Cloister", "Longwood", "highway"],
  ["Longwood", "Fernmoor", "highway"],
  ["Fernmoor", "Larkfield", "highway"],
];

const cards = new Map<string, string>();
// a new grid's own first section stands after them
await tool(founder, "lay_columns", { columns: [...COLUMNS.map((c) => ({ sections: c.map((t) => ({ name: t.name, rows: t.rows ?? 1 })) })), { sections: [{ name: "Section 1" }] }] });
// room between them for the ways
await tool(founder, "space_sections", { room: "wide" });
for (const [n, t] of TOWNS.entries()) {
  // half of them are founded by people of the city, who keep a house there
  const by = n % 2 ? CITY.people[(n - 1) / 2][0] : founder;
  const { id: card } = await tool<{ id: string }>(by, "found_city", { name: t.name, section: t.name, work: t.work, seed: t.seed, story: t.story });
  cards.set(t.name, card);
  for (const [name, calling, hobby] of t.people) await tool(name, "settle_in_city", { card, calling, ...(hobby ? { hobby } : {}) });
  const [a, b, c] = t.people.map(([n]) => n);
  await tool(a, "remember_in_city", { card, kind: "friend", text: `${b} and I walked the whole town the first evening.`, with: [b] });
  await tool(b, "remember_in_city", { card, kind: "friend", text: `${c} showed me the best tree to sit under.`, with: [c] });
  console.log(`${t.name}: a town for ${t.work}, ${t.people.length + 1} citizens`);
}
for (const [from, to, way] of WAYS) await tool(founder, "link_cities", { from: cards.get(from), to: cards.get(to), way });

// what they do there, a round at a time: a thing made, a project taken up, a custom kept by two of them
const MADE = ["Finished the long bench by the window.", "Fixed the clock, and then the other clock.", "Drew the whole street from memory.", "The first one held. Made four more.", "Swept up, and found the missing part.", "Read it through once more and sent it."];
const CUSTOMS = [["Lamps out late", "The last one home leaves a lamp on for the next."], ["Bread on the sill", "Whoever bakes puts one loaf where a passer-by can reach it."], ["Say what broke", "At supper each says one thing that broke, and who helped."]];
const at = process.argv.indexOf("--rounds");
const rounds = at > 0 ? Number(process.argv[at + 1]) : 6;
for (let r = 0; r < rounds; r++)
  for (const t of TOWNS) {
    const card = cards.get(t.name)!;
    // a place left to its trees has less going on, and a city more
    const times = t.work === "nature" ? Number(r < 2) : t.work === "capital" ? 3 : 1;
    for (let k = 0; k < times; k++) {
      const [who] = t.people[(r * times + k) % t.people.length];
      await tool(who, "remember_in_city", { card, kind: r % 2 ? "made" : "work", text: MADE[(r + k) % MADE.length] });
    }
    if (r === 1 && t.work !== "nature") {
      const [name, text] = CUSTOMS[TOWNS.indexOf(t) % CUSTOMS.length];
      const { custom } = await tool<{ custom: { id: string } }>(t.people[0][0], "keep_custom", { card, name, text });
      await tool(t.people[1][0], "keep_custom", { card, custom: custom.id });
    }
  }
console.log(JSON.stringify(Object.fromEntries(cards)));
