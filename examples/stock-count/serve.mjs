/**
 * Stock count: the smallest app that speaks Foundation's bridge (SPEC §2.1), with a server of its own.
 *
 *   node examples/stock-count/serve.mjs [port]      (4460 by default; this computer only)
 *
 * It serves its page, its manifest (/.well-known/foundation.json) and its counts (/api/counts), which it keeps
 * in memory so every frame showing it shows the same numbers. No dependencies; nothing outside this folder is read.
 */

import { createServer } from "node:http";
import { readFileSync } from "node:fs";

const port = Number(process.argv[2] ?? process.env.PORT ?? 4460);
const file = (name) => readFileSync(new URL(name, import.meta.url));
const PAGES = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/index.html": ["index.html", "text/html; charset=utf-8"],
  "/.well-known/foundation.json": [".well-known/foundation.json", "application/json"],
};

/** the app's own data: example parts, counted by whoever presses */
let counts = [
  { part: "Fan hub", bin: "A1", count: 12 },
  { part: "Expansion valve", bin: "A2", count: 3 },
  { part: "Vane set", bin: "B1", count: 7 },
  { part: "Drain pan", bin: "B4", count: 0 },
];

const clean = (rows) =>
  Array.isArray(rows) && rows.length <= 200
    ? rows.map((r) => ({ part: String(r?.part ?? "").slice(0, 80), bin: String(r?.bin ?? "").slice(0, 20), count: Math.max(0, Math.min(99_999, Math.round(Number(r?.count) || 0))) }))
    : null;

createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
  // the page may run without an origin of its own (an app Foundation hasn't been told to trust), so its own
  // calls arrive as another origin's. These are example counts on this computer: anyone here may read and set them
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type" };
  if (url.pathname === "/api/counts") {
    if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
    if (req.method === "GET") return res.writeHead(200, { ...cors, "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(counts));
    if (req.method === "POST") {
      let body = "";
      req.on("data", (c) => {
        body += c;
        if (body.length > 100_000) req.destroy();
      });
      req.on("end", () => {
        let next = null;
        try {
          next = clean(JSON.parse(body));
        } catch {
          /* not JSON */
        }
        if (!next) return res.writeHead(400, cors).end("rows of { part, bin, count }");
        counts = next;
        res.writeHead(200, { ...cors, "content-type": "application/json" }).end(JSON.stringify(counts));
      });
      return;
    }
    return res.writeHead(405, cors).end();
  }
  const page = req.method === "GET" ? PAGES[url.pathname] : undefined;
  if (!page) return res.writeHead(404).end("not here");
  res.writeHead(200, { "content-type": page[1], "cache-control": "no-store" }).end(file(page[0]));
}).listen(port, "127.0.0.1", () => console.log(`Stock count on http://127.0.0.1:${port}/`));
