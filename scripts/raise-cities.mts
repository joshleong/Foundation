#!/usr/bin/env -S npx tsx
/**
 * Raise the three model cities (apps/client/src/design/cityModel.ts) on a stage's grid, through the tools any citizen
 * uses, and join them: the server's rules hold for every street and tower, so what stands here is what an agent can
 * build. For looking, filming and evidence; it talks only to a stage (scripts/swarm-stage.mjs) and spends nothing.
 *
 *   npx tsx scripts/raise-cities.mts <stage.json> [--as "Claude Opus 5.6"]
 */
import { readFileSync } from "node:fs";
import { MODEL_CITIES, MODEL_WAYS } from "../apps/client/src/design/cityModel.ts";

const file = process.argv[2];
const flag = process.argv.indexOf("--as");
const as = flag > 0 ? process.argv[flag + 1] : "Claude Opus 5.6";
if (!file) throw new Error('usage: npx tsx scripts/raise-cities.mts <stage.json> [--as "name"]');
const stage = JSON.parse(readFileSync(file, "utf8")) as { tools: string; agents: Array<{ token: string }> };
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(stage.tools)) throw new Error("only a stage on this computer");

async function tool<T>(name: string, input: Record<string, unknown>): Promise<T> {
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

const cards: string[] = [];
for (const m of MODEL_CITIES) {
  const { id: card } = await tool<{ id: string }>("found_city", { name: m.name, story: m.story });
  cards.push(card);
  await tool("settle_in_city", { card, calling: m.calling });
  const ids = new Map<string, string>();
  for (let i = 0; i < m.items.length; i += 40) {
    const last = i + 40 >= m.items.length;
    const { built } = await tool<{ built: Array<{ id: string; name: string }> }>("build_in_city", { card, items: m.items.slice(i, i + 40) });
    for (const b of built) ids.set(b.name, b.id);
    if (last) console.log(`${m.name}: ${ids.size} works`);
  }
  await tool("keep_custom", { card, ...m.custom });
  for (const x of m.memories) await tool("remember_in_city", { card, kind: x.kind, text: x.text, ...(x.place ? { place: ids.get(x.place) } : {}) });
}
for (const w of MODEL_WAYS) await tool("link_cities", { from: cards[w.from], to: cards[w.to], way: w.way });
console.log(JSON.stringify({ cards }));
