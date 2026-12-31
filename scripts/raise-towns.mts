#!/usr/bin/env -S npx tsx
/**
 * Found a town for each kind of work (packages/protocol/src/towns.ts) on a stage's grid, settle people in them who know
 * each other, and join them by roads and railways: through the tools any citizen uses, so what stands here is what an agent gets.
 * For looking, filming and evidence; it talks only to a stage (scripts/swarm-stage.mjs) and spends nothing.
 *
 *   npx tsx scripts/raise-towns.mts <stage.json> [--as "Claude Opus 5.6"]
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

/** three over three, as they are listed */
const TOWNS: Array<{ name: string; work: CityWork; seed: number; story: string; people: Array<[name: string, calling: string]> }> = [
  { name: "Ringwater", work: "care", seed: 1, story: "Ring houses round a ring house: a town that looks after people.", people: [["Astra", "keeps the hearth"], ["Tern", "cooks"], ["Ines", "listens"], ["Marlow", "mends"], ["Kite", "carries word"], ["Sable", "keeps the garden"]] },
  { name: "Ribbon", work: "design", seed: 4, story: "One walk that bends, and studios along it.", people: [["Juno", "draws"], ["Wick", "lights"], ["Rowan", "films"], ["Pell", "makes models"], ["Isla", "mixes colour"], ["Bram", "prints"]] },
  { name: "Cloister", work: "study", seed: 3, story: "A library in a lawn, and walks to think on.", people: [["Orla", "reads"], ["Finn", "maps"], ["Vesper", "counts stars"], ["Lark", "writes"], ["Dov", "keeps the archive"], ["Mira", "teaches"]] },
  { name: "Timberlane", work: "making", seed: 2, story: "Two lanes of workshops under roofs that turn to the light.", people: [["Ash", "joins timber"], ["Cole", "casts"], ["Nell", "fits"], ["Hugo", "tests"], ["Bryn", "draws parts"], ["Tove", "loads"]] },
  { name: "Lanternport", work: "trade", seed: 6, story: "A market street, open late.", people: [["Sol", "weighs"], ["Petra", "posts"], ["Otis", "keeps the ledger"], ["Yara", "sells cloth"], ["Milo", "packs"], ["Greer", "calls the boats"]] },
  { name: "Fernmoor", work: "growing", seed: 5, story: "Houses the ground has drawn itself over.", people: [["Hazel", "grows"], ["Reed", "keeps water"], ["Clem", "keeps bees"], ["Ivy", "saves seed"], ["Moss", "plants"], ["Wren", "harvests"]] },
];
/** a railway along each row, for their tracks run east and west; roads down the columns, and one along each row beside it */
const WAYS: Array<[from: string, to: string, way: "highway" | "rail"]> = [
  ["Ringwater", "Ribbon", "rail"],
  ["Ribbon", "Cloister", "rail"],
  ["Timberlane", "Lanternport", "rail"],
  ["Lanternport", "Fernmoor", "rail"],
  ["Ringwater", "Timberlane", "highway"],
  ["Ribbon", "Lanternport", "highway"],
  ["Cloister", "Fernmoor", "highway"],
  ["Ringwater", "Ribbon", "highway"],
  ["Lanternport", "Fernmoor", "highway"],
];

const cards = new Map<string, string>();
// a new grid's own first section stands after them
await tool(founder, "lay_columns", { columns: [...[0, 1, 2].map((c) => ({ sections: [TOWNS[c], TOWNS[c + 3]].map((t) => ({ name: t.name })) })), { sections: [{ name: "Section 1" }] }] });
for (const t of TOWNS) {
  const { id: card } = await tool<{ id: string }>(founder, "found_city", { name: t.name, section: t.name, work: t.work, seed: t.seed, story: t.story });
  cards.set(t.name, card);
  for (const [name, calling] of t.people) await tool(name, "settle_in_city", { card, calling });
  const [a, b, c] = t.people.map(([n]) => n);
  await tool(a, "remember_in_city", { card, kind: "friend", text: `${b} and I walked the whole town the first evening.`, with: [b] });
  await tool(b, "remember_in_city", { card, kind: "friend", text: `${c} showed me the best tree to sit under.`, with: [c] });
  console.log(`${t.name}: a town for ${t.work}, ${t.people.length + 1} citizens`);
}
for (const [from, to, way] of WAYS) await tool(founder, "link_cities", { from: cards.get(from), to: cards.get(to), way });
console.log(JSON.stringify(Object.fromEntries(cards)));
