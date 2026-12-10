// The stand-in app: its stock list as a page, read from its data file on every request (so what is written back shows).
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const data = join(process.env.FOUNDATION_APP ?? "/foundation/app", "items.json");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

createServer((req, res) => {
  if (req.url === "/health") return res.end("ok");
  const items = JSON.parse(readFileSync(data, "utf8"));
  res.setHeader("content-type", "text/html; charset=utf-8");
  res.end(`<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="3"><title>Stock</title>
<style>body{font:15px system-ui;margin:24px;color:#222}td,th{padding:6px 14px;text-align:left;border-bottom:1px solid #ddd}</style>
<h1>Stock</h1><table><tr><th>Item</th><th>Name</th><th>Count</th></tr>${items.map((i) => `<tr data-id="${esc(i.id)}"><td>${esc(i.id)}</td><td class="name">${esc(i.name)}</td><td class="count">${esc(i.count)}</td></tr>`).join("")}</table>`);
}).listen(Number(process.env.PORT ?? 8080), process.env.HOST ?? "0.0.0.0");
